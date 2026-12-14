/**
 * Settings window, 2/3: the "Sound Effect" option. Tiny synthesised sounds (Web Audio, no files, no network).
 *
 *   AION.sound.play(name)   'tap' (a button was pressed), 'on' (the sound was just switched on), 'ring' (a demo emergency call rings)
 *                           -> true when it was played (or counted, in QA mode); false when sound is off
 *   AION.sound.count() / last() / names()   how many sounds were played, the last name, the list of the last 50 (for tests)
 *   AION.sound.enabled()
 * While AION.prefs.get('sound') is on, every press on a button of the stage plays 'tap'. In QA mode nothing is ever audible: the sounds are only
 * counted (and announced on the bus as 'sound'), so a test can see the effect of the switch. The audio context is created at the first sound,
 * which is always inside a user gesture (browsers refuse to start audio before one).
 */
(function (A) {
  'use strict';

  var TONES = {
    tap: [{ f: 880, at: 0, len: 0.05, gain: 0.05 }],
    on: [{ f: 660, at: 0, len: 0.08, gain: 0.06 }, { f: 990, at: 0.09, len: 0.1, gain: 0.06 }],
    ring: [{ f: 440, at: 0, len: 0.35, gain: 0.05 }, { f: 480, at: 0, len: 0.35, gain: 0.05 }, { f: 440, at: 0.5, len: 0.35, gain: 0.05 }, { f: 480, at: 0.5, len: 0.35, gain: 0.05 }]
  };
  var PRESSABLE = 'button, [role="button"], [role="checkbox"], [role="radio"], [role="option"], a[href]';

  var audio = null;
  var played = [];
  var total = 0;

  function enabled() { return !!(A.prefs && A.prefs.get('sound')); }

  function context() {
    if (audio) return audio;
    var Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try { audio = new Ctor(); } catch (err) { audio = null; }
    return audio;
  }

  function beep(ac, tone, base) {
    var osc = ac.createOscillator();
    var gain = ac.createGain();
    var t0 = base + tone.at;
    osc.type = 'sine';
    osc.frequency.value = tone.f;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(tone.gain, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + tone.len);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + tone.len + 0.02);
  }

  function play(name) {
    if (!enabled() || !TONES[name]) return false;
    total += 1;
    played.push(name);
    if (played.length > 50) played.shift();
    A.bus.emit('sound', name);
    if (A.qa) return true; // never audible in QA mode
    var ac = context();
    if (!ac) return true;
    A.guard('sound', 'play:' + name, function () {
      if (ac.state === 'suspended' && ac.resume) ac.resume();
      var base = ac.currentTime + 0.01;
      TONES[name].forEach(function (tone) { beep(ac, tone, base); });
    });
    return true;
  }

  A.sound = {
    play: play,
    enabled: enabled,
    count: function () { return total; },
    last: function () { return played.length ? played[played.length - 1] : null; },
    names: function () { return played.slice(); }
  };

  A.ready(function startSound() {
    var stage = A.stage && A.stage.el;
    if (!stage) return;
    stage.addEventListener('click', function (e) {
      if (!enabled() || !e.target || !e.target.closest) return;
      if (e.target.closest(PRESSABLE)) play('tap');
    }, true);
    if (A.prefs) A.prefs.on(function (key, value) { if (key === 'sound' && value) play('on'); });
  });
})(window.AION);
