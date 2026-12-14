/**
 * Sky effects: STORM (PROPOSAL: Figma has no storm sky). Heavier, faster, steeper rain with gusts, dark fast cloud banks, and lightning.
 *
 * SAFE by construction (kit.createLightning): at most 2 flash onsets in any 1 s window (a strike is 1 or 2 pulses, strikes are at least 3 s apart),
 * the flash level is slew limited (no hard step), the full-sky overlay never exceeds alpha 0.1 (a luminance step far below the 0.1 of WCAG 2.3.1),
 * and under reduced motion (in-app or OS) and in the QA still there is no flash and no bolt at all: the lightning state is not even advanced.
 * A flash = a faint white-blue overlay on the whole canvas, a glow where the bolt starts, and a branching bolt drawn with three strokes (glow, body, core).
 */
(function (A) {
  'use strict';

  var K = A.fxkit;
  var BASE_DROPS = 980;
  var BASE_SPLASHES = 38;
  var STREAK_DAY = '204, 218, 240';
  var STREAK_NIGHT = '154, 178, 222';
  var BANK_DAY = '40, 46, 68';
  var BANK_NIGHT = '8, 12, 30';
  var FLASH_RGB = '214, 226, 255';

  function glowSprite() {
    return K.sprite('storm:glow', 128, 128, function (g, w) { K.paintGlow(g, w, '226, 234, 255'); });
  }

  function drawBolt(ctx, bolt, k, level) {
    var passes = [[15, 0.1], [6.5, 0.3], [2.4, 0.95]]; // stage px of width and alpha: soft glow, body, white core
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var p = 0; p < passes.length; p++) {
      ctx.strokeStyle = p === 2 ? 'rgb(246, 249, 255)' : 'rgb(' + FLASH_RGB + ')';
      ctx.globalAlpha = passes[p][1] * level;
      for (var q = 0; q < bolt.polys.length; q++) {
        var poly = bolt.polys[q];
        var cls = poly.w;
        ctx.lineWidth = Math.max(1, (passes[p][0] * k * 2) / cls);
        var pts = poly.pts;
        ctx.beginPath();
        ctx.moveTo(pts[0] * k, pts[1] * k);
        for (var i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] * k, pts[i + 1] * k);
        ctx.stroke();
      }
    }
  }

  K.defineEffect({
    id: 'storm',
    target: function (wx) { return wx === 'storm' ? 1 : 0; },

    build: function (env) {
      var n = env.count(BASE_DROPS);
      var ns = env.count(BASE_SPLASHES);
      return {
        count: n,
        rain: K.createRain(env.rng, n, { speed: 1.28, length: 1.3, splashes: ns, splashChance: 0.045 }),
        banks: K.layoutBanks(env.rng, 4, { speed: [22, 52], alpha: [0.28, 0.42], width: [1200, 2000], height: [0.22, 0.34] }),
        lightning: K.createLightning(env.rng, { minGap: 3.2, maxGap: 9, first: 1.6 + env.rng.next() * 1.8 }),
        level: 0,
        sprD: null,
        sprN: null
      };
    },

    step: function (s, dt, env) {
      K.stepRain(s.rain, dt, K.slantAt(env.t, 'storm'));
      K.stepBanks(s.banks, dt, K.windAt(env.t, 'storm'), 3.2);
      // only a live frame advances the lightning, and only while this effect is really on screen (not while it is fading out)
      s.level = K.lightningUpdate(s.lightning, dt, env.live && env.level > 0.99);
    },

    draw: function (ctx, s, env) {
      var night = env.night;
      var spr = night ? (s.sprN = s.sprN || K.bankSprites('storm:n', BANK_NIGHT, 1)) : (s.sprD = s.sprD || K.bankSprites('storm:d', BANK_DAY, 1));
      var k = env.k;
      K.drawBanks(ctx, s.banks, spr, k, env.level);
      K.drawMist(ctx, env.w, env.h, night ? '48, 66, 110' : '112, 128, 152', (night ? 0.14 : 0.2) * env.level, 0.78);
      K.drawRain(ctx, s.rain, k, env.level, night ? STREAK_NIGHT : STREAK_DAY, 1.12, K.slantAt(env.t, 'storm'));
      var lv = env.live ? s.level : 0;
      if (lv > 0.003) {
        var L = s.lightning;
        // 1. the whole sky lights up a little (less over the header and the tab bar, so that the text keeps its contrast)
        var top = (K.SAFE_TOP * k) / env.h;
        var gr = ctx.createLinearGradient(0, 0, 0, env.h);
        gr.addColorStop(0, 'rgba(' + FLASH_RGB + ', ' + K.SAFE_MUL[0] + ')');
        gr.addColorStop(top, 'rgba(' + FLASH_RGB + ', ' + K.SAFE_MUL[0] + ')');
        gr.addColorStop(Math.min(1, top + (240 * k) / env.h), 'rgba(' + FLASH_RGB + ', 1)');
        gr.addColorStop(1, 'rgba(' + FLASH_RGB + ', 1)');
        ctx.globalAlpha = lv * K.FLASH_MAX_ALPHA * env.level;
        ctx.fillStyle = gr;
        ctx.fillRect(0, 0, env.w, env.h);
        if (L.bolt) {
          var first = L.bolt.polys[0].pts;
          // 2. a glow where the bolt leaves the cloud
          var gd = 1100 * k;
          ctx.globalAlpha = Math.min(1, lv * 0.55) * env.level;
          ctx.drawImage(glowSprite(), first[0] * k - gd / 2, first[1] * k - gd * 0.3, gd, gd);
          // 3. the bolt (half as bright over the header and the tab bar)
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, env.w, K.SAFE_TOP * k);
          ctx.clip();
          drawBolt(ctx, L.bolt, k, lv * env.level * K.SAFE_MUL[0]);
          ctx.restore();
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, K.SAFE_TOP * k, env.w, env.h);
          ctx.clip();
          drawBolt(ctx, L.bolt, k, lv * env.level);
          ctx.restore();
        }
      }
    }
  });
})(window.AION);
