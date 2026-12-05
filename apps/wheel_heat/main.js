'use strict';

/* BMW G05 / iDrive 7 — compact steering-wheel heating indicator. */
const mgu = require('./kit/mgu');
const { ClusterRender } = require('./cluster_render_client');

const PANEL = { x: 476, y: 662, w: 42, h: 46 };
const ICON_W = 48;
const ICON_H = 52;
const WHITE = [238, 245, 255, 255];
const SOFT = [133, 169, 211, 220];
const AMBER = [255, 177, 64, 255];

function rasterIcon() {
    const out = Buffer.alloc(ICON_W * ICON_H * 4);

    function dot(cx, cy, color, radius) {
        const r = radius || 1.25;
        for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
            for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
                if (x < 0 || y < 0 || x >= ICON_W || y >= ICON_H) continue;
                const dx = x - cx, dy = y - cy;
                if (dx * dx + dy * dy > r * r + 0.6) continue;
                const p = (y * ICON_W + x) * 4;
                out[p] = color[0]; out[p + 1] = color[1];
                out[p + 2] = color[2]; out[p + 3] = color[3];
            }
        }
    }

    function line(x1, y1, x2, y2, color, radius) {
        const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 2));
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            dot(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, color, radius || 1.5);
        }
    }

    // Steering-wheel rim.
    let px = 5, py = 20;
    for (let i = 1; i <= 32; i++) {
        const a = Math.PI + Math.PI * i / 32;
        const x = 24 + 19 * Math.cos(a), y = 20 + 18 * Math.sin(a);
        line(px, py, x, y, WHITE, 1.6); px = x; py = y;
    }
    line(5, 20, 43, 20, WHITE, 1.6);
    px = 43; py = 20;
    for (let i = 1; i <= 32; i++) {
        const a = Math.PI * i / 32;
        const x = 24 + 19 * Math.cos(a), y = 20 + 23 * Math.sin(a);
        line(px, py, x, y, WHITE, 1.6); px = x; py = y;
    }
    line(24, 20, 24, 36, WHITE, 1.8);
    line(24, 29, 10, 43, WHITE, 1.8);
    line(24, 29, 38, 43, WHITE, 1.8);

    // Heat waves above the rim.
    [[12, 12], [24, 9], [36, 12]].forEach(([x, y]) => {
        line(x, y, x - 2, y - 3, AMBER, 1.35);
        line(x - 2, y - 3, x + 1, y - 6, AMBER, 1.35);
        line(x + 1, y - 6, x - 1, y - 9, AMBER, 1.35);
    });
    return out;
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

let indicatorControl = { test() {} };
let currentHeating = null;

function drawAppScreen(ctx) {
    const cv = ctx.canvas(1600, 520).clear('#080d16');
    const t = ctx.theme();
    const active = currentHeating === true;
    const known = currentHeating !== null;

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
    cv.text(active ? 'Символ отображается на приборной панели' :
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

    cv.text('Тест показывает символ на приборной панели на 3,5 секунды.', 76, 486, 17, '#8496af');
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
        if (!ready) return;
        renderer.set(layer, { visible: enabled() && (heating === true || Date.now() < testUntil) });
    };
    const renderer = new ClusterRender('wheel_heat');
    const layer = renderer.image({
        target: 'panel', klass: 'overlay',
        x: PANEL.x, y: PANEL.y, w: PANEL.w, h: PANEL.h,
        iw: ICON_W, ih: ICON_H, visible: false,
    });
    renderer.on('ready', () => {
        ready = true;
        renderer.pixels(layer, null, rasterIcon());
        refresh();
    });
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
        // A canvas screen needs a frame producer. Without this loop the HMI opens
        // the page but has no image to show, which looks like a black screen.
        const loop = ctx.loop('MAIN', 10, () => drawAppScreen(ctx));
        ctx.log.info('Wheel Heat screen renderer started');
        return { stop() { if (loop && loop.stop) loop.stop(); } };
    },
});
