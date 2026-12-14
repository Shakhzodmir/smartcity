/**
 * Sky effects: SNOW (the design has a snow sky: Figma "WEATHER MODE" snow row; the baked flakes of the photo stay underneath, so the density here is
 * a little below the measured one of the design: about 80 blobs per Mpx of stage, median 5 px).
 * Layered flakes with parallax: far = small, crisp, slow; near = large, soft, fast and a little stretched. Wind, sway and a slow swirl move them.
 * A few huge pale blurry crystals fall very slowly (the design has them at the top). Day and night differ in colour only.
 * Still frame (QA, reduced motion): the same field at its seeded start, nothing moves.
 */
(function (A) {
  'use strict';

  var K = A.fxkit;
  var SIZES = [12, 16, 24, 32, 48, 64]; // sprite size per depth class (px): the draw size is near these, so nothing is scaled down by much
  var HARD = [0.8, 0.7, 0.55, 0.42, 0.3, 0.2]; // crisp far flakes ... soft near ones
  var DAY = '226, 238, 255'; // PROPOSAL: pale blue-white
  var NIGHT = '204, 222, 255';
  var BASE_FLAKES = 280; // at the full-quality canvas
  var BASE_CRYSTALS = 3;
  var MIN_D = 1.7; // canvas px: nothing is drawn smaller (a smaller flake is drawn at this size with a proportional alpha)

  function flakeSprites(night) {
    var tag = night ? 'n' : 'd';
    var rgb = night ? NIGHT : DAY;
    var out = [];
    function one(c) {
      return K.sprite('snow:' + tag + ':' + c, SIZES[c], SIZES[c], function (g) { K.paintSoftDisc(g, SIZES[c], HARD[c], rgb); });
    }
    for (var c = 0; c < SIZES.length; c++) out.push(one(c));
    return out;
  }

  function crystalSprite(night) {
    var rgb = night ? NIGHT : DAY;
    return K.sprite('snow:crystal:' + (night ? 'n' : 'd'), 64, 64, function (g, w) { K.paintCrystal(g, w, rgb); }); // small on purpose: drawn about 7 times larger it is out of focus like the design's
  }

  K.defineEffect({
    id: 'snow',
    target: function (wx) { return wx === 'snow' ? 1 : 0; },

    build: function (env) {
      var n = env.count(BASE_FLAKES);
      var nc = env.count(BASE_CRYSTALS);
      return {
        count: n + nc,
        flakes: K.createSnow(env.rng, n),
        crystals: K.createCrystals(env.rng, nc),
        sprD: null,
        sprN: null
      };
    },

    step: function (s, dt, env) {
      K.stepSnow(s.flakes, dt, env.t);
      K.stepCrystals(s.crystals, dt, env.t);
    },

    draw: function (ctx, s, env) {
      var night = env.night;
      var spr = night ? (s.sprN = s.sprN || flakeSprites(true)) : (s.sprD = s.sprD || flakeSprites(false));
      var k = env.k;
      var lvl = env.level * (night ? 0.9 : 1);
      var f = s.flakes;
      var i;
      for (i = 0; i < f.n; i++) {
        var d = f.r[i] * 2 * k;
        var al = f.a[i] * lvl;
        if (d < MIN_D) {
          al *= d / MIN_D;
          d = MIN_D;
        }
        var st = 1 + 0.32 * f.z[i]; // near flakes are a little oval (they move fast)
        ctx.globalAlpha = al;
        ctx.drawImage(spr[f.cls[i]], f.x[i] * k - d * 0.5, f.y[i] * k - d * 0.5 * st, d, d * st);
      }
      var cr = s.crystals;
      if (cr.n) {
        var csp = crystalSprite(night);
        for (i = 0; i < cr.n; i++) {
          var cd = cr.r[i] * 2 * k;
          ctx.globalAlpha = cr.a[i] * lvl;
          ctx.setTransform(1, 0, 0, 1, cr.x[i] * k, cr.y[i] * k);
          ctx.rotate(cr.rot[i]);
          ctx.drawImage(csp, -cd / 2, -cd / 2, cd, cd);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
    }
  });
})(window.AION);
