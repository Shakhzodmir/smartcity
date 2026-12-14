/**
 * Sky effects: OVERCAST (the design has an overcast sky: grey cloud masses, photo assets/bg/sky-overcast.jpg). Very slow haze: three big soft cloud
 * banks drift sideways at 4-10 px/s and a thin mist lies along the bottom. Light grey by day, dark blue-grey at night (PROPOSAL).
 * Still frame: the banks where the seed puts them.
 */
(function (A) {
  'use strict';

  var K = A.fxkit;
  var BANK_DAY = '224, 228, 234';
  var BANK_NIGHT = '58, 72, 108';

  K.defineEffect({
    id: 'overcast',
    target: function (wx) { return wx === 'overcast' ? 1 : 0; },

    build: function (env) {
      var n = 3;
      return {
        count: n,
        banks: K.layoutBanks(env.rng, n, { speed: [4, 10], alpha: [0.11, 0.2], width: [1300, 2100], height: [0.22, 0.34] }),
        sprD: null,
        sprN: null
      };
    },

    step: function (s, dt, env) {
      K.stepBanks(s.banks, dt, K.windAt(env.t, 'overcast'), 1);
    },

    draw: function (ctx, s, env) {
      var night = env.night;
      var spr = night ? (s.sprN = s.sprN || K.bankSprites('overcast:n', BANK_NIGHT, 1)) : (s.sprD = s.sprD || K.bankSprites('overcast:d', BANK_DAY, 1));
      K.drawBanks(ctx, s.banks, spr, env.k, env.level * (night ? 1.25 : 1));
      K.drawMist(ctx, env.w, env.h, night ? '70, 88, 130' : '206, 212, 220', (night ? 0.12 : 0.14) * env.level, 0.8);
    }
  });
})(window.AION);
