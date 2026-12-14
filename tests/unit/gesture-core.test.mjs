// The gesture recogniser (js/features/gesture-core.js): pure logic, driven with timestamped samples. No DOM, no real time.
// Also checks the precedence of the "hold" gestures (dwell, pinch, long press, palm) and the determinism of the event stream.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';
import { makeHand } from './gesture-hand-fixture.mjs';

const sb = createSandbox({ files: ['namespace', 'js/features/gesture-core.js'] });
const core = sb.AION.gesture.core;
const D = plain(core.DEFAULTS);

function recorder(opts) {
  const r = core.createRecognizer(opts);
  const log = [];
  r.on('*', (e) => log.push(plain(e)));
  return {
    r,
    log,
    of: (...names) => log.filter((e) => names.includes(e.type)),
    clear: () => { log.length = 0; },
  };
}

/** Pointer samples at one place every `step` ms, from..to inclusive. */
function hold(r, { x, y, from, to, step = 16, down = false, swipe = false, source = 'mouse' }) {
  for (let t = from; t <= to; t += step) r.feedPointer({ t, x, y, down, swipe, source });
}

/** A straight pointer stroke from (x0,y0) to (x1,y1) lasting `ms`, `steps` samples; returns the time of the last sample. */
function stroke(r, { x0, y0, x1, y1, from, ms, steps = 14, swipe = true, down = false, source = 'mouse' }) {
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    r.feedPointer({ t: from + Math.round(ms * k), x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, swipe, down, source });
  }
  return from + ms;
}

/** Hand frames: a function (i) -> hand options for `n` frames of `dt` ms starting at `from`. */
function frames(r, { from, n, dt = 33, hand }) {
  for (let i = 0; i < n; i++) r.feedHand({ t: from + i * dt, landmarks: makeHand(hand(i)) });
  return from + (n - 1) * dt;
}

// ---------------------------------------------------------------------------------------------------------------------------------------

test('the module loads without a DOM and offers the documented API and thresholds', () => {
  assert.equal(typeof core.createRecognizer, 'function');
  assert.equal(typeof core.createOneEuro, 'function');
  assert.equal(typeof core.analyzeHand, 'function');
  assert.equal(typeof core.mapToStage, 'function');
  assert.deepEqual(plain(core.EVENTS), ['found', 'lost', 'move', 'dwell-progress', 'dwell-activate', 'pinch-start', 'pinch-end', 'swipe-left', 'swipe-right', 'swipe-up', 'swipe-down', 'palm']);
  assert.equal(D.dwellMs, 1200, 'the spec says: hold 1.2 s');
  assert.ok(D.pinchOn < D.pinchOff && D.pinchOff < D.pinchApproach, 'hysteresis: on < off < approach');
  assert.deepEqual(plain(core.createRecognizer().options.bounds), { w: 1920, h: 3414 });
  assert.deepEqual(sb.errors, [], 'no reported errors while loading');
});

test('options override the defaults deeply, the defaults stay untouched', () => {
  const r = core.createRecognizer({ dwellMs: 500, dwellRadius: { hand: 10 } });
  assert.equal(r.options.dwellMs, 500);
  assert.equal(r.options.dwellRadius.hand, 10);
  assert.equal(r.options.dwellRadius.pointer, D.dwellRadius.pointer, 'the other key of a nested object survives');
  assert.equal(plain(core.DEFAULTS).dwellMs, 1200);
});

// ---- One Euro filter -----------------------------------------------------------------------------------------------------------------

test('One Euro: a constant stays constant, a duplicate or backwards timestamp changes nothing and never gives NaN', () => {
  const f = core.createOneEuro({ minCutoff: 1, beta: 0.01 });
  assert.equal(f.filter(100, 0), 100);
  for (let t = 16; t < 400; t += 16) assert.equal(f.filter(100, t), 100);
  const last = f.filter(100, 400);
  assert.equal(f.filter(500, 400), last, 'same timestamp: unchanged');
  assert.equal(f.filter(500, 300), last, 'older timestamp: unchanged');
  assert.ok(Number.isFinite(f.filter(NaN, 500)), 'NaN input is ignored');
  f.reset();
  assert.equal(f.filter(7, 0), 7, 'reset forgets the history');
});

test('One Euro: jitter around a still point is damped, a fast move is followed with little lag', () => {
  const f = core.createOneEuro(D.oneEuro);
  const raw = [];
  const out = [];
  for (let i = 0; i < 90; i++) {
    const noise = Math.sin(i * 12.9898) * 20; // +-20 px of deterministic wobble
    raw.push(1000 + noise);
    out.push(f.filter(1000 + noise, i * 33));
  }
  const spread = (a) => Math.max(...a.slice(30)) - Math.min(...a.slice(30));
  assert.ok(spread(out) < spread(raw) * 0.6, `jitter ${spread(raw).toFixed(1)} -> ${spread(out).toFixed(1)}`);
  // a fast swipe: 1500 px in 300 ms
  const g = core.createOneEuro(D.oneEuro);
  g.filter(0, 0);
  let v = 0;
  for (let i = 1; i <= 9; i++) v = g.filter((1500 * i) / 9, i * 33);
  assert.ok(v > 1500 * 0.55, `after 300 ms the filtered value has covered ${((v / 1500) * 100).toFixed(0)} % of a fast move`);
});

// ---- landmarks -----------------------------------------------------------------------------------------------------------------------

test('analyzeHand classifies the synthetic poses and rejects malformed or tiny hands', () => {
  const a = (opts) => plain(core.analyzeHand(makeHand(opts), 16 / 9));
  const open = a({ pose: 'open' });
  assert.equal(open.ok, true);
  assert.equal(open.pose, 'open');
  assert.equal(open.extended, 4);
  assert.equal(open.thumb, true);
  assert.ok(open.pinch > 0.9, `thumb far from the index: ${open.pinch}`);
  assert.equal(a({ pose: 'point' }).pose, 'point');
  assert.equal(a({ pose: 'point' }).extended, 1);
  assert.equal(a({ pose: 'fist' }).pose, 'fist');
  assert.equal(a({ pose: 'open4' }).thumb, false, 'four fingers out with the thumb tucked is not a full palm');
  assert.ok(Math.abs(a({ pose: 'point', pinch: 0.1 }).pinch - 0.1) < 0.01, 'the fixture sets the pinch ratio');
  assert.equal(plain(core.analyzeHand([], 16 / 9)).ok, false);
  assert.equal(plain(core.analyzeHand(null, 16 / 9)).ok, false);
  const broken = makeHand({});
  broken[8].x = NaN;
  assert.equal(plain(core.analyzeHand(broken, 16 / 9)).ok, false, 'a NaN landmark');
  assert.equal(plain(core.analyzeHand(makeHand({ size: 0.02 }), 16 / 9)).ok, false, 'a hand smaller than minHandSize');
});

test('mapToStage mirrors x, maps the active region to the whole stage and sticks to the edges outside it', () => {
  const m = (x, y, cfg) => plain(core.mapToStage(x, y, cfg));
  const mid = m(0.5, 0.45);
  assert.ok(Math.abs(mid.x - 960) < 1e-6 && Math.abs(mid.y - 1707) < 1e-6, 'the middle of the region is the middle of the stage');
  assert.equal(m(0.12, 0.45).x, 1920, 'mirrored: the left edge of the region is the right edge of the stage');
  assert.equal(m(0.88, 0.45).x, 0);
  assert.equal(m(0.0, 0.0).x, 1920);
  assert.equal(m(0.0, 0.0).y, 0);
  assert.equal(m(1, 1).x, 0);
  assert.equal(m(1, 1).y, 3414);
  assert.equal(m(0.12, 0.45, { mirror: false, region: D.region, bounds: D.bounds }).x, 0, 'mirror can be switched off');
});

// ---- dwell -----------------------------------------------------------------------------------------------------------------------------

test('dwell: the ring fills after the delay, activates once at 1.2 s, then the same target is locked', () => {
  const { r, of } = recorder();
  r.setTarget('tab.weather');
  hold(r, { x: 500, y: 800, from: 0, to: 1184 });
  assert.equal(of('dwell-activate').length, 0, 'not before 1.2 s');
  const progress = of('dwell-progress').map((e) => e.p);
  assert.ok(progress.length > 10, `${progress.length} progress events`);
  assert.ok(progress.every((p, i) => i === 0 || p >= progress[i - 1]), 'progress never goes down while holding');
  assert.ok(progress.every((p) => p > 0 && p < 1), 'strictly inside 0..1 before the end');
  assert.ok(progress[0] < 0.1, 'the ring starts empty');
  hold(r, { x: 500, y: 800, from: 1200, to: 1216 });
  const act = of('dwell-activate');
  assert.equal(act.length, 1);
  assert.deepEqual([act[0].key, act[0].x, act[0].y, act[0].t], ['tab.weather', 500, 800, 1200]);
  const tail = of('dwell-progress').slice(-2).map((e) => e.p);
  assert.deepEqual(tail, [1, 0], 'full, then reset');
  hold(r, { x: 500, y: 800, from: 1232, to: 5000 });
  assert.equal(of('dwell-activate').length, 1, 'no second activation while the cursor stays on the same target (a "more" pill must not toggle every 1.2 s)');
  r.setTarget(null);
  r.setTarget('tab.weather');
  hold(r, { x: 500, y: 800, from: 5016, to: 6300 });
  assert.equal(of('dwell-activate').length, 2, 'after leaving and coming back it can be activated again');
});

test('dwell: no target, no dwell; another target starts again; leaving resets the ring', () => {
  const { r, of, clear } = recorder();
  hold(r, { x: 500, y: 800, from: 0, to: 2000 });
  assert.equal(of('dwell-progress', 'dwell-activate').length, 0, 'nothing under the cursor');
  r.setTarget('a');
  hold(r, { x: 500, y: 800, from: 2016, to: 2800 });
  const before = of('dwell-progress').slice(-1)[0].p;
  assert.ok(before > 0.3, `ring at ${before}`);
  r.setTarget('b');
  assert.equal(plain(r.state()).dwell.p, 0, 'a new target starts from zero');
  assert.equal(of('dwell-progress').slice(-1)[0].p, 0, 'the reset is announced');
  clear();
  hold(r, { x: 500, y: 800, from: 2816, to: 3500 });
  assert.equal(of('dwell-activate').length, 0, 'b has only been held for 0.7 s');
  r.setTarget(null);
  assert.equal(of('dwell-progress').slice(-1)[0].p, 0);
});

test('dwell: a wobble inside the radius is allowed, moving beyond it starts the time again', () => {
  const { r, of } = recorder();
  r.setTarget('t');
  for (let t = 0, i = 0; t <= 1300; t += 16, i++) r.feedPointer({ t, x: 500 + (i % 2) * 10, y: 800, source: 'mouse' });
  assert.equal(of('dwell-activate').length, 1, '10 px of wobble is fine');
  r.reset();
  const b = recorder();
  b.r.setTarget('t');
  hold(b.r, { x: 500, y: 800, from: 0, to: 1000 });
  hold(b.r, { x: 560, y: 800, from: 1016, to: 2000 }); // 60 px away: more than the 24 px of a pointer
  assert.equal(b.of('dwell-activate').length, 0, 'moved: the clock started again at 1016, so 984 ms by 2000');
  hold(b.r, { x: 560, y: 800, from: 2016, to: 2300 });
  assert.equal(b.of('dwell-activate').length, 1);
  assert.ok(b.of('dwell-activate')[0].t >= 1016 + 1200, 'counted from the move');
});

test('dwell: cancelDwell() empties the ring and locks the target until the cursor leaves it (window opened, tab changed)', () => {
  const { r, of } = recorder();
  r.setTarget('t');
  hold(r, { x: 100, y: 100, from: 0, to: 800 });
  r.cancelDwell();
  assert.equal(of('dwell-progress').slice(-1)[0].p, 0);
  hold(r, { x: 100, y: 100, from: 816, to: 4000 });
  assert.equal(of('dwell-activate').length, 0, 'locked');
  r.setTarget('other');
  hold(r, { x: 100, y: 100, from: 4016, to: 5300 });
  assert.equal(of('dwell-activate').length, 1);
});

test('dwell works from a still pointer through tick() alone (a still mouse sends no events)', () => {
  const { r, of } = recorder();
  r.setTarget('t');
  r.feedPointer({ t: 0, x: 300, y: 300 });
  for (let t = 16; t <= 1300; t += 16) r.tick(t);
  assert.equal(of('dwell-activate').length, 1);
});

// ---- pointer: pinch emulation, long press, lost ---------------------------------------------------------------------------------------

test('pointer pinch: down starts it at once, up ends it; a mouse click and a key are told apart by source', () => {
  const { r, of } = recorder();
  r.feedPointer({ t: 0, x: 700, y: 900, source: 'mouse' });
  r.feedPointer({ t: 16, x: 700, y: 900, down: true, source: 'mouse' });
  r.feedPointer({ t: 116, x: 700, y: 900, down: false, source: 'mouse' });
  const [s, e] = [of('pinch-start')[0], of('pinch-end')[0]];
  assert.deepEqual([s.source, s.x, s.y, s.t], ['mouse', 700, 900, 16]);
  assert.deepEqual([e.source, e.duration, e.suppressClick], ['mouse', 100, false]);
  r.feedPointer({ t: 200, x: 700, y: 900, down: true, source: 'key' });
  r.feedPointer({ t: 260, x: 700, y: 900, down: false, source: 'key' });
  assert.equal(of('pinch-start')[1].source, 'key');
});

test('long press (button held without moving) is a palm, not a click: the release says suppressClick', () => {
  const { r, of } = recorder();
  hold(r, { x: 400, y: 400, from: 0, to: 100, down: false });
  hold(r, { x: 400, y: 400, from: 116, to: 700, down: true });
  assert.equal(of('palm').length, 0, 'not yet: 800 ms are needed');
  hold(r, { x: 400, y: 400, from: 716, to: 1000, down: true });
  assert.equal(of('palm').length, 1);
  assert.equal(of('palm')[0].source, 'longpress');
  hold(r, { x: 400, y: 400, from: 1016, to: 2000, down: true });
  assert.equal(of('palm').length, 1, 'once per press');
  r.feedPointer({ t: 2016, x: 400, y: 400, down: false });
  assert.equal(of('pinch-end')[0].suppressClick, true);
  assert.equal(of('pinch-end')[0].duration >= 1800, true);
});

test('a held key (Space) or a simulated press has clicked already: holding it is NOT a long press, a finger and a pen are', () => {
  for (const source of ['key', 'sim']) {
    const { r, of } = recorder();
    hold(r, { x: 400, y: 400, from: 0, to: 100, down: false, source });
    hold(r, { x: 400, y: 400, from: 116, to: 3000, down: true, source });
    assert.equal(of('palm').length, 0, `${source}: no palm however long it is held`);
    assert.equal(of('pinch-start').length, 1);
  }
  for (const source of ['touch', 'pen', 'mouse']) {
    const { r, of } = recorder();
    hold(r, { x: 400, y: 400, from: 116, to: 1000, down: true, source });
    assert.equal(of('palm').length, 1, `${source}: a long press is the palm`);
  }
});

test('a press that moves is not a long press', () => {
  const { r, of } = recorder();
  r.feedPointer({ t: 0, x: 400, y: 400, down: true });
  r.feedPointer({ t: 300, x: 480, y: 400, down: true }); // 80 px away: beyond the 36 px radius
  hold(r, { x: 480, y: 400, from: 316, to: 2000, down: true });
  assert.equal(of('palm').length, 0);
});

test('leaving the stage, or a point outside it, is "lost" at once; coming back is "found"', () => {
  const { r, of } = recorder();
  hold(r, { x: 100, y: 100, from: 0, to: 32 });
  assert.equal(of('found').length, 1);
  r.feedPointer({ t: 48, x: 2000, y: 100 });
  assert.equal(of('lost').length, 1, 'x beyond 1920');
  r.feedPointer({ t: 64, x: 100, y: 100 });
  assert.equal(of('found').length, 2);
  r.feedLost(80);
  assert.equal(of('lost').length, 2);
  r.feedLost(96);
  assert.equal(of('lost').length, 2, 'losing twice is one event');
  r.feedPointer({ t: 112, x: NaN, y: 5 });
  assert.equal(plain(r.state()).present, false);
});

test('losing the pointer during a press ends the pinch without a click and empties the ring', () => {
  const { r, of } = recorder();
  r.setTarget('t');
  hold(r, { x: 100, y: 100, from: 0, to: 600 });
  r.feedPointer({ t: 616, x: 100, y: 100, down: true });
  r.feedLost(700);
  assert.equal(of('pinch-end')[0].suppressClick, true);
  assert.equal(of('pinch-end')[0].reason, 'lost');
  assert.equal(of('dwell-progress').slice(-1)[0].p, 0);
});

// ---- precedence ------------------------------------------------------------------------------------------------------------------------

test('precedence: a pressed button stops the dwell, and after the click the target stays locked', () => {
  const { r, of } = recorder();
  r.setTarget('t');
  hold(r, { x: 500, y: 500, from: 0, to: 800 });
  hold(r, { x: 500, y: 500, from: 816, to: 2400, down: true });
  assert.equal(of('dwell-activate').length, 0, 'while pressed no dwell');
  assert.equal(of('dwell-progress').slice(-1)[0].p, 0);
  r.feedPointer({ t: 2416, x: 500, y: 500, down: false });
  hold(r, { x: 500, y: 500, from: 2432, to: 6000 });
  assert.equal(of('dwell-activate').length, 0, 'the clicked control does not also get a dwell activation');
});

test('precedence: a swipe cancels the dwell and locks the target', () => {
  const { r, of } = recorder();
  r.setTarget('t');
  hold(r, { x: 1700, y: 800, from: 0, to: 600, swipe: true });
  stroke(r, { x0: 1700, y0: 800, x1: 800, y1: 800, from: 616, ms: 220 });
  assert.equal(of('swipe-left').length, 1);
  assert.equal(of('dwell-progress').filter((e) => e.t >= 616).slice(-1)[0].p, 0);
  hold(r, { x: 800, y: 800, from: 900, to: 3000, swipe: false });
  assert.equal(of('dwell-activate').length, 0);
});

// ---- swipes ----------------------------------------------------------------------------------------------------------------------------

test('swipes in four directions from a fast straight stroke', () => {
  const cases = [
    ['left', { x0: 1500, y0: 1500, x1: 700, y1: 1500 }],
    ['right', { x0: 400, y0: 1500, x1: 1200, y1: 1500 }],
    ['up', { x0: 900, y0: 2600, x1: 900, y1: 1700 }],
    ['down', { x0: 900, y0: 900, x1: 900, y1: 1800 }],
  ];
  for (const [dir, path] of cases) {
    const { r, of } = recorder();
    hold(r, { x: path.x0, y: path.y0, from: 0, to: 100, swipe: true });
    stroke(r, { ...path, from: 116, ms: 200 });
    const hits = of(`swipe-${dir}`);
    assert.equal(hits.length, 1, `swipe-${dir}`);
    assert.ok(hits[0].speed >= D.swipeMinSpeed && hits[0].distance >= D.swipeMinDist);
    assert.equal(of('swipe-left', 'swipe-right', 'swipe-up', 'swipe-down').length, 1, 'only that direction');
  }
});

test('swipes ignore slow strokes, short ones, diagonals, and strokes that are not armed', () => {
  const none = (label, fn) => {
    const { r, of } = recorder();
    fn(r);
    assert.equal(of('swipe-left', 'swipe-right', 'swipe-up', 'swipe-down').length, 0, label);
  };
  none('slow', (r) => stroke(r, { x0: 1500, y0: 1500, x1: 700, y1: 1500, from: 0, ms: 2000, steps: 100 }));
  none('short', (r) => stroke(r, { x0: 1000, y0: 1500, x1: 700, y1: 1500, from: 0, ms: 100 }));
  none('diagonal', (r) => stroke(r, { x0: 1500, y0: 1000, x1: 800, y1: 1700, from: 0, ms: 200 }));
  none('not armed (a plain mouse move)', (r) => stroke(r, { x0: 1500, y0: 1500, x1: 700, y1: 1500, from: 0, ms: 200, swipe: false }));
});

test('swipes: a cooldown, and the return stroke does not fire the opposite swipe', () => {
  const { r, of } = recorder();
  stroke(r, { x0: 1500, y0: 1500, x1: 700, y1: 1500, from: 0, ms: 200 });
  assert.equal(of('swipe-left').length, 1);
  stroke(r, { x0: 700, y0: 1500, x1: 1500, y1: 1500, from: 300, ms: 200 });
  assert.equal(of('swipe-right').length, 0, 'the way back, 100 ms later: blocked');
  stroke(r, { x0: 1500, y0: 1500, x1: 700, y1: 1500, from: 520, ms: 150 });
  assert.equal(of('swipe-left').length, 1, 'same direction inside the cooldown (650 ms): blocked');
  stroke(r, { x0: 1500, y0: 1500, x1: 700, y1: 1500, from: 900, ms: 150 });
  assert.equal(of('swipe-left').length, 2, 'same direction after the cooldown');
  stroke(r, { x0: 700, y0: 1500, x1: 1500, y1: 1500, from: 1300, ms: 200 });
  assert.equal(of('swipe-right').length, 0, 'opposite inside 900 ms of the last swipe');
  stroke(r, { x0: 700, y0: 1500, x1: 1500, y1: 1500, from: 2100, ms: 200 });
  assert.equal(of('swipe-right').length, 1, 'opposite after the block');
});

test('swipe with a drag: the button is down (pinch emulation) and the flick still counts', () => {
  const { r, of } = recorder();
  r.feedPointer({ t: 0, x: 1500, y: 1500, down: true, swipe: true });
  stroke(r, { x0: 1500, y0: 1500, x1: 700, y1: 1500, from: 16, ms: 200, down: true });
  r.feedPointer({ t: 300, x: 700, y: 1500, down: false, swipe: true });
  assert.equal(of('swipe-left').length, 1);
  assert.equal(of('pinch-start').length, 1);
  assert.equal(of('pinch-end').length, 1);
});

// ---- hands -----------------------------------------------------------------------------------------------------------------------------

test('a hand moves the cursor through the mirror and the region; no hand means no cursor after the grace time', () => {
  const { r, of } = recorder();
  frames(r, { from: 0, n: 30, hand: () => ({ tip: [0.5, 0.45], pose: 'point' }) });
  const s = plain(r.state());
  assert.equal(s.present, true);
  assert.equal(s.kind, 'hand');
  assert.ok(Math.abs(s.x - 960) < 8 && Math.abs(s.y - 1707) < 8, `cursor at ${s.x.toFixed(1)}, ${s.y.toFixed(1)}`);
  assert.equal(of('found').length, 1);
  assert.equal(s.pose, 'point');
  // the hand moves right in the picture -> the cursor moves left (a mirror)
  frames(r, { from: 1100, n: 30, hand: () => ({ tip: [0.7, 0.45], pose: 'point' }) });
  assert.ok(plain(r.state()).x < 600, 'moved to the left of the stage');
  // no detection for 200 ms: still there; 350 ms: gone
  r.feedHand({ t: 2200, landmarks: null });
  r.tick(2400);
  assert.equal(of('lost').length, 0);
  r.tick(2520);
  assert.equal(of('lost').length, 1);
  assert.equal(plain(r.state()).present, false);
});

test('the fingertip is smoothed (a pointer is not)', () => {
  const hand = recorder();
  const ptr = recorder();
  for (let i = 0; i < 60; i++) {
    const wobble = Math.sin(i * 7.3) * 0.004; // 0.4 % of the picture
    hand.r.feedHand({ t: i * 33, landmarks: makeHand({ tip: [0.5 + wobble, 0.45], pose: 'point' }) });
    ptr.r.feedPointer({ t: i * 33, x: 960 + wobble * 2526, y: 1707 });
  }
  const xs = (log) => log.of('move').slice(20).map((e) => e.x);
  const spread = (a) => Math.max(...a) - Math.min(...a);
  assert.ok(spread(xs(hand)) < spread(xs(ptr)) * 0.7, `hand ${spread(xs(hand)).toFixed(1)} px vs raw ${spread(xs(ptr)).toFixed(1)} px`);
});

test('hand pinch: hysteresis, a minimum duration, a cooldown, and the click lands where the finger pointed before the fingers closed', () => {
  const { r, of } = recorder();
  // 8 frames pointing at (0.5, 0.45), then the fingers close while the fingertip drifts to the right and down
  frames(r, { from: 0, n: 8, hand: () => ({ tip: [0.5, 0.45], pose: 'point' }) });
  const open = plain(r.state());
  const ratios = [1.0, 0.8, 0.6, 0.45, 0.3, 0.2, 0.12, 0.1, 0.1];
  frames(r, { from: 8 * 33, n: ratios.length, hand: (i) => ({ tip: [0.5 + 0.01 * (i + 1), 0.45 + 0.008 * (i + 1)], pose: 'point', pinch: ratios[i] }) });
  const start = of('pinch-start');
  assert.equal(start.length, 1);
  assert.equal(start[0].source, 'hand');
  assert.ok(Math.abs(start[0].x - open.x) < 60 && Math.abs(start[0].y - open.y) < 120,
    `click at ${start[0].x.toFixed(0)},${start[0].y.toFixed(0)} but the finger pointed at ${open.x.toFixed(0)},${open.y.toFixed(0)}`);
  const during = of('move').filter((e) => e.t > start[0].t).length;
  assert.equal(during, 0, 'the cursor stays put while pinching');
  assert.equal(plain(r.state()).pinching, true);
  // a ratio that wobbles between on and off keeps the pinch
  frames(r, { from: 20 * 33, n: 6, hand: (i) => ({ tip: [0.6, 0.5], pose: 'point', pinch: i % 2 ? 0.45 : 0.35 }) });
  assert.equal(of('pinch-end').length, 0, 'no toggling inside the hysteresis band');
  frames(r, { from: 30 * 33, n: 3, hand: () => ({ tip: [0.6, 0.5], pose: 'point', pinch: 0.7 }) });
  assert.equal(of('pinch-end').length, 1);
  assert.equal(of('pinch-end')[0].suppressClick, false);
  // too soon again (cooldown 350 ms) -> no new pinch; later -> yes
  const t1 = 33 * 33;
  frames(r, { from: t1, n: 3, hand: () => ({ tip: [0.6, 0.5], pose: 'point', pinch: 0.15 }) });
  assert.equal(of('pinch-start').length, 1, 'inside the cooldown');
  frames(r, { from: t1 + 500, n: 4, hand: () => ({ tip: [0.6, 0.5], pose: 'point', pinch: 0.15 }) });
  assert.equal(of('pinch-start').length, 2, 'after the cooldown');
});

test('hand pinch: one low frame is noise', () => {
  const { r, of } = recorder();
  frames(r, { from: 0, n: 5, hand: () => ({ tip: [0.5, 0.45], pose: 'point' }) });
  frames(r, { from: 5 * 33, n: 1, hand: () => ({ tip: [0.5, 0.45], pose: 'point', pinch: 0.1 }) });
  frames(r, { from: 6 * 33, n: 5, hand: () => ({ tip: [0.5, 0.45], pose: 'point' }) });
  assert.equal(of('pinch-start').length, 0);
});

test('open palm: five fingers out and held still for 0.7 s fires once; moving or a pointing hand does not; it re-arms when the pose is dropped', () => {
  const { r, of } = recorder();
  frames(r, { from: 0, n: 30, hand: () => ({ wrist: [0.5, 0.75], pose: 'open' }) }); // 0..957 ms
  assert.equal(of('palm').length, 1);
  assert.equal(of('palm')[0].source, 'hand');
  assert.ok(of('palm')[0].t >= D.palmHoldMs);
  frames(r, { from: 1000, n: 60, hand: () => ({ wrist: [0.5, 0.75], pose: 'open' }) });
  assert.equal(of('palm').length, 1, 'still the same palm: once');
  // another palm 1.6 s later, after the pose was dropped
  frames(r, { from: 3000, n: 6, hand: () => ({ wrist: [0.5, 0.75], pose: 'point' }) });
  frames(r, { from: 3300, n: 30, hand: () => ({ wrist: [0.5, 0.75], pose: 'open' }) });
  assert.equal(of('palm').length, 2);

  const moving = recorder();
  frames(moving.r, { from: 0, n: 40, hand: (i) => ({ wrist: [0.3 + 0.008 * i, 0.75], pose: 'open' }) }); // 0.24 of the picture per second = 0.6 px/ms: not still
  assert.equal(moving.of('palm').length, 0, 'a hand that keeps moving is not a stop sign');
  const pointing = recorder();
  frames(pointing.r, { from: 0, n: 40, hand: () => ({ wrist: [0.5, 0.75], pose: 'point' }) });
  assert.equal(pointing.of('palm').length, 0);
  const four = recorder();
  frames(four.r, { from: 0, n: 40, hand: () => ({ wrist: [0.5, 0.75], pose: 'open4' }) });
  assert.equal(four.of('palm').length, 0, 'the thumb must be out too');
});

test('precedence: an open palm never dwells, and the palm empties the ring', () => {
  const { r, of } = recorder();
  r.setTarget('t');
  frames(r, { from: 0, n: 60, hand: () => ({ wrist: [0.5, 0.75], pose: 'open' }) }); // 2 s
  assert.equal(of('palm').length, 1);
  assert.equal(of('dwell-activate').length, 0);
});

test('hand dwell: tracking jitter inside the 64 px radius still dwells; a short gap in detection only pauses the clock', () => {
  const { r, of } = recorder();
  r.setTarget('tab');
  frames(r, { from: 0, n: 20, hand: (i) => ({ tip: [0.5 + (i % 2) * 0.003, 0.45], pose: 'point' }) }); // 0..627
  // 200 ms without a hand (a missed detection), then it is back
  r.feedHand({ t: 660, landmarks: null });
  r.tick(860);
  assert.equal(of('lost').length, 0);
  frames(r, { from: 880, n: 40, hand: (i) => ({ tip: [0.5 + (i % 2) * 0.003, 0.45], pose: 'point' }) });
  const act = of('dwell-activate');
  assert.equal(act.length, 1);
  assert.ok(act[0].t > 1200 + 150, `the clock waited during the gap (activated at ${act[0].t})`);
  assert.ok(act[0].t < 1200 + 700, `...but did not start again (activated at ${act[0].t})`);
});

test('hand dwell is reset when the hand is really gone', () => {
  const { r, of } = recorder();
  r.setTarget('tab');
  frames(r, { from: 0, n: 25, hand: () => ({ tip: [0.5, 0.45], pose: 'point' }) });
  r.feedHand({ t: 900, landmarks: null });
  r.tick(1300);
  assert.equal(of('lost').length, 1);
  assert.equal(of('dwell-progress').slice(-1)[0].p, 0);
  assert.equal(of('dwell-activate').length, 0);
});

test('a hand swipe: an open hand needs less speed than a pointing hand; the direction follows the mirror', () => {
  // open hand: the wrist moves 0.30 of the picture in 150 ms = 758 px / 150 ms = 5 px/ms in stage px
  const open = recorder();
  frames(open.r, { from: 0, n: 4, hand: () => ({ wrist: [0.35, 0.75], pose: 'open' }) });
  frames(open.r, { from: 200, n: 6, dt: 30, hand: (i) => ({ wrist: [0.35 + 0.06 * i, 0.75], pose: 'open' }) });
  assert.equal(open.of('swipe-left').length, 1, 'the hand moved right in the picture = to the user\'s left');
  const slowOpen = recorder();
  frames(slowOpen.r, { from: 0, n: 4, hand: () => ({ wrist: [0.35, 0.75], pose: 'open' }) });
  frames(slowOpen.r, { from: 200, n: 12, dt: 30, hand: (i) => ({ wrist: [0.35 + 0.012 * i, 0.75], pose: 'open' }) });
  assert.equal(slowOpen.of('swipe-left', 'swipe-right').length, 0, 'a drift of 0.13 in 360 ms is not a flick');
  // pointing hand at 2.8 px/ms: enough for an open hand (1.5) but not for a pointing one (3.6)
  const point = recorder();
  frames(point.r, { from: 0, n: 4, hand: () => ({ wrist: [0.35, 0.75], pose: 'point' }) });
  frames(point.r, { from: 200, n: 6, dt: 30, hand: (i) => ({ wrist: [0.35 + 0.033 * i, 0.75], pose: 'point' }) });
  assert.equal(point.of('swipe-left', 'swipe-right').length, 0, 'a pointing hand is held to a higher speed');
  const upDown = recorder();
  frames(upDown.r, { from: 0, n: 4, hand: () => ({ wrist: [0.5, 0.85], pose: 'open' }) });
  frames(upDown.r, { from: 200, n: 6, dt: 30, hand: (i) => ({ wrist: [0.5, 0.85 - 0.05 * i], pose: 'open' }) });
  assert.equal(upDown.of('swipe-up').length, 1, 'the hand goes up the picture = up on the stage');
});

// ---- time and determinism --------------------------------------------------------------------------------------------------------------

test('time that goes backwards or is missing never gives NaN or a negative duration', () => {
  const { r, of } = recorder();
  r.feedPointer({ t: 1000, x: 100, y: 100, down: true });
  r.feedPointer({ t: 900, x: 100, y: 100, down: false }); // older than the last sample
  const end = of('pinch-end')[0];
  assert.ok(end.duration >= 0 && Number.isFinite(end.duration), `duration ${end.duration}`);
  r.feedPointer({ x: 120, y: 100 });
  r.tick(undefined);
  assert.ok(Number.isFinite(plain(r.state()).t));
});

test('the same input gives exactly the same events (deterministic)', () => {
  function run() {
    const { r, log } = recorder();
    r.setTarget('a');
    hold(r, { x: 500, y: 500, from: 0, to: 1400 });
    stroke(r, { x0: 1500, y0: 900, x1: 700, y1: 900, from: 1500, ms: 200 });
    r.setTarget('b');
    r.feedPointer({ t: 2000, x: 600, y: 600, down: true });
    r.feedPointer({ t: 2090, x: 600, y: 600, down: false });
    frames(r, { from: 2500, n: 30, hand: (i) => ({ tip: [0.5 + 0.002 * (i % 3), 0.45], pose: 'point' }) });
    return log;
  }
  const a = run();
  const b = run();
  assert.ok(a.length > 10);
  assert.deepEqual(a, b);
});

test('reset() forgets the state but keeps the listeners', () => {
  const { r, of } = recorder();
  r.setTarget('t');
  hold(r, { x: 10, y: 10, from: 0, to: 500 });
  r.reset();
  assert.equal(plain(r.state()).present, false);
  assert.equal(plain(r.state()).target, null);
  hold(r, { x: 10, y: 10, from: 1000, to: 1100 });
  assert.equal(of('found').length, 2, 'the old listener still hears the new life');
});

test('a throwing listener does not stop the others or the recogniser', () => {
  const r = core.createRecognizer();
  const seen = [];
  r.on('found', () => { throw new Error('boom'); });
  r.on('found', (e) => seen.push(e.type));
  r.feedPointer({ t: 0, x: 5, y: 5 });
  assert.deepEqual(seen, ['found']);
  assert.equal(plain(sb.errors).length, 1, 'recorded through AION.report');
});
