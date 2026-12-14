/**
 * Settings window, 1/3: the three options of the design that have no key in the (closed) store: Auto Refresh, Show Notifications, Sound Effect.
 *
 *   AION.prefs.get(key) / set(key, bool) -> changed / on(fn(key, value)) -> off / reset() / isRefreshActive()   keys: autoRefresh, notifications, sound
 *   Defaults as in the design: auto refresh ON, notifications ON, sound OFF.
 *   They show up on the stage as attributes: #stage[data-autorefresh], [data-notify], [data-sound] = "on" | "off".
 *
 * Auto refresh: every 30 seconds (the clock ticks, so a test moves it with __AION.tick) all data providers are refreshed (AION.data.refreshAll(),
 * no toast, no scrolling: that is what the rail's refresh button adds). In QA mode (frozen clock, fixtures) it stays inert until the setting is touched in
 * the session (switch it off and on again), so that a test that moves the clock a minute is not surprised by a refresh.
 * Notifications off: the toast host is hidden (css/overlays/settings.css). Sound on: the little sounds of AION.sound (js/overlays/settings-sound.js).
 * Stored as aion.pref.<key> in localStorage (not in QA mode, unless ?persist=1, like the store's own persisted keys). A session reset puts them back.
 */
(function (A) {
  'use strict';

  var DEFAULTS = { autoRefresh: true, notifications: true, sound: false };
  var KEYS = ['autoRefresh', 'notifications', 'sound'];
  var ATTR = { autoRefresh: 'data-autorefresh', notifications: 'data-notify', sound: 'data-sound' };
  var INTERVAL_MS = 30000;

  var values = { autoRefresh: DEFAULTS.autoRefresh, notifications: DEFAULTS.notifications, sound: DEFAULTS.sound };
  var listeners = [];
  var touched = false;
  var lastRefresh = 0;

  function persistent() { return !A.qa || !!(A.params && A.params.persist === '1'); }

  function readStored(key) {
    try {
      var raw = window.localStorage.getItem('aion.pref.' + key);
      if (raw === null || raw === undefined) return undefined;
      var v = JSON.parse(raw);
      return typeof v === 'boolean' ? v : undefined;
    } catch (err) {
      return undefined;
    }
  }

  function writeStored(key, value) {
    if (!persistent()) return;
    try { window.localStorage.setItem('aion.pref.' + key, JSON.stringify(value)); } catch (err) { /* private mode or quota: stays in memory */ }
  }

  function nowMs() { return A.clock ? A.clock.now().getTime() : Date.now(); }

  function paintStage() {
    var el = A.stage && A.stage.el;
    if (!el) return;
    KEYS.forEach(function (k) { el.setAttribute(ATTR[k], values[k] ? 'on' : 'off'); });
  }

  function emit(key) {
    listeners.slice().forEach(function (fn) { A.guard('prefs', 'on:' + key, function () { fn(key, values[key]); }); });
  }

  function onTick() {
    if (!prefs.isRefreshActive()) return;
    var now = nowMs();
    if (now < lastRefresh) lastRefresh = now; // the clock was set back
    if (now - lastRefresh >= INTERVAL_MS) {
      lastRefresh = now;
      if (A.data && A.data.refreshAll) A.data.refreshAll();
    }
  }

  var prefs = {
    DEFAULTS: DEFAULTS,
    KEYS: KEYS,
    INTERVAL_MS: INTERVAL_MS,

    get: function (key) { return values[key]; },

    /** @returns {boolean} true when the value changed */
    set: function (key, value) {
      if (KEYS.indexOf(key) < 0 || typeof value !== 'boolean') {
        A.report('prefs', String(key), new Error('prefs.set(key, boolean): keys are ' + KEYS.join(', ')));
        return false;
      }
      if (key === 'autoRefresh') {
        touched = true;
        if (value) lastRefresh = nowMs();
      }
      if (values[key] === value) return false;
      values[key] = value;
      writeStored(key, value);
      paintStage();
      emit(key);
      return true;
    },

    on: function (fn) {
      if (typeof fn !== 'function') return function () {};
      listeners.push(fn);
      return function off() {
        var at = listeners.indexOf(fn);
        if (at >= 0) listeners.splice(at, 1);
      };
    },

    /** Back to the defaults of the design (a session reset does this). */
    reset: function () {
      touched = false;
      lastRefresh = nowMs();
      KEYS.forEach(function (k) {
        if (values[k] !== DEFAULTS[k]) {
          values[k] = DEFAULTS[k];
          writeStored(k, values[k]);
          emit(k);
        }
      });
      paintStage();
    },

    /** true while the 30 second refresh runs: on, and (in QA mode) touched in this session */
    isRefreshActive: function () { return values.autoRefresh && (!A.qa || touched); },

    /** Read the stored values and start the 30 second timer; called once at READY. */
    init: function () {
      if (persistent()) {
        KEYS.forEach(function (k) {
          var v = readStored(k);
          if (v !== undefined) values[k] = v;
        });
      }
      lastRefresh = nowMs();
      paintStage();
    }
  };

  A.prefs = prefs;

  A.ready(function startPrefs() {
    prefs.init();
    A.clock.on('tick', onTick);
    A.bus.on('reset', function () { prefs.reset(); });
  });
})(window.AION);
