/**
 * AION core 13/16: AION.idle - attract mode (docs/ARCHITECTURE.md 5.13).
 *
 * After `attractAfter` ms without input the tabs rotate by themselves (store.idle = true); after `resetAfter` ms the session resets once
 * (AION.reset()). Any input wakes the screen up (store.idle = false) and starts the count again. A voice conversation (store.voice not 'off')
 * counts as input, but only while the voice state keeps changing: a state that stays the same for `voiceStuckAfter` ms (5 minutes) is a forgotten
 * or crashed one (REQUESTS.md asks every area to put store.voice back to 'off') and stops counting, so an unattended kiosk recovers by itself.
 * An open window keeps the tabs from rotating behind it, but the reset still closes it.
 * Times are real time (the QA clock is frozen on purpose). Off in QA mode unless ?idle=1.
 *
 *   configure({attractAfter, resetAfter, rotateEvery, voiceStuckAfter})   start()   stop()   touch()   isRunning()   advance(ms) (QA: time passes without input)
 *   attractAfter, resetAfter, rotateEvery, voiceStuckAfter are also plain properties you may assign (positive numbers only).
 */
(function (A) {
  'use strict';

  var cfg = { attractAfter: 60000, resetAfter: 180000, rotateEvery: 12000, voiceStuckAfter: 300000 };
  var running = false;
  var timer = null;
  var lastInput = 0;
  var lastRotate = 0;
  var voiceSince = 0;
  var offVoice = null;
  var didReset = false;
  var listening = false;
  var lastMove = 0;

  function now() { return Date.now(); }

  function touch() {
    lastInput = now();
    didReset = false;
    if (A.store.get('idle')) A.store.set('idle', false);
  }

  function onInput(e) {
    if (e && e.type === 'pointermove') {
      var t = now();
      if (t - lastMove < 500) return;
      lastMove = t;
    }
    touch();
  }

  function rotate() {
    var all = A.shell && A.shell.tabIds ? A.shell.tabIds() : ['transit', 'weather', 'news', 'culture'];
    var ids = all.filter(function (id) { return A.store.SCHEMA.tab.ok(id); });
    if (!ids.length) return;
    var at = ids.indexOf(A.store.get('tab'));
    A.store.set('tab', ids[(at + 1) % ids.length]);
  }

  function check() {
    var elapsed = now() - lastInput;
    if (A.store.get('voice') !== 'off' && now() - voiceSince < cfg.voiceStuckAfter) {
      // somebody is talking to the kiosk: that is input even without a touch
      touch();
      return;
    }
    // PROPOSAL: an open window keeps the tabs from rotating behind it, but it does not stop the reset (a window nobody uses is closed by it)
    if (elapsed >= cfg.attractAfter && !A.store.get('overlay')) {
      if (!A.store.get('idle')) {
        A.store.set('idle', true);
        lastRotate = now();
      } else if (now() - lastRotate >= cfg.rotateEvery) {
        lastRotate = now();
        rotate();
      }
    }
    if (elapsed >= cfg.resetAfter && !didReset) {
      didReset = true;
      if (typeof A.reset === 'function') A.reset({ keepIdle: true });
      lastRotate = now(); // the start tab stays for a full rotation period before the attract mode moves on
    }
  }

  var idle = {
    configure: function (o) {
      if (!o) return;
      Object.keys(cfg).forEach(function (k) {
        if (typeof o[k] === 'number' && o[k] > 0) cfg[k] = o[k];
      });
    },

    touch: touch,
    isRunning: function () { return running; },

    /** QA hook (__AION.tick): pretend that `ms` more milliseconds passed without input, then run the check at once. False when idle mode is not running. */
    advance: function (ms) {
      if (!running || typeof ms !== 'number' || !(ms > 0)) return false;
      lastInput -= ms;
      lastRotate -= ms;
      voiceSince -= ms;
      check();
      return true;
    },

    start: function () {
      if (running) return;
      running = true;
      lastInput = now();
      voiceSince = now();
      if (offVoice) offVoice();
      offVoice = A.store.on('voice', function () { voiceSince = now(); });
      if (!listening && typeof document !== 'undefined') {
        listening = true;
        ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach(function (name) {
          document.addEventListener(name, onInput, { capture: true, passive: true });
        });
      }
      timer = setInterval(check, 1000);
    },

    stop: function () {
      running = false;
      if (timer) clearInterval(timer);
      timer = null;
      if (offVoice) offVoice();
      offVoice = null;
      if (A.store.get('idle')) A.store.set('idle', false);
    }
  };

  // The timers are properties that work when they are assigned (AION.idle.attractAfter = 1000), not copies that nothing reads.
  Object.keys(cfg).forEach(function (k) {
    Object.defineProperty(idle, k, {
      enumerable: true,
      get: function () { return cfg[k]; },
      set: function (v) { if (typeof v === 'number' && v > 0) cfg[k] = v; }
    });
  });

  A.idle = idle;
})(window.AION);
