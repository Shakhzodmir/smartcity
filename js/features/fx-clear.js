/**
 * Sky effects: CLEAR (the design has a clear sky: blue photo with white clouds; nothing animated there). A very subtle shimmer so that the sky is
 * alive but never busy: two wide diagonal light shafts that breathe and sway slowly, and a few light motes that float up and twinkle.
 * Day: warm white. Night: cool blue-white and fainter (the stars and the moon are the night effect, fx-night.js).
 * Still frame: shafts and motes as seeded. Every alpha stays below 0.06 (shafts) and 0.35 (motes).
 */
(function (A) {
  'use strict';

  var K = A.fxkit;
  var BASE_MOTES = 46;
  var DAY = '255, 250, 236';
  var NIGHT = '176, 198, 255';

  function shaftSprite(night) {
    var rgb = night ? NIGHT : DAY;
    return K.sprite('clear:shaft:' + (night ? 'n' : 'd'), 64, 64, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, 'rgba(' + rgb + ', 0)');
      gr.addColorStop(0.5, 'rgba(' + rgb + ', 1)');
      gr.addColorStop(1, 'rgba(' + rgb + ', 0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      // soft ends: keep only what a vertical gradient (clear at both ends) lets through
      var v = g.createLinearGradient(0, 0, 0, h);
      v.addColorStop(0, 'rgba(0, 0, 0, 0)');
      v.addColorStop(0.2, 'rgba(0, 0, 0, 1)');
      v.addColorStop(0.8, 'rgba(0, 0, 0, 1)');
      v.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = v;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
    });
  }

  function moteSprite(night) {
    var rgb = night ? NIGHT : DAY;
    return K.sprite('clear:mote:' + (night ? 'n' : 'd'), 16, 16, function (g, w) { K.paintSoftDisc(g, w, 0.5, rgb); });
  }

  K.defineEffect({
    id: 'clear',
    target: function (wx) { return wx === 'clear' ? 1 : 0; },

    build: function (env) {
      var rng = env.rng;
      var n = env.count(BASE_MOTES);
      var m = { n: n, x: new Float32Array(n), y: new Float32Array(n), r: new Float32Array(n), vy: new Float32Array(n), phase: new Float32Array(n), freq: new Float32Array(n), a: new Float32Array(n), rng: rng };
      for (var i = 0; i < n; i++) {
        m.x[i] = rng.next() * K.W;
        m.y[i] = rng.next() * K.H;
        m.r[i] = 2 + 4 * rng.next();
        m.vy[i] = -(6 + 16 * rng.next()); // drifts slowly upwards
        m.phase[i] = rng.next() * 6.283;
        m.freq[i] = 0.5 + 1.4 * rng.next();
        m.a[i] = 0.12 + 0.22 * rng.next();
      }
      var shafts = [];
      for (i = 0; i < 2; i++) {
        shafts.push({ x: K.W * (0.28 + 0.36 * i) + (rng.next() - 0.5) * 200, w: 190 + 110 * rng.next(), phase: rng.next() * 6.283, drift: 0.04 + 0.04 * rng.next(), a: 0.038 + 0.02 * rng.next() });
      }
      return { count: n + shafts.length, motes: m, shafts: shafts };
    },

    step: function (s, dt, env) {
      var m = s.motes;
      for (var i = 0; i < m.n; i++) {
        var y = m.y[i] + m.vy[i] * dt;
        if (y < -20) {
          y = K.H + 20;
          m.x[i] = m.rng.next() * K.W;
        }
        m.y[i] = y;
        m.x[i] += Math.sin(m.phase[i] + env.t * 0.31) * 9 * dt;
      }
    },

    draw: function (ctx, s, env) {
      var night = env.night;
      var k = env.k;
      var t = env.t;
      var lvl = env.level * (night ? 0.7 : 1);
      var shaft = shaftSprite(night);
      var i;
      // light shafts: a wide band rotated about 22 degrees, long enough to cross the whole stage
      var len = 3400 * k;
      for (i = 0; i < s.shafts.length; i++) {
        var sh = s.shafts[i];
        var breathe = 0.6 + 0.4 * Math.sin(t * 0.13 + sh.phase);
        var sway = Math.sin(t * sh.drift + sh.phase) * 90;
        var wd = sh.w * k;
        ctx.globalAlpha = sh.a * breathe * lvl;
        ctx.setTransform(1, 0, 0, 1, (sh.x + sway + K.W * 0.25) * k, K.H * 0.3 * k);
        ctx.rotate(0.38); // leans like "/": light from the upper right
        ctx.drawImage(shaft, -wd / 2, -len / 2, wd, len);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // motes
      var spr = moteSprite(night);
      var m = s.motes;
      for (i = 0; i < m.n; i++) {
        var tw = 0.55 + 0.45 * Math.sin(m.phase[i] + t * m.freq[i]);
        var d = Math.max(1.6, m.r[i] * 2 * k);
        ctx.globalAlpha = m.a[i] * tw * lvl * (night ? 0.8 : 1);
        ctx.drawImage(spr, m.x[i] * k - d / 2, m.y[i] * k - d / 2, d, d);
      }
    }
  });
})(window.AION);
