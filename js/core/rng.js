/**
 * AION core 6/16: AION.rng (docs/ARCHITECTURE.md 5.6). Seeded random numbers (mulberry32). Math.random is not used anywhere in the app.
 *
 *   var r = AION.rng(42);   r.next()  [0,1)   r.range(a, b)  [a,b)   r.int(a, b)  a..b INCLUDING both ends
 *   r.pick(arr)   r.chance(p)  true with probability p   r.shuffle(arr)  a new shuffled array
 *   AION.rng.shared is a generator seeded from ?seed (default 1); AION.rng.init(seed) re-seeds it.
 * The same seed always gives the same sequence. A seed is a number or a string.
 */
(function (A) {
  'use strict';

  function hashSeed(seed) {
    if (typeof seed === 'number' && isFinite(seed)) return seed >>> 0;
    var s = String(seed);
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function make(seed) {
    var state = hashSeed(seed);
    var api = {
      seed: seed,
      next: function () {
        state = (state + 0x6D2B79F5) | 0;
        var t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      },
      range: function (a, b) { return a + api.next() * (b - a); },
      int: function (a, b) {
        if (b < a) { var x = a; a = b; b = x; }
        return a + Math.floor(api.next() * (b - a + 1));
      },
      pick: function (arr) { return arr.length ? arr[Math.floor(api.next() * arr.length)] : undefined; },
      chance: function (p) { return api.next() < p; },
      shuffle: function (arr) {
        var out = arr.slice();
        for (var i = out.length - 1; i > 0; i--) {
          var j = Math.floor(api.next() * (i + 1));
          var tmp = out[i];
          out[i] = out[j];
          out[j] = tmp;
        }
        return out;
      },
      /** Start the sequence again from a (new) seed. */
      reseed: function (s) {
        api.seed = s;
        state = hashSeed(s);
      }
    };
    return api;
  }

  /** @param {number|string} [seed] default 1 */
  var rng = function (seed) { return make(seed === undefined || seed === null ? 1 : seed); };
  rng.shared = make(1);
  rng.init = function (seed) { rng.shared.reseed(seed === undefined || seed === null ? 1 : seed); };

  A.rng = rng;
})(window.AION);
