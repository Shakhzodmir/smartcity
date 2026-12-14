// Sky effects, pure logic (js/features/fx-base.js): counts, snow, rain, lightning limiter, bolt, stars, shooting stars, clouds, text-safe band.
// Everything runs on a seeded AION.rng, no browser, no clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const boot = () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'rng', 'js/features/fx-base.js'] });
  return { A: sb.AION, K: sb.AION.fxkit };
};
const arr = (a) => Array.from(a);
const mean = (a) => arr(a).reduce((p, c) => p + c, 0) / a.length;

// ---- counts and quality ---------------------------------------------------------------------------------------------
test('scaleCount: proportional to the canvas area, low keeps half of the particles on a quarter of the area, off is nothing', () => {
  const { K } = boot();
  assert.equal(K.scaleCount(300, 960, 1707, 'high'), 300);
  assert.equal(K.scaleCount(300, 1920, 3414, 'high'), 1200);
  assert.equal(K.scaleCount(300, 480, 854, 'low'), 150);
  assert.equal(K.scaleCount(300, 960, 1707, 'off'), 0);
  assert.equal(K.scaleCount(0, 960, 1707, 'high'), 0);
  assert.equal(K.scaleCount(300, 0, 1707, 'high'), 0);
  assert.equal(K.scaleCount(300, NaN, 1707, 'high'), 0);
  assert.ok(K.scaleCount(1, 10, 10, 'high') >= 1, 'a wanted effect never has zero particles');
  const high = K.scaleCount(640, 960, 1707, 'high');
  const low = K.scaleCount(640, 480, 854, 'low');
  assert.ok(low < high && low >= high / 2 - 1, `low ${low} vs high ${high}`);
});

test('the canvas the host really makes (960 x 1707 and 480 x 854) gives the counts the effects are written for', () => {
  const { K } = boot();
  assert.equal(K.W, 1920);
  assert.equal(K.H, 3414);
  assert.equal(K.scaleCount(980, Math.round(1920 * 0.5), Math.round(3414 * 0.5), 'high'), 980);
  assert.equal(K.scaleCount(980, Math.round(1920 * 0.25), Math.round(3414 * 0.25), 'low'), Math.round(980 * (480 * 854) / (960 * 1707) * 2));
});

// ---- maths helpers ----------------------------------------------------------------------------------------------------
test('noise2 and fbm stay in [0, 1] and are deterministic', () => {
  const { K } = boot();
  for (let i = 0; i < 400; i++) {
    const x = i * 0.37;
    const y = i * 0.11;
    const n = K.noise2(x, y, 5);
    const f = K.fbm(x, y, 5, 5);
    assert.ok(n >= 0 && n <= 1, String(n));
    assert.ok(f >= 0 && f <= 1, String(f));
    assert.equal(K.noise2(x, y, 5), n);
    assert.equal(K.fbm(x, y, 5, 5), f);
  }
  assert.notEqual(K.noise2(1.5, 2.5, 1), K.noise2(1.5, 2.5, 2));
});

test('windAt and slantAt are bounded (never constant, never wild) for hours of time', () => {
  const { K } = boot();
  const kinds = { snow: [-20, 55], overcast: [5, 20], rain: [0, 70], storm: [-30, 260] };
  for (const [kind, [lo, hi]] of Object.entries(kinds)) {
    let min = Infinity;
    let max = -Infinity;
    for (let t = 0; t < 7200; t += 0.5) {
      const v = K.windAt(t, kind);
      assert.ok(Number.isFinite(v));
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    assert.ok(min >= lo && max <= hi, `${kind}: ${min}..${max}`);
    assert.ok(max - min > 3, `${kind} is not constant`);
  }
  for (let t = 0; t < 3600; t += 0.5) {
    const r = K.slantAt(t, 'rain');
    const s = K.slantAt(t, 'storm');
    assert.ok(r > 0.08 && r < 0.25, `rain slant ${r}`);
    assert.ok(s > 0.02 && s < 0.7, `storm slant ${s}`);
  }
});

test('skyCover: the night sky is clearest in clear weather and closes in step with the weather', () => {
  const { K } = boot();
  const order = ['clear', 'snow', 'overcast', 'rain', 'storm'];
  for (let i = 1; i < order.length; i++) assert.ok(K.skyCover(order[i]).stars < K.skyCover(order[i - 1]).stars, order[i]);
  assert.equal(K.skyCover('clear').stars, 1);
  assert.equal(K.skyCover('clear').moon, 1);
  assert.equal(K.skyCover('storm').stars, 0);
  assert.deepEqual(plain(K.skyCover('nonsense')), plain(K.skyCover('clear')), 'an unknown weather falls back to clear');
  for (const w of order) assert.ok(K.skyCover(w).moon > 0, 'the moon glow never goes out completely');
});

// ---- text-safe band ---------------------------------------------------------------------------------------------------
test('text-safe band: dimmer over the header and the tab bar, full strength below, and the flash stays tiny there', () => {
  const { K } = boot();
  assert.equal(K.safeBand(0), 0);
  assert.equal(K.safeBand(486), 0, 'the lowest tab label (y 486) is inside the first band');
  assert.equal(K.safeBand(519.9), 0);
  assert.equal(K.safeBand(520), 1);
  assert.equal(K.safeBand(639), 1);
  assert.equal(K.safeBand(640), 2);
  assert.equal(K.safeBand(760), 3);
  assert.equal(K.safeBand(3000), 3);
  for (let i = 1; i < K.SAFE_MUL.length; i++) assert.ok(K.SAFE_MUL[i] > K.SAFE_MUL[i - 1], 'steps up');
  assert.equal(K.SAFE_MUL[K.SAFE_MUL.length - 1], 1);
  assert.equal(K.SAFE_TOP, K.SAFE_EDGES[0]);
  assert.ok(K.FLASH_MAX_ALPHA * K.SAFE_MUL[0] <= 0.05, 'flash over the header and tabs: at most 5 % of the sky');
});

// ---- snow ---------------------------------------------------------------------------------------------------------------
test('snow: the same seed gives the same flakes and the same flakes after the same steps; another seed differs', () => {
  const { A, K } = boot();
  const a = K.createSnow(A.rng('fx:test:snow'), 120);
  const b = K.createSnow(A.rng('fx:test:snow'), 120);
  const c = K.createSnow(A.rng('fx:test:snow:other'), 120);
  assert.deepEqual(arr(a.x), arr(b.x));
  assert.deepEqual(arr(a.r), arr(b.r));
  assert.notDeepEqual(arr(a.x), arr(c.x));
  for (let i = 0; i < 300; i++) {
    K.stepSnow(a, 1 / 60, i / 60);
    K.stepSnow(b, 1 / 60, i / 60);
  }
  assert.deepEqual(arr(a.x), arr(b.x));
  assert.deepEqual(arr(a.y), arr(b.y));
});

test('snow: flakes are sorted back to front, near ones are bigger, faster and softer, depth classes are in range', () => {
  const { A, K } = boot();
  const f = K.createSnow(A.rng('fx:test:snow2'), 400);
  for (let i = 1; i < f.n; i++) {
    assert.ok(f.z[i] >= f.z[i - 1], 'sorted by depth');
    assert.ok(f.cls[i] >= f.cls[i - 1], 'class follows depth');
  }
  for (let i = 0; i < f.n; i++) {
    assert.ok(f.cls[i] >= 0 && f.cls[i] < K.SNOW_CLASSES);
    assert.ok(f.a[i] > 0 && f.a[i] <= 0.65, `alpha ${f.a[i]}`);
    assert.ok(f.r[i] > 2 && f.r[i] < 35, `radius ${f.r[i]}`);
  }
  const q = Math.floor(f.n / 4);
  const far = (k) => mean(arr(f[k]).slice(0, q));
  const near = (k) => mean(arr(f[k]).slice(f.n - q));
  assert.ok(near('r') > 2 * far('r'));
  assert.ok(near('vy') > 2 * far('vy'));
  assert.ok(near('a') < far('a'), 'near flakes are fainter (soft), far ones crisp');
});

test('snow: a long run stays finite and inside the stage margins; flakes that leave at the bottom come back at the top', () => {
  const { A, K } = boot();
  const f = K.createSnow(A.rng('fx:test:snow3'), 200);
  const respawned = [];
  for (let step = 0; step < 60 * 90; step++) {
    const before = arr(f.y);
    K.stepSnow(f, 1 / 60, step / 60);
    for (let i = 0; i < f.n; i++) if (f.y[i] < before[i] - 100) respawned.push(i);
  }
  assert.ok(respawned.length > 200, 'flakes respawn');
  for (let i = 0; i < f.n; i++) {
    assert.ok(Number.isFinite(f.x[i]) && Number.isFinite(f.y[i]));
    assert.ok(f.x[i] > -60 - f.r[i] && f.x[i] < f.w + 60 + f.r[i], `x ${f.x[i]}`);
    assert.ok(f.y[i] < f.h + 60 + f.r[i] + 400, `y ${f.y[i]}`);
  }
});

test('snow crystals: few, huge, pale, and they wrap like the flakes', () => {
  const { A, K } = boot();
  const c = K.createCrystals(A.rng('fx:test:crystals'), 3);
  for (let i = 0; i < c.n; i++) {
    assert.ok(c.r[i] >= 150 && c.r[i] <= 260);
    assert.ok(c.a[i] <= 0.42, 'pale');
  }
  for (let step = 0; step < 60 * 60; step++) K.stepCrystals(c, 1 / 60, step / 60);
  for (let i = 0; i < c.n; i++) assert.ok(Number.isFinite(c.x[i]) && Number.isFinite(c.y[i]) && c.y[i] < c.h + c.r[i] + 250);
});

// ---- rain ---------------------------------------------------------------------------------------------------------------
test('rain: deterministic, sorted by depth, the three groups cover every streak', () => {
  const { A, K } = boot();
  const a = K.createRain(A.rng('fx:test:rain'), 300, { splashes: 20 });
  const b = K.createRain(A.rng('fx:test:rain'), 300, { splashes: 20 });
  assert.deepEqual(arr(a.x), arr(b.x));
  assert.ok(a.b1 > 0 && a.b1 < a.b2 && a.b2 < a.n, `${a.b1} ${a.b2} ${a.n}`);
  for (let i = 1; i < a.n; i++) assert.ok(a.z[i] >= a.z[i - 1]);
  for (let i = 0; i < a.n; i++) assert.ok(a.len[i] > 20 && a.len[i] < 140 && a.vy[i] > 1300);
  for (let i = 0; i < 400; i++) {
    K.stepRain(a, 1 / 60, K.slantAt(i / 60, 'rain'));
    K.stepRain(b, 1 / 60, K.slantAt(i / 60, 'rain'));
  }
  assert.deepEqual(arr(a.y), arr(b.y));
  assert.deepEqual(arr(a.splash.live), arr(b.splash.live));
});

test('rain: streaks wrap, splashes appear near the bottom and die, the pool never overflows', () => {
  const { A, K } = boot();
  const f = K.createRain(A.rng('fx:test:rain2'), 400, { splashes: 24, splashChance: 0.2 });
  let seen = 0;
  for (let i = 0; i < 60 * 30; i++) {
    K.stepRain(f, 1 / 60, K.slantAt(i / 60, 'rain'));
    const sp = f.splash;
    for (let j = 0; j < sp.n; j++) {
      if (!sp.live[j]) continue;
      seen++;
      assert.ok(sp.y[j] >= sp.top && sp.y[j] <= sp.bottom, `splash y ${sp.y[j]}`);
      assert.ok(sp.age[j] < sp.life[j] + 1 / 60 + 1e-6);
    }
  }
  assert.ok(seen > 50, 'splashes happen');
  for (let i = 0; i < f.n; i++) {
    assert.ok(Number.isFinite(f.x[i]) && Number.isFinite(f.y[i]));
    assert.ok(f.x[i] > -90 && f.x[i] < f.w + 90, `x ${f.x[i]}`);
    assert.ok(f.y[i] - f.len[i] <= f.h + 1, `y ${f.y[i]}`);
  }
  const none = K.createRain(A.rng('fx:test:rain3'), 50, {});
  assert.equal(none.splash.n, 0, 'no splash pool unless asked');
  K.stepRain(none, 0.016, 0.2);
});

test('storm rain is faster and longer than rain', () => {
  const { A, K } = boot();
  const r = K.createRain(A.rng('fx:test:r'), 300, {});
  const s = K.createRain(A.rng('fx:test:r'), 300, { speed: 1.28, length: 1.3 });
  assert.ok(Math.abs(mean(s.vy) / mean(r.vy) - 1.28) < 0.01);
  assert.ok(Math.abs(mean(s.len) / mean(r.len) - 1.3) < 0.01);
});

// ---- lightning ----------------------------------------------------------------------------------------------------------
/** Runs the scheduler with jittered frame times; returns the onset times and the largest level step per second. */
function runLightning(K, A, { seconds, enabled = true, seed = 'fx:test:lightning', spam = false, opts = {} }) {
  const rng = A.rng(seed);
  const jitter = A.rng(seed + ':dt');
  const s = K.createLightning(rng, opts);
  const onsets = [];
  s.onset = (t) => onsets.push(t);
  const strikeTimes = [];
  let maxRate = 0;
  let lastLevel = 0;
  let strikes = 0;
  while (s.t < seconds) {
    const dt = 0.004 + jitter.next() * 0.046; // 4 .. 50 ms
    if (spam) K.lightningStrikeNow(s);
    const level = K.lightningUpdate(s, dt, enabled);
    assert.ok(level >= 0 && level <= 1, `level ${level}`);
    maxRate = Math.max(maxRate, Math.abs(level - lastLevel) / dt);
    lastLevel = level;
    if (!spam && s.strikes !== strikes) {
      strikes = s.strikes;
      strikeTimes.push(s.t);
    }
  }
  return { s, onsets, strikeTimes, maxRate };
}

test('lightning: never more than 2 flash onsets in any 1 s window and never two onsets closer than 0.12 s (10 minutes of jittered frames)', () => {
  const { A, K } = boot();
  const { s, onsets } = runLightning(K, A, { seconds: 600 });
  assert.ok(onsets.length > 40, `strikes happen (${onsets.length} onsets)`);
  for (let i = 0; i < onsets.length; i++) {
    let inWindow = 0;
    for (let j = i; j < onsets.length && onsets[j] - onsets[i] < 1; j++) inWindow++;
    assert.ok(inWindow <= 2, `more than 2 onsets within 1 s at t=${onsets[i]}`);
    if (i > 0) assert.ok(onsets[i] - onsets[i - 1] >= 0.12 - 1e-9, 'minimum gap between onsets');
  }
  assert.equal(s.flashes, onsets.length);
});

test('lightning: spamming strikes every frame is still limited to 2 onsets per second, the rest is counted as blocked', () => {
  const { A, K } = boot();
  const { s, onsets } = runLightning(K, A, { seconds: 60, spam: true });
  assert.ok(onsets.length > 20);
  for (let i = 0; i < onsets.length; i++) {
    let inWindow = 0;
    for (let j = i; j < onsets.length && onsets[j] - onsets[i] < 1; j++) inWindow++;
    assert.ok(inWindow <= 2, `spam: ${inWindow} onsets within 1 s at t=${onsets[i]}`);
  }
  assert.ok(s.blocked > 100, `blocked ${s.blocked}`);
  assert.ok(onsets.length <= 2 * 60 + 2, 'at most 2 per second in total');
});

test('lightning: the flash level changes by at most 14 units per second (no hard step), stays in [0, 1]', () => {
  const { A, K } = boot();
  const { maxRate } = runLightning(K, A, { seconds: 300 });
  assert.ok(maxRate <= 14 + 1e-6, `max rate ${maxRate}`);
  assert.ok(maxRate > 5, 'and it does rise quickly enough to look like a flash');
});

test('lightning: a scheduled strike is at least 3 s after the one before (a strike is one or two pulses)', () => {
  const { A, K } = boot();
  const { strikeTimes } = runLightning(K, A, { seconds: 900, seed: 'fx:test:lightning:gaps' });
  assert.ok(strikeTimes.length > 60);
  for (let i = 1; i < strikeTimes.length; i++) assert.ok(strikeTimes[i] - strikeTimes[i - 1] >= 3 - 0.06, `gap ${strikeTimes[i] - strikeTimes[i - 1]}`);
});

test('lightning: disabled (reduced motion, QA still, not a storm) means no strike, no onset, level 0, no bolt - even when a strike is asked for', () => {
  const { A, K } = boot();
  const { s, onsets } = runLightning(K, A, { seconds: 120, enabled: false });
  assert.equal(onsets.length, 0);
  assert.equal(s.level, 0);
  assert.equal(s.bolt, null);
  assert.equal(s.strikes, 0);
  const rng = A.rng('fx:test:lightning:dis');
  const t = K.createLightning(rng, {});
  const seen = [];
  t.onset = (x) => seen.push(x);
  K.lightningStrikeNow(t);
  for (let i = 0; i < 200; i++) assert.equal(K.lightningUpdate(t, 0.016, false), 0);
  assert.equal(seen.length, 0, 'pending pulses are dropped, not played');
  assert.equal(t.bolt, null);
});

test('lightning: the pulse envelope is 0..1, rises fast and falls slowly, and is over after about a second', () => {
  const { K } = boot();
  assert.equal(K.pulseShape(-1), 0);
  assert.equal(K.pulseShape(0), 0);
  assert.ok(Math.abs(K.pulseShape(0.06) - 1) < 1e-9);
  let prev = K.pulseShape(0.06);
  for (let tau = 0.07; tau < 1.2; tau += 0.01) {
    const v = K.pulseShape(tau);
    assert.ok(v >= 0 && v <= 1 && v <= prev + 1e-12, `falls at ${tau}`);
    prev = v;
  }
  assert.ok(K.pulseShape(1.1) < 0.01);
  assert.ok(K.FLASH_MAX_ALPHA <= 0.1);
});

test('lightning bolt: same seed, same bolt; it runs from the start to the end point; branches are thinner classes; all coordinates are finite', () => {
  const { A, K } = boot();
  const a = K.makeBolt(A.rng(77), 900, -30, 1100, 1200, {});
  const b = K.makeBolt(A.rng(77), 900, -30, 1100, 1200, {});
  assert.deepEqual(plain(a.polys.map((p) => arr(p.pts))), plain(b.polys.map((p) => arr(p.pts))));
  const trunk = a.polys[0];
  assert.equal(trunk.w, 1);
  assert.equal(trunk.pts[0], 900);
  assert.equal(trunk.pts[1], -30);
  assert.equal(trunk.pts[trunk.pts.length - 2], 1100);
  assert.equal(trunk.pts[trunk.pts.length - 1], 1200);
  assert.ok(trunk.pts.length / 2 >= 60, 'subdivided');
  let seenBranch = false;
  for (let seed = 1; seed < 40; seed++) {
    const bolt = K.makeBolt(A.rng(seed), 900, -30, 1100, 1200, {});
    let pts = 0;
    for (const p of bolt.polys) {
      assert.ok(p.w >= 1 && p.w <= 3);
      for (const v of p.pts) assert.ok(Number.isFinite(v));
      pts += p.pts.length / 2;
      if (p.w > 1) seenBranch = true;
    }
    assert.equal(bolt.points, pts);
    assert.ok(bolt.points < 2000, 'a bolt stays cheap to draw');
  }
  assert.ok(seenBranch, 'some bolts branch');
});

// ---- stars and shooting stars -----------------------------------------------------------------------------------------
test('stars: deterministic, inside the stage, more of them high up, a few big glinting ones, twinkle between 24 % and 100 % of the base', () => {
  const { A, K } = boot();
  const a = K.createStars(A.rng('fx:test:stars'), 240);
  const b = K.createStars(A.rng('fx:test:stars'), 240);
  assert.deepEqual(arr(a.x), arr(b.x));
  let top = 0;
  let big = 0;
  for (let i = 0; i < a.n; i++) {
    assert.ok(a.x[i] >= 0 && a.x[i] < a.w && a.y[i] >= 0 && a.y[i] < a.h);
    if (a.y[i] < a.h / 2) top++;
    if (a.glint[i]) {
      big++;
      assert.ok(a.r[i] >= 3.4);
    }
    for (let t = 0; t < 30; t += 0.37) {
      const al = K.starAlpha(a, i, t);
      assert.ok(al >= a.base[i] * 0.24 - 1e-9 && al <= a.base[i] + 1e-9, `alpha ${al} base ${a.base[i]}`);
    }
    assert.ok(a.base[i] > 0 && a.base[i] <= 0.86);
  }
  assert.ok(top > a.n * 0.55, `top half has ${top} of ${a.n}`);
  assert.ok(big >= 3 && big <= 40, `${big} glints`);
});

test('shooting stars: none while disabled, one at a time and rare while enabled, the envelope is 0 when nothing flies', () => {
  const { A, K } = boot();
  const off = K.createShooters(A.rng('fx:test:shoot'), {});
  for (let i = 0; i < 100000; i++) K.stepShooters(off, 0.016, false);
  assert.equal(off.count, 0);
  assert.equal(off.active, false);
  assert.equal(K.shooterAlpha(off), 0);
  const on = K.createShooters(A.rng('fx:test:shoot'), {});
  let active = 0;
  let maxAlpha = 0;
  for (let i = 0; i < 60 * 600; i++) {
    K.stepShooters(on, 1 / 60, true);
    if (on.active) {
      active++;
      const a = K.shooterAlpha(on);
      assert.ok(a >= 0 && a <= 1);
      maxAlpha = Math.max(maxAlpha, a);
    } else {
      assert.equal(K.shooterAlpha(on), 0);
    }
  }
  assert.ok(on.count >= 8 && on.count <= 600 / 16 + 2, `${on.count} shooting stars in 10 minutes`);
  assert.ok(active / 60 < 600 * 0.08, 'they are rare: on screen less than 8 % of the time');
  assert.ok(maxAlpha > 0.9);
  const mid = K.createShooters(A.rng('fx:test:shoot2'), { first: 0 });
  K.stepShooters(mid, 0.016, true);
  K.stepShooters(mid, 0.016, false);
  assert.equal(mid.active, false, 'switching off stops it at once');
});

// ---- cloud banks --------------------------------------------------------------------------------------------------------
test('cloudAlpha: 0..1, nothing at every edge (banks drift and wrap without a seam), lumpy inside, deterministic', () => {
  const { K } = boot();
  let max = 0;
  let nonZero = 0;
  for (let i = 0; i <= 40; i++) {
    for (let j = 0; j <= 40; j++) {
      const u = i / 40;
      const v = j / 40;
      const a = K.cloudAlpha(u, v, 3);
      assert.ok(a >= 0 && a <= 1, String(a));
      assert.equal(K.cloudAlpha(u, v, 3), a);
      if (u === 0 || u === 1 || v === 0 || v === 1) assert.ok(a < 1e-9, `edge (${u}, ${v}) = ${a}`);
      if (a > 0.02) nonZero++;
      max = Math.max(max, a);
    }
  }
  assert.ok(max > 0.5, 'a bank has a body');
  assert.ok(nonZero > 100 && nonZero < 1400, `${nonZero} of 1681 samples are cloud`);
  assert.notEqual(K.cloudAlpha(0.5, 0.5, 3), K.cloudAlpha(0.5, 0.5, 4));
});

test('banks: deterministic layout, spread over the height, they drift and wrap and never run away', () => {
  const { A, K } = boot();
  const a = K.layoutBanks(A.rng('fx:test:banks'), 4, { speed: [22, 52], alpha: [0.28, 0.42], width: [1200, 2000], height: [0.22, 0.34] });
  const b = K.layoutBanks(A.rng('fx:test:banks'), 4, { speed: [22, 52], alpha: [0.28, 0.42], width: [1200, 2000], height: [0.22, 0.34] });
  assert.deepEqual(arr(a.x), arr(b.x));
  for (let i = 0; i < a.n; i++) {
    assert.ok(a.bw[i] >= 1200 && a.bw[i] <= 2000);
    assert.ok(a.bh[i] >= a.bw[i] * 0.22 - 1e-3 && a.bh[i] <= a.bw[i] * 0.34 + 1e-3, 'height option is a fraction of the width');
    assert.ok(a.a[i] >= 0.28 && a.a[i] <= 0.42);
    assert.ok(a.spr[i] < 3);
    assert.ok(a.y[i] > 0 && a.y[i] < a.h);
  }
  assert.ok(Math.max(...arr(a.y)) - Math.min(...arr(a.y)) > a.h * 0.4, 'spread over the height');
  for (let i = 0; i < 60 * 600; i++) {
    K.stepBanks(a, 1 / 60, K.windAt(i / 60, 'storm'), 3.2);
    K.stepBanks(b, 1 / 60, K.windAt(i / 60, 'storm'), 3.2);
  }
  assert.deepEqual(arr(a.x), arr(b.x));
  for (let i = 0; i < a.n; i++) assert.ok(a.x[i] > -a.bw[i] && a.x[i] < a.w + a.bw[i], `x ${a.x[i]}`);
});
