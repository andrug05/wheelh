'use strict';

/* BMW G05 / iDrive 7 — compact steering-wheel heating indicator. */
const mgu = require('./kit/mgu');
const { ClusterRender } = require('./cluster_render_client');
const steeringIcon = require('./steering_wheel_icon');

// The old panel target is a whole-cluster popup on some ID7 builds.
// Translate the compact indicator rectangle into the central map target,
// following the SpeedCAM KOMBI output path instead.
const PANEL_REFERENCE = { width: 1920, height: 720, x: 476, y: 662, w: 42, h: 46 };
const ICON_W = 48;
const ICON_H = 52;
function mapIndicatorRect(targets) {
    const value = String(targets || '');
    const map = /(?:^|[^a-z])map:(\d+)x(\d+)/i.exec(value);
    const panel = /(?:^|[^a-z])panel:(\d+)x(\d+)/i.exec(value);
    // Match SpeedCAM's KOMBI output: some renderd builds omit or decorate
    // the target list differently. Keep a safe map-canvas fallback instead
    // of silently disabling the indicator.
    const mapW = map ? Number(map[1]) : 1088;
    const mapH = map ? Number(map[2]) : 480;
    const panelW = panel ? Number(panel[1]) : PANEL_REFERENCE.width;
    const panelH = panel ? Number(panel[2]) : PANEL_REFERENCE.height;
    if (!(panelW > 0 && panelH > 0 && mapW > 0 && mapH > 0)) return null;
    const sx = mapW / panelW;
    const sy = mapH / panelH;
    return {
        x: Math.round(PANEL_REFERENCE.x * sx),
        y: Math.round(PANEL_REFERENCE.y * sy),
        w: Math.max(1, Math.round(PANEL_REFERENCE.w * sx)),
        h: Math.max(1, Math.round(PANEL_REFERENCE.h * sy)),
    };
}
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
    cv.text(active ? (clusterDisplay ? 'Символ отображается на приборной панели' : 'Отображение значка на панели выключено') :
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
    let testTimer = null;
    const enabled = () => ctx.settings.get('clusterDisplay') !== false;
    const refresh = () => {
        if (!ready || !layer) return;
        renderer.set(layer, { visible: enabled() && (heating === true || Date.now() < testUntil) });
    };
    const renderer = new ClusterRender('wheel_heat');
    let layer = 0;
    renderer.on('ready', () => {
        ready = true;
        const rect = panelIndicatorRect();
        if (!rect) {
            log.warn('cluster panel geometry unavailable (targets=' + renderer.targets + ')');
            return;
        }
        if (!layer) {
            layer = renderer.image({
                target: 'panel', klass: 'overlay', z: 900,
                exclusive: false, contend: true, yield: false, guide_hold: false,
                x: rect.x, y: rect.y, w: rect.w, h: rect.h,
                iw: ICON_W, ih: ICON_H, visible: false,
            });
            if (!layer) {
                log.warn('cluster map indicator layer creation refused');
                return;
            }
            log.info('cluster panel overlay created x=' + rect.x + ' y=' + rect.y + ' w=' + rect.w + ' h=' + rect.h + ' target=panel class=overlay backend=' + renderer.backend + ' targets=' + renderer.targets);
        } else {
            renderer.set(layer, { x: rect.x, y: rect.y, w: rect.w, h: rect.h });
        }
        renderer.pixels(layer, null, steeringIcon);
        refresh();
    });
    renderer.on('layer', (ref, state, reason) => {
        log.info('cluster indicator layer ' + ref + ' ' + state + (reason ? ': ' + reason : ''));
    });
    renderer.on('refused', (op, ref, reason) => {
        log.warn('cluster indicator refused ' + op + ' ref=' + ref + ' reason=' + reason);
    });
    renderer.on('disconnected', () => log.warn('cluster renderer disconnected'));
    renderer.on('target', (name, state, holder, reason) => {
        if (name === 'panel' && state !== 'shown')
            log.info('cluster panel ' + state + (reason ? ': ' + reason : ''));
    });
    renderer.connect();

    indicatorControl = {
        test() {
            if (!enabled()) {
                log.info('cluster display test skipped: display is disabled in Settings');
                return;
            }
            testUntil = Date.now() + 3500;
            refresh();
            if (testTimer) clearTimeout(testTimer);
            testTimer = setTimeout(() => { testUntil = 0; refresh(); }, 3550);
            log.info('cluster display test started');
        },
        toggle() {
            const next = ctx.settings.get('clusterDisplay') === false;
            ctx.settings.set('clusterDisplay', next);
            log.info('cluster display ' + (next ? 'enabled' : 'disabled') + ' from app screen');
        }
    };
    ctx.settings.onChange((key) => {
        if (key === 'clusterDisplay') {
            if (!enabled()) testUntil = 0;
            refresh();
            log.info('cluster display ' + (enabled() ? 'enabled' : 'disabled'));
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
    return { stop() { if (testTimer) clearTimeout(testTimer); renderer.close(); } };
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

