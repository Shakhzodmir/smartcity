/**
 * Gesture control 2/3: the camera (docs/ARCHITECTURE.md addendum 8). getUserMedia + MediaPipe Hands (the legacy "solutions" build, a CLASSIC script)
 * -> 21 landmarks per frame for the controller (gesture.js), which feeds the pure recogniser (gesture-core.js).
 *
 *   AION.gesture.camera.start({video, canvas, onState(s), onHand(landmarks | null, aspect)})   begin; everything is reported through the callbacks
 *   AION.gesture.camera.stop(reason)      stop at once: tracks released, loop stopped, picture cleared (the loaded library stays for the next start)
 *   AION.gesture.camera.state()           {state, error, frames}      classifyError(err) -> code      canStart() -> {ok} | {ok: false, error}
 *   onState({state, error}): 'starting' (asking for the camera) -> 'loading' (hand-tracking files) -> 'on'; 'paused' (page hidden, camera released); 'error' + code
 *   error codes: insecure | unsupported | denied | notfound | inuse | load | init | generic  (texts: gesture.err.<code>, js/i18n/gesture.js)
 *
 * Rules kept here:
 *  - the camera is only asked for after the user turned camera mode on, and the library script is only injected then (nothing is fetched at page load);
 *  - every failure (no secure context, denied, no device, busy, offline, library or model missing, no WebGL) ends in onState 'error': the controller falls back to
 *    pointer mode. Expected failures are NOT sent to AION.report (a denied permission is not a defect); a surprise exception is;
 *  - a generation token cancels everything that is still in flight when the mode changes (a stream that arrives late is released at once, a late result is dropped);
 *  - the camera is released when the mode is turned off or changed, when the page is hidden (it comes back when the page is shown again), and on pagehide;
 *  - one send() at a time (the next frame waits for the result of the last one); the picture is mirrored by css once, the landmarks are drawn unmirrored.
 * The first load downloads about 12 MB from jsDelivr (hands.js, wasm, model); the browser caches it afterwards. PROPOSAL: the library version is pinned below.
 * Not verifiable without a real camera and a hand: the tracking quality. What the tests do cover: the whole lifecycle with a stubbed library and a fake stream.
 */
(function (A) {
  'use strict';

  var G = (A.gesture = A.gesture || {});

  var MP_VERSION = '0.4.1675469240';
  var MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@' + MP_VERSION + '/';
  var CONFIG = {
    script: MP_BASE + 'hands.js',
    // Subresource Integrity of the pinned hands.js (45 581 bytes, sha384 measured 2026-12-14); tests that serve their own stub clear it. A mismatch = a "load" error.
    integrity: 'sha384-oHwoZ9HyKv5ark5VOH+XWdbNfmhYtptAOBuV8plz6mAfXvTA6d8fULuYllWouEK2',
    base: MP_BASE,
    scriptTimeoutMs: 25000,       // PROPOSAL: the script itself is 45 KB
    initTimeoutMs: 90000,         // PROPOSAL: wasm + model are about 12 MB, a slow line needs time
    videoTimeoutMs: 10000,
    modelComplexity: 0,           // PROPOSAL: 0 = lite model (faster to load and to run), 1 = full
    minDetectionConfidence: 0.6,  // PROPOSAL
    minTrackingConfidence: 0.5,   // PROPOSAL
    constraints: { video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false }
  };

  var CONNECTIONS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

  var S = {
    state: 'off', error: null, gen: 0, opts: null, wanted: false,
    stream: null, video: null, canvas: null, hands: null, raf: 0, busy: false, lastTime: -1, frames: 0,
    script: null, secure: function () { return window.isSecureContext !== false; }, watching: false
  };

  // ---- errors --------------------------------------------------------------------------------------------------------------------------------
  function coded(code, message) {
    var err = new Error(message || code);
    err.geCode = code;
    return err;
  }

  /** getUserMedia / loading errors -> one of the codes above. */
  function classifyError(err) {
    if (err && err.geCode) return err.geCode;
    var name = err && err.name ? String(err.name) : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') return 'denied';
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') return 'notfound';
    if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'inuse';
    return 'generic';
  }

  var EXPECTED = ['insecure', 'unsupported', 'denied', 'notfound', 'inuse', 'load', 'init'];

  function canStart() {
    var secure = true;
    try { secure = !!S.secure(); } catch (err) { secure = false; }
    if (!secure) return { ok: false, error: 'insecure' };
    var md = navigator.mediaDevices;
    if (!md || typeof md.getUserMedia !== 'function') return { ok: false, error: window.isSecureContext === false ? 'insecure' : 'unsupported' };
    return { ok: true };
  }

  // ---- reporting --------------------------------------------------------------------------------------------------------------------------------
  function emit(gen, state, error) {
    if (gen !== S.gen) return;
    S.state = state;
    S.error = error || null;
    var cb = S.opts && S.opts.onState;
    if (typeof cb === 'function') A.guard('gesture', 'camera:onState', function () { cb({ state: state, error: S.error }); });
  }

  /** End the run with an error: release everything first, then tell the controller. */
  function fail(gen, code, err) {
    if (gen !== S.gen) return;
    if (EXPECTED.indexOf(code) < 0 && err) A.report('gesture', 'camera', err);
    release();
    S.wanted = false;
    emit(gen, 'error', code);
  }

  // ---- releasing ---------------------------------------------------------------------------------------------------------------------------------
  function releaseStream(stream) {
    if (!stream) return;
    var tracks = [];
    try { tracks = stream.getTracks(); } catch (err) { tracks = []; }
    tracks.forEach(function (track) {
      try { track.stop(); } catch (err) { /* already ended */ }
    });
  }

  /** Stop the loop, release the camera, clear the picture. Idempotent. Keeps the loaded library. */
  function release() {
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0;
    S.busy = false;
    releaseStream(S.stream);
    S.stream = null;
    var v = S.video;
    if (v) {
      try { v.pause(); } catch (err) { /* nothing to pause */ }
      try { v.srcObject = null; } catch (err) { /* old browsers */ }
    }
    clearCanvas();
    S.lastTime = -1;
  }

  function clearCanvas() {
    var c = S.canvas;
    if (!c) return;
    var ctx = c.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, c.width, c.height);
  }

  function stop(reason) {
    S.gen++;
    S.wanted = false;
    release();
    if (S.hands && typeof S.hands.reset === 'function') {
      try { S.hands.reset(); } catch (err) { /* a library that cannot reset is simply used as it is */ }
    }
    S.state = 'off';
    S.error = null;
    S.reason = reason || '';
  }

  // ---- loading the library -------------------------------------------------------------------------------------------------------------------------
  /** Injects the classic script once; resolves when window.Hands exists. */
  function loadLibrary(gen) {
    if (typeof window.Hands === 'function') return Promise.resolve();
    if (S.script) return S.script;
    S.script = new Promise(function (resolve, reject) {
      var el = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () { finish(coded('load', 'the hand-tracking script did not arrive in time')); }, CONFIG.scriptTimeoutMs);
      function finish(err) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        el.onload = null;
        el.onerror = null;
        if (err) {
          if (el.parentNode) el.parentNode.removeChild(el);
          reject(err);
        } else if (typeof window.Hands === 'function') {
          resolve();
        } else {
          if (el.parentNode) el.parentNode.removeChild(el);
          reject(coded('load', 'the hand-tracking script did not define Hands'));
        }
      }
      el.onload = function () { finish(null); };
      el.onerror = function () { finish(coded('load', 'the hand-tracking script could not be loaded')); };
      el.async = true;
      el.crossOrigin = 'anonymous';
      if (CONFIG.integrity) el.integrity = CONFIG.integrity;
      el.setAttribute('data-ge-mediapipe', MP_VERSION);
      el.src = CONFIG.script;
      document.head.appendChild(el);
    });
    // a failed load may be tried again by the next start()
    S.script.catch(function () { S.script = null; });
    return S.script;
  }

  function withTimeout(promise, ms, code, message) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { reject(coded(code, message)); }, ms);
      Promise.resolve(promise).then(function (v) { clearTimeout(timer); resolve(v); }, function (e) { clearTimeout(timer); reject(e); });
    });
  }

  /** The Hands instance (created once, kept for later starts). */
  function ensureHands() {
    if (S.hands) return Promise.resolve(S.hands);
    var hands;
    try {
      hands = new window.Hands({ locateFile: function (file) { return CONFIG.base + file; } });
      hands.setOptions({
        selfieMode: false,
        maxNumHands: 1,
        modelComplexity: CONFIG.modelComplexity,
        minDetectionConfidence: CONFIG.minDetectionConfidence,
        minTrackingConfidence: CONFIG.minTrackingConfidence
      });
      hands.onResults(onResults);
    } catch (err) {
      return Promise.reject(coded('init', err && err.message ? err.message : 'Hands could not be created'));
    }
    return withTimeout(hands.initialize(), CONFIG.initTimeoutMs, 'load', 'the hand-tracking model did not load in time').then(function () {
      S.hands = hands;
      return hands;
    }, function (err) {
      if (err && err.geCode) throw err;
      // offline while the wasm / model were fetched = "load"; any other refusal (no WebGL, no wasm) = "init"
      throw coded(navigator.onLine === false ? 'load' : 'init', err && err.message ? err.message : 'initialize() failed');
    });
  }

  // ---- the picture -------------------------------------------------------------------------------------------------------------------------------
  function waitForPicture(gen, video) {
    return new Promise(function (resolve, reject) {
      var t0 = performance.now();
      (function poll() {
        if (gen !== S.gen) {
          resolve(false);
          return;
        }
        if (video.readyState >= 2 && video.videoWidth > 0) {
          resolve(true);
          return;
        }
        if (performance.now() - t0 > CONFIG.videoTimeoutMs) {
          reject(coded('generic', 'the camera delivered no picture'));
          return;
        }
        setTimeout(poll, 40);
      })();
    });
  }

  function draw(landmarks) {
    var c = S.canvas;
    var v = S.video;
    if (!c || !v) return;
    var w = v.videoWidth || 640;
    var hh = v.videoHeight || 480;
    if (c.width !== w || c.height !== hh) {
      c.width = w;
      c.height = hh;
    }
    var ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, hh);
    if (!landmarks || landmarks.length < 21) return;
    ctx.lineWidth = Math.max(2, w / 200);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    CONNECTIONS.forEach(function (pair) {
      ctx.moveTo(landmarks[pair[0]].x * w, landmarks[pair[0]].y * hh);
      ctx.lineTo(landmarks[pair[1]].x * w, landmarks[pair[1]].y * hh);
    });
    ctx.stroke();
    ctx.fillStyle = '#ffe066';
    for (var i = 0; i < 21; i++) {
      ctx.beginPath();
      ctx.arc(landmarks[i].x * w, landmarks[i].y * hh, i === 8 ? w / 70 : w / 130, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Result of one frame (called by the library). */
  function onResults(results) {
    if (S.state !== 'on' || !S.opts) return;
    var list = results && results.multiHandLandmarks;
    var lm = list && list.length ? list[0] : null;
    var v = S.video;
    var aspect = v && v.videoWidth > 0 && v.videoHeight > 0 ? v.videoWidth / v.videoHeight : 4 / 3;
    S.frames++;
    A.guard('gesture', 'camera:draw', function () { draw(lm); });
    var cb = S.opts.onHand;
    if (typeof cb === 'function') A.guard('gesture', 'camera:onHand', function () { cb(lm, aspect); });
  }

  function step(gen) {
    if (gen !== S.gen || S.state !== 'on') return;
    var v = S.video;
    if (!S.busy && v && v.readyState >= 2 && v.videoWidth > 0 && v.currentTime !== S.lastTime) {
      S.busy = true;
      S.lastTime = v.currentTime;
      var p;
      try {
        p = S.hands.send({ image: v });
      } catch (err) {
        S.busy = false;
        fail(gen, 'init', err);
        return;
      }
      Promise.resolve(p).then(function () {
        if (gen === S.gen) S.busy = false;
      }, function () {
        if (gen !== S.gen) return;
        S.busy = false;
        fail(gen, 'init', null);
      });
    }
    S.raf = requestAnimationFrame(function () { step(gen); });
  }

  // ---- start ---------------------------------------------------------------------------------------------------------------------------------------
  function ensureVideo(opts) {
    if (opts.video) return opts.video;
    var v = document.createElement('video');
    v.muted = true;
    v.setAttribute('playsinline', '');
    return v;
  }

  function start(opts) {
    stop('restart');
    var gen = S.gen;
    S.opts = opts || {};
    S.wanted = true;
    S.frames = 0;
    watchPage();
    emit(gen, 'starting', null);

    var can = canStart();
    if (!can.ok) {
      Promise.resolve().then(function () { fail(gen, can.error); });
      return;
    }
    S.video = ensureVideo(S.opts);
    S.canvas = S.opts.canvas || null;
    var asked;
    try {
      asked = navigator.mediaDevices.getUserMedia(CONFIG.constraints);
    } catch (err) {
      Promise.resolve().then(function () { fail(gen, classifyError(err), err); });
      return;
    }
    Promise.resolve(asked).then(function (stream) {
      if (gen !== S.gen) {
        releaseStream(stream);      // the mode changed while the permission prompt was open
        return null;
      }
      S.stream = stream;
      stream.getTracks().forEach(function (track) {
        track.addEventListener('ended', function () {
          if (gen === S.gen && S.state === 'on') fail(gen, 'notfound');
        });
      });
      var v = S.video;
      v.muted = true;
      v.srcObject = stream;
      var played = v.play();
      if (played && typeof played.catch === 'function') played.catch(function () { /* waitForPicture decides */ });
      return waitForPicture(gen, v);
    }).then(function (ok) {
      if (!ok || gen !== S.gen) return null;
      emit(gen, 'loading', null);
      return loadLibrary(gen).then(ensureHands);
    }).then(function (hands) {
      if (!hands || gen !== S.gen) return;
      S.lastTime = -1;
      emit(gen, 'on', null);
      step(gen);
    }).catch(function (err) {
      if (gen !== S.gen) return;
      fail(gen, classifyError(err), err);
    });
  }

  // ---- page visibility: the camera is released while the page is hidden -------------------------------------------------------------------
  function pause() {
    if (!S.wanted || S.state === 'off' || S.state === 'paused' || S.state === 'error') return;
    var opts = S.opts;
    var gen = ++S.gen;          // everything in flight is cancelled
    release();
    S.opts = opts;
    emit(gen, 'paused', null);
  }

  function resume() {
    if (!S.wanted || S.state !== 'paused') return;
    var opts = S.opts;
    start(opts);
  }

  function watchPage() {
    if (S.watching) return;
    S.watching = true;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) pause();
      else resume();
    });
    window.addEventListener('pagehide', function () { pause(); });
  }

  G.camera = {
    MEDIAPIPE: { version: MP_VERSION, base: MP_BASE, script: CONFIG.script },
    config: CONFIG,
    connections: CONNECTIONS,
    classifyError: classifyError,
    canStart: canStart,
    start: start,
    stop: stop,
    state: function () { return { state: S.state, error: S.error, frames: S.frames, libraryLoaded: typeof window.Hands === 'function' }; },
    /** Tests only: replace the "is this a secure context" check (the real one reads window.isSecureContext). */
    setSecureCheck: function (fn) { S.secure = typeof fn === 'function' ? fn : function () { return window.isSecureContext !== false; }; }
  };
})(window.AION);
