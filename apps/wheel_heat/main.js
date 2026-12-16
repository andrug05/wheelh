'use strict';

/* BMW G05 / iDrive 7 — cooperative KOMBI panel steering-wheel heating indicator. Combined release v0.1.36 (app + route service; final clean pipeline build). */
const mgu = require('./kit/mgu');
const { ClusterRender } = require('./cluster_render_client');
const steeringIcon = require('./steering_wheel_icon');
const net = require('net');

// KOMBI lower information strip, beside the clock. Panel is routed through
// the SpeedCAM Cluster Service's guarded 0x105 trial/keep/rollback mechanism.
const PANEL_BADGE = { x: 476, y: 662, w: 42, h: 46 };
const ICON_W = 48;
const ICON_H = 52;
const ROUTE_SOCKET = '/dev/shm/speedcam-cluster/control.sock';
function heatingValue(value) {
    if (typeof value === 'boolean') return value;
    if (!value || typeof value !== 'object') return null;
    if (typeof value.heating === 'boolean') return value.heating;
    for (const key of Object.keys(value)) {
        const found = heatingValue(value[key]);
        if (found !== null) return found;
    }
    return null;
}

let indicatorControl = { test() {}, toggle() {} };
let currentHeating = null;

function drawAppScreen(ctx) {
    const cv = ctx.canvas(1600, 520).clear('#080d16');
    const t = ctx.theme();
    const active = currentHeating === true;
    const known = currentHeating !== null;
    const clusterDisplay = ctx.settings.get('clusterDisplay') !== false;

    // Header and subtle accent.
    cv.text('ОБОГРЕВ РУЛЯ', 74, 72, 30, '#f2f6ff', { font: 'bold' });
    cv.text('BMW  •  СОСТОЯНИЕ СИСТЕМЫ', 76, 105, 16, '#8294ad');
    cv.roundRect(74, 128, 1452, 2, 1, '#26354b');

    // Main status card.
    cv.card(74, 158, 920, 286, 22, [[0,'#17263a'],[1,'#0e1725']]);
    cv.strokeRoundRect(74, 158, 920, 286, 22, 2, '#2b405b');
    cv.text('ПОДОГРЕВ РУЛЕВОГО КОЛЕСА', 116, 208, 19, '#a9bbd4');
    cv.text(active ? 'ВКЛЮЧЁН' : (known ? 'ВЫКЛЮЧЕН' : 'ОЖИДАНИЕ ДАННЫХ'),
        116, 282, 46, active ? '#ffbd68' : '#e8eef8', { font: 'bold' });
    cv.text(active ? (clusterDisplay ? 'Символ выводится на приборную панель KOMBI' : 'Отображение значка на KOMBI выключено') :
        (known ? 'Символ скрыт до включения подогрева' : 'Ожидается сигнал автомобиля'),
        118, 326, 20, '#a9bbd4');
    cv.roundRect(116, 365, 260, 46, 23, active ? '#53351d' : '#1c2a3d');
    cv.circle(140, 388, 6, active ? '#ffb34f' : '#8192a8');
    cv.text(active ? 'ПОДОГРЕВ АКТИВЕН' : (known ? 'РЕЖИМ ОЖИДАНИЯ' : 'НЕТ СВЯЗИ С СИГНАЛОМ'),
        158, 395, 14, active ? '#ffd49a' : '#c1cde0', { font: 'bold' });

    // Large, detailed steering-wheel illustration.
    cv.card(1020, 158, 506, 286, 22, [[0,'#142238'],[1,'#0c1421']]);
    cv.strokeRoundRect(1020, 158, 506, 286, 22, 2, '#2b405b');
    const cx = 1273, cy = 294;
    cv.arc(cx, cy, 88, 98, 0, 360, '#344c68');
    cv.arc(cx, cy, 82, 91, 0, 360, '#dbe6f5');
    cv.arc(cx, cy, 76, 80, 0, 360, '#829ab7');
    cv.line(cx-87, cy, cx+87, cy, 8, '#dbe6f5');
    cv.line(cx, cy, cx, cy+75, 12, '#dbe6f5');
    cv.line(cx, cy+22, cx-57, cy+78, 12, '#dbe6f5');
    cv.line(cx, cy+22, cx+57, cy+78, 12, '#dbe6f5');
    cv.line(cx-57, cy+78, cx+57, cy+78, 5, '#829ab7');
    cv.roundRect(cx-26, cy-14, 52, 34, 12, '#263b55');
    cv.circle(cx, cy+3, 7, '#a9bbd4');
    // Amber heat waves glow above the rim.
    [cx-42,cx,cx+42].forEach((x)=>{
        cv.arc(x, cy-96, 0, 3, 15, 345, '#7b4c20');
        cv.line(x-4, cy-101, x+3, cy-111, 4, '#ffb34f');
        cv.line(x+3, cy-111, x-3, cy-122, 4, '#ffcf83');
    });
    cv.text('HEAT', cx, 421, 14, active ? '#ffc274' : '#8192a8', { align: 'center', font: 'bold' });

    cv.text('Тест показывает значок 3,5 секунды. Кнопка «Скрыть/Показать» управляет его отображением.', 76, 486, 17, '#8496af');
    return ctx.ui.image('MAIN_GFX', cv);
}

function startIndicator(ctx) {
    const { log } = ctx;
    let heating = null;
    let testUntil = 0;
    let ready = false;
    let routeSocket = null;
    let routeReady = false;
    let routeKept = false;
    let stopped = false;
    let testTimer = null;
    let layer = null;
    let renderer = null;
    const enabled = () => ctx.settings.get('clusterDisplay') !== false;
    const refresh = () => {
        if (!ready || !layer) return;
        renderer.set(layer, { visible: true, opacity: enabled() && (heating === true || Date.now() < testUntil) ? 1 : 0 });
    };

    // The route service performs an atomic, conflict-checked temporary route
    // change. It rolls back an unconfirmed trial after 30 seconds or on socket loss.
    function requestRoute(command) {
        command = command || 'try';
        return new Promise((resolve, reject) => {
            const socket = net.connect(ROUTE_SOCKET);
            let pending = '';
            let commandSent = false;
            const timer = setTimeout(() => {
                socket.destroy();
                reject(new Error('route service timeout'));
            }, 5000);
            socket.on('connect', () => {
                commandSent = true;
                socket.write(command + '\\n');
            });
            socket.on('data', data => {
                pending += data.toString('utf8');
                if (!pending.includes('\\n')) return;
                const answer = pending.trim().split('\\n')[0];
                clearTimeout(timer);
                if (command === 'status') {
                    socket.destroy();
                    resolve(answer);
                    return;
                }
                if (answer === 'trial' || answer === 'kept') {
                    routeSocket = socket;
                    routeKept = answer === 'kept';
                    routeReady = true;
                    log.info('KOMBI route service: ' + answer);
                    resolve(answer);
                } else {
                    socket.destroy();
                    reject(new Error('route service: ' + answer));
                }
            });
            socket.on('error', error => {
                clearTimeout(timer);
                if (!commandSent) reject(error);
            });
        });
    }

    async function waitForRenderer() {
        if (ready) return;
        const started = Date.now();
        while (!ready && Date.now() - started < 10000) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (!ready) throw new Error('cluster-render did not become ready');
    }

    async function ensureRoute() {
        if (routeKept) {
            if (!routeReady) {
                routeReady = true;
                startRender();
            }
            await waitForRenderer();
            return;
        }
        if (!routeReady) {
            await requestRoute('try');
            startRender();
        }
        await waitForRenderer();
    }

    function keepRoute() {
        return new Promise((resolve, reject) => {
            if (!routeSocket || !routeReady) return reject(new Error('route socket unavailable'));
            let pending = '';
            const timer = setTimeout(() => reject(new Error('route keep timeout')), 3000);
            const onData = data => {
                pending += data.toString('utf8');
                if (!pending.includes('\n')) return;
                clearTimeout(timer);
                routeSocket.removeListener('data', onData);
                const answer = pending.trim().split('\n')[0];
                if (answer === 'kept') {
                    routeKept = true;
                    log.info('KOMBI route confirmed and kept');
                    resolve();
                } else reject(new Error('route keep: ' + answer));
            };
            routeSocket.on('data', onData);
            routeSocket.write('keep\n');
        });
    }

    async function startRender() {
        renderer = new ClusterRender('wheel_heat');
        layer = renderer.image({
            // Cooperative transparent PANEL overlay: no stock takeover and no contention.
            target: 'panel', klass: 'overlay', z: 20, contend: false,
            exclusive: false, yield: true, guide_hold: false,
            x: PANEL_BADGE.x, y: PANEL_BADGE.y, w: PANEL_BADGE.w, h: PANEL_BADGE.h,
            iw: ICON_W, ih: ICON_H, sampling: 'bilinear', visible: false, opacity: 1,
        });
        renderer.on('ready', async () => {
            ready = true;
            renderer.pixels(layer, null, steeringIcon);
            refresh();
            // Commit only after cluster-render reports that this layer is actually shown.
        });
        renderer.on('layer', async (ref, state, reason) => {
            log.info('cluster layer ' + ref + ' ' + state + (reason ? ': ' + reason : ''));
            if (ref === layer && state === 'shown' && !routeKept && routeReady) {
                try { await keepRoute(); }
                catch (error) {
                    log.warn('KOMBI route confirmation failed: ' + error);
                    renderer.set(layer, { visible: false });
                    if (routeSocket) routeSocket.destroy(); // trial socket loss triggers rollback
                }
            }
        });
        renderer.on('target', (name, state, holder, reason) => {
            log.info('cluster target ' + name + ' ' + state + (holder ? ' holder=' + holder : '') + (reason ? ': ' + reason : ''));
        });
        renderer.on('refused', (op, ref, reason) => log.warn('cluster refused ' + op + ' ref=' + ref + (reason ? ': ' + reason : '')));
        renderer.connect();
    }

    // Never change the PANEL route automatically at boot. If the route is
    // already kept, reconnect; otherwise require an explicit test-button action
    // while the vehicle is parked before starting the guarded 30-second trial.
    requestRoute('status').then(mode => {
        if (mode === 'kept' && !stopped) {
            routeKept = true;
            routeReady = true;
            startRender();
        } else {
            log.info('KOMBI route is stock; press Test only while safely parked to run the temporary route trial');
        }
    }).catch(error => {
        log.warn('KOMBI display unavailable: ' + error);
        log.warn('Install/enable SpeedCAM Cluster Service before using the KOMBI indicator');
    });

    indicatorControl = {
        async test() {
            if (!enabled()) {
                log.info('KOMBI display test skipped: display is disabled in Settings');
                return;
            }
            try {
                await ensureRoute();
                testUntil = Date.now() + 3500;
                refresh();
                if (testTimer) clearTimeout(testTimer);
                testTimer = setTimeout(() => { testUntil = 0; refresh(); }, 3550);
                log.info('KOMBI indicator test started');
            } catch (error) {
                log.warn('KOMBI test failed: ' + error);
            }
        },
        toggle() {
            const next = ctx.settings.get('clusterDisplay') === false;
            ctx.settings.set('clusterDisplay', next);
            log.info('KOMBI indicator ' + (next ? 'enabled' : 'disabled') + ' from app screen');
        }
    };
    ctx.settings.onChange((key) => {
        if (key === 'clusterDisplay') {
            if (!enabled()) testUntil = 0;
            refresh();
            log.info('KOMBI indicator ' + (enabled() ? 'enabled' : 'disabled'));
        }
    });

    const watch = ctx.signals.watch(
        'de.bmw.body.steeringwheelcomfort.SteeringWheelClimate',
        '1',
        {
            heatingState(value) {
                const next = heatingValue(value);
                if (next === null || heating === next) return;
                heating = next;
                currentHeating = next;
                refresh();
                log.info('steering wheel heating ' + (heating ? 'on' : 'off'));
            },
        },
        log,
        { pollMs: 1000 },
    );
    Promise.resolve(watch).then((status) => {
        if (status && status.error) log.warn('heating signal: ' + status.error);
        else log.info('heating signal subscribed');
    }).catch((error) => log.warn('heating signal: ' + error));

    return {
        stop() {
            stopped = true;
            if (testTimer) clearTimeout(testTimer);
            if (renderer) renderer.close();
            // Return the PANEL route to stock when the app is stopped normally.
            if (routeSocket && routeReady) {
                try { routeSocket.write('stock\n'); } catch (e) {}
                setTimeout(() => { if (routeSocket) routeSocket.destroy(); }, 250);
            } else if (routeSocket) routeSocket.destroy();
        }
    };
}

mgu.run({
    background(ctx) { return startIndicator(ctx); },
    async start(ctx) {
        ctx.ui.onClick('BTN_TEST', () => indicatorControl.test());
        const updateDisplayButton = () => ctx.ui.text('BTN_DISPLAY',
            ctx.settings.get('clusterDisplay') === false ? 'Показать' : 'Скрыть');
        ctx.ui.onClick('BTN_DISPLAY', () => {
            indicatorControl.toggle();
            updateDisplayButton();
        });
        updateDisplayButton();
        // A canvas screen needs a frame producer. Without this loop the HMI opens
        // the page but has no image to show, which looks like a black screen.
        const loop = ctx.loop('MAIN', 10, () => drawAppScreen(ctx));
        ctx.log.info('Wheel Heat screen renderer started');
        return { stop() { if (loop && loop.stop) loop.stop(); } };
    },
});

