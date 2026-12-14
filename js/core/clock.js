/**
 * AION core 5/16: AION.clock (docs/ARCHITECTURE.md 5.5).
 *
 *   now() -> Date            the zone of the kiosk is Asia/Seoul (use parts() / i18n.fmt for fields, never getHours())
 *   on('tick', fn) -> off    1 Hz, aligned to the second; no ticks while the clock is frozen
 *   parts(date?) -> {year, month, day, hour, minute, second, weekday (0 = Sunday)} in the zone
 *   set(isoOrMs, {freeze})   jump to a time (QA hook setTime freezes); resume() lets a frozen clock run on
 *   init({qa, time})         QA mode freezes at 2025-12-12T14:30:00+09:00 (the time of the Figma comps) unless ?time=ISO is given;
 *                            outside QA mode ?time=ISO starts the clock at that time and lets it run
 *   start() / stop()         the 1 Hz ticker (started by boot)
 */
(function (A) {
  'use strict';

  var ZONE = 'Asia/Seoul';
  var QA_DEFAULT = '2025-12-12T14:30:00+09:00';
  var WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  var frozen = false;
  var frozenMs = 0;
  var offsetMs = 0;
  var handlers = [];
  var timer = null;
  var running = false;
  var fmt = null;

  function realNow() { return Date.now(); }
  function nowMs() { return frozen ? frozenMs : realNow() + offsetMs; }

  function parse(v) {
    if (typeof v === 'number' && isFinite(v)) return v;
    if (v instanceof Date) return v.getTime();
    var ms = Date.parse(String(v));
    return isNaN(ms) ? null : ms;
  }

  function emit() {
    var list = handlers.slice();
    var d = clock.now();
    for (var i = 0; i < list.length; i++) {
      (function (fn) { A.guard('clock', 'tick', function () { return fn(d); }); })(list[i]); // returned, so an async handler that rejects is recorded too (CT-02)
    }
  }

  function schedule() {
    if (!running) return;
    var wait = 1000 - (nowMs() % 1000);
    if (wait < 30) wait += 1000;
    timer = setTimeout(function () {
      if (!running) return;
      if (!frozen) emit();
      schedule();
    }, wait);
  }

  var clock = {
    zone: ZONE,
    QA_DEFAULT: QA_DEFAULT,

    now: function () { return new Date(nowMs()); },

    isFrozen: function () { return frozen; },

    /** Subscribe: only 'tick' exists. Returns the off function. */
    on: function (name, fn) {
      if (name !== 'tick' || typeof fn !== 'function') return function () {};
      handlers.push(fn);
      return function off() {
        var at = handlers.indexOf(fn);
        if (at >= 0) handlers.splice(at, 1);
      };
    },

    /** Calendar fields of a date in the kiosk zone. */
    parts: function (date) {
      var d = date === undefined ? clock.now() : (date instanceof Date ? date : new Date(date));
      fmt = fmt || new Intl.DateTimeFormat('en-US', {
        timeZone: ZONE, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'
      });
      var o = {};
      fmt.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
      return {
        year: +o.year, month: +o.month, day: +o.day,
        hour: +o.hour === 24 ? 0 : +o.hour, minute: +o.minute, second: +o.second,
        weekday: WEEKDAYS[o.weekday]
      };
    },

    /** Jump to a time. {freeze: true} stops the clock there; otherwise it keeps running from that time. Ticks once. Returns false on a bad time. */
    set: function (v, opts) {
      var ms = parse(v);
      if (ms === null) return false;
      if (opts && opts.freeze) {
        frozen = true;
        frozenMs = ms;
      } else {
        frozen = false;
        offsetMs = ms - realNow();
      }
      emit();
      return true;
    },

    /** A frozen clock runs again from where it stands. */
    resume: function () {
      if (!frozen) return;
      offsetMs = frozenMs - realNow();
      frozen = false;
      emit();
    },

    /** Start-up. See the file header. @param {{qa?: boolean, time?: string}} [o] */
    init: function (o) {
      o = o || {};
      frozen = false;
      offsetMs = 0;
      var ms = o.time ? parse(o.time) : null;
      if (o.time && ms === null) A.report('clock', 'init', new Error('ignored invalid ?time=' + o.time));
      if (o.qa) {
        frozen = true;
        frozenMs = ms !== null ? ms : parse(QA_DEFAULT);
      } else if (ms !== null) {
        offsetMs = ms - realNow();
      }
    },

    start: function () {
      if (running) return;
      running = true;
      schedule();
    },

    stop: function () {
      running = false;
      if (timer) clearTimeout(timer);
      timer = null;
    }
  };

  A.clock = clock;
})(window.AION);
