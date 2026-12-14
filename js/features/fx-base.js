/**
 * Sky effects 1/8 (area fx): the PURE kit, AION.fxkit. No document, no timers, no performance, no matchMedia: the unit tests load this file in Node
 * (tests/unit/fx-*.test.mjs) and every random number comes from a seeded AION.rng that the caller passes in (never Math.random, never AION.rng.shared).
 *
 * Geometry is in STAGE px (1920 x 3414); the drawing code scales by canvas.width / 1920. Time is in seconds.
 *
 *   scaleCount(base, w, h, quality)      particle count: proportional to the canvas area, low keeps half of the particles of high, off gives 0
 *   windAt(t, kind) / slantAt(t, kind)   smooth wind (px/s) for flakes and clouds, rain slant (tan of the angle) for streaks; kinds: snow, overcast, rain, storm
 *   createSnow / stepSnow                layered flakes: far = small, crisp, slow ... near = large, soft, fast; sway + swirl + parallax wind
 *   createCrystals / stepCrystals        a few huge pale six-armed crystals (the design has them at the top of the snow sky)
 *   createRain / stepRain                streaks in three depth groups (b1, b2 are the group borders), wind slant, splash pool near the bottom
 *   createLightning / lightningUpdate    storm scheduler with the safety limiter: at most 2 flash onsets in any 1 s window, flash level slew limited,
 *                                        nothing at all while `enabled` is false (reduced motion, QA still); makeBolt builds the branching bolt
 *   createStars / starAlpha              twinkling night stars; createShooters / stepShooters  rare shooting stars
 *   layoutBanks / stepBanks / cloudAlpha cloud banks (haze) drift and the procedural alpha of one bank
 *   skyCover(wx)                         how much of the night sky (stars, moon) shows through each weather
 * The effect factory and the drawing helpers are in fx-canvas.js.
 */
(function (A) {
  'use strict';

  var W = 1920;
  var H = 3414;
  /** Canvas area at fx = high (half the stage); counts are written for this area. */
  var REF_AREA = 960 * 1707;
  var LOW_BOOST = 2; // the quarter-resolution canvas has a quarter of the area; low keeps HALF of the particles of high
  var TWO_PI = Math.PI * 2;

  var kit = (A.fxkit = A.fxkit || {});
  kit.W = W;
  kit.H = H;
  kit.REF_AREA = REF_AREA;

  // ---- small maths --------------------------------------------------------------------------------------------
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  kit.clamp = clamp;
  kit.lerp = lerp;
  kit.smoothstep = smoothstep;

  /** Integer hash of a lattice point -> [0, 1). Deterministic, no state. */
  function hash(ix, iy, seed) {
    var h = (Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1)) | 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function noise2(x, y, seed) {
    var ix = Math.floor(x);
    var iy = Math.floor(y);
    var fx = x - ix;
    var fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx);
    var uy = fy * fy * (3 - 2 * fy);
    var a = hash(ix, iy, seed);
    var b = hash(ix + 1, iy, seed);
    var c = hash(ix, iy + 1, seed);
    var d = hash(ix + 1, iy + 1, seed);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
  }
  function fbm(x, y, seed, octaves) {
    var sum = 0;
    var norm = 0;
    var amp = 0.5;
    var f = 1;
    for (var o = 0; o < octaves; o++) {
      sum += amp * noise2(x * f, y * f, seed + o * 101);
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  }
  kit.hash = hash;
  kit.noise2 = noise2;
  kit.fbm = fbm;

  // ---- counts and quality -------------------------------------------------------------------------------------
  /**
   * Text-safe band. The header and the tab bar sit in the top 490 px of the stage. What is brighter than the sky (rain streaks, the flash of lightning)
   * is dimmed there so that the white text keeps its contrast: band 0 (centre y < 520) at 0.45, then 0.6 (< 640), 0.8 (< 760), then 1.
   */
  kit.SAFE_EDGES = [520, 640, 760];
  kit.SAFE_TOP = kit.SAFE_EDGES[0];
  kit.SAFE_MUL = [0.45, 0.6, 0.8, 1];
  kit.safeBand = function (y) {
    return y < kit.SAFE_EDGES[0] ? 0 : y < kit.SAFE_EDGES[1] ? 1 : y < kit.SAFE_EDGES[2] ? 2 : 3;
  };

  /**
   * Particles for a canvas: `base` is the count at the full-quality canvas (960 x 1707) and grows and shrinks with the area of the canvas
   * that is really used. Low quality has a quarter of the area but keeps half of the particles (so the sky still reads as snow or rain).
   */
  kit.scaleCount = function (base, w, h, quality) {
    if (quality === 'off' || !(base > 0) || !(w > 0) || !(h > 0)) return 0;
    var n = Math.round(base * ((w * h) / REF_AREA) * (quality === 'low' ? LOW_BOOST : 1));
    return n < 1 ? 1 : n;
  };

  /** Night sky visibility per weather mode: stars and the glow of the moon. */
  var SKY_COVER = {
    clear: { stars: 1, moon: 1 },
    snow: { stars: 0.4, moon: 0.55 },
    overcast: { stars: 0.1, moon: 0.4 },
    rain: { stars: 0.04, moon: 0.28 },
    storm: { stars: 0, moon: 0.1 }
  };
  kit.skyCover = function (wx) { return SKY_COVER[wx] || SKY_COVER.clear; };

  // ---- wind ---------------------------------------------------------------------------------------------------
  /** Lateral wind in stage px/s for flakes and clouds: a slow sum of sines (never constant, never wild). */
  kit.windAt = function (t, kind) {
    switch (kind) {
      case 'storm': return 70 + 55 * Math.sin(0.31 * t + 0.4) + 35 * Math.sin(0.83 * t + 2.0) + 90 * Math.pow(Math.max(0, Math.sin(0.17 * t + 1.0)), 6);
      case 'rain': return 34 + 20 * Math.sin(0.23 * t + 1.2) + 12 * Math.sin(0.61 * t);
      case 'overcast': return 12 + 5 * Math.sin(0.11 * t + 0.5);
      default: return 16 + 20 * Math.sin(0.15 * t + 0.7) + 10 * Math.sin(0.43 * t + 2.1); // snow
    }
  };

  /** Rain slant: dx / dy of a falling streak (tan of the angle from the vertical). */
  kit.slantAt = function (t, kind) {
    if (kind === 'storm') return 0.3 + 0.1 * Math.sin(0.37 * t) + 0.06 * Math.sin(1.1 * t + 2.0) + 0.16 * Math.pow(Math.max(0, Math.sin(0.19 * t + 0.6)), 6);
    return 0.16 + 0.05 * Math.sin(0.23 * t) + 0.025 * Math.sin(0.61 * t + 1.0);
  };

  function f32(n) { return new Float32Array(n); }

  // ---- snow ---------------------------------------------------------------------------------------------------
  var SNOW_CLASSES = 6; // sprite classes by depth: 0 = far (crisp) ... 5 = near (soft)
  kit.SNOW_CLASSES = SNOW_CLASSES;
  var SWIRL = 15; // px/s of the slow swirl

  /**
   * Flakes sorted by depth z (index 0 = farthest), so drawing in index order is back to front.
   * Fields (all Float32Array of length n): x, y, z, r (radius, stage px), vy (fall speed px/s), a (alpha), phase, freq, amp (sway px/s), wf (wind factor).
   * cls (Uint8Array) is the sprite class. The rng stays in the field for respawns.
   */
  kit.createSnow = function (rng, n, opts) {
    opts = opts || {};
    var w = opts.w || W;
    var h = opts.h || H;
    var f = { n: n, w: w, h: h, rng: rng, x: f32(n), y: f32(n), z: f32(n), r: f32(n), vy: f32(n), a: f32(n), phase: f32(n), freq: f32(n), amp: f32(n), wf: f32(n), cls: new Uint8Array(n) };
    var zs = f32(n);
    for (var i = 0; i < n; i++) zs[i] = Math.pow(rng.next(), 1.5); // more far (small) flakes than near ones
    zs.sort();
    for (i = 0; i < n; i++) {
      var z = zs[i];
      f.z[i] = z;
      f.x[i] = rng.next() * w;
      f.y[i] = rng.next() * h;
      // outer radius in stage px: the design's flakes are soft blobs of 6 px (far) to 50 px (near) across
      f.r[i] = (3.5 + 26 * z * z) * (0.85 + 0.3 * rng.next());
      f.vy[i] = (58 + 270 * Math.pow(z, 1.1)) * (0.9 + 0.2 * rng.next());
      f.a[i] = (0.62 - 0.26 * z) * (0.75 + 0.25 * rng.next());
      f.phase[i] = rng.next() * TWO_PI;
      f.freq[i] = 0.45 + 0.9 * rng.next();
      f.amp[i] = 5 + 24 * z * (0.6 + 0.4 * rng.next());
      f.wf[i] = 0.4 + 1.1 * z;
      f.cls[i] = Math.min(SNOW_CLASSES - 1, Math.floor(z * SNOW_CLASSES));
    }
    return f;
  };

  /** Advance the flakes by dt seconds at time t (wind and swirl are functions of t, so the field is deterministic for a fixed dt sequence). */
  kit.stepSnow = function (f, dt, t) {
    var wind = kit.windAt(t, 'snow');
    var n = f.n;
    var w = f.w;
    var h = f.h;
    var rng = f.rng;
    var swirlT = t * 0.33;
    for (var i = 0; i < n; i++) {
      var z = f.z[i];
      var r = f.r[i];
      var sway = Math.sin(f.phase[i] + t * f.freq[i]) * f.amp[i];
      var swirl = Math.sin(f.y[i] * 0.0021 + swirlT + f.x[i] * 0.0006) * SWIRL * (0.4 + z);
      var x = f.x[i] + (wind * f.wf[i] + sway + swirl) * dt;
      var y = f.y[i] + f.vy[i] * dt;
      var margin = r + 24;
      if (y > h + margin) {
        y = -margin - rng.next() * 60;
        x = rng.next() * w;
      }
      if (x > w + margin) x -= w + 2 * margin;
      else if (x < -margin) x += w + 2 * margin;
      f.x[i] = x;
      f.y[i] = y;
    }
  };

  /** A few huge pale crystals (design: six-armed, blurred, at the top of the snow sky). Fields x, y, r, vy, rot, spin, a, phase, freq, amp. */
  kit.createCrystals = function (rng, n, opts) {
    opts = opts || {};
    var w = opts.w || W;
    var h = opts.h || H;
    var f = { n: n, w: w, h: h, rng: rng, x: f32(n), y: f32(n), r: f32(n), vy: f32(n), rot: f32(n), spin: f32(n), a: f32(n), phase: f32(n), freq: f32(n), amp: f32(n) };
    for (var i = 0; i < n; i++) {
      f.x[i] = rng.next() * w;
      f.y[i] = rng.next() * h;
      f.r[i] = 150 + 110 * rng.next(); // the design's crystals are 400 - 500 px across, very pale and out of focus
      f.vy[i] = 70 + 50 * rng.next();
      f.rot[i] = rng.next() * TWO_PI;
      f.spin[i] = (rng.next() - 0.5) * 0.1;
      f.a[i] = 0.26 + 0.14 * rng.next();
      f.phase[i] = rng.next() * TWO_PI;
      f.freq[i] = 0.3 + 0.4 * rng.next();
      f.amp[i] = 10 + 14 * rng.next();
    }
    return f;
  };

  kit.stepCrystals = function (f, dt, t) {
    var wind = kit.windAt(t, 'snow');
    var rng = f.rng;
    for (var i = 0; i < f.n; i++) {
      var r = f.r[i];
      var x = f.x[i] + (wind * 1.3 + Math.sin(f.phase[i] + t * f.freq[i]) * f.amp[i]) * dt;
      var y = f.y[i] + f.vy[i] * dt;
      f.rot[i] += f.spin[i] * dt;
      if (y > f.h + r) {
        y = -r - rng.next() * 200;
        x = rng.next() * f.w;
      }
      if (x > f.w + r) x -= f.w + 2 * r;
      else if (x < -r) x += f.w + 2 * r;
      f.x[i] = x;
      f.y[i] = y;
    }
  };

  // ---- rain ---------------------------------------------------------------------------------------------------
  /**
   * Streaks sorted by depth z. Fields: x, y (head), z, len (stage px), vy (px/s), a (alpha), lw (width, stage px). b1 and b2 are the first indices of the
   * mid and the near group (drawn with one stroke each). opts.speed and opts.length scale the storm up.
   * `splash` is a pool of small rings near the bottom: x, y, age, life, r, live.
   */
  kit.createRain = function (rng, n, opts) {
    opts = opts || {};
    var w = opts.w || W;
    var h = opts.h || H;
    var speedMul = opts.speed || 1;
    var lenMul = opts.length || 1;
    var f = { n: n, w: w, h: h, rng: rng, x: f32(n), y: f32(n), z: f32(n), len: f32(n), vy: f32(n), a: f32(n), lw: f32(n), b1: 0, b2: 0, splash: null };
    var zs = f32(n);
    for (var i = 0; i < n; i++) zs[i] = rng.next();
    zs.sort();
    f.b1 = n;
    f.b2 = n;
    for (i = 0; i < n; i++) {
      var z = zs[i];
      if (f.b1 === n && z >= 0.38) f.b1 = i;
      if (f.b2 === n && z >= 0.74) f.b2 = i;
      f.z[i] = z;
      f.len[i] = (28 + 78 * z) * lenMul * (0.85 + 0.3 * rng.next());
      f.vy[i] = (1500 + 1250 * z) * speedMul * (0.92 + 0.16 * rng.next());
      f.a[i] = 0.16 + 0.3 * z;
      f.lw[i] = 0.9 + 1.7 * z;
      f.x[i] = rng.next() * w;
      f.y[i] = rng.next() * (h + f.len[i]) - f.len[i];
    }
    var ns = opts.splashes === undefined ? 0 : opts.splashes;
    f.splash = { n: ns, x: f32(ns), y: f32(ns), age: f32(ns), life: f32(ns), r: f32(ns), live: new Uint8Array(ns), chance: opts.splashChance || 0.03, top: h - 190, bottom: h - 24 };
    return f;
  };

  function spawnSplash(sp, rng, x) {
    for (var i = 0; i < sp.n; i++) {
      if (!sp.live[i]) {
        sp.live[i] = 1;
        sp.x[i] = x;
        sp.y[i] = sp.top + rng.next() * (sp.bottom - sp.top);
        sp.age[i] = 0;
        sp.life[i] = 0.28 + 0.22 * rng.next();
        sp.r[i] = 7 + 9 * rng.next();
        return true;
      }
    }
    return false;
  }
  kit.spawnSplash = spawnSplash;

  /** slant = dx/dy of the streaks (kit.slantAt). */
  kit.stepRain = function (f, dt, slant) {
    var n = f.n;
    var w = f.w;
    var h = f.h;
    var rng = f.rng;
    var sp = f.splash;
    for (var i = 0; i < n; i++) {
      var vy = f.vy[i];
      var y = f.y[i] + vy * dt;
      var x = f.x[i] + vy * slant * dt;
      if (y - f.len[i] > h) {
        y = -f.len[i] - rng.next() * 90;
        x = rng.next() * w;
        if (sp.n && f.z[i] > 0.38 && rng.next() < sp.chance) spawnSplash(sp, rng, x);
      }
      if (x > w + 40) x -= w + 80;
      else if (x < -40) x += w + 80;
      f.x[i] = x;
      f.y[i] = y;
    }
    for (i = 0; i < sp.n; i++) {
      if (!sp.live[i]) continue;
      sp.age[i] += dt;
      if (sp.age[i] >= sp.life[i]) sp.live[i] = 0;
    }
  };

  // ---- lightning (storm) --------------------------------------------------------------------------------------
  var FLASH_SLEW = 14; // flash level units per second at most: 0 -> 1 takes 71 ms (no hard step)
  var FLASH_LEN = 1.1; // s: a pulse is over after this
  var MAX_PULSES = 4;
  /** The full-sky flash never changes the picture by more than this (alpha of the white-blue overlay), well below the 0.1 luminance step of WCAG 2.3.1. */
  kit.FLASH_MAX_ALPHA = 0.1;

  /**
   * opts: minGap, maxGap (s between strikes, default 3 and 9), first (s before the first strike), maxPerSecond (default 2).
   * The limiter is the guarantee: a pulse starts only when fewer than maxPerSecond pulses started within the last second.
   * s.onset (optional callback(t)) is called at every pulse start (the tests use it).
   */
  kit.createLightning = function (rng, opts) {
    opts = opts || {};
    var minGap = Math.max(2.5, opts.minGap || 3);
    return {
      rng: rng,
      t: 0,
      next: opts.first !== undefined ? opts.first : 1.5 + rng.next() * 2.5,
      minGap: minGap,
      maxGap: Math.max(minGap + 0.5, opts.maxGap || 9),
      maxPerSecond: opts.maxPerSecond || 2,
      minPulseGap: 0.12,
      ring: new Float64Array(8).fill(-1e9),
      head: 0,
      pt0: new Float64Array(MAX_PULSES),
      ppeak: new Float64Array(MAX_PULSES),
      pstate: new Uint8Array(MAX_PULSES), // 0 free, 1 pending, 2 active
      level: 0,
      bolt: null,
      boltT0: -1,
      boltSeed: 0,
      strikes: 0,
      flashes: 0,
      blocked: 0,
      onset: null,
      w: opts.w || W,
      h: opts.h || H
    };
  };

  function allowOnset(s, t) {
    var count = 0;
    var last = -1e9;
    for (var i = 0; i < 8; i++) {
      var o = s.ring[i];
      if (t - o < 1.0) count++;
      if (o > last) last = o;
    }
    return count < s.maxPerSecond && t - last >= s.minPulseGap;
  }

  function addPulse(s, t0, peak) {
    for (var i = 0; i < MAX_PULSES; i++) {
      if (s.pstate[i] === 0) {
        s.pstate[i] = 1;
        s.pt0[i] = t0;
        s.ppeak[i] = peak;
        return true;
      }
    }
    return false;
  }

  /** Envelope of one pulse at tau seconds after its start: fast rise, exponential fall. 0 .. 1. */
  function pulseShape(tau) {
    if (tau < 0) return 0;
    if (tau < 0.06) return smoothstep(0, 0.06, tau);
    return Math.exp(-(tau - 0.06) / 0.2);
  }
  kit.pulseShape = pulseShape;

  function planStrike(s) {
    var rng = s.rng;
    addPulse(s, s.t, 1);
    if (rng.next() < 0.45) addPulse(s, s.t + 0.15 + rng.next() * 0.1, 0.55 + 0.25 * rng.next());
    s.strikes++;
    s.next = s.t + s.minGap + rng.next() * (s.maxGap - s.minGap);
    var x0 = 220 + rng.next() * (s.w - 440);
    var x1 = x0 + (rng.next() - 0.5) * 520;
    var y1 = 520 + rng.next() * 900;
    s.boltSeed = Math.floor(rng.next() * 1e9);
    s.bolt = kit.makeBolt(A.rng(s.boltSeed), x0, -30, x1, y1, {});
    s.boltT0 = -1;
  }

  /**
   * Advance by dt seconds. enabled = false (not a storm, reduced motion): no new strike, pending pulses are dropped and the level falls to 0.
   * Returns the flash level 0..1 (slew limited): multiply by FLASH_MAX_ALPHA for the sky overlay; the bolt is drawn with the level as its alpha.
   */
  kit.lightningUpdate = function (s, dt, enabled) {
    s.t += dt;
    var i;
    if (!enabled) {
      for (i = 0; i < MAX_PULSES; i++) s.pstate[i] = 0;
      s.bolt = null;
    } else if (s.t >= s.next) {
      planStrike(s);
    }
    var target = 0;
    for (i = 0; i < MAX_PULSES; i++) {
      var st = s.pstate[i];
      if (st === 0) continue;
      var tau = s.t - s.pt0[i];
      if (st === 1) {
        if (tau < 0) continue;
        if (allowOnset(s, s.pt0[i])) {
          s.ring[s.head] = s.pt0[i];
          s.head = (s.head + 1) & 7;
          s.pstate[i] = 2;
          s.flashes++;
          if (s.boltT0 < 0) s.boltT0 = s.pt0[i];
          if (typeof s.onset === 'function') s.onset(s.pt0[i]);
        } else {
          s.pstate[i] = 0;
          s.blocked++;
          continue;
        }
      }
      if (tau > FLASH_LEN) {
        s.pstate[i] = 0;
        continue;
      }
      var e = pulseShape(tau) * s.ppeak[i];
      if (e > target) target = e;
    }
    var maxStep = FLASH_SLEW * dt;
    var d = target - s.level;
    s.level += d > maxStep ? maxStep : d < -maxStep ? -maxStep : d;
    if (s.level < 0.002 && target === 0) s.level = 0;
    return s.level;
  };

  /** Make the next strike happen now (the limiter still applies). For the presenter and the tests. */
  kit.lightningStrikeNow = function (s) {
    planStrike(s);
  };

  /**
   * A branching bolt from (x0, y0) to (x1, y1): midpoint displacement for the trunk, branches and twigs.
   * Returns {polys: [{pts: Float32Array [x, y, x, y ...], w: 1 | 2 | 3}], points}. w is the width class (1 = trunk).
   */
  kit.makeBolt = function (rng, x0, y0, x1, y1, opts) {
    opts = opts || {};
    var levels = opts.levels || 6;
    var polys = [];
    var points = 0;

    function build(ax, ay, bx, by, lv, jitter) {
      var pts = [ax, ay, bx, by];
      for (var l = 0; l < lv; l++) {
        var out = [pts[0], pts[1]];
        for (var i = 0; i + 3 < pts.length; i += 2) {
          var px = pts[i];
          var py = pts[i + 1];
          var qx = pts[i + 2];
          var qy = pts[i + 3];
          var dx = qx - px;
          var dy = qy - py;
          var len = Math.sqrt(dx * dx + dy * dy) || 1;
          var off = (rng.next() * 2 - 1) * jitter * len;
          out.push((px + qx) / 2 - (dy / len) * off, (py + qy) / 2 + (dx / len) * off, qx, qy);
        }
        pts = out;
      }
      return pts;
    }

    function addPoly(pts, w) {
      polys.push({ pts: new Float32Array(pts), w: w });
      points += pts.length / 2;
    }

    var trunk = build(x0, y0, x1, y1, levels, 0.22);
    addPoly(trunk, 1);
    var total = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
    var baseAngle = Math.atan2(y1 - y0, x1 - x0);
    var count = trunk.length / 2;
    for (var i = 4; i < count - 3; i += 1) {
      if (rng.next() > 0.075) continue;
      var bx = trunk[i * 2];
      var by = trunk[i * 2 + 1];
      var ang = baseAngle + (rng.next() < 0.5 ? -1 : 1) * (0.35 + rng.next() * 0.6);
      var blen = total * (0.1 + rng.next() * 0.16);
      var ex = bx + Math.cos(ang) * blen;
      var ey = by + Math.sin(ang) * blen;
      var branch = build(bx, by, ex, ey, 4, 0.26);
      addPoly(branch, 2);
      if (rng.next() < 0.5) {
        var k = 2 * Math.floor(branch.length / 4);
        var tang = ang + (rng.next() < 0.5 ? -1 : 1) * (0.4 + rng.next() * 0.5);
        var tlen = blen * (0.3 + rng.next() * 0.3);
        addPoly(build(branch[k], branch[k + 1], branch[k] + Math.cos(tang) * tlen, branch[k + 1] + Math.sin(tang) * tlen, 3, 0.28), 3);
      }
    }
    return { polys: polys, points: points };
  };

  // ---- stars and shooting stars -------------------------------------------------------------------------------
  /**
   * Night stars. Fields: x, y, r (stage px), phase, freq (rad/s), base (peak alpha), tint (0 blue .. 1 warm), glint (Uint8Array: 1 for the few big ones with spikes).
   * More stars near the top (the horizon glow hides the low ones).
   */
  kit.createStars = function (rng, n, opts) {
    opts = opts || {};
    var w = opts.w || W;
    var h = opts.h || H;
    var f = { n: n, w: w, h: h, x: f32(n), y: f32(n), r: f32(n), phase: f32(n), freq: f32(n), base: f32(n), tint: f32(n), glint: new Uint8Array(n) };
    for (var i = 0; i < n; i++) {
      var v = Math.pow(rng.next(), 1.35);
      f.x[i] = rng.next() * w;
      f.y[i] = v * h;
      var big = rng.next() < 0.06;
      f.glint[i] = big ? 1 : 0;
      f.r[i] = big ? 3.4 + 2.2 * rng.next() : 1.3 + 1.7 * Math.pow(rng.next(), 2);
      f.phase[i] = rng.next() * TWO_PI;
      f.freq[i] = 0.7 + 2.0 * rng.next();
      f.base[i] = (big ? 0.85 : 0.35 + 0.5 * rng.next()) * (1 - 0.45 * v);
      f.tint[i] = rng.next();
    }
    return f;
  };

  /** Alpha of star i at time t: a slow twinkle between 24 % and 100 % of its base. */
  kit.starAlpha = function (f, i, t) {
    return f.base[i] * (0.62 + 0.38 * Math.sin(f.phase[i] + f.freq[i] * t));
  };

  /** Rare shooting stars: one at a time, a long gap between them, none unless enabled. */
  kit.createShooters = function (rng, opts) {
    opts = opts || {};
    return {
      rng: rng,
      t: 0,
      next: opts.first !== undefined ? opts.first : 5 + rng.next() * 8,
      minGap: opts.minGap || 16,
      maxGap: opts.maxGap || 42,
      active: false,
      age: 0,
      life: 0,
      x: 0,
      y: 0,
      dx: 0,
      dy: 0,
      speed: 0,
      len: 0,
      count: 0,
      w: opts.w || W,
      h: opts.h || H
    };
  };

  kit.stepShooters = function (s, dt, enabled) {
    s.t += dt;
    if (!enabled) {
      s.active = false;
      return;
    }
    if (s.active) {
      s.age += dt;
      s.x += s.dx * s.speed * dt;
      s.y += s.dy * s.speed * dt;
      if (s.age >= s.life) s.active = false;
    } else if (s.t >= s.next) {
      var rng = s.rng;
      var ang = 0.35 + rng.next() * 0.45; // below the horizontal, heading left
      s.dx = -Math.cos(ang);
      s.dy = Math.sin(ang);
      s.x = s.w * (0.45 + 0.5 * rng.next());
      s.y = s.h * (0.02 + 0.2 * rng.next());
      s.speed = 1500 + 800 * rng.next();
      s.life = 0.55 + 0.3 * rng.next();
      s.len = 230 + 150 * rng.next();
      s.age = 0;
      s.active = true;
      s.count++;
      s.next = s.t + s.minGap + rng.next() * (s.maxGap - s.minGap);
    }
  };

  /** Brightness envelope of the active shooting star (fade in, fade out), 0 when none. */
  kit.shooterAlpha = function (s) {
    if (!s.active) return 0;
    var u = s.age / s.life;
    return smoothstep(0, 0.15, u) * (1 - smoothstep(0.55, 1, u));
  };

  // ---- cloud banks (haze) --------------------------------------------------------------------------------------
  /**
   * Procedural alpha of one cloud bank, u across and v down, both 0..1: soft lumpy body, fades to nothing at every edge (so banks can drift and wrap
   * without a seam). seed picks the pattern.
   */
  kit.cloudAlpha = function (u, v, seed) {
    var n = fbm(u * 5.0, v * 2.6, seed, 5);
    var core = smoothstep(0.4, 0.78, n);
    var edgeX = smoothstep(0, 0.22, u) * smoothstep(0, 0.22, 1 - u);
    var dv = Math.abs(v - 0.5) * 2;
    var edgeY = Math.pow(Math.max(0, 1 - dv * dv), 1.3);
    return core * edgeX * edgeY;
  };

  /**
   * n banks spread over the height. Fields: x (centre), y (centre), w, h (stage px), vx (own drift px/s, signed), a (alpha), spr (sprite variant 0..variants-1), flip (Uint8Array).
   * opts: speed [min, max], alpha [min, max], width [min, max], height (fraction of the width, [min, max]), variants.
   */
  kit.layoutBanks = function (rng, n, opts) {
    opts = opts || {};
    var sp = opts.speed || [4, 12];
    var al = opts.alpha || [0.1, 0.2];
    var wr = opts.width || [1000, 1900];
    var hr = opts.height || [0.28, 0.48]; // height as a fraction of the width
    var variants = opts.variants || 3;
    var w = opts.w || W;
    var h = opts.h || H;
    var f = { n: n, w: w, h: h, x: f32(n), y: f32(n), bw: f32(n), bh: f32(n), vx: f32(n), a: f32(n), spr: new Uint8Array(n), flip: new Uint8Array(n) };
    for (var i = 0; i < n; i++) {
      var slot = (i + 0.5) / n;
      f.y[i] = h * (0.04 + 0.92 * slot) + (rng.next() - 0.5) * h * 0.08;
      f.bw[i] = wr[0] + (wr[1] - wr[0]) * rng.next();
      f.bh[i] = f.bw[i] * (hr[0] + (hr[1] - hr[0]) * rng.next());
      f.x[i] = rng.next() * w;
      f.vx[i] = (sp[0] + (sp[1] - sp[0]) * rng.next()) * (rng.next() < 0.7 ? 1 : -0.6);
      f.a[i] = al[0] + (al[1] - al[0]) * rng.next();
      f.spr[i] = Math.floor(rng.next() * variants) % variants;
      f.flip[i] = rng.next() < 0.5 ? 1 : 0;
    }
    return f;
  };

  /** Drift the banks; windMul scales the own drift (storm clouds run faster), `wind` is the shared lateral wind in px/s. */
  kit.stepBanks = function (f, dt, wind, windMul) {
    for (var i = 0; i < f.n; i++) {
      var half = f.bw[i] / 2;
      var x = f.x[i] + (f.vx[i] * windMul + wind * 0.5) * dt;
      if (x - half > f.w) x -= f.w + f.bw[i];
      else if (x + half < 0) x += f.w + f.bw[i];
      f.x[i] = x;
    }
  };
})(window.AION);
