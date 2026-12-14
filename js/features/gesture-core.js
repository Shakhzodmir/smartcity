/**
 * Gesture control 1/3: the recogniser (docs/ARCHITECTURE.md 5.13 and addendum 8). PURE logic: no DOM, no timers, no Date.now(), no Math.random.
 * Time comes only from the `t` (ms, monotonic) of the samples that are fed in, so the same input always gives the same events
 * (tests/unit/gesture-core.test.mjs). The controller (gesture.js) feeds it and turns its events into actions.
 *
 *   var r = AION.gesture.core.createRecognizer(options);        options override DEFAULTS (deep)
 *   r.on(name | '*', fn) -> off                                  events below; fn(event) where event.type is the name and event.t the time
 *   r.feedPointer({t, x, y, down, swipe, source})                a mouse / touch / key / simulated sample in STAGE px (x null or outside the stage = lost)
 *   r.feedHand({t, landmarks, aspect})                           21 normalised landmarks (MediaPipe order) or null for "no hand in this frame"
 *   r.feedLost(t)   r.tick(t)   r.setTarget(key | null)   r.cancelDwell()   r.reset()   r.state()
 *
 * Events (all carry t):
 *   found / lost                        a hand or pointer appeared / went away (a hand has a grace time: a few missed frames are not "lost")
 *   move {x, y, source}                 the cursor (stage px; a hand is smoothed by the One Euro filter, a pointer is not)
 *   dwell-progress {p 0..1, key}        the target under the cursor keeps still: the ring fills; p 0 = cancelled or reset
 *   dwell-activate {x, y, key}          p reached 1: activate the target (then the same target is locked until the cursor leaves it)
 *   pinch-start {x, y, source}          click at once. source 'mouse' | 'touch' | 'pen' (the browser clicks by itself), 'key' | 'sim' | 'hand' (the controller clicks)
 *   pinch-end {x, y, source, duration, suppressClick}
 *   swipe-left | swipe-right | swipe-up | swipe-down {speed, distance}
 *   palm {source}                       'hand' (open palm held still) or 'longpress' (a pointer held without moving: the click that follows must be suppressed)
 *
 * Precedence (unit-tested): palm > pinch > swipe > dwell. While a pointer button is down or a hand pinches, no dwell runs and the target is locked on release;
 * an open palm never dwells; a swipe cancels the dwell; a long press (button down, still) is a palm, not a click.
 * Every threshold below is a PROPOSAL (nobody has tuned them on real hands: no camera and no user were available) and sits in DEFAULTS.
 */
(function (A) {
  'use strict';

  var G = (A.gesture = A.gesture || {});

  var DEFAULTS = {
    bounds: { w: 1920, h: 3414 },            // the stage; a pointer sample outside it counts as "lost"

    // ---- dwell: hold still over a control (spec: 1.2 s)
    dwellMs: 1200,
    dwellDelayMs: 150,                       // PROPOSAL: the ring starts to fill after this much stillness (no flicker while the cursor travels)
    dwellRadius: { pointer: 24, hand: 64 },  // PROPOSAL: stage px of allowed wobble before the dwell starts again

    // ---- pinch of a hand (ratio = thumb tip to index tip, divided by the hand size)
    pinchOn: 0.30,                           // PROPOSAL
    pinchOff: 0.48,                          // PROPOSAL: hysteresis, so a ratio that wobbles between the two does not toggle
    pinchApproach: 0.62,                     // PROPOSAL: below this the cursor freezes at its last open position (the index tip moves while the fingers close)
    pinchMinMs: 40,                          // PROPOSAL: the ratio must stay low for two frames
    pinchCooldownMs: 350,                    // PROPOSAL: no second click right after one

    // ---- long press of a pointer = open palm
    longPressMs: 800,                        // PROPOSAL
    longPressRadius: 36,                     // PROPOSAL: stage px

    // ---- open palm of a hand: five fingers out, held still
    palmHoldMs: 700,                         // PROPOSAL
    palmMaxSpeed: 0.45,                      // PROPOSAL: stage px per ms of the palm centre that still counts as "still"
    palmCooldownMs: 1500,                    // PROPOSAL

    // ---- swipe: a fast, straight stroke
    swipeWindowMs: 350,                      // PROPOSAL: a mouse drag made by a test tool or a tired hand takes ~0.5 s for the whole stroke
    swipeMinMs: 30,
    swipeMinDist: 520,                       // PROPOSAL: stage px along the main axis
    swipeMinSpeed: 1.4,                      // PROPOSAL: stage px per ms
    swipeAxisRatio: 1.8,                     // PROPOSAL: main axis must be this much longer than the other one
    swipeCooldownMs: 650,                    // PROPOSAL
    swipeOppositeMs: 900,                    // PROPOSAL: the return stroke of a swipe must not fire the opposite swipe
    swipePointingFactor: 2.4,                // PROPOSAL: a hand that points (fewer than 3 fingers out) must be this much faster than an open hand

    // ---- hand tracking
    oneEuro: { minCutoff: 1.0, beta: 0.004, dCutoff: 1.0 },   // PROPOSAL: smoothing of the fingertip (beta is per stage px / s: a hand at 800 px/s gets about 4 Hz)
    region: { x0: 0.12, y0: 0.10, x1: 0.88, y1: 0.80 },       // PROPOSAL: the part of the camera picture that reaches the whole stage
    mirror: true,                                             // the picture is shown as in a mirror, so the cursor follows the hand the same way
    aspect: 16 / 9,                                           // picture width / height, for distances in the picture
    minHandSize: 0.04,                                        // palm length (picture heights) below which a detection is ignored
    fingerRatio: 1.15,                                        // fingertip-to-wrist / middle-joint-to-wrist above this = finger out
    thumbOut: 0.7,                                            // thumb tip to index base / hand size above this = thumb out
    lostGraceMs: 300                                          // PROPOSAL: a hand that is missing for this long is gone
  };

  var LM = { WRIST: 0, THUMB_TIP: 4, THUMB_IP: 3, INDEX_MCP: 5, INDEX_PIP: 6, INDEX_TIP: 8, MIDDLE_MCP: 9, MIDDLE_PIP: 10, MIDDLE_TIP: 12,
    RING_MCP: 13, RING_PIP: 14, RING_TIP: 16, PINKY_MCP: 17, PINKY_PIP: 18, PINKY_TIP: 20 };
  var EVENTS = ['found', 'lost', 'move', 'dwell-progress', 'dwell-activate', 'pinch-start', 'pinch-end',
    'swipe-left', 'swipe-right', 'swipe-up', 'swipe-down', 'palm'];

  // ---- small helpers -------------------------------------------------------------------------------------------------------
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist(ax, ay, bx, by) { var dx = ax - bx; var dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }

  function merge(base, extra) {
    var out = {};
    var k;
    for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
    if (extra) {
      for (k in extra) {
        if (!Object.prototype.hasOwnProperty.call(extra, k)) continue;
        var v = extra[k];
        out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' ? merge(base[k], v) : v;
      }
    }
    return out;
  }

  // ---- One Euro filter (Casiez, Roussel, Vogel 2012) --------------------------------------------------------------------------
  function alphaFor(cutoff, dtSec) {
    var tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dtSec);
  }

  /** filter(value, tMs) -> smoothed value. A repeated or backwards timestamp returns the last output (no NaN). reset() forgets everything. */
  function createOneEuro(cfg) {
    var c = merge({ minCutoff: 1.0, beta: 0.0, dCutoff: 1.0 }, cfg);
    var xHat = null;
    var dxHat = 0;
    var tPrev = 0;
    return {
      filter: function (value, t) {
        if (!isNum(value)) return xHat === null ? 0 : xHat;
        if (xHat === null) {
          xHat = value;
          tPrev = t;
          dxHat = 0;
          return xHat;
        }
        var dt = (t - tPrev) / 1000;
        if (!(dt > 0)) return xHat;
        tPrev = t;
        var dxRaw = (value - xHat) / dt;
        dxHat = dxHat + alphaFor(c.dCutoff, dt) * (dxRaw - dxHat);
        var cutoff = c.minCutoff + c.beta * Math.abs(dxHat);
        xHat = xHat + alphaFor(cutoff, dt) * (value - xHat);
        return xHat;
      },
      reset: function () { xHat = null; dxHat = 0; tPrev = 0; },
      value: function () { return xHat; }
    };
  }

  // ---- landmarks -> features -----------------------------------------------------------------------------------------------------
  /**
   * Features of one hand (21 normalised landmarks, MediaPipe order). Distances are taken in "picture height" units (x is multiplied by the aspect),
   * so a hand has the same size whatever way it is turned. Returns {ok:false} for a malformed or tiny hand.
   *   size    wrist to middle-finger base
   *   pinch   thumb tip to index tip / size
   *   fingers {index, middle, ring, pinky} true = out    extended 0..4    thumb true = out
   *   pose    'open' (3+ fingers out) | 'point' (only the index) | 'fist' (none out) | 'other'
   *   tip     index fingertip {x, y} (normalised)    palm  centre of wrist and the four finger bases {x, y}
   */
  function analyzeHand(lm, aspect, cfg) {
    var o = cfg || DEFAULTS;
    var asp = isNum(aspect) && aspect > 0 ? aspect : o.aspect;
    if (!lm || lm.length < 21) return { ok: false };
    for (var i = 0; i < 21; i++) if (!lm[i] || !isNum(lm[i].x) || !isNum(lm[i].y)) return { ok: false };
    function d(a, b) { return dist(lm[a].x * asp, lm[a].y, lm[b].x * asp, lm[b].y); }
    var size = d(LM.WRIST, LM.MIDDLE_MCP);
    if (!(size >= o.minHandSize)) return { ok: false };
    function out(tip, pip) {
      var base = d(pip, LM.WRIST);
      return base > 0 && d(tip, LM.WRIST) / base > o.fingerRatio;
    }
    var fingers = {
      index: out(LM.INDEX_TIP, LM.INDEX_PIP),
      middle: out(LM.MIDDLE_TIP, LM.MIDDLE_PIP),
      ring: out(LM.RING_TIP, LM.RING_PIP),
      pinky: out(LM.PINKY_TIP, LM.PINKY_PIP)
    };
    var extended = (fingers.index ? 1 : 0) + (fingers.middle ? 1 : 0) + (fingers.ring ? 1 : 0) + (fingers.pinky ? 1 : 0);
    var thumb = d(LM.THUMB_TIP, LM.INDEX_MCP) / size > o.thumbOut;
    var pose = extended >= 3 ? 'open' : fingers.index && extended === 1 ? 'point' : extended === 0 ? 'fist' : 'other';
    var cx = (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5;
    var cy = (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5;
    return {
      ok: true,
      size: size,
      pinch: d(LM.THUMB_TIP, LM.INDEX_TIP) / size,
      fingers: fingers,
      extended: extended,
      thumb: thumb,
      pose: pose,
      tip: { x: lm[LM.INDEX_TIP].x, y: lm[LM.INDEX_TIP].y },
      palm: { x: cx, y: cy }
    };
  }

  /** Normalised picture point -> stage px, through the active region (and the mirror). Points outside the region stick to the edge of the stage. */
  function mapToStage(nx, ny, cfg) {
    var o = cfg || DEFAULTS;
    var u = o.mirror ? 1 - nx : nx;
    var r = o.region;
    return {
      x: clamp((u - r.x0) / (r.x1 - r.x0), 0, 1) * o.bounds.w,
      y: clamp((ny - r.y0) / (r.y1 - r.y0), 0, 1) * o.bounds.h
    };
  }

  // ---- the recogniser ------------------------------------------------------------------------------------------------------------
  function createRecognizer(userOptions) {
    var o = merge(DEFAULTS, userOptions);
    var listeners = {};
    var queue = [];
    var flushing = false;
    var S = fresh();

    function fresh() {
      return {
        t: -Infinity,
        present: false, kind: 'pointer', source: '', x: o.bounds.w / 2, y: o.bounds.h / 2,
        noHandSince: null,
        down: false, downT: 0, downX: 0, downY: 0, longArmed: false, longFired: false,
        pinching: false, pinchSource: '', pinchStartT: 0, pinchBelowSince: null, lastPinchEnd: -Infinity,
        ratio: 1, frozen: false, anchorX: 0, anchorY: 0,
        pose: 'none', extended: 0, thumb: false, palmHeld: false,
        palmX: 0, palmY: 0, palmT: null, speed: 0,
        target: null, lockedKey: null,
        dwell: { key: null, ax: 0, ay: 0, t0: 0, lastT: 0, p: 0, emitted: 0 },
        trail: [], swipeBlockUntil: -Infinity, swipeOppositeUntil: -Infinity, lastSwipeDir: null,
        palm: { since: null, fired: false, last: -Infinity },
        fx: createOneEuro(o.oneEuro), fy: createOneEuro(o.oneEuro)
      };
    }

    // -- events
    function emit(type, data) {
      var ev = data || {};
      ev.type = type;
      queue.push(ev);
    }
    function call(list, ev) {
      for (var i = 0; i < list.length; i++) {
        (function (fn) {
          if (A.guard) A.guard('gesture', 'listener:' + ev.type, function () { fn(ev); });
          else fn(ev);
        })(list[i]);
      }
    }
    function flush() {
      if (flushing) return;
      flushing = true;
      try {
        while (queue.length) {
          var ev = queue.shift();
          call((listeners[ev.type] || []).slice(), ev);
          call((listeners['*'] || []).slice(), ev);
        }
      } finally {
        flushing = false;
      }
    }

    function time(t) {
      if (!isNum(t)) t = isFinite(S.t) ? S.t : 0;
      if (t < S.t) t = S.t;       // never go backwards (keeps every duration >= 0)
      S.t = t;
      return t;
    }

    function outside(x, y) { return x < 0 || y < 0 || x > o.bounds.w || y > o.bounds.h; }

    // -- presence
    function markPresent(t, kind, source) {
      var wasPresent = S.present;
      S.present = true;
      S.kind = kind;
      S.source = source;
      if (!wasPresent) emit('found', { t: t, x: S.x, y: S.y, kind: kind, source: source });
    }

    function loseNow(t) {
      if (!S.present) return;
      if (S.pinching) endPinch(t, { reason: 'lost', suppressClick: true });
      S.down = false;
      S.longArmed = false;
      resetDwell(t, false);
      S.lockedKey = null;
      S.trail.length = 0;
      S.palm.since = null;
      S.palm.fired = false;
      S.palmHeld = false;
      S.palmT = null;
      S.pinchBelowSince = null;
      S.noHandSince = null;
      S.frozen = false;
      S.pose = 'none';
      S.present = false;
      S.fx.reset();
      S.fy.reset();
      emit('lost', { t: t, x: S.x, y: S.y });
    }

    function checkLost(t) {
      if (S.present && S.noHandSince !== null && t - S.noHandSince >= o.lostGraceMs) loseNow(t);
    }

    // -- dwell
    function setProgress(t, p, key) {
      var d = S.dwell;
      d.p = p;
      if (p === d.emitted) return;
      if (p === 0 || p === 1 || Math.abs(p - d.emitted) >= 0.02) {
        emit('dwell-progress', { t: t, p: p, key: key });
        d.emitted = p;
      }
    }

    function resetDwell(t, lock) {
      var d = S.dwell;
      if (d.emitted !== 0) emit('dwell-progress', { t: t, p: 0, key: d.key });
      d.key = null;
      d.p = 0;
      d.emitted = 0;
      if (lock) S.lockedKey = S.target;
    }

    function updateDwell(t) {
      var d = S.dwell;
      var gap = S.present && S.noHandSince !== null;
      var eligible = S.present && !S.pinching && !S.down && !S.palmHeld && S.target !== null && S.target !== S.lockedKey;
      if (gap && eligible && d.key !== null) {
        // a few frames without a hand: the clock of the dwell waits instead of starting again
        d.t0 += t - d.lastT;
        d.lastT = t;
        return;
      }
      if (!eligible || gap) {
        if (d.key !== null || d.emitted !== 0) resetDwell(t, false);
        return;
      }
      var radius = S.kind === 'hand' ? o.dwellRadius.hand : o.dwellRadius.pointer;
      if (d.key !== S.target) {
        if (d.emitted !== 0) resetDwell(t, false);
        d.key = S.target;
        d.ax = S.x;
        d.ay = S.y;
        d.t0 = t;
      } else if (dist(S.x, S.y, d.ax, d.ay) > radius) {
        d.ax = S.x;
        d.ay = S.y;
        d.t0 = t;
      }
      d.lastT = t;
      var held = t - d.t0;
      if (held >= o.dwellMs) {
        var key = d.key;
        setProgress(t, 1, key);
        emit('dwell-activate', { t: t, x: S.x, y: S.y, key: key });
        d.emitted = 1;
        resetDwell(t, true);
        return;
      }
      var p = clamp((held - o.dwellDelayMs) / (o.dwellMs - o.dwellDelayMs), 0, 1);
      setProgress(t, p, d.key);
    }

    // -- pinch (a pointer button / key, or a hand)
    function startPinch(t, source, x, y) {
      S.pinching = true;
      S.pinchSource = source;
      S.pinchStartT = t;
      resetDwell(t, true);
      S.trail.length = 0;
      emit('pinch-start', { t: t, x: x, y: y, source: source });
    }

    function endPinch(t, info) {
      S.pinching = false;
      S.lastPinchEnd = t;
      emit('pinch-end', { t: t, x: S.x, y: S.y, source: S.pinchSource, duration: Math.max(0, t - S.pinchStartT),
        suppressClick: !!(info && info.suppressClick) || S.longFired, reason: info && info.reason ? info.reason : 'release' });
      S.longFired = false;
      S.lockedKey = S.target;
    }

    // -- swipe
    var OPPOSITE = { left: 'right', right: 'left', up: 'down', down: 'up' };

    function pushTrail(t, x, y, factor) {
      var tr = S.trail;
      tr.push({ t: t, x: x, y: y });
      while (tr.length > 1 && t - tr[0].t > o.swipeWindowMs) tr.shift();
      if (tr.length < 2 || t < S.swipeBlockUntil) return;
      var a = tr[0];
      var dt = t - a.t;
      if (dt < o.swipeMinMs) return;
      var dx = x - a.x;
      var dy = y - a.y;
      var ax = Math.abs(dx);
      var ay = Math.abs(dy);
      var main = Math.max(ax, ay);
      var minor = Math.min(ax, ay);
      if (main < o.swipeMinDist || main < minor * o.swipeAxisRatio) return;
      var speed = main / dt;
      if (speed < o.swipeMinSpeed * factor) return;
      var dir = ax >= ay ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
      if (S.lastSwipeDir && OPPOSITE[dir] === S.lastSwipeDir && t < S.swipeOppositeUntil) return;
      S.lastSwipeDir = dir;
      S.swipeBlockUntil = t + o.swipeCooldownMs;
      S.swipeOppositeUntil = t + o.swipeOppositeMs;
      tr.length = 0;
      resetDwell(t, true);
      emit('swipe-' + dir, { t: t, speed: speed, distance: main, x: x, y: y });
    }

    // -- long press of a pointer
    function updateHold(t) {
      if (S.down && S.longArmed && !S.longFired && t - S.downT >= o.longPressMs) {
        S.longFired = true;
        S.longArmed = false;
        emit('palm', { t: t, x: S.x, y: S.y, source: 'longpress' });
      }
    }

    function updateAll(t) {
      updateHold(t);
      checkLost(t);
      updateDwell(t);
    }

    // ---- inputs ----------------------------------------------------------------------------------------------------------------------
    function feedPointer(s) {
      s = s || {};
      var t = time(s.t);
      if (!isNum(s.x) || !isNum(s.y) || outside(s.x, s.y)) {
        loseNow(t);
        flush();
        return;
      }
      var source = s.source || 'mouse';
      var moved = s.x !== S.x || s.y !== S.y || !S.present;
      S.x = s.x;
      S.y = s.y;
      S.noHandSince = null;
      S.palmHeld = false;
      markPresent(t, 'pointer', source);
      var down = !!s.down;
      if (down && !S.down) {
        S.down = true;
        S.downT = t;
        S.downX = S.x;
        S.downY = S.y;
        // a long press is the open palm of a mouse / finger / pen; a held key (Space) or a simulated press has already clicked and must not close what it opened
        S.longArmed = source === 'mouse' || source === 'touch' || source === 'pen';
        S.longFired = false;
        startPinch(t, source, S.x, S.y);
      } else if (!down && S.down) {
        S.down = false;
        S.longArmed = false;
        endPinch(t, null);
      }
      if (S.down && S.longArmed && dist(S.x, S.y, S.downX, S.downY) > o.longPressRadius) S.longArmed = false;
      if (moved) emit('move', { t: t, x: S.x, y: S.y, source: source });
      if (s.swipe) pushTrail(t, S.x, S.y, 1);
      else S.trail.length = 0;
      updateAll(t);
      flush();
    }

    function feedHand(s) {
      s = s || {};
      var t = time(s.t);
      var a = s.landmarks ? analyzeHand(s.landmarks, s.aspect, o) : null;
      if (!a || !a.ok) {
        if (S.present && S.noHandSince === null) S.noHandSince = t;
        updateAll(t);
        flush();
        return;
      }
      S.noHandSince = null;
      var raw = mapToStage(a.tip.x, a.tip.y, o);
      var x = S.fx.filter(raw.x, t);
      var y = S.fy.filter(raw.y, t);
      var wasPresent = S.present;
      var before = S.x + ',' + S.y;
      S.ratio = a.pinch;
      S.pose = a.pose;
      S.extended = a.extended;
      S.thumb = a.thumb;

      // pinch with hysteresis; the cursor freezes while the fingers close, so the click lands where the finger pointed
      if (!S.pinching) {
        if (a.pinch > o.pinchApproach || !wasPresent) {
          S.frozen = false;
          S.anchorX = x;
          S.anchorY = y;
        } else {
          S.frozen = true;
        }
      }
      var cx = S.frozen || S.pinching ? S.anchorX : x;
      var cy = S.frozen || S.pinching ? S.anchorY : y;
      S.x = cx;
      S.y = cy;
      markPresent(t, 'hand', 'hand');
      if (before !== S.x + ',' + S.y || !wasPresent) emit('move', { t: t, x: S.x, y: S.y, source: 'hand' });

      if (!S.pinching) {
        if (a.pinch <= o.pinchOn) {
          if (S.pinchBelowSince === null) S.pinchBelowSince = t;
          if (t - S.pinchBelowSince >= o.pinchMinMs && t - S.lastPinchEnd >= o.pinchCooldownMs) {
            startPinch(t, 'hand', S.anchorX, S.anchorY);
          }
        } else {
          S.pinchBelowSince = null;
        }
      } else if (a.pinch >= o.pinchOff) {
        S.pinchBelowSince = null;
        endPinch(t, null);
      }

      // palm centre: speed (for "held still") and the swipe trail
      var pm = mapToStage(a.palm.x, a.palm.y, o);
      if (S.palmT !== null && t > S.palmT) {
        var inst = dist(pm.x, pm.y, S.palmX, S.palmY) / (t - S.palmT);
        S.speed = S.speed + 0.4 * (inst - S.speed);
      }
      S.palmX = pm.x;
      S.palmY = pm.y;
      S.palmT = t;

      // open palm: five fingers out, not pinching, held still
      var palmPose = a.pose === 'open' && a.extended === 4 && a.thumb && !S.pinching;
      S.palmHeld = palmPose;
      if (!palmPose) {
        S.palm.since = null;
        S.palm.fired = false;
      } else if (S.speed > o.palmMaxSpeed) {
        S.palm.since = null;
      } else {
        if (S.palm.since === null) S.palm.since = t;
        if (!S.palm.fired && t - S.palm.since >= o.palmHoldMs && t - S.palm.last >= o.palmCooldownMs) {
          S.palm.fired = true;
          S.palm.last = t;
          resetDwell(t, true);
          emit('palm', { t: t, x: S.x, y: S.y, source: 'hand' });
        }
      }

      // swipe: any pose except a pinch; a pointing hand has to be much faster than an open one
      if (!S.pinching && !S.frozen) pushTrail(t, pm.x, pm.y, a.extended >= 3 ? 1 : o.swipePointingFactor);
      else S.trail.length = 0;

      updateAll(t);
      flush();
    }

    // ---- public ----------------------------------------------------------------------------------------------------------------------
    return {
      options: o,
      EVENTS: EVENTS,

      on: function (name, fn) {
        if (typeof fn !== 'function') return function () {};
        (listeners[name] = listeners[name] || []).push(fn);
        return function off() {
          var list = listeners[name] || [];
          var at = list.indexOf(fn);
          if (at >= 0) list.splice(at, 1);
        };
      },

      feedPointer: feedPointer,
      feedHand: feedHand,

      /** The pointer left the stage / the window, or a hand is certainly gone: lost at once. */
      feedLost: function (t) {
        loseNow(time(t));
        flush();
      },

      /** Time passes without a new sample (a still pointer, a hand that is not detected): the dwell fills, a long press fires, a missing hand is given up. */
      tick: function (t) {
        updateAll(time(t));
        flush();
      },

      /** What the cursor is over: a key of a control that can be activated, or null. Dwell only runs over a target. */
      setTarget: function (key) {
        var next = key === null || key === undefined ? null : String(key);
        if (next === S.target) return;
        S.target = next;
        if (S.lockedKey !== null && S.lockedKey !== next) S.lockedKey = null;
        if (isFinite(S.t)) {
          updateDwell(S.t);
          flush();
        }
      },

      /** The screen changed under the cursor (a window opened, the tab changed): stop the dwell and lock the target until the cursor leaves it. */
      cancelDwell: function () {
        resetDwell(isFinite(S.t) ? S.t : 0, true);
        flush();
      },

      /** Start again (mode changed, page hidden). Listeners stay. */
      reset: function () {
        S = fresh();
        queue.length = 0;
      },

      state: function () {
        return {
          present: S.present, kind: S.kind, source: S.source, x: S.x, y: S.y, down: S.down, pinching: S.pinching, frozen: S.frozen,
          pose: S.pose, extended: S.extended, ratio: S.ratio, palmHeld: S.palmHeld, target: S.target, locked: S.lockedKey,
          dwell: { key: S.dwell.key, p: S.dwell.p }, t: isFinite(S.t) ? S.t : 0, noHandSince: S.noHandSince
        };
      }
    };
  }

  G.core = {
    DEFAULTS: DEFAULTS,
    EVENTS: EVENTS,
    LM: LM,
    merge: merge,
    createRecognizer: createRecognizer,
    createOneEuro: createOneEuro,
    analyzeHand: analyzeHand,
    mapToStage: mapToStage
  };
})(window.AION);
