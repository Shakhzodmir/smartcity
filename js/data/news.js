/**
 * News area, 2/2: the simulated feed (data provider AION.data.news) and its pure logic (AION.newsData.*).
 * Pure logic: no document, no timers at load time, no Math.random (AION.rng only). Unit tests: tests/unit/news.test.mjs.
 *
 *   AION.data.news.get()          the snapshot (below); every call returns fresh copies
 *   AION.data.news.subscribe(fn)  fn(snapshot) after every change; snapshot.reason is 'init' | 'tick' | 'refresh' | 'reset'
 *   AION.data.news.refresh()      the rail button: the feed slides one article (the newest comes in on top), the quotes jump a few steps,
 *                                 "updated" moves to now. Resolves with the new snapshot.
 *   start() / stop()              follow / stop following the clock (AION.clock 'tick')
 *
 * Snapshot: {source: 'demo', rev, updatedISO, reason, changed: [quote ids that moved in this update],
 *            articles: [{id, art, base ('news.a1' -> keys .title .body .long1 .long2 .byline), isNew}],
 *            schedule: [{id, time, key}], notice: {id, art, key, number},
 *            fx: [quote], stock: [quote], history: {id, month, day, year, weekday (0 = Sunday), facts: [{year, key}]}}
 * quote: {id, group ('fx' | 'stock'), label, value, valueText, pct, changeText, dir ('up' | 'down'), move ('up' | 'down' | null), digits}
 *
 * The walk is a pure function of elapsed time: step = floor((now - start) / STEP_MS) + REFRESH_STEPS * refreshes. A frozen QA clock
 * emits no ticks and __AION.tick(ms) emits exactly one, so the step is always derived from the clock reading, never counted.
 * QA mode (store key qa) returns the Figma comp: the numbers at step 0, the article window at rev 0, the "history" set of Nov 3.
 */
(function (A) {
  'use strict';

  var D = (A.newsData = A.newsData || {});

  var STEP_MS = 2500;       // PROPOSAL: one market step every 2.5 s of clock time
  var REFRESH_STEPS = 6;    // PROPOSAL: a refresh moves the market a few steps ahead
  var MAX_REPLAY = 200000;  // a jump of the clock by days is replayed at most this far (still deterministic)
  D.STEP_MS = STEP_MS;
  D.REFRESH_STEPS = REFRESH_STEPS;

  // ---- formatting (one formatter for every number: the Figma comp mixes 1,438.82 / 883,08 / +1,27% / 4.107,82) -------------------
  /** 1438.82, 2 -> "1,438.82" */
  D.formatValue = function (value, digits) {
    var n = Number(value);
    if (!isFinite(n)) return '';
    var parts = Math.abs(n).toFixed(digits === undefined ? 2 : digits).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (n < 0 ? '-' : '') + parts.join('.');
  };

  /** 0.21 -> {text: "+0.21%", dir: 'up'}; -0.026 -> {text: "-0.03%", dir: 'down'}; the sign is always written, zero counts as up. */
  D.formatChange = function (pct) {
    var n = Number(pct);
    if (!isFinite(n)) n = 0;
    var r = Math.round(Math.abs(n) * 100) / 100;
    var dir = n < 0 && r !== 0 ? 'down' : 'up';
    return { text: (dir === 'up' ? '+' : '-') + r.toFixed(2) + '%', dir: dir };
  };

  function round(v, digits) { return Number(v.toFixed(digits)); }

  // ---- the market: a small deterministic random walk -----------------------------------------------------------------------------
  /**
   * defs: [{id, group, label, value, pct, digits, vol}]. The state after n steps depends only on (defs, seed, n).
   * Each step moves one quote (two different ones with probability 0.35) by about `vol` of its value, pulled back towards the comp value so it never drifts away;
   * a move that rounds to nothing is nudged by one unit of the last digit, so every move is visible.
   */
  D.createMarket = function (defs, seed) {
    var rng = null;
    var list = [];
    var step = 0;

    function build() {
      rng = A.rng(seed);
      step = 0;
      list = defs.map(function (d) {
        return {
          id: d.id, group: d.group, label: d.label, digits: d.digits, vol: d.vol,
          base: d.value, prev: d.value / (1 + d.pct / 100), value: d.value, pct: d.pct, move: null
        };
      });
    }

    function gauss() { return (rng.next() + rng.next() + rng.next() + rng.next() - 2) * 1.7; }

    function moveOne(k) {
      var before = k.value;
      var unit = Math.pow(10, -k.digits);
      var pull = ((k.base - k.value) / k.base) * 0.12;
      var next = round(k.value * (1 + pull + k.vol * gauss()), k.digits);
      if (next === before) next = round(before + (rng.chance(0.5) ? unit : -unit), k.digits);
      if (next <= 0) next = round(before + unit, k.digits);
      k.value = next;
      k.pct = (next / k.prev - 1) * 100;
      k.move = next > before ? 'up' : 'down';
    }

    function stepOnce(moved) {
      var n = list.length;
      var first = rng.int(0, n - 1);
      var picks = [first];
      if (rng.chance(0.35)) picks.push((first + rng.int(1, n - 1)) % n); // a second, different quote
      picks.forEach(function (at) {
        moveOne(list[at]);
        if (moved.indexOf(list[at].id) < 0) moved.push(list[at].id);
      });
      step++;
    }

    build();

    return {
      get step() { return step; },
      /** Go to step n (n < current step replays from the start). Returns the ids of the quotes that moved on the way. */
      stepTo: function (n) {
        n = Math.max(0, Math.floor(n));
        var moved = [];
        if (n < step) {
          build();
          list.forEach(function (k) { moved.push(k.id); });
        }
        var end = Math.min(n, step + MAX_REPLAY);
        while (step < end) stepOnce(moved);
        step = n;
        return moved;
      },
      quotes: function () {
        return list.map(function (k) {
          var c = D.formatChange(k.pct);
          return {
            id: k.id, group: k.group, label: k.label, digits: k.digits,
            value: k.value, valueText: D.formatValue(k.value, k.digits),
            pct: k.pct, changeText: c.text, dir: c.dir, move: k.move
          };
        });
      }
    };
  };

  // ---- articles ----------------------------------------------------------------------------------------------------------------------
  /** The window of `size` article indexes shown after `rev` refreshes: rev 0 = [0..3]; every refresh slides it back by one, so the previous article comes in on top. */
  D.windowFor = function (rev, size, total) {
    var start = (((-rev) % total) + total) % total;
    var out = [];
    for (var i = 0; i < size; i++) out.push((start + i) % total);
    return out;
  };

  // ---- history ----------------------------------------------------------------------------------------------------------------------
  var CUM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  /** Day of the year in a 365-day reference year (Feb 29 counts as Mar 1). */
  D.dayOfYear = function (month, day) { return CUM[month - 1] + day; };

  /** The set whose date is nearest to month/day on the calendar circle; on a tie the set that is listed first wins. */
  D.nearestHistory = function (month, day, sets) {
    var t = D.dayOfYear(month, day);
    var best = null;
    var bestDist = 1e9;
    sets.forEach(function (s) {
      var dist = Math.abs(D.dayOfYear(s.month, s.day) - t);
      dist = Math.min(dist, 365 - dist);
      if (dist < bestDist) { best = s; bestDist = dist; }
    });
    return best;
  };

  /** 0 = Sunday ... 6 = Saturday, for a calendar date (no time zone involved). */
  D.weekdayOf = function (year, month, day) { return new Date(Date.UTC(year, month - 1, day)).getUTCDay(); };

  // ---- the provider ---------------------------------------------------------------------------------------------------------------
  var state = null;
  var subs = [];
  var offClock = null;
  var offReset = null;
  var running = false;

  function isQa() { return !!(A.store && A.store.get('qa')); }
  function nowMs() { return A.clock.now().getTime(); }

  function seedOf() {
    var s = A.rng && A.rng.shared ? A.rng.shared.seed : 1;
    return 'news:' + String(s === undefined || s === null ? 1 : s);
  }

  function quoteDefs(qa) {
    var out = [];
    ['fx', 'stock'].forEach(function (group) {
      D.QUOTES[group].forEach(function (q) {
        var live = !qa && q.live;
        out.push({
          id: q.id, group: group, label: q.label, pct: q.pct, vol: q.vol,
          value: live && live.value !== undefined ? live.value : q.value,
          digits: live && live.digits !== undefined ? live.digits : q.digits
        });
      });
    });
    return out;
  }

  function init() {
    var qa = isQa();
    var now = nowMs();
    state = { qa: qa, rev: 0, t0: now, updated: now, market: D.createMarket(quoteDefs(qa), seedOf()) };
  }

  function ensure() {
    // QA mode is decided at boot; a state built before that (never the case in the app) is rebuilt when the flag changed
    if (!state || state.qa !== isQa()) init();
    return state;
  }

  function targetStep(ms) {
    return Math.floor(Math.max(0, ms - state.t0) / STEP_MS) + REFRESH_STEPS * state.rev;
  }

  function historyFor() {
    var parts = A.clock.parts();
    var set = null;
    if (state.qa) {
      D.HISTORY.forEach(function (s) { if (s.id === D.FIXTURE_HISTORY) set = s; });
    } else {
      set = D.nearestHistory(parts.month, parts.day, D.HISTORY);
    }
    set = set || D.HISTORY[0];
    return {
      id: set.id, month: set.month, day: set.day, year: parts.year,
      weekday: D.weekdayOf(parts.year, set.month, set.day),
      facts: set.facts.map(function (f) { return { year: f.year, key: f.key }; })
    };
  }

  function snapshot(reason, changed) {
    var s = ensure();
    var quotes = s.market.quotes();
    var win = D.windowFor(s.rev, D.VISIBLE, D.ARTICLES.length);
    return {
      source: 'demo',
      rev: s.rev,
      updatedISO: new Date(s.updated).toISOString(),
      reason: reason || 'init',
      changed: (changed || []).slice(),
      articles: win.map(function (idx, i) {
        var a = D.ARTICLES[idx];
        return { id: a.id, art: a.art, base: 'news.' + a.id, isNew: i === 0 && s.rev > 0 };
      }),
      schedule: D.SCHEDULE.map(function (r) { return { id: r.id, time: r.time, key: 'news.schedule.' + r.id }; }),
      notice: { id: D.NOTICE.id, art: D.NOTICE.art, key: 'news.notice.' + D.NOTICE.id, number: D.NOTICE.number },
      fx: quotes.filter(function (q) { return q.group === 'fx'; }),
      stock: quotes.filter(function (q) { return q.group === 'stock'; }),
      history: historyFor()
    };
  }

  function notify(reason, changed) {
    if (!subs.length) return;
    var snap = snapshot(reason, changed);
    subs.slice().forEach(function (fn) { fn(snap); });
  }

  function onClock(date) {
    if (!state) return;
    var target = targetStep(date instanceof Date ? date.getTime() : nowMs());
    if (target === state.market.step) return;
    notify('tick', state.market.stepTo(target));
  }

  function onReset() {
    init();
    notify('reset', []);
  }

  var provider = {
    get: function () { return snapshot('init', []); },

    subscribe: function (fn) {
      if (typeof fn !== 'function') return function () {};
      subs.push(fn);
      return function off() {
        var at = subs.indexOf(fn);
        if (at >= 0) subs.splice(at, 1);
      };
    },

    refresh: function () {
      var s = ensure();
      s.rev++;
      s.updated = nowMs();
      var changed = s.market.stepTo(targetStep(s.updated));
      notify('refresh', changed);
      return Promise.resolve(snapshot('refresh', changed));
    },

    start: function () {
      ensure();
      if (running) return;
      running = true;
      offClock = A.clock.on('tick', onClock);
      offReset = A.bus.on('reset', onReset);
    },

    stop: function () {
      running = false;
      if (offClock) offClock();
      if (offReset) offReset();
      offClock = null;
      offReset = null;
    }
  };

  A.data.register('news', provider);
})(window.AION);
