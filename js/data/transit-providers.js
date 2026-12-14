/**
 * The data providers of the transit tab: AION.data.transit (buses 42, 85, 101 and the fleet figures) and AION.data.metro (lines 1, 2, 3).
 * All numbers come from the pure model AION.transitModel (js/data/transit-model.js); this file adds the clock, the loop gate and the subscribers.
 *
 *   AION.data.transit.get() -> {seed, epoch, loopMs, nowMs, buses: [{id, tone, variant (= simulated stop 0..4), moving, seats, seatTone, loadPct,
 *       traffic, tempC, kind, eta, etaSec, speedKmh, avgKmh, delayMin, delayTone, trip, carried, stop, nextStop, ...}], fleet: {active, km, fuelPct, engineC}}
 *   AION.data.metro.get()   -> {seed, epoch, loopMs, nowMs, lines: [{id, tone, variant, moving, pax, capacity, loadPct, load, intervalMin, eta, etaSec, tempC, glyph, times, ...}]}
 *   subscribe(fn) is called with a fresh snapshot once a second (the clock tick, while started) and at once when the loop is shown, hidden or restarted.
 *
 * THE LOOP. The strips and timelines of the tab run one lap of 10.4 .. 12 s again and again (see transit-model.js). The loop time only runs while the
 * tab is shown: raw.setShown(true) in the tab's show(), raw.setShown(false) in hide() (both providers share one loop). The first show starts at 0; after a
 * hide the loop resumes where it stopped. Without setShown the loop stands at 0 and every vehicle shows its first stop (what the comps show).
 *   refresh() (the rail button and the auto refresh every 30 s, AION.data.refreshAll()) starts a new epoch (new traffic and temperature rolls); the loop goes
 *   on, so the strips are not thrown back to the first stop in the middle of a move every 30 s. The rail button also asks for restart() (the tab listens to
 *   the bus event 'refresh'): the lap starts again at the first stop, so the press has a visible effect. reset() (the session reset) is epoch 0 and the lap at 0.
 *
 * DETERMINISM. The loop time is a difference of AION.clock times (frozen in QA mode, moved by __AION.tick(ms)); the seed is AION.rng.shared.seed (?seed=).
 * In QA mode the ambient temperature is the 22 C of the comps; otherwise the bus chips follow AION.data.weather (the same number as the header).
 */
(function (A) {
  'use strict';

  var M = A.transitModel;

  var loop = { since: null, accum: 0 };
  var epochs = { transit: 0, metro: 0 };
  var subs = { transit: [], metro: [] };
  var notifiers = {};
  var ambientCache = { sec: null, value: 22 };

  function nowMs() { return A.clock.now().getTime(); }

  function isQa() { return !!(A.qa || (A.store && A.store.get && A.store.get('qa'))); }

  function seed() {
    var s = A.rng && A.rng.shared ? A.rng.shared.seed : undefined;
    return s === undefined || s === null ? 1 : s;
  }

  function ambient(now) {
    if (isQa()) return 22;
    var sec = Math.floor(now / 1000);
    if (ambientCache.sec !== sec) {
      ambientCache.sec = sec;
      var w = A.data && A.data.weather;
      var snap = w && typeof w.get === 'function' ? w.get() : null;
      ambientCache.value = snap && typeof snap.tempC === 'number' && isFinite(snap.tempC) ? Math.round(snap.tempC) : 22;
    }
    return ambientCache.value;
  }

  function loopMs(now) { return loop.accum + (loop.since === null ? 0 : Math.max(0, now - loop.since)); }

  function context(name) {
    var now = nowMs();
    return { nowMs: now, loopMs: loopMs(now), seed: seed(), epoch: epochs[name], ambient: ambient(now) };
  }

  function notifyAll() {
    Object.keys(notifiers).forEach(function (name) { notifiers[name](); });
  }

  function setShown(on) {
    var now = nowMs();
    if (on && loop.since === null) {
      loop.since = now;
    } else if (!on && loop.since !== null) {
      loop.accum += Math.max(0, now - loop.since);
      loop.since = null;
    } else {
      return;
    }
    notifyAll();
  }

  function restart() {
    loop.accum = 0;
    if (loop.since !== null) loop.since = nowMs();
  }

  function debug() {
    var now = nowMs();
    return { shown: loop.since !== null, loopMs: loopMs(now), epoch: { transit: epochs.transit, metro: epochs.metro }, seed: seed(), ambient: ambient(now) };
  }

  function make(name, snapshot) {
    var off = null;

    function notify() {
      var list = subs[name];
      if (!list.length) return;
      var snap = snapshot(context(name));
      list.slice().forEach(function (fn) { fn(snap); });
    }
    notifiers[name] = notify;

    return {
      get: function () { return snapshot(context(name)); },

      subscribe: function (fn) {
        subs[name].push(fn);
        return function off() {
          var at = subs[name].indexOf(fn);
          if (at >= 0) subs[name].splice(at, 1);
        };
      },

      /** New epoch (new traffic and temperature rolls); the loop is not touched (the auto refresh calls this every 30 s). */
      refresh: function () {
        epochs[name] += 1;
        notify();
        return Promise.resolve();
      },

      start: function () {
        if (off) return;
        off = A.clock.on('tick', notify);
      },

      stop: function () {
        if (off) off();
        off = null;
      },

      // Used by the tab (through AION.data.<name>.raw): the loop gate, the restart of the lap and the numbers for tests.
      setShown: setShown,
      /** The lap starts again at the first stop (both providers share the loop). */
      restart: function () {
        restart();
        notifyAll();
      },
      /** Back to the numbers of the Figma comps: epoch 0 of both providers and the lap at the first stop (the session reset). */
      reset: function () {
        epochs.transit = 0;
        epochs.metro = 0;
        restart();
        notifyAll();
      },
      debug: debug
    };
  }

  A.data.register('transit', make('transit', M.busSnapshot));
  A.data.register('metro', make('metro', M.lineSnapshot));
})(window.AION);
