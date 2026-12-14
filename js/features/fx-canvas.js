/**
 * Sky effects 2/8 (area fx): the runtime glue of AION.fxkit.
 *
 *   K.defineEffect(def) -> renderer     turns an effect definition into a renderer for AION.fx.register (registered at READY time, in file order)
 *       def = { id, seed?, target(wx, daypart) -> 0..1, build(env) -> state, step?(state, dt, env), draw(ctx, state, env), release?(state), count?(state) }
 *       env = { wx, daypart, night, quality, low, w, h, k (= w / 1920), t, level, dt, live, rng, count(base) }
 *   The factory owns what every effect needs and the core host does not give: the first scene (the host never calls setScene for a renderer that
 *   registered before its canvas existed), a short fade when the weather changes, reduced motion (one still pose, no flash), fx = off (the old bitmap
 *   is cleared, memory is released), a deterministic still for QA mode (seeded rng, no history), quality changes, and read-only stats for the tests.
 *   K.sprite(key, w, h, paint)          a cached offscreen canvas, painted procedurally ONCE (nothing is loaded from a file: an image from file://
 *                                       would taint the host canvas and getImageData would throw)
 *   K.paintSoftDisc / paintGlow / paintCrystal / paintCloud   the painters the effects share
 *   K.motionReduced()                   the in-app setting or the OS setting, cached (store 'reduced' + matchMedia change events)
 *   K.status()                          {scene, quality, canvas, effects: {id: info}} for the tests
 */
(function (A) {
  'use strict';

  var K = A.fxkit;
  var FADE_S = 0.6; // seconds for an effect to fade in or out when the weather changes
  var RELEASE_S = 10; // an effect that has been off for this long frees its state
  var effects = {};
  K.effects = effects;

  // ---- reduced motion (cached) -----------------------------------------------------------------------------------
  var mq = null;
  var reduced = false;
  var motionReady = false;

  function readReduced() {
    reduced = !!((A.store && A.store.get('reduced')) || (mq && mq.matches));
  }

  function initMotion() {
    if (motionReady) return;
    motionReady = true;
    try {
      mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    } catch (err) {
      mq = null;
    }
    if (mq) {
      if (typeof mq.addEventListener === 'function') mq.addEventListener('change', readReduced);
      else if (typeof mq.addListener === 'function') mq.addListener(readReduced);
    }
    if (A.store && typeof A.store.on === 'function') A.store.on('reduced', readReduced);
    readReduced();
  }

  /** True when the in-app setting or the OS asks for reduced motion (QA mode is handled by the host: it only calls still()). */
  K.motionReduced = function () {
    initMotion();
    return reduced;
  };

  // ---- offscreen sprites ---------------------------------------------------------------------------------------------
  var sprites = {};

  K.makeCanvas = function (w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };

  /** A cached offscreen canvas of w x h painted once by paint(ctx2d, w, h). */
  K.sprite = function (key, w, h, paint) {
    var s = sprites[key];
    if (!s) {
      s = K.makeCanvas(w, h);
      paint(s.getContext('2d'), w, h);
      sprites[key] = s;
    }
    return s;
  };
  K.spriteCount = function () { return Object.keys(sprites).length; };

  /** rgb is the string "r, g, b". A blob: bright plateau, then a soft edge. hardness 0..1 (1 = crisp edge, 0 = almost all edge). */
  K.paintSoftDisc = function (g, size, hardness, rgb) {
    var c = size / 2;
    var gr = g.createRadialGradient(c, c, 0, c, c, c);
    var p = 0.22 + 0.5 * Math.max(0, Math.min(1, hardness)); // where the plateau ends
    gr.addColorStop(0, 'rgba(' + rgb + ', 1)');
    gr.addColorStop(p * 0.6, 'rgba(' + rgb + ', 0.93)');
    gr.addColorStop(p, 'rgba(' + rgb + ', 0.68)');
    gr.addColorStop(p + (1 - p) * 0.5, 'rgba(' + rgb + ', 0.22)');
    gr.addColorStop(p + (1 - p) * 0.8, 'rgba(' + rgb + ', 0.05)');
    gr.addColorStop(1, 'rgba(' + rgb + ', 0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
  };

  /** A smooth halo: bright centre falling off like a gaussian (many stops, no visible ring). */
  K.paintGlow = function (g, size, rgb) {
    var c = size / 2;
    var gr = g.createRadialGradient(c, c, 0, c, c, c);
    var stops = [[0, 1], [0.1, 0.72], [0.22, 0.42], [0.38, 0.2], [0.55, 0.08], [0.75, 0.02], [1, 0]];
    for (var i = 0; i < stops.length; i++) gr.addColorStop(stops[i][0], 'rgba(' + rgb + ', ' + stops[i][1] + ')');
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
  };

  /** A six-armed crystal with side branches, drawn small and blurred (the design has huge pale out-of-focus ones; the sprite is scaled up about 7 times). */
  K.paintCrystal = function (g, size, rgb) {
    var tmp = K.makeCanvas(size, size);
    var t = tmp.getContext('2d');
    var c = size / 2;
    t.translate(c, c);
    t.strokeStyle = 'rgb(' + rgb + ')';
    t.lineCap = 'round';
    var arm = size * 0.44;
    for (var a = 0; a < 6; a++) {
      t.save();
      t.rotate((a * Math.PI) / 3);
      t.lineWidth = size * 0.05;
      t.beginPath();
      t.moveTo(0, 0);
      t.lineTo(arm, 0);
      t.stroke();
      t.lineWidth = size * 0.034;
      for (var b = 1; b <= 3; b++) {
        var px = (arm * b) / 3.6;
        var len = arm * (0.36 - 0.075 * b);
        t.beginPath();
        t.moveTo(px, 0);
        t.lineTo(px + len * 0.6, len);
        t.moveTo(px, 0);
        t.lineTo(px + len * 0.6, -len);
        t.stroke();
      }
      t.restore();
    }
    if ('filter' in g) {
      g.filter = 'blur(' + size * 0.02 + 'px)';
      g.drawImage(tmp, 0, 0);
      g.drawImage(tmp, 0, 0);
      g.filter = 'none';
    } else {
      g.drawImage(tmp, 0, 0);
    }
  };

  /** A cloud bank: lumpy alpha from kit.cloudAlpha painted as one flat colour (rgb "r, g, b"), alpha scaled by `gain`. */
  K.paintCloud = function (g, w, h, rgb, seed, gain) {
    var img = g.createImageData(w, h);
    var data = img.data;
    var parts = rgb.split(',');
    var r = parseInt(parts[0], 10);
    var gg = parseInt(parts[1], 10);
    var b = parseInt(parts[2], 10);
    var p = 0;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var a = K.cloudAlpha((x + 0.5) / w, (y + 0.5) / h, seed) * gain;
        data[p++] = r;
        data[p++] = gg;
        data[p++] = b;
        data[p++] = Math.round(255 * (a > 1 ? 1 : a));
      }
    }
    g.putImageData(img, 0, 0);
  };

  /** Three variants of a cloud bank in one flat colour (rgb "r, g, b"); `tag` names the look in the cache. */
  K.bankSprites = function (tag, rgb, gain) {
    var out = [];
    function one(v) {
      return K.sprite('bank:' + tag + ':' + v, 256, 96, function (g, w, h) { K.paintCloud(g, w, h, rgb, 11 + v * 37, gain); });
    }
    for (var v = 0; v < 3; v++) out.push(one(v));
    return out;
  };

  /** Draw the banks of K.layoutBanks (stage px) with sprites from bankSprites; k = canvas px per stage px; alpha = level of the effect. */
  K.drawBanks = function (ctx, f, spr, k, alpha) {
    for (var i = 0; i < f.n; i++) {
      var w = f.bw[i] * k;
      var h = f.bh[i] * k;
      ctx.globalAlpha = f.a[i] * alpha;
      ctx.drawImage(spr[f.spr[i]], f.x[i] * k - w / 2, f.y[i] * k - h / 2, w, h);
    }
  };

  /** A band of mist along the bottom: a 4 x 64 vertical gradient sprite (transparent at the top, rgba(rgb, a) at the bottom) stretched over the canvas. */
  K.drawMist = function (ctx, w, h, rgb, a, from) {
    var spr = K.sprite('mist:' + rgb, 4, 64, function (g, sw, sh) {
      var gr = g.createLinearGradient(0, 0, 0, sh);
      gr.addColorStop(0, 'rgba(' + rgb + ', 0)');
      gr.addColorStop(0.6, 'rgba(' + rgb + ', 0.45)');
      gr.addColorStop(1, 'rgba(' + rgb + ', 1)');
      g.fillStyle = gr;
      g.fillRect(0, 0, sw, sh);
    });
    ctx.globalAlpha = a;
    ctx.drawImage(spr, 0, h * from, w, h * (1 - from));
  };

  // ---- the effect factory --------------------------------------------------------------------------------------------
  function clearHost() {
    var c = A.fx && A.fx.canvas;
    if (!c || typeof c.getContext !== 'function') return;
    var g = c.getContext('2d');
    if (g) g.clearRect(0, 0, c.width, c.height);
  }

  K.defineEffect = function (def) {
    var inst = {
      wx: 'clear',
      daypart: 'day',
      quality: 'high',
      known: false,
      target: 0,
      level: 0,
      state: null,
      stateKey: '',
      stateStill: false,
      t: 0,
      idle: 0,
      builds: 0,
      frames: 0,
      stills: 0,
      w: 0,
      h: 0
    };
    var env = { wx: 'clear', daypart: 'day', night: false, quality: 'high', low: false, w: 0, h: 0, k: 0.5, t: 0, level: 0, dt: 0, live: true, rng: null, count: null };
    env.count = function (base) { return K.scaleCount(base, env.w, env.h, env.quality); };

    function drop() {
      if (inst.state && typeof def.release === 'function') def.release(inst.state);
      inst.state = null;
      inst.stateKey = '';
      inst.stateStill = false;
    }

    function apply(wx, daypart, quality) {
      var first = !inst.known;
      inst.wx = wx || inst.wx;
      inst.daypart = daypart || inst.daypart;
      if (quality) inst.quality = quality;
      inst.known = true;
      inst.target = inst.quality === 'off' ? 0 : def.target(inst.wx, inst.daypart);
      if (first) inst.level = inst.target; // the first scene of the page is there at once, only later changes fade
      if (inst.quality === 'off') {
        drop();
        inst.level = 0;
        clearHost();
      }
    }

    /** The host calls setScene for renderers that register after its canvas exists; one that registered earlier asks the host itself. */
    function ensureScene() {
      if (inst.known) return;
      var s = A.fx && A.fx.scene;
      apply(s && s.wx, s && s.daypart, A.store && A.store.get('fx'));
    }

    /** Build the state when there is none, when the canvas or the quality changed, or when `rebuild` asks for a fresh one (a still starts from the seed). */
    function ensureState(w, h, rebuild) {
      var key = inst.quality + ':' + w + 'x' + h;
      if (rebuild || (inst.state && inst.stateKey !== key)) drop();
      if (inst.state) return;
      env.wx = inst.wx;
      env.daypart = inst.daypart;
      env.night = inst.daypart === 'night';
      env.quality = inst.quality;
      env.low = inst.quality === 'low';
      env.w = w;
      env.h = h;
      env.k = w / K.W;
      env.t = 0;
      env.rng = A.rng('fx:' + (def.seed || def.id) + ':' + inst.quality);
      inst.state = def.build(env);
      inst.stateKey = key;
      inst.builds++;
    }

    function advance(ctx, dt, w, h, forceStill) {
      if (inst.quality === 'off') return;
      var live = !forceStill && !K.motionReduced();
      if (!live) {
        inst.level = inst.target;
      } else if (inst.level !== inst.target) {
        var step = dt / FADE_S;
        inst.level = inst.level < inst.target ? Math.min(inst.target, inst.level + step) : Math.max(inst.target, inst.level - step);
      }
      if (inst.level <= 0.001) {
        inst.level = 0;
        if (inst.state) {
          inst.idle += dt;
          if (inst.idle > RELEASE_S) drop();
        }
        return;
      }
      inst.idle = 0;
      var wantStill = !live;
      // QA stills never depend on history (always from the seed); reduced motion starts its one pose from the seed when it begins and then keeps it
      var rebuild = wantStill && (forceStill || !inst.stateStill);
      if (rebuild) inst.t = 0;
      ensureState(w, h, rebuild);
      inst.stateStill = wantStill;
      inst.w = w;
      inst.h = h;
      env.wx = inst.wx;
      env.daypart = inst.daypart;
      env.night = inst.daypart === 'night';
      env.live = live;
      env.dt = dt;
      if (live) {
        inst.t += dt;
        env.t = inst.t;
        env.level = inst.level;
        if (typeof def.step === 'function') def.step(inst.state, dt, env);
      } else {
        env.t = 0;
        env.level = inst.level;
      }
      ctx.save();
      def.draw(ctx, inst.state, env);
      ctx.restore();
    }

    var renderer = {
      id: def.id,
      setScene: function (wx, daypart, quality) { apply(wx, daypart, quality); },
      frame: function (ctx, dtMs, w, h) {
        ensureScene();
        inst.frames++;
        var dt = dtMs > 0 ? Math.min(dtMs, 50) / 1000 : 0;
        advance(ctx, dt, w, h, false);
      },
      still: function (ctx, w, h) {
        ensureScene();
        inst.stills++;
        advance(ctx, 0, w, h, true);
      },
      stop: function () {
        drop();
        inst.level = 0;
      },
      /** Read-only numbers for the tests (and nothing else). */
      info: function () {
        var n = 0;
        if (inst.state) n = typeof def.count === 'function' ? def.count(inst.state) : inst.state.count || 0;
        return {
          id: def.id,
          wx: inst.wx,
          daypart: inst.daypart,
          quality: inst.quality,
          target: inst.target,
          level: inst.level,
          active: inst.level > 0,
          particles: n,
          builds: inst.builds,
          frames: inst.frames,
          stills: inst.stills,
          w: inst.w,
          h: inst.h,
          t: inst.t,
          still: inst.stateStill
        };
      },
      /** The state object (tests only). */
      peek: function () { return inst.state; }
    };
    effects[def.id] = renderer;
    A.ready(function () {
      initMotion();
      if (A.fx && typeof A.fx.register === 'function') A.fx.register(renderer);
    });
    return renderer;
  };

  K.status = function () {
    var out = { scene: A.fx ? A.fx.scene : null, quality: A.store ? A.store.get('fx') : null, canvas: null, reduced: K.motionReduced(), effects: {} };
    var c = A.fx && A.fx.canvas;
    if (c) out.canvas = { w: c.width, h: c.height, hidden: c.hidden };
    Object.keys(effects).forEach(function (id) { out.effects[id] = effects[id].info(); });
    return out;
  };
})(window.AION);
