/**
 * Starts everything (loaded last). Order: URL parameters -> store, clock, rng -> stage, overlay manager, fx host, derived state ->
 * the ready callbacks of all files (the shell mounts here) -> data providers, clock ticks, idle mode.
 * URL parameters (docs/ARCHITECTURE.md section 6): qa, lang, tab, wx, day, time, seed, kiosk, fit, fx; additions: idle (0|1), persist (1).
 * They only set the initial values. ?wx= also switches wxSource to 'manual', otherwise the weather provider would override it.
 * One rule for all of them: an empty value counts as "not given"; a value that is not allowed is ignored and reported once (console.error and
 * __AION.errors: ignored invalid start value for "<name>": <value>) and the app starts with the default. The flags qa, kiosk, idle, persist take 0 or 1.
 * The page decides what boots: <body data-page="demo"> (index.html) mounts the kiosk, data-page="kit" (ui-kit.html) only the core and the kit.
 * Every step is isolated: one failing step is reported (console.error, __AION.errors) and the next one still runs.
 */
(function (A) {
  'use strict';

  /** Put the session back to the start state (presenter "reset", idle reset). Persisted display settings (fx, reduced) stay. */
  A.reset = function (opts) {
    var keys = ['lang', 'tab', 'wx', 'wxSource', 'dayMode', 'overlay', 'idle', 'textScale', 'voice', 'gesture'];
    if (opts && opts.keepIdle) keys.splice(keys.indexOf('idle'), 1);
    A.store.reset(keys);
    A.derive.recompute();
    A.bus.emit('reset');
  };

  function safeStorage() {
    try {
      return window.localStorage;
    } catch (err) {
      return null;
    }
  }

  function parseParams(search) {
    var out = {};
    new URLSearchParams(search || '').forEach(function (v, k) { out[k] = v; });
    return out;
  }

  function step(id, fn) { A.guard('boot', id, fn); }

  function badParam(name, value) {
    A.report('boot', name, new Error('ignored invalid start value for "' + name + '": ' + JSON.stringify(value)));
  }

  /** The parameters that only boot looks at: the four flags (0 or 1) and day (day or night). The others are checked where they are used. */
  function checkParams(raw) {
    ['qa', 'kiosk', 'idle', 'persist'].forEach(function (name) {
      var v = raw[name];
      if (v !== undefined && v !== '' && v !== '0' && v !== '1') badParam(name, v);
    });
    if (raw.day !== undefined && raw.day !== '' && raw.day !== 'day' && raw.day !== 'night') badParam('day', raw.day);
  }

  function start() {
    var raw = parseParams(window.location.search);
    var qa = raw.qa === '1';
    A.params = raw;
    A.qa = qa;
    A.page = document.body && document.body.getAttribute('data-page') === 'kit' ? 'kit' : 'demo';
    if (qa) document.documentElement.setAttribute('data-aion-qa', '1');

    checkParams(raw);

    var initial = { qa: qa };
    // lang, tab, wx and fx are checked (and reported) by the store, fit by the stage, time by the clock
    if (raw.lang) initial.lang = raw.lang;
    if (raw.tab) initial.tab = raw.tab;
    if (raw.wx) {
      initial.wx = raw.wx;
      // only a valid mode switches the source to 'manual'; an invalid one is reported by the store and the weather stays automatic
      if (A.store.SCHEMA.wx.ok(raw.wx)) initial.wxSource = 'manual';
    }
    if (raw.day === 'day' || raw.day === 'night') initial.dayMode = raw.day;
    if (raw.fx) initial.fx = raw.fx;

    step('store', function () { A.store.init({ params: initial, storage: safeStorage(), persist: !qa || raw.persist === '1' }); });
    step('clock', function () { A.clock.init({ qa: qa, time: raw.time }); });
    step('rng', function () {
      // any non-empty value is a valid seed (a number when it looks like one); an empty ?seed= counts as not given
      var seed = raw.seed === undefined || raw.seed === '' ? undefined : (isFinite(Number(raw.seed)) ? Number(raw.seed) : raw.seed);
      A.rng.init(seed);
    });
    step('stage', function () {
      if (A.stage.init({ fit: raw.fit }) && raw.kiosk === '1') document.body.classList.add('is-kiosk');
    });
    step('a11y', function () { A.a11y.init(); });
    step('overlay', function () { A.overlay.init(); });
    step('fx', function () { A.fx.init(); });
    step('derive', function () { A.derive.init(); });

    A.runReady();
    // the tab bar is built by now: a tab that registers later cannot appear and is reported (CT-12)
    step('tabs', function () { A.tabs.freeze(); });

    step('data', function () { A.data.startAll(); });
    step('clock-start', function () { A.clock.start(); });
    step('idle', function () {
      if (A.page === 'demo' && (!qa || raw.idle === '1') && raw.idle !== '0') A.idle.start();
    });

    window.__AION.ready = true;
    document.documentElement.setAttribute('data-aion-ready', '1');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { A.guard('boot', 'start', start); });
  else A.guard('boot', 'start', start);
})(window.AION);
