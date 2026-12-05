'use strict';

/* BMW G05 / iDrive 7 — steering-wheel heating status and cluster indicator. */
const mgu = require('./kit/mgu');
const { ClusterRender } = require('./cluster_render_client');

const PANEL = { x: 465, y: 650, w: 64, h: 70 };
const ICON_W = 96;
const ICON_H = 104;
const WHITE = [238, 245, 255, 255];
const SOFT = [133, 169, 211, 220];
const AMBER = [255, 177, 64, 255];

function rasterIcon() {
    const out = Buffer.alloc(ICON_W * ICON_H * 4);
    function dot(cx, cy, color, radius) {
        const r = radius || 1.8;
        for (let y = Math.floor(cy-r-1); y <= Math.ceil(cy+r+1); y++) {
            for (let x = Math.floor(cx-r-1); x <= Math.ceil(cx+r+1); x++) {
                if (x < 0 || y < 0 || x >= ICON_W || y >= ICON_H) continue;
                const d = Math.sqrt((x-cx)*(x-cx)+(y-cy)*(y-cy));
                const a = Math.max(0, Math.min(1, r + 0.7 - d));
                if (!a) continue;
                const p = (y*ICON_W+x)*4, alpha = Math.round(color[3]*a);
                const old = out[p+3], oa = alpha + old*(1-alpha/255);
                if (oa <= 0) continue;
                out[p] = Math.round((color[0]*alpha + out[p]*old*(1-alpha/255))/oa);
                out[p+1] = Math.round((color[1]*alpha + out[p+1]*old*(1-alpha/255))/oa);
                out[p+2] = Math.round((color[2]*alpha + out[p+2]*old*(1-alpha/255))/oa);
                out[p+3] = Math.round(oa);
            }
        }
    }
    function line(x1,y1,x2,y2,color,width) {
        const n = Math.max(1, Math.ceil(Math.hypot(x2-x1,y2-y1)*2));
        for (let i=0;i<=n;i++) {
            const t=i/n;
            dot(x1+(x2-x1)*t,y1+(y2-y1)*t,color,width/2);
        }
    }
    function path(points,color,width) {
        for(let i=1;i<points.length;i++) line(points[i-1][0],points[i-1][1],points[i][0],points[i][1],color,width);
    }
    // Soft halo beneath the crisp, cool-white steering wheel.
    const rim=[];
    for(let i=0;i<=72;i++){
        const a=(-205 + 410*i/72)*Math.PI/180;
        rim.push([48+34*Math.cos(a),57+34*Math.sin(a)]);
    }
    path(rim,[80,139,205,85],8);
    path(rim,WHITE,4.2);
    // Inner lower rim and three sturdy spokes.
    line(15,57,81,57,WHITE,4.0);
    line(48,57,48,82,WHITE,4.6);
    line(48,68,25,88,WHITE,4.6);
    line(48,68,71,88,WHITE,4.6);
    line(25,88,71,88,SOFT,2.4);
    // Heating waves: three clean, warm strokes with rounded ends.
    [[28,22],[48,17],[68,22]].forEach(([x,y])=>{
        const pts=[];
        for(let i=0;i<=18;i++){
            const t=i/18;
            pts.push([x + 2.8*Math.sin(t*Math.PI*2), y-14*t]);
        }
        path(pts,[112,65,20,110],6.2);
        path(pts,AMBER,3.2);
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
