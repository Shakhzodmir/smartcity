/**
 * Data provider AION.data.culture: the simulated content of the CULTURE tab (docs/ARCHITECTURE.md 5.12).
 *
 * The content is fixed (deterministic: the same snapshot on every call and every load, no network, no rng) and labelled source 'demo'.
 * It holds ids, numbers and i18n KEYS only; every text is in js/i18n/culture.js (both languages), so a language switch needs no data call.
 * The businesses are FICTIONAL: names, slogans, addresses (Sample-ro / Demo-ro), phone numbers (+82 2-0000-xxxx, an invalid exchange) and
 * hours are made up for the demo. The sight (Gyeongbokgung Palace) is public information as the Figma frame shows it, labelled as a sample.
 * Photos are resized derivatives of the Figma design material (assets/culture/); see .work/status/culture.md for what was cropped and why.
 *
 *   get() -> {
 *     source: 'demo', version: 1, featuredSightId,
 *     sights:      [{id, photo, altKey, headKey, textKey, routeKey, hours: {open, close, closedDays}, factKeys[], noteKey}],
 *     tips:        {itemKeys[6], moreKeys[3]},
 *     quotes:      [{id, textKey, byKey}],
 *     restaurants: [place], cafes: [place]
 *   }
 *   place = {id, kind: 'eats'|'cafe', photo, altKey, nameKey, quoteKey, hoursKey, hours: {open, close}, phone, addressKey, dishKeys[3], walkKey}
 *   get() works before start() (tabs mount before the providers are started). subscribe(fn) is called by refresh() (the content never changes).
 *   Helpers for the UI: sight(id), place(id), all places via places().
 */
(function (A) {
  'use strict';

  function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      Object.keys(o).forEach(function (k) { deepFreeze(o[k]); });
    }
    return o;
  }

  function keys(prefix, n, suffix) {
    var out = [];
    for (var i = 1; i <= n; i++) out.push(prefix + i + (suffix || ''));
    return out;
  }

  function place(kind, id, photo, open, close, phone) {
    var p = 'culture.place.' + id + '.';
    return {
      id: id,
      kind: kind,
      photo: photo,
      altKey: p + 'alt',
      nameKey: p + 'name',
      quoteKey: p + 'quote',
      hoursKey: p + 'hours',
      hours: { open: open, close: close },
      phone: phone,
      addressKey: p + 'address',
      dishKeys: keys(p + 'dish', 3),
      walkKey: p + 'walk'
    };
  }

  var SNAPSHOT = deepFreeze({
    source: 'demo',
    version: 1,
    featuredSightId: 'palace',
    sights: [{
      id: 'palace',
      photo: 'assets/culture/cu-sight-palace.jpg',
      altKey: 'culture.sight.palace.alt',
      headKey: 'culture.sight.palace.head',
      textKey: 'culture.sight.palace.text',
      routeKey: 'culture.sight.palace.route',
      hours: { open: '09:00', close: '18:00', closedDays: [2] },
      factKeys: keys('culture.sight.palace.fact', 4),
      noteKey: 'culture.sight.note'
    }],
    tips: {
      itemKeys: keys('culture.tips.', 6),
      moreKeys: keys('culture.tips.more.', 3)
    },
    quotes: keys('', 6).map(function (n) {
      return { id: 'q' + n, textKey: 'culture.quote.' + n + '.text', byKey: 'culture.quote.' + n + '.by' };
    }),
    restaurants: [
      place('eats', 'eats1', 'assets/culture/cu-eats-bbq.jpg', '11:30', '22:00', '+82 2-0000-0101'),
      place('eats', 'eats2', 'assets/culture/cu-eats-hanok.jpg', '10:00', '22:00', '+82 2-0000-0102')
    ],
    cafes: [
      place('cafe', 'cafe1', 'assets/culture/cu-cafe-bakery.jpg', '07:00', '22:30', '+82 2-0000-0201'),
      place('cafe', 'cafe2', 'assets/culture/cu-cafe-takeout.jpg', '10:00', '23:00', '+82 2-0000-0202')
    ]
  });

  var listeners = [];

  function places() { return SNAPSHOT.restaurants.concat(SNAPSHOT.cafes); }

  A.data.register('culture', {
    get: function () { return SNAPSHOT; },
    subscribe: function (fn) {
      if (typeof fn !== 'function') return function () {};
      listeners.push(fn);
      return function off() {
        var at = listeners.indexOf(fn);
        if (at >= 0) listeners.splice(at, 1);
      };
    },
    /** Nothing to fetch: the content is fixed. Tells the subscribers (they re-read get()) and resolves. */
    refresh: function () {
      listeners.slice().forEach(function (fn) { fn(SNAPSHOT); });
      return Promise.resolve(SNAPSHOT);
    },
    start: function () {},
    stop: function () {},

    places: places,
    place: function (id) {
      var all = places();
      for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
      return null;
    },
    sight: function (id) {
      for (var i = 0; i < SNAPSHOT.sights.length; i++) if (SNAPSHOT.sights[i].id === id) return SNAPSHOT.sights[i];
      return null;
    }
  });
})(window.AION);
