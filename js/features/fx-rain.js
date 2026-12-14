/**
 * Sky effects: RAIN (PROPOSAL: Figma has no rain sky). Thin streaks in three depth groups (one stroke call each), slanted by a slowly changing wind,
 * with small splash rings near the bottom edge, drifting grey-blue cloud banks behind them and a band of mist along the bottom.
 * The sky colour itself (darker, cooler) comes from the static layers of fx-sky.css; this file draws what moves.
 * Day and night differ in colour. Still frame: the streaks as seeded, no motion.
 */
(function (A) {
  'use strict';

  var K = A.fxkit;
  var BASE_DROPS = 640; // at the full-quality canvas
  var BASE_SPLASHES = 26;
  var STREAK_DAY = '214, 228, 246';
  var STREAK_NIGHT = '164, 188, 228';
  var BANK_DAY = '116, 134, 158';
  var BANK_NIGHT = '24, 38, 72';
  var ALPHA = [0.2, 0.3, 0.42]; // far, mid, near streaks

  /**
   * Shared by rain and storm: the three-group streak drawing and the splash rings.
   * A streak is a thin rectangle under a shear transform (x' = x - slant * y maps a vertical rectangle to a leaning one), and all rectangles of a depth
   * group go into ONE path and ONE fill: stroking hundreds of separate lines costs several times more (every line is converted to an outline first).
   */
  K.drawRain = function (ctx, f, k, level, rgb, alphaMul, slant) {
    var starts = [0, f.b1, f.b2, f.n];
    ctx.fillStyle = 'rgb(' + rgb + ')';
    ctx.setTransform(1, 0, slant, 1, 0, 0);
    for (var g = 0; g < 3; g++) {
      var from = starts[g];
      var to = starts[g + 1];
      if (to <= from) continue;
      var lw = (g === 0 ? 1.1 : g === 1 ? 1.8 : 2.8) * k * 2; // stage px of width * k; at least about 1 canvas px
      var al = ALPHA[g] * alphaMul * level;
      if (lw < 1) {
        al *= lw;
        lw = 1;
      }
      // text-safe: the streaks are brighter than the sky, so over the header and the tab bar (the top of the stage) they are dimmed in four steps
      for (var b = 0; b < 4; b++) {
        ctx.globalAlpha = Math.min(1, al * K.SAFE_MUL[b]);
        ctx.beginPath();
        var any = false;
        for (var i = from; i < to; i++) {
          var yc = f.y[i] - f.len[i] * 0.5;
          if (K.safeBand(yc) !== b) continue;
          var y = f.y[i] * k;
          ctx.rect(f.x[i] * k - slant * y - lw / 2, y - f.len[i] * k, lw, f.len[i] * k);
          any = true;
        }
        if (any) ctx.fill();
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var sp = f.splash;
    if (sp.n) {
      ctx.strokeStyle = 'rgb(' + rgb + ')';
      ctx.lineWidth = Math.max(1, 1.6 * k * 2);
      for (var j = 0; j < sp.n; j++) {
        if (!sp.live[j]) continue;
        var p = sp.age[j] / sp.life[j];
        var fade = 1 - p;
        ctx.globalAlpha = 0.34 * fade * fade * level * alphaMul;
        var rx = sp.r[j] * (0.35 + 0.65 * p) * k;
        ctx.beginPath();
        ctx.ellipse(sp.x[j] * k, sp.y[j] * k, rx, rx * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  };

  K.defineEffect({
    id: 'rain',
    target: function (wx) { return wx === 'rain' ? 1 : 0; },

    build: function (env) {
      var n = env.count(BASE_DROPS);
      var ns = env.count(BASE_SPLASHES);
      return {
        count: n,
        rain: K.createRain(env.rng, n, { splashes: ns, splashChance: 0.035 }),
        banks: K.layoutBanks(env.rng, 3, { speed: [8, 20], alpha: [0.18, 0.3], width: [1100, 1800], height: [0.22, 0.34] }),
        sprD: null,
        sprN: null
      };
    },

    step: function (s, dt, env) {
      K.stepRain(s.rain, dt, K.slantAt(env.t, 'rain'));
      K.stepBanks(s.banks, dt, K.windAt(env.t, 'rain'), 1.6);
    },

    draw: function (ctx, s, env) {
      var night = env.night;
      var spr = night ? (s.sprN = s.sprN || K.bankSprites('rain:n', BANK_NIGHT, 1)) : (s.sprD = s.sprD || K.bankSprites('rain:d', BANK_DAY, 1));
      K.drawBanks(ctx, s.banks, spr, env.k, env.level);
      K.drawMist(ctx, env.w, env.h, night ? '70, 96, 140' : '168, 188, 208', (night ? 0.16 : 0.22) * env.level, 0.74);
      K.drawRain(ctx, s.rain, env.k, env.level, night ? STREAK_NIGHT : STREAK_DAY, 1, env.live ? K.slantAt(env.t, 'rain') : K.slantAt(0, 'rain'));
    }
  });
})(window.AION);
