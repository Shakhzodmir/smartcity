/**
 * AION core 1/16: the namespace.
 *
 * Creates window.AION (the engine, docs/ARCHITECTURE.md section 5) and window.__AION (the QA hooks, always present).
 * Nothing here touches the DOM or starts a timer. Every other file of the app is wrapped like this one:
 *   (function (A) { 'use strict'; ... })(window.AION);
 */
(function (root) {
  'use strict';

  var A = root.AION = root.AION || {};
  var QA = root.__AION = root.__AION || {};

  A.version = '0.1.0';
  /** Fixtures for QA mode, filled by the data providers: AION.fixtures.weather = {...}. */
  A.fixtures = A.fixtures || {};
  /** 'demo' (index.html) or 'kit' (ui-kit.html); set by boot from <body data-page>. */
  A.page = 'demo';
  /** true in QA mode (?qa=1); set by boot. Same value as store key "qa". */
  A.qa = false;
  /** URL parameters that were understood, set by boot. */
  A.params = {};

  QA.errors = QA.errors || [];
  QA.missingKeys = QA.missingKeys || [];
  /** How many reports were not stored in QA.errors because their area:id or the whole list was full (see report()). */
  QA.errorsDropped = QA.errorsDropped || 0;

  // ---- error reporting ----------------------------------------------------------------------------------------
  // Memory and console output stay bounded on a kiosk that runs for weeks, and a NEW kind of error (a new area:id) is always recorded:
  //   - at most MAX_PER_ID entries per "area:id" in __AION.errors (the rest only counts in __AION.errorsDropped), at most MAX_ERRORS in all
  //   - the console gets the same message 5 times, and at most MAX_PRINT_PER_ID lines per "area:id"
  //   - the table of messages that were seen is capped at MAX_SEEN entries
  var MAX_ERRORS = 1000;
  var MAX_PER_ID = 25;
  var MAX_PRINT_PER_MESSAGE = 5;
  var MAX_PRINT_PER_ID = 20;
  var MAX_SEEN = 400;
  var MAX_IDS = 2000;
  var seen = {};
  var seenCount = 0;
  var perId = {};
  var perIdCount = 0;

  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  /** String(v) that never throws (a null-prototype object, a toString that throws ...). */
  function text(v) {
    try {
      return String(v);
    } catch (err) {
      return '[unprintable value]';
    }
  }

  /** {message, stack} of whatever was thrown. Never throws. */
  function describe(err) {
    var message = '';
    var stack = '';
    try {
      if (err !== null && (typeof err === 'object' || typeof err === 'function')) {
        var m = err.message;
        message = m !== undefined && m !== null && m !== '' ? text(m) : text(err);
        var s = err.stack;
        stack = s ? text(s) : '';
      } else {
        message = text(err);
      }
    } catch (e) {
      message = '[unprintable error]';
      stack = '';
    }
    return { message: message, stack: stack };
  }

  /**
   * Record an error: console.error, __AION.errors as {area, id, message, stack}. Never throws.
   * The same error is only printed to the console the first 5 times (a render that fails on every tick must not flood it).
   */
  A.report = function (area, id, err) {
    try {
      var d = describe(err);
      var a = text(area);
      var i = text(id);
      var idKey = a + '|' + i;
      var st = own(perId, idKey) ? perId[idKey] : null;
      if (!st && perIdCount < MAX_IDS) {
        st = perId[idKey] = { recorded: 0, printed: 0 };
        perIdCount++;
      }
      if (st && st.recorded < MAX_PER_ID && QA.errors.length < MAX_ERRORS) {
        QA.errors.push({ area: a, id: i, message: d.message, stack: d.stack });
        st.recorded++;
      } else if (!st && QA.errors.length < MAX_ERRORS) {
        QA.errors.push({ area: a, id: i, message: d.message, stack: d.stack });
      } else {
        QA.errorsDropped++;
      }
      var key = idKey + '|' + d.message;
      var times;
      if (own(seen, key)) {
        times = ++seen[key];
      } else if (seenCount < MAX_SEEN) {
        seen[key] = times = 1;
        seenCount++;
      } else {
        times = MAX_PRINT_PER_MESSAGE + 1; // the table is full: a message that is not in it is not printed again
      }
      if (times <= MAX_PRINT_PER_MESSAGE && (!st || st.printed < MAX_PRINT_PER_ID) && root.console && root.console.error) {
        if (st) st.printed++;
        root.console.error('[AION] ' + a + ':' + i + ' - ' + d.message + (d.stack ? '\n' + d.stack : ''));
      }
    } catch (e) {
      /* reporting must never be the thing that breaks the app */
    }
  };

  function isThenable(v) {
    try {
      return v !== null && (typeof v === 'object' || typeof v === 'function') && typeof v.then === 'function';
    } catch (err) {
      return false;
    }
  }

  /** A promise that a guarded call returned: its rejection is reported like a thrown error (docs 5.15 covers async callbacks too). */
  function watch(area, id, promise) {
    try {
      promise.then(null, function (err) { A.report(area, id, err); });
    } catch (err) {
      /* a thenable that cannot be observed: nothing to watch */
    }
  }

  /**
   * Run fn; on an exception report it and return `fallback`. When fn returns a promise (an async callback) a later rejection is reported
   * the same way, so a callback may be `async` without escaping the error isolation. Never throws.
   * Callers that handle the returned promise themselves must not pass it through guard (the rejection would be reported twice).
   */
  A.guard = function (area, id, fn, fallback) {
    try {
      var result = fn();
      if (isThenable(result)) watch(area, id, result);
      return result;
    } catch (err) {
      A.report(area, id, err);
      return fallback;
    }
  };

  /** Wrap fn so that every call is guarded (for callbacks handed to other code). */
  A.guarded = function (area, id, fn) {
    return function () {
      var self = this;
      var args = arguments;
      return A.guard(area, id, function () { return fn.apply(self, args); });
    };
  };

  /** Report a promise that something else created and nobody awaits (the rejection is recorded like a thrown error). */
  A.watchPromise = function (area, id, promise) {
    if (isThenable(promise)) watch(area, id, promise);
    return promise;
  };

  // ---- ready queue --------------------------------------------------------------------------------------
  var readyQueue = [];
  var isReady = false;

  /** Run fn once the DOM is ready and the core is initialised (immediately when that already happened). */
  A.ready = function (fn) {
    if (typeof fn !== 'function') return;
    if (isReady) A.guard('ready', fn.name || 'anonymous', fn);
    else readyQueue.push(fn);
  };
  A.isReady = function () { return isReady; };
  /** Called by boot.js once: marks the core ready and runs the queued callbacks in registration order. */
  A.runReady = function () {
    isReady = true;
    var list = readyQueue.slice();
    readyQueue.length = 0;
    for (var i = 0; i < list.length; i++) A.guard('ready', list[i].name || 'anonymous#' + i, list[i]);
  };

  // ---- a tiny event bus (core events: 'reset', 'refresh', 'overlay:open', 'overlay:close', 'tab:change', 'tab:press') -----------
  var handlers = Object.create(null);
  A.bus = {
    on: function (name, fn) {
      (handlers[name] = handlers[name] || []).push(fn);
      return function off() {
        var list = handlers[name] || [];
        var at = list.indexOf(fn);
        if (at >= 0) list.splice(at, 1);
      };
    },
    emit: function (name, data) {
      var list = (handlers[name] || []).slice();
      for (var i = 0; i < list.length; i++) {
        (function (fn) { A.guard('bus', name, function () { return fn(data); }); })(list[i]);
      }
      return list.length;
    },
    count: function (name) { return (handlers[name] || []).length; }
  };

  /**
   * The context object that tabs, overlays and features receive: {store, t, clock, rng, motion, dom, data, ui, overlay, toast, ...}.
   * Built when called, so it always sees the registries as they are at that moment.
   */
  A.makeCtx = function (extra) {
    var ctx = {
      store: A.store,
      t: A.i18n && A.i18n.t,
      i18n: A.i18n,
      clock: A.clock,
      rng: A.rng,
      motion: A.motion,
      dom: A.dom,
      data: A.data,
      ui: A.ui,
      overlay: A.overlay,
      toast: A.toast,
      a11y: A.a11y,
      stage: A.stage
    };
    if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) ctx[k] = extra[k];
    return ctx;
  };
})(window);
