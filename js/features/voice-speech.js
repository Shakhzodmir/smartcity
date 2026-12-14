/**
 * AION.voiceSpeech - the two browser speech services of the AI voice screen behind one small interface, so that the screen never touches
 * SpeechRecognition or speechSynthesis directly (and so that tests can replace both). No DOM access and no timers at load time.
 *
 *   listen({lang, onInterim(text), onFinal(text), onError(key), onEnd()}) -> handle {stop(), abort()} | null
 *       Web Speech API recognition (ko-KR / en-US). onError gets an i18n key of this area (voice.err.*); the cases: no API (unsupported), start() refused
 *       (unknown), error codes no-speech, aborted, audio-capture, network, not-allowed, service-not-allowed, language-not-supported and anything else,
 *       and "ended without a word" (nospeech). A recognition that WE stop (stop / abort of the handle) never reports an error. A 15 s watchdog ends a
 *       recogniser that hangs. QA mode (?qa=1) never touches the real API: listen() returns a stub that waits for __AION.simulateVoice(text).
 *   supported()        true when listen() can work (the API exists, a test recogniser is installed, or QA mode)
 *   useRecognizer(c)   tests: c = a constructor with the SpeechRecognition interface (also used in QA mode), 'none' = pretend there is no API, null = automatic
 *   errorKey(code)     the i18n key for a SpeechRecognition error code (pure)
 *   speak(sentences, {lang, onSentence(i), onEnd(), onError(key)}) -> handle {cancel()} | null
 *       speechSynthesis, one utterance per sentence (a long utterance dies after about 15 s in Chrome, and the sentence index drives the highlight).
 *       A watchdog per sentence moves on when the browser never reports the end. No voice for the language: onError('voice.tts.novoice') and null.
 *       Not available in QA mode (the screen simulates speaking there with estimateMs()).
 *   ttsSupported()   pickVoice(lang, voices) (pure)   estimateMs(text, lang)   warm() (asks the browser for its voices early)
 */
(function (A) {
  'use strict';

  var V = (A.voiceSpeech = A.voiceSpeech || {});

  var WATCHDOG_LISTEN_MS = 15000;
  var injected = null; // null = automatic | 'none' | a constructor
  var cachedVoices = [];

  function win() { return typeof window !== 'undefined' ? window : {}; }
  function isQa() { return !!(A.qa || (A.store && typeof A.store.get === 'function' && A.store.get('qa'))); }

  // ---- recognition --------------------------------------------------------------------------------------------------------------------------------
  V.errorKey = function (code) {
    switch (code) {
      case 'unsupported': return 'voice.err.unsupported';
      case 'no-speech':
      case 'nospeech': return 'voice.err.nospeech';
      case 'aborted': return 'voice.err.aborted';
      case 'audio-capture': return 'voice.err.audio';
      case 'network': return 'voice.err.network';
      case 'not-allowed':
      case 'service-not-allowed': return 'voice.err.denied';
      case 'language-not-supported': return 'voice.err.language';
      default: return 'voice.err.unknown';
    }
  };

  V.useRecognizer = function (c) {
    injected = c === undefined ? null : c;
  };

  function recognizerClass() {
    if (injected === 'none') return null;
    if (typeof injected === 'function') return injected;
    if (isQa()) return null; // QA mode never opens the real microphone API
    var w = win();
    return w.SpeechRecognition || w.webkitSpeechRecognition || null;
  }

  V.supported = function () {
    if (injected === 'none') return false;
    return recognizerClass() !== null || isQa();
  };

  V.listen = function (o) {
    o = o || {};
    var Ctor = recognizerClass();
    if (!Ctor) {
      if (isQa() && injected !== 'none') {
        // the stub of QA mode: it hears nothing by itself, the screen waits for __AION.simulateVoice(text)
        return { stub: true, stop: function () {}, abort: function () {} };
      }
      if (typeof o.onError === 'function') o.onError(V.errorKey('unsupported'));
      return null;
    }
    var rec;
    try {
      rec = new Ctor();
    } catch (err) {
      if (typeof o.onError === 'function') o.onError(V.errorKey('unknown'));
      return null;
    }
    var lang = o.lang === 'en' ? 'en-US' : 'ko-KR';
    var finished = false;      // the end was reported once
    var ours = false;          // WE stopped it: no error is shown
    var errored = false;
    var finalText = '';
    var watchdog = null;

    function clearWatchdog() { if (watchdog) { clearTimeout(watchdog); watchdog = null; } }
    function fire(name, arg) {
      if (typeof o[name] === 'function') {
        try { o[name](arg); } catch (err) { A.report('voice', 'speech:' + name, err); }
      }
    }
    function finish() {
      if (finished) return;
      finished = true;
      clearWatchdog();
      if (!ours && !errored) {
        if (finalText) fire('onFinal', finalText);
        else fire('onError', V.errorKey('nospeech'));
      }
      fire('onEnd');
    }

    try {
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
    } catch (err) { /* a recogniser that refuses a property is still tried */ }

    rec.onresult = function (e) {
      if (ours || finished) return;
      var interim = '';
      var fin = '';
      var list = e && e.results ? e.results : [];
      for (var i = e && typeof e.resultIndex === 'number' ? e.resultIndex : 0; i < list.length; i++) {
        var r = list[i];
        var alt = r && r[0] ? String(r[0].transcript || '') : '';
        if (r && r.isFinal) fin += alt;
        else interim += alt;
      }
      if (fin.trim()) finalText = (finalText ? finalText + ' ' : '') + fin.trim();
      var shown = (finalText + ' ' + interim).trim();
      if (shown) fire('onInterim', shown);
    };
    rec.onerror = function (e) {
      if (finished) return;
      var code = e && e.error ? String(e.error) : 'unknown';
      // "aborted" after we stopped it ourselves is the normal echo of abort(), not a failure
      if (ours && code === 'aborted') return;
      if (ours) return;
      errored = true;
      fire('onError', V.errorKey(code));
    };
    rec.onend = finish;

    try {
      rec.start();
    } catch (err) {
      errored = true;
      finished = true;
      fire('onError', V.errorKey('unknown'));
      fire('onEnd');
      return null;
    }
    watchdog = setTimeout(function () {
      watchdog = null;
      if (finished) return;
      try { rec.abort(); } catch (err) { /* already ended */ }
      // some engines never send "end" after abort(): report it ourselves
      setTimeout(function () { if (!finished) { errored = true; fire('onError', V.errorKey('nospeech')); finished = true; fire('onEnd'); } }, 400);
    }, WATCHDOG_LISTEN_MS);

    return {
      stop: function () {
        ours = true;
        clearWatchdog();
        try { rec.stop(); } catch (err) { /* not started or already ended */ }
        finished = true;
      },
      abort: function () {
        ours = true;
        clearWatchdog();
        try { rec.abort(); } catch (err) { /* not started or already ended */ }
        finished = true;
      }
    };
  };

  // ---- speech synthesis ---------------------------------------------------------------------------------------------------------------------------
  V.ttsSupported = function () {
    var w = win();
    return !!(w.speechSynthesis && typeof w.SpeechSynthesisUtterance === 'function');
  };

  function readVoices() {
    var w = win();
    try {
      var list = w.speechSynthesis && w.speechSynthesis.getVoices ? w.speechSynthesis.getVoices() : [];
      if (list && list.length) cachedVoices = Array.prototype.slice.call(list);
    } catch (err) { /* keep the cache */ }
    return cachedVoices;
  }

  /** Ask the browser for its voices early: Chrome fills the list asynchronously ("voiceschanged"). Call once at start. */
  V.warm = function () {
    if (!V.ttsSupported()) return;
    readVoices();
    try {
      var s = win().speechSynthesis;
      if (s.addEventListener) s.addEventListener('voiceschanged', readVoices);
    } catch (err) { /* old engines */ }
  };

  /**
   * The best installed voice for 'ko' | 'en', or null. voices: [{lang, name, localService, default}].
   * Order: the exact locale (ko-KR / en-US), then any voice of the language (en-GB, en-AU ...), preferring a local voice (no network, no delay), then the default one.
   */
  V.pickVoice = function (lang, voices) {
    var prefix = lang === 'en' ? 'en' : 'ko';
    var exact = lang === 'en' ? 'en-us' : 'ko-kr';
    var list = (voices || []).filter(function (v) {
      var l = String((v && v.lang) || '').toLowerCase().replace('_', '-');
      return l === prefix || l.indexOf(prefix + '-') === 0;
    });
    if (!list.length) return null;
    function score(v) {
      var l = String(v.lang || '').toLowerCase().replace('_', '-');
      return (l === exact ? 4 : 0) + (v.localService ? 2 : 0) + (v.default ? 1 : 0);
    }
    var best = list[0];
    list.forEach(function (v) { if (score(v) > score(best)) best = v; });
    return best;
  };

  /** How long a text takes to say (ms): the QA simulation and the watchdog of a real utterance. Korean about 140 ms per character, English about 62. */
  V.estimateMs = function (text, lang) {
    var n = String(text || '').length;
    return Math.max(900, Math.round(n * (lang === 'en' ? 62 : 140)));
  };

  V.speak = function (sentences, o) {
    o = o || {};
    var w = win();
    if (!V.ttsSupported() || isQa()) {
      if (typeof o.onError === 'function') o.onError('voice.tts.unsupported');
      return null;
    }
    var synth = w.speechSynthesis;
    var voices = readVoices();
    var voice = V.pickVoice(o.lang, voices);
    if (voices.length && !voice) {
      if (typeof o.onError === 'function') o.onError('voice.tts.novoice');
      return null;
    }
    var list = (sentences || []).filter(function (s) { return String(s || '').trim(); });
    var cancelled = false;
    var next = 0;
    var timer = null;
    var held = []; // Chrome drops an utterance object that nothing references: onend would never fire

    function fire(name, a) {
      if (typeof o[name] === 'function') {
        try { o[name](a); } catch (err) { A.report('voice', 'tts:' + name, err); }
      }
    }
    function stopTimer() { if (timer) { clearTimeout(timer); timer = null; } }
    function finish() {
      if (cancelled) return;
      cancelled = true;
      stopTimer();
      held = [];
      fire('onEnd');
    }
    function step() {
      if (cancelled) return;
      if (next >= list.length) { finish(); return; }
      var idx = next++;
      var u = new w.SpeechSynthesisUtterance(list[idx]);
      u.lang = o.lang === 'en' ? 'en-US' : 'ko-KR';
      if (voice) u.voice = voice;
      u.rate = 1;
      u.pitch = 1;
      u.volume = 1;
      var done = false;
      function advance() {
        if (done) return;
        done = true;
        stopTimer();
        step();
      }
      u.onstart = function () { if (!cancelled) fire('onSentence', idx); };
      u.onend = advance;
      u.onerror = function (e) {
        var code = e && e.error ? String(e.error) : '';
        if (cancelled || code === 'canceled' || code === 'interrupted') return;
        advance(); // a sentence that cannot be said: go on with the next, the text is on the screen anyway
      };
      held.push(u);
      fire('onSentence', idx);
      stopTimer();
      timer = setTimeout(function () {
        timer = null;
        try { synth.cancel(); } catch (err) { /* nothing queued */ }
        advance();
      }, V.estimateMs(list[idx], o.lang) * 2 + 3000);
      try {
        synth.speak(u);
      } catch (err) {
        advance();
      }
    }

    try {
      if (synth.speaking || synth.pending) synth.cancel();
      if (synth.paused) synth.resume();
    } catch (err) { /* nothing to clear */ }
    // Chrome loses an utterance that is spoken in the same tick as cancel(): wait a moment
    timer = setTimeout(function () { timer = null; step(); }, 60);

    return {
      cancel: function () {
        if (cancelled) return;
        cancelled = true;
        stopTimer();
        held = [];
        try { synth.cancel(); } catch (err) { /* nothing queued */ }
      }
    };
  };
})(window.AION);
