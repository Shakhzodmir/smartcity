/**
 * Sky effects: NIGHT (PROPOSAL: Figma has no night sky; the designed night screen of the older layout is the clear photo under a navy overlay, which the
 * shell already does). This adds what the overlay cannot: twinkling stars, rare shooting stars and the glow of a moon, in the free margin at the right.
 * It combines with every weather: the sky shows through the clouds by kit.skyCover (clear 100 %, snow 40 %, overcast 10 %, rain 4 %, storm none for the
 * stars; the moon glow stays as a diffuse halo behind clouds). Drawn first (this file registers before overcast, rain, snow and storm), so their clouds
 * and precipitation lie in front of the stars.
 * Still frame: stars at their seeded brightness (t = 0), no shooting star.
 */
(function (A) {
  'use strict';

  var K = A.fxkit;
  var BASE_STARS = 240;
  var MOON = { x: 1801, y: 520, r: 52 }; // stage px: the free margin right of the content (content ends at x 1682), below the two round buttons
  var TINTS = ['196, 214, 255', '246, 248, 255', '255, 240, 214']; // blue-white, white, warm

  function dotSprite(i) {
    return K.sprite('night:dot:' + i, 16, 16, function (g, w) { K.paintSoftDisc(g, w, 0.55, TINTS[i]); });
  }

  function glintSprite(i) {
    return K.sprite('night:glint:' + i, 32, 32, function (g, w) {
      var c = w / 2;
      g.save();
      g.translate(w * 0.25, w * 0.25); // the halo is half the sprite, centred
      K.paintGlow(g, w * 0.5, TINTS[i]);
      g.restore();
      var arms = [[0, 1], [1, 0]]; // two thin crossing spikes
      for (var a = 0; a < arms.length; a++) {
        var dx = arms[a][0];
        var dy = arms[a][1];
        var gr = g.createLinearGradient(c - dx * c, c - dy * c, c + dx * c, c + dy * c);
        gr.addColorStop(0, 'rgba(' + TINTS[i] + ', 0)');
        gr.addColorStop(0.5, 'rgba(' + TINTS[i] + ', 0.95)');
        gr.addColorStop(1, 'rgba(' + TINTS[i] + ', 0)');
        g.strokeStyle = gr;
        g.lineWidth = 1.3;
        g.beginPath();
        g.moveTo(c - dx * (c - 0.5), c - dy * (c - 0.5));
        g.lineTo(c + dx * (c - 0.5), c + dy * (c - 0.5));
        g.stroke();
      }
    });
  }

  function moonGlow() {
    return K.sprite('night:moonglow', 256, 256, function (g, w) { K.paintGlow(g, w, '214, 226, 255'); });
  }

  function moonDisc() {
    return K.sprite('night:moon', 128, 128, function (g, w) {
      var c = w / 2;
      var rad = 48;
      var gr = g.createRadialGradient(c - 14, c - 14, 4, c, c, rad);
      gr.addColorStop(0, 'rgb(255, 254, 246)');
      gr.addColorStop(1, 'rgb(224, 229, 240)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(c, c, rad, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(146, 158, 186, 0.2)'; // a few faint seas
      var seas = [[-14, -8, 14], [12, 6, 17], [-4, 20, 9], [20, -16, 8]];
      for (var i = 0; i < seas.length; i++) {
        g.beginPath();
        g.arc(c + seas[i][0], c + seas[i][1], seas[i][2], 0, Math.PI * 2);
        g.fill();
      }
    });
  }

  K.defineEffect({
    id: 'night',
    target: function (wx, daypart) { return daypart === 'night' ? 1 : 0; },

    build: function (env) {
      var n = env.count(BASE_STARS);
      var cover = K.skyCover(env.wx);
      return {
        count: n,
        stars: K.createStars(env.rng, n),
        shooters: K.createShooters(env.rng),
        vs: cover.stars,
        vm: cover.moon
      };
    },

    step: function (s, dt, env) {
      K.stepShooters(s.shooters, dt, env.level > 0.99 && s.vs >= 0.5);
    },

    draw: function (ctx, s, env) {
      var cover = K.skyCover(env.wx);
      if (env.live) {
        var e = Math.min(1, env.dt * 2.5);
        s.vs += (cover.stars - s.vs) * e;
        s.vm += (cover.moon - s.vm) * e;
      } else {
        s.vs = cover.stars;
        s.vm = cover.moon;
      }
      var k = env.k;
      var t = env.t;
      var lvl = env.level;
      var f = s.stars;
      var i;
      // moon: a wide soft halo (always, dimmer behind clouds) and the disc (only where the sky is open)
      if (s.vm > 0.02) {
        var gd = 820 * k;
        ctx.globalAlpha = 0.5 * s.vm * lvl * (0.94 + 0.06 * Math.sin(t * 0.2));
        ctx.drawImage(moonGlow(), MOON.x * k - gd / 2, MOON.y * k - gd / 2, gd, gd);
        var disc = K.smoothstep(0.85, 1, s.vm); // the disc only where the sky is open: behind clouds the moon is just a glow
        if (disc > 0.01) {
          var md = (128 * MOON.r) / 48 * k;
          ctx.globalAlpha = 0.95 * disc * lvl;
          ctx.drawImage(moonDisc(), MOON.x * k - md / 2, MOON.y * k - md / 2, md, md);
        }
      }
      // stars
      if (s.vs > 0.01) {
        for (i = 0; i < f.n; i++) {
          var a = K.starAlpha(f, i, t) * s.vs * lvl;
          if (a < 0.02) continue;
          var tint = f.tint[i] < 0.3 ? 0 : f.tint[i] < 0.75 ? 1 : 2;
          var d;
          if (f.glint[i]) {
            d = f.r[i] * 7.5 * k;
            ctx.globalAlpha = a;
            ctx.drawImage(glintSprite(tint), f.x[i] * k - d / 2, f.y[i] * k - d / 2, d, d);
          } else {
            d = Math.max(2, f.r[i] * 2.6 * k);
            ctx.globalAlpha = a * (f.r[i] * 2.6 * k < 2 ? (f.r[i] * 2.6 * k) / 2 : 1);
            ctx.drawImage(dotSprite(tint), f.x[i] * k - d / 2, f.y[i] * k - d / 2, d, d);
          }
        }
      }
      // a shooting star (never in a still: the shooters are only advanced by live frames)
      var sh = s.shooters;
      if (sh.active && s.vs >= 0.5) {
        var sa = K.shooterAlpha(sh) * lvl * s.vs;
        var hx = sh.x * k;
        var hy = sh.y * k;
        var tx = hx - sh.dx * sh.len * k;
        var ty = hy - sh.dy * sh.len * k;
        var gr = ctx.createLinearGradient(hx, hy, tx, ty);
        gr.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        gr.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.globalAlpha = sa;
        ctx.strokeStyle = gr;
        ctx.lineWidth = Math.max(1, 2.6 * k * 2);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        var hd = 26 * k * 2;
        ctx.drawImage(dotSprite(1), hx - hd / 2, hy - hd / 2, hd, hd);
      }
    }
  });
})(window.AION);
