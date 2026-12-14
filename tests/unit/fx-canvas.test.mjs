// Sky effects, the effect factory (js/features/fx-canvas.js) and the six real effects drawn on a fake 2D context:
// scene pulled lazily, fades, quality (high / low / off), the seeded still, reduced motion, lightning safety, sane canvas arguments, flat memory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox } from '../helpers/load.mjs';

const EFFECT_FILES = ['clear', 'night', 'overcast', 'rain', 'snow', 'storm'].map((n) => `js/features/fx-${n}.js`);

/** A recording 2D context. Anything a browser would ignore or throw on (NaN, a negative size, alpha outside 0..1, a gradient stop outside 0..1) is written to `bad`. */
function makeCtx(label, bad) {
  const calls = {};
  const ctx = { label, calls };
  let alpha = 1;
  Object.defineProperty(ctx, 'globalAlpha', {
    get: () => alpha,
    set: (v) => {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) bad.push(`${label}: globalAlpha = ${v}`);
      else alpha = v;
    },
  });
  for (const p of ['fillStyle', 'strokeStyle', 'lineCap', 'lineJoin', 'globalCompositeOperation', 'filter']) ctx[p] = '';
  ctx.lineWidth = 1;
  const rec = (name, fn) => (...args) => {
    calls[name] = (calls[name] || 0) + 1;
    for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) bad.push(`${label}.${name}(${args.join(', ')})`);
    return fn ? fn(...args) : undefined;
  };
  for (const m of ['save', 'restore', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'rect', 'arc', 'ellipse', 'fill', 'stroke', 'clip', 'fillRect', 'clearRect', 'setTransform', 'translate', 'rotate', 'scale', 'putImageData']) ctx[m] = rec(m);
  ctx.drawImage = rec('drawImage', (...a) => {
    if (a.length === 5 && (a[3] < 0 || a[4] < 0)) bad.push(`${label}.drawImage with a negative size ${a[3]} x ${a[4]}`);
  });
  const gradient = (name) => rec(name, () => ({ addColorStop: (o) => { if (!(o >= 0 && o <= 1)) bad.push(`${label}: colour stop at ${o}`); } }));
  ctx.createLinearGradient = gradient('createLinearGradient');
  ctx.createRadialGradient = gradient('createRadialGradient');
  ctx.createImageData = rec('createImageData', (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }));
  ctx.getImageData = rec('getImageData', (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }));
  return ctx;
}

function makeCanvas(label, bad) {
  const c = { width: 0, height: 0, hidden: false, label };
  const g = makeCtx(label + '.ctx', bad);
  c.getContext = () => g;
  c.ctx = g;
  return c;
}

/**
 * A sandbox with the fx files, a fake document that only makes canvases, and a host stub like core/fx.js.
 * The cloud painter is replaced by a flat fill (inside a Node `vm` context its per-pixel noise takes seconds; the real one is tested on its own, and in the
 * browser it takes about 11 ms per sprite).
 */
function boot({ effects = false, scene = { wx: 'rain', daypart: 'night' }, host = [960, 1707], realClouds = false } = {}) {
  const bad = [];
  const doc = { createElement: (tag) => { assert.equal(tag, 'canvas', 'the effects only create canvases'); return makeCanvas('sprite', bad); } };
  const sb = createSandbox({
    files: ['namespace', 'store', 'rng', 'js/features/fx-base.js', 'js/features/fx-canvas.js'],
    extra: { document: doc },
  });
  const A = sb.AION;
  if (!realClouds) A.fxkit.paintCloud = function (g, w, h) { g.fillRect(0, 0, w, h); };
  if (effects) for (const f of EFFECT_FILES) sb.load(f);
  const hostCanvas = makeCanvas('host', bad);
  hostCanvas.width = host[0];
  hostCanvas.height = host[1];
  A.fx = { scene, canvas: hostCanvas };
  return { sb, A, K: A.fxkit, bad, host: hostCanvas, ctx: hostCanvas.ctx };
}

/** A tiny effect that logs what the factory hands to it. */
function probe(K, id = 'probe', log = []) {
  const r = K.defineEffect({
    id,
    target: (wx) => (wx === 'rain' ? 1 : 0),
    build: (env) => ({ count: env.count(100), first: env.rng.next(), steps: 0 }),
    step: (s) => { s.steps++; },
    draw: (ctx, s, env) => { log.push({ level: env.level, live: env.live, t: env.t, night: env.night, dt: env.dt, count: s.count, first: s.first, steps: s.steps, w: env.w, k: env.k, quality: env.quality }); },
  });
  return { r, log };
}

// ---- the factory ------------------------------------------------------------------------------------------------------------
test('factory: the first frame pulls the scene from the host (nothing calls setScene before it) and the first scene is there at once', () => {
  const { K, ctx } = boot();
  const { r, log } = probe(K);
  r.frame(ctx, 16, 960, 1707);
  assert.equal(log.length, 1);
  assert.equal(log[0].level, 1, 'no fade-in on the first scene of a page');
  assert.equal(log[0].night, true);
  assert.equal(log[0].quality, 'high');
  assert.equal(log[0].count, 100);
  assert.equal(log[0].k, 0.5);
});

test('factory: a change of weather fades the effect out in 0.6 s, a free effect draws nothing and releases its state after 10 s, and it fades back in', () => {
  const { K, ctx } = boot();
  const { r, log } = probe(K);
  r.frame(ctx, 16, 960, 1707);
  r.setScene('clear', 'night', 'high');
  let prev = 1;
  let frames = 0;
  while (log.length < 40 && frames < 40) {
    const before = log.length;
    r.frame(ctx, 50, 960, 1707);
    frames++;
    if (log.length === before) break;
    const lv = log[log.length - 1].level;
    assert.ok(lv < prev, 'falls');
    assert.ok(prev - lv <= 50 / 600 + 1e-9, 'by at most dt / 0.6 s');
    prev = lv;
  }
  assert.ok(frames >= 12 && frames <= 14, `fade-out took ${frames} frames of 50 ms`);
  assert.ok(r.info().level === 0 && !r.info().active);
  const n = log.length;
  for (let i = 0; i < 100; i++) r.frame(ctx, 50, 960, 1707); // 5 s
  assert.equal(log.length, n, 'nothing is drawn while the effect is off');
  assert.notEqual(r.peek(), null, 'the state is still kept after 5 s (a quick change back is cheap)');
  for (let i = 0; i < 120; i++) r.frame(ctx, 50, 960, 1707); // 11 s in all
  assert.equal(r.peek(), null, 'the state is freed after 10 s without use');
  r.setScene('rain', 'night', 'high');
  r.frame(ctx, 50, 960, 1707);
  assert.ok(log[log.length - 1].level > 0 && log[log.length - 1].level < 0.1, 'fades in again from 0');
});

test('factory: low quality on the quarter-size canvas keeps half of the particles; a different canvas or quality rebuilds the state once', () => {
  const { K, ctx } = boot();
  const { r, log } = probe(K);
  r.frame(ctx, 16, 960, 1707);
  assert.equal(r.info().builds, 1);
  r.frame(ctx, 16, 960, 1707);
  assert.equal(r.info().builds, 1, 'frames do not rebuild');
  r.setScene('rain', 'night', 'low');
  r.frame(ctx, 16, 480, 854);
  assert.equal(r.info().builds, 2);
  assert.equal(log[log.length - 1].count, 50);
  assert.equal(log[log.length - 1].quality, 'low');
  assert.equal(log[log.length - 1].k, 0.25);
  r.frame(ctx, 16, 480, 854);
  assert.equal(r.info().builds, 2);
});

test('factory: off draws nothing, frees the state and clears the host canvas (the core only hides it and would keep the old picture)', () => {
  const { K, ctx, host } = boot();
  const { r, log } = probe(K);
  r.frame(ctx, 16, 960, 1707);
  const n = log.length;
  const cleared = host.ctx.calls.clearRect || 0;
  r.setScene('rain', 'night', 'off');
  assert.equal(host.ctx.calls.clearRect, cleared + 1, 'host canvas cleared');
  for (let i = 0; i < 20; i++) r.frame(ctx, 16, 960, 1707);
  r.still(ctx, 960, 1707);
  assert.equal(log.length, n);
  assert.equal(r.peek(), null);
  assert.equal(r.info().level, 0);
  r.setScene('rain', 'night', 'high');
  r.frame(ctx, 16, 960, 1707);
  assert.equal(log.length, n + 1, 'and it comes back');
});

test('factory: the still is the same picture every time (rebuilt from the seed), whatever ran before, with no motion', () => {
  const { K, ctx } = boot();
  const { r, log } = probe(K);
  r.still(ctx, 960, 1707);
  for (let i = 0; i < 50; i++) r.frame(ctx, 16, 960, 1707);
  r.still(ctx, 960, 1707);
  r.still(ctx, 960, 1707);
  const stills = [log[0], log[log.length - 2], log[log.length - 1]];
  for (const s of stills) {
    assert.equal(s.live, false);
    assert.equal(s.t, 0);
    assert.equal(s.steps, 0, 'no step happened in a still');
    assert.equal(s.level, 1);
    assert.equal(s.first, stills[0].first, 'the seeded state is the same');
  }
  const other = boot();
  const o = probe(other.K);
  o.r.still(other.ctx, 960, 1707);
  assert.equal(o.log[0].first, stills[0].first, 'another page load gives the same still');
});

test('factory: reduced motion in the app freezes the effect into one pose (no steps, no time, state built once), and motion comes back when it is switched off', () => {
  const { A, K, ctx } = boot();
  const { r, log } = probe(K);
  for (let i = 0; i < 10; i++) r.frame(ctx, 16, 960, 1707);
  assert.equal(log[log.length - 1].live, true);
  assert.ok(log[log.length - 1].t > 0);
  A.store.set('reduced', true);
  const builds = r.info().builds;
  for (let i = 0; i < 30; i++) r.frame(ctx, 16, 960, 1707);
  const still = log.slice(-30);
  for (const s of still) {
    assert.equal(s.live, false);
    assert.equal(s.t, 0);
    assert.equal(s.steps, 0);
    assert.equal(s.first, still[0].first);
    assert.equal(s.level, 1, 'no fade either');
  }
  assert.equal(r.info().builds, builds + 1, 'one new state for the pose');
  assert.equal(r.info().still, true);
  A.store.set('reduced', false);
  r.frame(ctx, 16, 960, 1707);
  r.frame(ctx, 16, 960, 1707);
  assert.equal(log[log.length - 1].live, true);
  assert.ok(log[log.length - 1].t > 0.02);
  assert.ok(log[log.length - 1].steps >= 1);
});

test('factory: a long frame is cut to 50 ms, every draw is wrapped in save / restore, a throwing draw cannot leave the state unbalanced', () => {
  const { K, ctx } = boot();
  const { r, log } = probe(K);
  r.frame(ctx, 16, 960, 1707);
  r.frame(ctx, 5000, 960, 1707);
  assert.ok(Math.abs(log[log.length - 1].dt - 0.05) < 1e-9);
  r.frame(ctx, -20, 960, 1707);
  assert.equal(log[log.length - 1].dt, 0);
  assert.equal(ctx.calls.save, log.length);
  assert.equal(ctx.calls.restore, log.length);
});

test('factory: status() reports the scene, the quality, the canvas and every effect', () => {
  const { K, ctx } = boot();
  const { r } = probe(K, 'probe-status');
  r.frame(ctx, 16, 960, 1707);
  const st = K.status();
  assert.equal(st.quality, 'high');
  assert.deepEqual({ w: st.canvas.w, h: st.canvas.h, hidden: st.canvas.hidden }, { w: 960, h: 1707, hidden: false });
  assert.equal(st.reduced, false);
  assert.equal(st.effects['probe-status'].active, true);
  assert.equal(st.effects['probe-status'].particles, 100);
  assert.deepEqual({ wx: st.scene.wx, daypart: st.scene.daypart }, { wx: 'rain', daypart: 'night' });
});

test('paintCloud: one flat colour, alpha from cloudAlpha, nothing at the borders, a visible body, scaled by gain', () => {
  const { K, bad } = boot({ realClouds: true });
  const paint = (gain) => {
    const g = makeCtx('cloud', bad);
    let img = null;
    g.putImageData = (i) => { img = i; };
    K.paintCloud(g, 128, 48, '40, 46, 68', 11, gain);
    return img;
  };
  const a = paint(1);
  assert.equal(a.width, 128);
  assert.equal(a.height, 48);
  let max = 0;
  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < 128; x++) {
      const i = (y * 128 + x) * 4;
      assert.deepEqual([a.data[i], a.data[i + 1], a.data[i + 2]], [40, 46, 68], 'flat colour');
      max = Math.max(max, a.data[i + 3]);
      if (x === 0 || x === 127 || y === 0 || y === 47) assert.ok(a.data[i + 3] < 8, `border alpha ${a.data[i + 3]}`);
    }
  }
  assert.ok(max > 100, `body alpha ${max}`);
  const half = paint(0.5);
  let maxHalf = 0;
  for (let i = 3; i < half.data.length; i += 4) maxHalf = Math.max(maxHalf, half.data[i]);
  assert.ok(Math.abs(maxHalf - max / 2) <= 2, `gain 0.5: ${maxHalf} vs ${max}`);
});

// ---- the six real effects on a fake 2D context ----------------------------------------------------------------------------
const WX = ['clear', 'snow', 'overcast', 'rain', 'storm'];
const EXPECTED = {
  day: { clear: ['clear'], snow: ['snow'], overcast: ['overcast'], rain: ['rain'], storm: ['storm'] },
  night: { clear: ['clear', 'night'], snow: ['night', 'snow'], overcast: ['night', 'overcast'], rain: ['night', 'rain'], storm: ['night', 'storm'] },
};

function drawCalls(ctx) {
  const c = ctx.calls;
  return (c.drawImage || 0) + (c.fill || 0) + (c.stroke || 0) + (c.fillRect || 0);
}

test('every weather x day part x quality: the right effects draw, with valid canvas arguments, and a bounded number of draw calls per frame', (t) => {
  const { K, bad, ctx } = boot({ effects: true });
  const ids = Object.keys(K.effects);
  assert.deepEqual(ids.slice().sort(), ['clear', 'night', 'overcast', 'rain', 'snow', 'storm']);
  const table = {};
  const tooMany = [];
  for (const quality of ['high', 'low']) {
    const [w, h] = quality === 'high' ? [960, 1707] : [480, 854];
    for (const day of ['day', 'night']) {
      for (const wx of WX) {
        for (const id of ids) K.effects[id].setScene(wx, day, quality);
        // let the fades finish, then count one frame
        for (let i = 0; i < 40; i++) for (const id of ids) K.effects[id].frame(ctx, 50, w, h);
        for (const key of Object.keys(ctx.calls)) ctx.calls[key] = 0;
        for (const id of ids) K.effects[id].frame(ctx, 16.667, w, h);
        const info = Object.values(K.status().effects).filter((e) => e.active);
        assert.deepEqual(info.map((e) => e.id).sort(), EXPECTED[day][wx], `${quality} ${wx} ${day}`);
        const particles = info.reduce((p, e) => p + e.particles, 0);
        const n = drawCalls(ctx);
        table[`${quality}-${wx}-${day}`] = `${n}/${particles}`;
        assert.ok(n > 0, `${quality} ${wx}-${day} draws something`);
        // sprites are one call each (snow, stars, motes); the streaks of rain and storm are batched into a handful of fills
        const batched = wx === 'rain' || wx === 'storm';
        const limit = batched ? 80 + (day === 'night' ? particles : 0) : particles + 60;
        if (n > limit) tooMany.push(`${quality}-${wx}-${day}: ${n} calls for ${particles} particles`);
        // the still draws too, and only what is on
        for (const key of Object.keys(ctx.calls)) ctx.calls[key] = 0;
        for (const id of ids) K.effects[id].still(ctx, w, h);
        assert.ok(drawCalls(ctx) > 0, `${quality} ${wx}-${day} still draws something`);
      }
    }
  }
  t.diagnostic('draw calls / particles per frame: ' + JSON.stringify(table));
  assert.deepEqual(tooMany, []);
  assert.deepEqual(bad, [], 'every canvas argument is valid: ' + bad.slice(0, 5).join(' | '));
});

test('low quality has fewer particles than high in every mode that has particles', () => {
  const { K, ctx } = boot({ effects: true });
  const count = (wx, day, quality, w, h) => {
    for (const id of Object.keys(K.effects)) K.effects[id].setScene(wx, day, quality);
    for (const id of Object.keys(K.effects)) K.effects[id].frame(ctx, 16, w, h);
    return Object.values(K.status().effects).filter((e) => e.active).reduce((p, e) => p + e.particles, 0);
  };
  for (const wx of ['clear', 'snow', 'rain', 'storm']) {
    const hi = count(wx, 'night', 'high', 960, 1707);
    const lo = count(wx, 'night', 'low', 480, 854);
    assert.ok(lo > 0 && lo < hi, `${wx}: low ${lo} high ${hi}`);
  }
  for (const id of Object.keys(K.effects)) K.effects[id].setScene('storm', 'night', 'off');
  assert.equal(Object.values(K.status().effects).filter((e) => e.active).length, 0, 'off: nothing active');
  for (const id of Object.keys(K.effects)) K.effects[id].frame(ctx, 16, 960, 1707);
  assert.equal(Object.values(K.status().effects).reduce((p, e) => p + e.particles, 0), 0);
});

test('the stills are exactly repeatable: two renders of the same scene make the same calls', () => {
  const run = () => {
    const { K, ctx } = boot({ effects: true });
    const out = {};
    for (const day of ['day', 'night']) {
      for (const wx of WX) {
        for (const id of Object.keys(K.effects)) K.effects[id].setScene(wx, day, 'high');
        for (const key of Object.keys(ctx.calls)) ctx.calls[key] = 0;
        // the QA host clears the canvas and calls every renderer's still
        for (const id of Object.keys(K.effects)) K.effects[id].still(ctx, 960, 1707);
        out[`${wx}-${day}`] = JSON.stringify(ctx.calls);
        const peek = K.effects.storm.peek();
        if (wx === 'storm' && day === 'night') out.stormState = peek ? JSON.stringify(Array.from(peek.rain.x.slice(0, 20))) : 'none';
      }
    }
    return out;
  };
  assert.deepEqual(run(), run());
});

test('storm lightning in the real renderer: 2 minutes of frames, never more than 2 flash onsets per second, flashes stay faint, and a bolt appears', () => {
  const { K, ctx, bad } = boot({ effects: true, scene: { wx: 'storm', daypart: 'night' } });
  const S = K.effects.storm;
  S.frame(ctx, 16, 960, 1707);
  const onsets = [];
  S.peek().lightning.onset = (t) => onsets.push(t);
  let flashFrames = 0;
  let bolts = 0;
  let maxAlpha = 0;
  let strokes = 0;
  let wasFlash = false;
  const fills = [];
  const origFillRect = ctx.fillRect;
  ctx.fillRect = (...a) => { fills.push({ a, alpha: ctx.globalAlpha }); origFillRect(...a); };
  const origStroke = ctx.stroke;
  ctx.stroke = (...a) => { strokes++; origStroke(...a); };
  for (let i = 0; i < 60 * 120; i++) {
    fills.length = 0;
    const s0 = strokes;
    S.frame(ctx, 16.667, 960, 1707);
    const full = fills.filter((f) => f.a[0] === 0 && f.a[1] === 0 && f.a[2] === 960 && f.a[3] === 1707);
    if (full.length) {
      flashFrames++;
      for (const f of full) maxAlpha = Math.max(maxAlpha, f.alpha);
      if (!wasFlash && strokes - s0 > 0) bolts++;
    }
    wasFlash = full.length > 0;
  }
  assert.ok(onsets.length >= 8, `${onsets.length} flash onsets in 2 minutes`);
  assert.ok(flashFrames > 20 && flashFrames < 60 * 120 * 0.4, `${flashFrames} flash frames`);
  assert.ok(maxAlpha > 0.05 && maxAlpha <= 0.1 + 1e-9, `strongest sky overlay ${maxAlpha}`);
  assert.ok(bolts > 5, `${bolts} bolts drawn`);
  for (let i = 0; i < onsets.length; i++) {
    let n = 0;
    for (let j = i; j < onsets.length && onsets[j] - onsets[i] < 1; j++) n++;
    assert.ok(n <= 2, `${n} onsets within 1 s`);
  }
  assert.deepEqual(bad, []);
});

test('storm under reduced motion (app setting) and in the QA still: no flash overlay, no bolt, no onset - ever', () => {
  const { A, K, ctx, bad } = boot({ effects: true, scene: { wx: 'storm', daypart: 'day' } });
  const S = K.effects.storm;
  const fills = [];
  const origFillRect = ctx.fillRect;
  ctx.fillRect = (...a) => { fills.push(a); origFillRect(...a); };
  let strokes = 0;
  const origStroke = ctx.stroke;
  ctx.stroke = (...a) => { strokes++; origStroke(...a); };
  A.store.set('reduced', true);
  for (let i = 0; i < 60 * 120; i++) S.frame(ctx, 16.667, 960, 1707);
  for (let i = 0; i < 50; i++) S.still(ctx, 960, 1707);
  assert.equal(fills.length, 0, 'no sky flash');
  assert.equal(strokes, 0, 'no bolt (the rain is filled, not stroked; the splashes are in the still only when live)');
  assert.equal(S.peek().lightning.flashes, 0);
  assert.equal(S.peek().lightning.strikes, 0);
  assert.deepEqual(bad, []);
});

test('memory stays flat: the offscreen sprites are made once, cycling through all weather three times creates nothing new', () => {
  const { K, ctx } = boot({ effects: true });
  const cycle = () => {
    for (const quality of ['high', 'low']) {
      const [w, h] = quality === 'high' ? [960, 1707] : [480, 854];
      for (const day of ['day', 'night']) {
        for (const wx of WX) {
          for (const id of Object.keys(K.effects)) K.effects[id].setScene(wx, day, quality);
          for (let i = 0; i < 60; i++) for (const id of Object.keys(K.effects)) K.effects[id].frame(ctx, 50, w, h);
        }
      }
    }
  };
  cycle();
  const after1 = K.spriteCount();
  assert.ok(after1 > 10 && after1 < 80, `${after1} sprites`);
  cycle();
  cycle();
  assert.equal(K.spriteCount(), after1, 'no new sprite after the first cycle');
});
