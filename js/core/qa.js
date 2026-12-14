/**
 * AION core 16/16: the QA hooks on window.__AION (docs/ARCHITECTURE.md 5.14). Always present; nothing here is needed for normal use.
 *
 *   state()                the store snapshot (plus nothing else)
 *   setTime(iso)           freeze the clock at that time (and tick once)
 *   tick(ms)               move time forward: the clock (a frozen one stays frozen) and the idle timers, so attract mode can be tested without waiting
 *   reset()                AION.reset(): language, tab, weather, day mode, window, idle, text size back to the defaults
 *   setWeather(code | wx)  a WMO code or one of clear|snow|overcast|rain|storm: sets the weather mode by hand (wxSource 'manual')
 *   settle()               Promise: fonts loaded, finite animations done, two frames passed
 *   controls()             every [data-qa] element: {qa, tag, role, name, visible, disabled, rect}
 *   simulateVoice(text)    tells the voice area (AION.bus 'qa:voice'); returns whether somebody listens
 *   simulateGesture(name)  the same for gestures ('qa:gesture')
 *   missingKeys, errors    arrays (see namespace.js): i18n keys that were asked for but are missing (QA mode), and isolated errors
 *   ready                  true once the core has started and the ready callbacks ran
 */
(function (A) {
  'use strict';

  var QA = window.__AION;

  function frames(n) {
    return new Promise(function (resolve) {
      function step() {
        if (--n <= 0) resolve();
        else requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
      // Hidden pages do not run frames: never wait longer than a short timeout.
      setTimeout(resolve, 100 * n + 100);
    });
  }

  function finiteRunning() {
    if (!document.getAnimations) return [];
    return document.getAnimations().filter(function (a) {
      if (a.playState !== 'running') return false;
      var end = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().endTime : Infinity;
      return isFinite(end);
    });
  }

  QA.ready = false;

  QA.state = function () { return A.store.snapshot(); };

  QA.setTime = function (iso) { return A.clock.set(iso, { freeze: true }); };

  QA.tick = function (ms) {
    if (typeof ms !== 'number' || !(ms > 0)) {
      A.report('qa', 'tick', new Error('tick(ms) needs a positive number of milliseconds, got ' + JSON.stringify(ms)));
      return null;
    }
    var next = A.clock.now().getTime() + ms;
    A.clock.set(next, { freeze: A.clock.isFrozen() });
    if (A.idle && typeof A.idle.advance === 'function') A.idle.advance(ms);
    return new Date(next).toISOString();
  };

  QA.reset = function () {
    if (typeof A.reset === 'function') A.reset();
  };

  QA.setWeather = function (v) {
    var wx = null;
    if (typeof v === 'string') wx = A.store.SCHEMA.wx.ok(v) ? v : null;
    else if (typeof v === 'number') wx = A.derive.wxForCode(v);
    if (!wx) {
      A.report('qa', 'setWeather', new Error('setWeather needs a WMO code or one of ' + A.store.WX.join('|') + ', got ' + JSON.stringify(v)));
      return null;
    }
    A.derive.setWx(wx);
    var p = A.data && A.data.weather;
    if (typeof v === 'number' && p && p.raw && typeof p.raw.setOverride === 'function') {
      A.guard('qa', 'setWeather:override', function () { p.raw.setOverride(v); });
    }
    return wx;
  };

  QA.settle = function (timeout) {
    var limit = typeof timeout === 'number' ? timeout : 5000;
    var started = Date.now();
    var fontsReady = document.fonts && document.fonts.ready
      ? Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 3000); })])
      : Promise.resolve();
    return fontsReady.then(function () {
      function loop() {
        return frames(2).then(function () {
          if (finiteRunning().length === 0 || Date.now() - started > limit) return true;
          return loop();
        });
      }
      return loop();
    });
  };

  QA.controls = function () {
    return A.dom.qsa('[data-qa]').map(function (el) {
      var r = el.getBoundingClientRect();
      var cs = window.getComputedStyle(el);
      return {
        qa: el.getAttribute('data-qa'),
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role') || '',
        name: el.getAttribute('aria-label') || (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        visible: r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none',
        disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
        rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) }
      };
    });
  };

  QA.simulateVoice = function (text) { return A.bus.emit('qa:voice', String(text)) > 0; };
  QA.simulateGesture = function (name) { return A.bus.emit('qa:gesture', String(name)) > 0; };
})(window.AION);
