'use strict';

/*
 * BMW G05 / iDrive 7:
 * - Read the actual wheel-heating state from the car's SOME/IP signal.
 * - Draw one small, transparent icon on cluster-render's full-panel target.
 * This app only reads vehicle state and changes its own display layer.
 */
const mgu = require('./kit/mgu');
const { ClusterRender } = require('./cluster_render_client');

const PANEL = { x: 476, y: 662, w: 42, h: 46 };
const ICON_W = 48;
const ICON_H = 52;
const WHITE = [242, 246, 252, 255];
const AMBER = [255, 184, 77, 255];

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
        target: 'panel',
        klass: 'overlay',
        x: PANEL.x, y: PANEL.y, w: PANEL.w, h: PANEL.h,
        iw: ICON_W, ih: ICON_H,
        visible: false,
    });

    renderer.on('ready', () => {
        ready = true;
        renderer.pixels(layer, null, rasterIcon());
        refresh();
    });
    renderer.on('target', (name, state, holder, reason) => {
        if (name === 'panel' && state !== 'shown') {
            log.info('cluster panel ' + state + (reason ? ': ' + reason : ''));
        }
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
    // MGU App Kit starts this hook automatically when app.json has autostart: true.
    background(ctx) {
        return startIndicator(ctx);
    },
    async start(ctx) {
        ctx.ui.onClick('BTN_TEST', () => indicatorControl.test());
        ctx.log.info('Wheel Heat cluster indicator ready');
    },
});
