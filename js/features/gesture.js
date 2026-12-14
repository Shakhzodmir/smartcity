/**
 * Gesture control 3/3: the controller (docs/ARCHITECTURE.md 5.13 and addendum 8). Touch-free operation of the kiosk with a virtual hand.
 * Files: gesture-core.js (pure recogniser), gesture-camera.js (camera + MediaPipe Hands), this file (cursor, actions, entry points),
 * js/ui/ge-*.js (cursor, help card, indicator, preview), js/i18n/gesture.js, css/features/gesture.css.
 *
 * Modes (store.gesture, not persisted, reset to 'off' by AION.reset): 'off' | 'pointer' | 'camera'. ONE store listener sets everything up and tears it down;
 * every entry point (presenter buttons, the indicator, the G key, the QA hook) only sets the store.
 *   off      nothing is listening except the G key and the QA hook, the layer is hidden: the normal mouse, touch and keyboard are untouched
 *   pointer  the mouse / touch / pen / keyboard stand in for the hand: the ring follows the pointer, holding still for 1.2 s clicks (dwell),
 *            a pressed button or Space is a pinch, a fast stroke with the button held (or Shift) is a swipe, a long press is the open palm
 *   camera   a hand seen by the camera drives the same recogniser: index fingertip = ring, thumb + index together = pinch, open palm held = palm, fast sweep = swipe
 *
 * What the gestures do:  swipe left / right = next / previous tab (wraps around; not while a window or the voice area is open),
 *   swipe up / down = scroll the region under the ring by 80 % (else the content region),  pinch = click at the ring,
 *   hold still over a control = click (ring fills first),  open palm = close the front card, then the window (bus event 'gesture:palm').
 *
 * Keys (only while a mode is on, never in a text field, never with Ctrl / Alt / Meta):  G on/off (always listening)  W A S D move the ring (hold = faster)
 *   Space pinch (only when the ring is shown and nothing clickable has the keyboard focus)  Shift+arrows swipe  P palm  H how to use  Escape closes the help card.
 *
 * Hooks for other areas and tests: AION.gesture.state()  AION.gesture.hitTest(x, y)  AION.gesture.toClient(x, y)  data-ge-target (an element that dwell may click although it has
 *   no role)  data-ge-skip (an element and its children that dwell must not click)  bus 'gesture:palm'  bus 'qa:gesture' (names: swipe-left swipe-right swipe-up swipe-down
 *   pinch palm point:x,y dwell; ignored while the mode is off).
 * Times: everything uses performance.now() plus a QA offset (the 'dwell' hook moves time forward instead of waiting), and the recogniser only ever sees these numbers.
 */
(function (A) {
  'use strict';

  var G = (A.gesture = A.gesture || {});
  var h = A.dom.h;

  var STAGE_W = 1920;
  var STAGE_H = 3414;
  var KEY_STEP = 48;            // PROPOSAL: stage px per key press of W A S D, growing while the key is held
  var HIT_EVERY = 100;          // ms between two hit tests while the ring does not move (the screen may change under it)
  var PALM_FLASH = 700;         // ms the ring shows the open palm after a palm action
  var TOUCH_LINGER = 500;       // ms the ring stays after a finger is lifted

  // what dwell may click: the same list that the QA tool counts as "interactive" (so every control a test sees is a target), plus an opt-in attribute
  var ROLES = ['button', 'tab', 'menuitem', 'switch', 'checkbox', 'link', 'radio', 'option', 'menuitemcheckbox', 'menuitemradio'];
  var CONTROL = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [onclick], ' +
    ROLES.map(function (r) { return '[role="' + r + '"]'; }).join(', ');
  var NOT_TEXT = ['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'image', 'color', 'file'];

  var C = {
    ready: false,
    mode: 'off',
    core: null,
    layer: null, cursor: null, target: null, help: null, helpClose: null, indicator: null, preview: null, previewVideo: null, previewCanvas: null,
    listening: false, stopLoop: null, offs: [],
    simOffset: 0, lastHit: 0, lastActivity: 0,
    targetEl: null, targetKey: null, ids: null, idSeq: 0,
    helpOpen: false, helpReturn: null,
    keyCursor: { x: STAGE_W / 2, y: STAGE_H / 2 }, keyMode: false, keyDown: false, keyRepeat: 0,
    down: false, dirty: false, suppressClick: false, touchTimer: 0, palmUntil: 0,
    camera: { state: 'off', error: null, gen: 0 }, lastError: null,
    last: null,
    painted: { x: NaN, y: NaN, state: '', p: -1, target: null, tOn: false, tx: NaN, ty: NaN, tw: NaN, th: NaN, preview: '' },
    status: null, pressed: []
  };

  function t(key) { return A.i18n.t(key); }
  function now() { return performance.now() + C.simOffset; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function r1(v) { return Math.round(v * 10) / 10; }

  // ---- stage <-> client ----------------------------------------------------------------------------------------------------------------
  function stageRect() { return A.stage.el.getBoundingClientRect(); }

  /** Stage px -> client px (there is no AION.stage.fromStage: the stage is scaled by a transform, so use its measured box). */
  function toClient(x, y) {
    var r = stageRect();
    var sx = r.width ? r.width / STAGE_W : A.stage.scale;
    var sy = r.height ? r.height / STAGE_H : A.stage.scale;
    return { x: r.left + x * sx, y: r.top + y * sy };
  }

  // ---- hit test -------------------------------------------------------------------------------------------------------------------------------
  function isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') return NOT_TEXT.indexOf((el.getAttribute('type') || 'text').toLowerCase()) < 0;
    return !!el.isContentEditable;
  }

  function isDisabled(el) { return !!el.disabled || el.getAttribute('aria-disabled') === 'true'; }

  /** Can dwell click this element? A native control, a role, [data-ge-target], or a "looks clickable" element (cursor: pointer, the root of such a subtree). */
  function isTarget(el) {
    if (el.nodeType !== 1 || isDisabled(el)) return false;
    if (el.closest('[inert], [data-ge-skip]')) return false;
    if (el === (A.shell && A.shell.content) || el.getAttribute('data-qa') === 'overlay.backdrop' || el.classList.contains('ui-overlay__backdrop')) return false;
    if (el.hasAttribute('data-ge-target') || el.matches(CONTROL)) return true;
    var cs = window.getComputedStyle(el);
    if (cs.cursor !== 'pointer') return false;
    var p = el.parentElement;
    return !(p && window.getComputedStyle(p).cursor === 'pointer');
  }

  /**
   * The control under a client point. Only the topmost element and its ancestors count (so a window in front blocks what is behind it, like the real mouse);
   * elements with pointer-events: none are not hit (so the ring itself never is).
   */
  function hitControl(cx, cy) {
    var list = document.elementsFromPoint(cx, cy);
    var el = list.length ? list[0] : null;
    while (el && el !== document.body && el !== document.documentElement) {
      if (isTarget(el)) return el;
      el = el.parentElement;
    }
    return null;
  }

  function keyOf(el) {
    var id = C.ids.get(el);
    if (!id) {
      id = ++C.idSeq;
      C.ids.set(el, id);
    }
    return (el.getAttribute('data-qa') || el.tagName.toLowerCase()) + '#' + id;
  }

  function setTargetEl(el) {
    if (el === C.targetEl) return;
    C.targetEl = el;
    C.targetKey = el ? keyOf(el) : null;
    C.core.setTarget(C.targetKey);
  }

  function refreshTarget() {
    C.lastHit = now();
    var s = C.core.state();
    if (!s.present) {
      setTargetEl(null);
      return;
    }
    var c = toClient(s.x, s.y);
    setTargetEl(hitControl(c.x, c.y));
  }

  /** Public, for tests: {qa, tag, key} of the control at a stage point, or null. */
  G.hitTest = function (x, y) {
    if (!A.stage || !A.stage.el) return null;
    var c = toClient(x, y);
    var el = hitControl(c.x, c.y);
    return el ? { qa: el.getAttribute('data-qa') || '', tag: el.tagName.toLowerCase() } : null;
  };
  G.toClient = function (x, y) { return A.stage && A.stage.el ? toClient(x, y) : null; };

  // ---- activation (a click that the page cannot tell from a real one, except isTrusted) --------------------------------------------------------
  function fire(el, type, init) {
    var Ctor = type.indexOf('pointer') === 0 && typeof window.PointerEvent === 'function' ? window.PointerEvent : window.MouseEvent;
    el.dispatchEvent(new Ctor(type, init));
  }

  /**
   * pointerdown, mousedown, pointerup, mouseup, click at a stage point on `el`. Used for dwell and for the pinch of a hand, a key or the QA hook;
   * NEVER for a real mouse / touch / pen (the browser clicks by itself: a second click would flip a toggle twice).
   */
  function activate(el, x, y, why) {
    if (!el || !el.isConnected) return false;
    var c = toClient(x, y);
    var base = { bubbles: true, cancelable: true, composed: true, view: window, clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, button: 0 };
    function mk(extra) {
      var o = {};
      var k;
      for (k in base) o[k] = base[k];
      for (k in extra) o[k] = extra[k];
      return o;
    }
    A.guard('gesture', 'activate:' + why, function () {
      fire(el, 'pointerdown', mk({ buttons: 1, pressure: 0.5, pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 }));
      fire(el, 'mousedown', mk({ buttons: 1, detail: 1 }));
      fire(el, 'pointerup', mk({ buttons: 0, pressure: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 }));
      fire(el, 'mouseup', mk({ buttons: 0, detail: 1 }));
      fire(el, 'click', mk({ buttons: 0, detail: 1 }));
      if (el.isConnected && el.matches && el.matches('input, textarea, select, [contenteditable=""], [contenteditable="true"]') && typeof el.focus === 'function') {
        el.focus({ preventScroll: true });
      }
    });
    C.last = { type: why, qa: el.getAttribute('data-qa') || '', tag: el.tagName.toLowerCase() };
    touchIdle();
    return true;
  }

  function touchIdle() {
    var t0 = now();
    if (t0 - C.lastActivity < 250) return;
    C.lastActivity = t0;
    if (A.idle && typeof A.idle.touch === 'function') A.idle.touch();
  }

  // ---- actions --------------------------------------------------------------------------------------------------------------------------------
  function swipeTab(step) {
    if (A.overlay.current() || A.store.get('voice') !== 'off') return false;
    var ids = (A.shell && A.shell.tabIds ? A.shell.tabIds() : []).filter(function (id) { return A.store.SCHEMA.tab.ok(id); });
    if (ids.length < 2) return false;
    var at = ids.indexOf(A.store.get('tab'));
    if (at < 0) at = 0;
    return A.store.set('tab', ids[(at + step + ids.length) % ids.length]);
  }

  function canScrollY(el) {
    if (!el || el.nodeType !== 1 || !(el.scrollHeight > el.clientHeight + 1)) return false;
    return /(auto|scroll)/.test(window.getComputedStyle(el).overflowY);
  }

  function scrollerAt() {
    var s = C.core.state();
    var el = null;
    if (s.present) {
      var c = toClient(s.x, s.y);
      var list = document.elementsFromPoint(c.x, c.y);
      el = list.length ? list[0] : null;
    }
    while (el && el !== document.body && el !== document.documentElement) {
      if (canScrollY(el)) return el;
      el = el.parentElement;
    }
    if (A.overlay.current()) {
      var layer = document.querySelector('.ui-overlay__layer');
      var inside = layer ? A.dom.qsa('*', layer).filter(canScrollY)[0] : null;
      if (inside) return inside;
    }
    return A.shell && A.shell.content ? A.shell.content : null;
  }

  function swipeScroll(sign) {
    var el = scrollerAt();
    if (!el) return false;
    var by = Math.round(el.clientHeight * 0.8) * sign;
    var before = el.scrollTop;
    if (typeof el.scrollBy === 'function') el.scrollBy({ top: by, behavior: A.motion.reduced() ? 'auto' : 'smooth' });
    else el.scrollTop += by;
    // a smooth scroll has not moved yet: "handled" means there was room to move
    var room = by > 0 ? el.scrollHeight - el.clientHeight - before > 1 : before > 1;
    return room;
  }

  function doSwipe(dir, source) {
    var handled = false;
    if (dir === 'left') handled = swipeTab(1);
    else if (dir === 'right') handled = swipeTab(-1);
    else if (dir === 'up') handled = swipeScroll(1);
    else if (dir === 'down') handled = swipeScroll(-1);
    C.last = { type: 'swipe-' + dir, source: source, handled: handled };
    touchIdle();
    afterScreenChange();
    return handled;
  }

  function doPalm(source) {
    var handled = false;
    if (C.helpOpen) {
      hideHelp();
      handled = true;
    } else if (A.overlay.current()) {
      handled = A.overlay.close();
    }
    C.palmUntil = now() + PALM_FLASH;
    C.last = { type: 'palm', source: source, handled: handled };
    touchIdle();
    A.bus.emit('gesture:palm', { source: source, closed: handled });
    return handled;
  }

  /** The screen changed under the ring (tab, window): stop the dwell, lock the target until the ring leaves it, look again after the DOM settled. */
  function afterScreenChange() {
    if (!C.core) return;
    C.core.cancelDwell();
    refreshTarget();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { if (C.mode !== 'off') refreshTarget(); });
  }

  // ---- help card ------------------------------------------------------------------------------------------------------------------------------
  function showHelp() {
    if (!C.help || C.mode === 'off') return;
    if (!C.helpOpen) C.helpReturn = document.activeElement;
    C.help.hidden = false;
    C.helpOpen = true;
    // a window in front traps the focus: do not fight it
    if (!A.overlay.current() && C.helpClose) C.helpClose.focus({ preventScroll: true });
    afterScreenChange();
  }

  function hideHelp() {
    if (!C.help) return;
    var had = C.helpOpen;
    C.help.hidden = true;
    C.helpOpen = false;
    var back = C.helpReturn;
    C.helpReturn = null;
    if (had && back && back.isConnected && back !== document.body && typeof back.focus === 'function' && (C.help.contains(document.activeElement) || document.activeElement === document.body)) {
      back.focus({ preventScroll: true });
    }
    if (had) afterScreenChange();
  }

  // ---- layer ----------------------------------------------------------------------------------------------------------------------------------
  function ensureLayer() {
    if (C.layer) return;
    C.cursor = A.ui.build('ge.cursor', { state: 'lost' });
    C.target = h('div', { class: 'ge-target', qa: 'gesture.target', attrs: { 'aria-hidden': 'true' } });
    C.help = A.ui.build('ge.help', { mode: 'pointer', onClose: hideHelp });
    C.help.hidden = true;
    C.helpClose = C.help.querySelector('[data-qa="gesture.help.close"]');
    C.indicator = A.ui.build('ge.indicator', {
      mode: 'pointer',
      onHelp: function () { if (C.helpOpen) hideHelp(); else showHelp(); },
      onOff: function () { A.store.set('gesture', 'off'); }
    });
    C.preview = A.ui.build('ge.preview', { state: 'starting' });
    C.preview.hidden = true;
    C.previewVideo = C.preview.querySelector('video');
    C.previewCanvas = C.preview.querySelector('canvas');
    C.layer = h('div', { class: 'ge-layer', qa: 'gesture.layer', attrs: { hidden: true, 'data-over-voice': A.store.get('voice') !== 'off' ? '1' : '0' } },
      C.preview, C.indicator, C.help, C.target, C.cursor);
    A.stage.el.appendChild(C.layer);
    A.i18n.apply(C.layer);
  }

  function renderMode() {
    if (!C.layer) return;
    var mode = C.mode;
    C.layer.hidden = mode === 'off';
    C.layer.setAttribute('data-gesture', mode);
    if (mode !== 'off') {
      C.indicator.setAttribute('data-mode', mode);
      C.help.setAttribute('data-mode', mode);
    }
    var showPreview = mode === 'camera';
    C.preview.hidden = !showPreview;
    C.painted.preview = '';
  }

  // ---- painting (once per frame) -----------------------------------------------------------------------------------------------------------
  function paintTarget() {
    var P = C.painted;
    var el = C.targetEl;
    if (!el || !el.isConnected) {
      if (P.tOn) {
        C.target.removeAttribute('data-on');
        P.tOn = false;
      }
      return;
    }
    var r = el.getBoundingClientRect();
    var sr = stageRect();
    var sx = sr.width / STAGE_W;
    var sy = sr.height / STAGE_H;
    if (!(sx > 0) || !(sy > 0) || !(r.width > 0)) return;
    var x = r1((r.left - sr.left) / sx);
    var y = r1((r.top - sr.top) / sy);
    var w = r1(r.width / sx);
    var hh = r1(r.height / sy);
    if (x !== P.tx || y !== P.ty) {
      C.target.style.setProperty('--ge-tx', x + 'px');
      C.target.style.setProperty('--ge-ty', y + 'px');
      P.tx = x;
      P.ty = y;
    }
    if (w !== P.tw || hh !== P.th) {
      C.target.style.setProperty('--ge-tw', w + 'px');
      C.target.style.setProperty('--ge-th', hh + 'px');
      P.tw = w;
      P.th = hh;
    }
    if (!P.tOn) {
      C.target.setAttribute('data-on', '1');
      P.tOn = true;
    }
  }

  function cursorState(s) {
    if (!s.present) return 'lost';
    if (s.pinching || s.down) return 'pinch';
    if (s.palmHeld || now() < C.palmUntil) return 'palm';
    if (s.dwell.p > 0) return 'dwell';
    return C.targetEl ? 'hover' : 'idle';
  }

  function paint() {
    if (!C.cursor || C.mode === 'off') return;
    var P = C.painted;
    var s = C.core.state();
    var state = cursorState(s);
    if (s.x !== P.x || s.y !== P.y) {
      C.cursor.style.setProperty('--ge-x', r1(s.x) + 'px');
      C.cursor.style.setProperty('--ge-y', r1(s.y) + 'px');
      P.x = s.x;
      P.y = s.y;
    }
    if (state !== P.state) {
      C.cursor.setAttribute('data-state', state);
      P.state = state;
    }
    var p = state === 'dwell' || state === 'hover' || state === 'idle' ? s.dwell.p : 0;
    if (p !== P.p) {
      G.setCursorProgress(C.cursor, p);
      P.p = p;
    }
    var qa = C.targetEl ? C.targetEl.getAttribute('data-qa') || C.targetEl.tagName.toLowerCase() : '';
    if (qa !== P.target) {
      if (qa) C.cursor.setAttribute('data-target', qa);
      else C.cursor.removeAttribute('data-target');
      P.target = qa;
    }
    paintTarget();
    if (C.mode === 'camera' && C.camera.state === 'on') {
      var ps = s.present && s.kind === 'hand' ? 'tracking' : 'live';
      if (ps !== P.preview) {
        G.setPreviewState(C.preview, ps);
        P.preview = ps;
      }
    }
  }

  function frame() {
    if (C.mode === 'off' || !C.core) return;
    var t0 = now();
    // the hit test is done once per frame, not once per input event (a burst of events must not slow the stroke that they describe)
    if (C.dirty || t0 - C.lastHit >= HIT_EVERY) {
      C.dirty = false;
      refreshTarget();
    }
    C.core.tick(t0);
    paint();
  }

  // ---- recogniser events ------------------------------------------------------------------------------------------------------------------
  function wireCore() {
    var core = C.core;
    core.on('move', function () {
      C.dirty = true;
      touchIdle();
    });
    core.on('found', function () { C.dirty = true; });
    core.on('lost', function () {
      setTargetEl(null);
    });
    core.on('dwell-activate', function (e) {
      refreshTarget();
      if (C.targetEl && C.targetKey === e.key) activate(C.targetEl, e.x, e.y, 'dwell');
    });
    core.on('pinch-start', function (e) {
      touchIdle();
      // a real mouse / finger / pen clicks by itself
      if (e.source === 'mouse' || e.source === 'touch' || e.source === 'pen') return;
      var c = toClient(e.x, e.y);
      var list = document.elementsFromPoint(c.x, c.y);
      var el = list.length ? list[0] : null;
      if (el) activate(el, e.x, e.y, 'pinch');
    });
    core.on('swipe-left', function () { doSwipe('left', C.core.state().source); });
    core.on('swipe-right', function () { doSwipe('right', C.core.state().source); });
    core.on('swipe-up', function () { doSwipe('up', C.core.state().source); });
    core.on('swipe-down', function () { doSwipe('down', C.core.state().source); });
    core.on('palm', function (e) {
      if (e.source === 'longpress') C.suppressClick = true;
      doPalm(e.source);
    });
  }

  // ---- real input (pointer mode and camera mode both listen; only pointer mode uses it for the hand) ----------------------------------
  function feedPoint(x, y, source, down, swipe, stamp) {
    C.keyCursor.x = x;
    C.keyCursor.y = y;
    C.core.feedPointer({ t: stamp === undefined ? now() : stamp, x: x, y: y, down: down, swipe: swipe, source: source });
  }

  function pointerSource(e) { return e.pointerType === 'touch' ? 'touch' : e.pointerType === 'pen' ? 'pen' : 'mouse'; }

  /** The time of an input event (its own time stamp, so that a busy frame does not stretch a fast stroke); now() when the stamp is not usable. */
  function eventTime(e) {
    var n = now();
    var ts = e.timeStamp + C.simOffset;
    return ts > n - 250 && ts <= n + 5 ? ts : n;
  }

  function onPointer(e) {
    // in camera mode the hand is the only thing that moves the ring (the real mouse and touch still click normally: nothing is intercepted)
    if (!e.isTrusted || C.mode !== 'pointer') return;
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    var type = e.type;
    var source = pointerSource(e);
    if (C.touchTimer) {
      clearTimeout(C.touchTimer);
      C.touchTimer = 0;
    }
    if (type === 'pointercancel') {
      C.down = false;
      C.core.feedLost(now());
      return;
    }
    if (type === 'pointerdown') {
      if (e.button !== 0) return;
      C.down = true;
      C.suppressClick = false;
      C.keyMode = false;
    } else if (type === 'pointerup') {
      if (e.button !== 0) return;
      C.down = false;
    } else if (type === 'pointermove') {
      C.keyMode = false;
    }
    var p = A.stage.toStage(e.clientX, e.clientY);
    feedPoint(p.x, p.y, source, C.down, C.down || e.shiftKey, eventTime(e));
    if (type === 'pointerup' && source === 'touch') {
      // a finger has no hover: the ring stays a moment where it was lifted
      C.touchTimer = setTimeout(function () {
        C.touchTimer = 0;
        if (C.mode !== 'off') C.core.feedLost(now());
      }, TOUCH_LINGER);
    }
  }

  function onPointerOut(e) {
    if (!e.isTrusted || C.mode !== 'pointer' || e.relatedTarget || e.pointerType === 'touch') return;
    C.down = false;
    C.core.feedLost(now());
  }

  function onClickCapture(e) {
    if (!C.suppressClick || !e.isTrusted) return;
    C.suppressClick = false;
    e.preventDefault();
    e.stopPropagation();
  }

  function onBlur() {
    if (C.mode !== 'pointer' || !C.core) return;
    C.down = false;
    C.core.feedLost(now());
  }

  // ---- keyboard ---------------------------------------------------------------------------------------------------------------------------
  /** A layout independent name: "KeyG" -> "g" (Korean layouts give another e.key for the same physical key). */
  function keyName(e) {
    var code = e.code || '';
    if (code.indexOf('Key') === 0 && code.length === 4) return code.charAt(3).toLowerCase();
    if (code === 'Space') return 'space';
    var k = e.key || '';
    return k.length === 1 ? k.toLowerCase() : k;
  }

  function plainKey(e) { return !e.ctrlKey && !e.altKey && !e.metaKey && !e.isComposing; }

  function moveKeyCursor(dx, dy) {
    var s = C.core.state();
    var x = clamp((s.present ? s.x : C.keyCursor.x) + dx, 1, STAGE_W - 1);
    var y = clamp((s.present ? s.y : C.keyCursor.y) + dy, 1, STAGE_H - 1);
    feedPoint(x, y, 'key', C.keyDown, false);
  }

  function spacePinchAllowed() {
    if (!C.core.state().present) return false;
    var a = document.activeElement;
    if (!a || a === document.body || a === document.documentElement) return true;
    if (C.keyMode) return true;
    return !(a.matches && (a.matches(CONTROL) || isEditable(a)));
  }

  var ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  var WASD = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0] };

  function onKeyDown(e) {
    if (C.mode === 'off' || !plainKey(e)) return;
    var name = keyName(e);
    if (e.key === 'Escape' && C.helpOpen) {
      e.preventDefault();
      e.stopPropagation();
      hideHelp();
      return;
    }
    if (isEditable(e.target)) return;
    if (e.shiftKey && ARROWS[e.key]) {
      // Shift+arrows would otherwise move the tab focus (roving tabs): the swipe wins while the mode is on
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) doSwipe(ARROWS[e.key], 'key');
      return;
    }
    if (e.shiftKey) return;
    // W A S D and Space stand in for a pointer: only in pointer mode (in camera mode the hand is the pointer)
    if (WASD[name] && C.mode === 'pointer') {
      e.preventDefault();
      C.keyMode = true;
      C.keyRepeat = e.repeat ? C.keyRepeat + 1 : 0;
      var step = KEY_STEP * Math.min(5, 1 + Math.floor(C.keyRepeat / 4));
      moveKeyCursor(WASD[name][0] * step, WASD[name][1] * step);
      return;
    }
    if (name === 'space' && C.mode === 'pointer') {
      if (!spacePinchAllowed()) return;
      e.preventDefault();
      if (e.repeat || C.keyDown) return;
      C.keyDown = true;
      var s = C.core.state();
      feedPoint(s.x, s.y, 'key', true, false);
      return;
    }
    if (e.repeat) return;
    if (name === 'p') {
      e.preventDefault();
      doPalm('key');
    } else if (name === 'h') {
      e.preventDefault();
      if (C.helpOpen) hideHelp();
      else showHelp();
    }
  }

  function onKeyUp(e) {
    if (C.mode !== 'pointer') return;
    if (keyName(e) === 'space' && C.keyDown) {
      e.preventDefault();
      C.keyDown = false;
      var s = C.core.state();
      feedPoint(s.x, s.y, 'key', false, false);
    }
  }

  /** The G key: always listening (also while off). off -> pointer, camera -> pointer, pointer -> off. */
  function onGlobalKey(e) {
    if (e.defaultPrevented || !plainKey(e) || e.repeat || isEditable(e.target)) return;
    if (keyName(e) !== 'g') return;
    A.store.set('gesture', A.store.get('gesture') === 'pointer' ? 'off' : 'pointer');
  }

  // ---- listeners (only while a mode is on) -------------------------------------------------------------------------------------------------
  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    C.offs.push(function () { target.removeEventListener(type, fn, opts); });
  }

  function attach() {
    if (C.listening) return;
    C.listening = true;
    var cap = { capture: true, passive: true };
    ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (name) { listen(document, name, onPointer, cap); });
    listen(document, 'pointerout', onPointerOut, cap);
    listen(document, 'click', onClickCapture, true);
    listen(document, 'keydown', onKeyDown, true);
    listen(document, 'keyup', onKeyUp, true);
    listen(window, 'blur', onBlur);
    C.stopLoop = A.motion.loop(frame);
  }

  function detach() {
    if (!C.listening) return;
    C.listening = false;
    C.offs.forEach(function (off) { off(); });
    C.offs = [];
    if (C.stopLoop) C.stopLoop();
    C.stopLoop = null;
    if (C.touchTimer) clearTimeout(C.touchTimer);
    C.touchTimer = 0;
  }

  // ---- camera ----------------------------------------------------------------------------------------------------------------------------
  function feedHand(landmarks, aspect) {
    if (C.mode !== 'camera') return;
    C.core.feedHand({ t: now(), landmarks: landmarks, aspect: aspect });
    if (landmarks) touchIdle();
  }

  function cameraFailed(code) {
    if (C.mode !== 'camera') return;
    var known = ['insecure', 'unsupported', 'denied', 'notfound', 'inuse', 'load', 'init'];
    var kind = known.indexOf(code) >= 0 ? code : 'generic';
    C.lastError = kind;
    A.toast.show({ text: t('gesture.err.' + kind) + ' ' + t('gesture.err.fallback'), kind: 'warn', ms: 6500 });
    A.store.set('gesture', 'pointer');
  }

  function startCamera() {
    var gen = ++C.camera.gen;
    C.camera.state = 'starting';
    C.camera.error = null;
    G.setPreviewState(C.preview, 'starting');
    C.painted.preview = '';
    var cam = G.camera;
    if (!cam || typeof cam.start !== 'function') {
      Promise.resolve().then(function () { if (gen === C.camera.gen) cameraFailed('init'); });
      return;
    }
    cam.start({
      video: C.previewVideo,
      canvas: C.previewCanvas,
      onState: function (st) {
        if (gen !== C.camera.gen || C.mode !== 'camera') return;
        C.camera.state = st.state;
        C.camera.error = st.error || null;
        if (st.state === 'loading') {
          G.setPreviewState(C.preview, 'loading');
          C.painted.preview = '';
        } else if (st.state === 'on') {
          G.setPreviewState(C.preview, 'live');
          C.painted.preview = 'live';
        } else if (st.state === 'paused') {
          C.core.feedLost(now());
        }
        renderStatus();
        if (st.state === 'error') Promise.resolve().then(function () { if (gen === C.camera.gen) cameraFailed(st.error); });
      },
      onHand: function (landmarks, aspect) {
        if (gen === C.camera.gen) feedHand(landmarks, aspect);
      }
    });
  }

  function stopCamera(reason) {
    C.camera.gen++;
    C.camera.state = 'off';
    C.camera.error = null;
    if (G.camera && typeof G.camera.stop === 'function') G.camera.stop(reason || 'mode');
  }

  // ---- mode changes: the ONE place that sets things up and tears them down ------------------------------------------------------------------
  function onMode(next, prev) {
    if (!C.ready || next === C.mode) return;
    C.mode = next;
    if (next === 'off' || next === 'camera') C.lastError = null;

    if (prev === 'camera' && next !== 'camera') stopCamera(next === 'off' ? 'off' : 'mode');

    if (next === 'off') {
      detach();
      if (C.core) C.core.reset();
      setTargetEl(null);
      C.down = false;
      C.keyDown = false;
      C.keyMode = false;
      C.suppressClick = false;
      C.palmUntil = 0;
      if (C.helpOpen) hideHelp();
      if (C.layer) {
        C.layer.hidden = true;
        C.layer.setAttribute('data-gesture', 'off');
      }
      C.painted = { x: NaN, y: NaN, state: '', p: -1, target: null, tOn: false, tx: NaN, ty: NaN, tw: NaN, th: NaN, preview: '' };
      if (C.target) C.target.removeAttribute('data-on');
      if (prev !== 'off') A.toast.show({ key: 'gesture.toast.off', kind: 'info' });
      renderStatus();
      return;
    }

    ensureLayer();
    renderMode();
    if (prev === 'off') {
      C.core.reset();
      attach();
      showHelp();
    }
    if (next === 'camera') {
      C.core.reset();
      startCamera();
    }
    A.toast.show({ key: next === 'camera' ? 'gesture.toast.camera' : 'gesture.toast.pointer', kind: 'ok' });
    renderStatus();
    paint();
  }

  // ---- presenter panel ------------------------------------------------------------------------------------------------------------------------
  function statusKeys() {
    if (C.mode === 'off') return { keys: ['gesture.status.off'], kind: 'info' };
    if (C.mode === 'pointer') {
      return C.lastError ? { keys: ['gesture.err.' + C.lastError, 'gesture.err.fallback'], kind: 'warn' } : { keys: ['gesture.status.pointer'], kind: 'info' };
    }
    var map = { starting: 'gesture.status.camera.starting', loading: 'gesture.status.camera.loading', on: 'gesture.status.camera.on', paused: 'gesture.status.camera.paused' };
    return { keys: [map[C.camera.state] || map.starting], kind: 'info' };
  }

  function renderStatus() {
    C.pressed.forEach(function (fn) { fn(); });
    var el = C.status;
    if (!el) return;                                       // the presenter panel is not built (kiosk mode, narrow screen)
    var st = statusKeys();
    var sig = st.keys.join('|') + '#' + A.i18n.lang();
    if (el.getAttribute('data-sig') === sig) return;
    A.dom.clear(el);
    st.keys.forEach(function (key, i) {
      el.appendChild(h('span', { attrs: { 'data-i18n': key }, text: (i ? ' ' : '') + t(key) }));
    });
    el.setAttribute('data-kind', st.kind);
    el.setAttribute('data-sig', sig);
  }

  function buildPresenterSection() {
    function modeButton(mode) {
      var b = h('button', {
        class: 'pr-btn',
        qa: 'gesture.mode.' + mode,
        attrs: { type: 'button', 'aria-pressed': 'false' },
        on: { click: function () { A.store.set('gesture', mode); } }
      }, h('span', { class: 'pr-btn__text', attrs: { 'data-i18n': 'gesture.mode.' + mode }, text: t('gesture.mode.' + mode) }));
      C.pressed.push(function () { b.setAttribute('aria-pressed', C.mode === mode ? 'true' : 'false'); });
      return b;
    }
    var help = h('button', {
      class: 'pr-btn',
      qa: 'gesture.help.open',
      attrs: { type: 'button' },
      on: { click: function () { if (C.mode === 'off') A.store.set('gesture', 'pointer'); else showHelp(); } }
    }, h('span', { class: 'pr-btn__text', attrs: { 'data-i18n': 'gesture.help.open' }, text: t('gesture.help.open') }));
    C.status = h('p', { class: 'ge-pr__status', qa: 'gesture.status', attrs: { role: 'status' } });
    var section = h('section', { class: 'pr-group', data: { geSection: '1' } },
      h('h3', { class: 'pr-group__title', attrs: { 'data-i18n': 'gesture.title' }, text: t('gesture.title') }),
      h('div', { class: 'pr-row', attrs: { role: 'group', 'aria-label': t('gesture.mode.label'), 'data-i18n-attr': 'aria-label:gesture.mode.label' } },
        modeButton('off'), modeButton('pointer'), modeButton('camera'), help),
      C.status);
    renderStatus();
    return section;
  }

  // ---- QA hooks (bus 'qa:gesture'; __AION.simulateGesture(name)) --------------------------------------------------------------------------
  function simPinch() {
    var s = C.core.state();
    var x = s.present ? s.x : C.keyCursor.x;
    var y = s.present ? s.y : C.keyCursor.y;
    refreshTarget();
    C.core.feedPointer({ t: now(), x: x, y: y, down: true, source: 'sim' });
    C.simOffset += 80;
    C.core.feedPointer({ t: now(), x: x, y: y, down: false, source: 'sim' });
  }

  function simDwell() {
    refreshTarget();
    var s = C.core.state();
    if (!s.present || !C.targetEl) return;
    C.core.tick(now());                                   // starts the clock when it is not running yet
    C.simOffset += C.core.options.dwellMs + 100;          // time passes without waiting for it
    C.core.tick(now());
  }

  function simulate(name) {
    if (!C.ready || C.mode === 'off') return;
    var text = String(name === undefined || name === null ? '' : name).trim();
    var m = /^point:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
    if (m) {
      feedPoint(+m[1], +m[2], 'sim', false, false);
      refreshTarget();
      return;
    }
    switch (text) {
      case 'swipe-left': doSwipe('left', 'sim'); break;
      case 'swipe-right': doSwipe('right', 'sim'); break;
      case 'swipe-up': doSwipe('up', 'sim'); break;
      case 'swipe-down': doSwipe('down', 'sim'); break;
      case 'pinch': simPinch(); break;
      case 'palm': doPalm('sim'); break;
      case 'dwell': simDwell(); break;
      default: A.report('gesture', 'qa:gesture', new Error('unknown gesture "' + text + '" (swipe-left, swipe-right, swipe-up, swipe-down, pinch, palm, point:x,y, dwell)'));
    }
  }

  // ---- public state for tests ---------------------------------------------------------------------------------------------------------------
  G.state = function () {
    var s = C.core ? C.core.state() : { present: false, kind: '', source: '', x: 0, y: 0, down: false, pinching: false, dwell: { key: null, p: 0 } };
    return {
      mode: C.mode,
      present: s.present,
      kind: s.kind,
      source: s.source,
      x: Math.round(s.x),
      y: Math.round(s.y),
      down: s.down,
      pinching: s.pinching,
      target: C.targetEl ? C.targetEl.getAttribute('data-qa') || C.targetEl.tagName.toLowerCase() : null,
      progress: s.dwell.p,
      cursor: C.cursor ? C.cursor.getAttribute('data-state') : null,
      helpOpen: C.helpOpen,
      camera: { state: C.camera.state, error: C.camera.error },
      lastError: C.lastError,
      last: C.last
    };
  };
  G.showHelp = showHelp;
  G.hideHelp = hideHelp;
  /** Tests only: the recogniser of the running controller (to listen to its events). */
  G.recognizer = function () { return C.core; };

  // ---- start ----------------------------------------------------------------------------------------------------------------------------------
  A.ready(function startGesture() {
    if (A.page !== 'demo' || !A.stage || !A.stage.el || !G.core) return;
    C.ids = new WeakMap();
    C.core = G.core.createRecognizer();
    wireCore();
    C.ready = true;

    A.store.on('gesture', onMode);
    A.store.on('lang', function () { renderStatus(); });
    A.store.on('voice', function (v) {
      if (C.layer) C.layer.setAttribute('data-over-voice', v !== 'off' ? '1' : '0');
    });
    A.bus.on('overlay:open', function () { if (C.mode !== 'off') afterScreenChange(); });
    A.bus.on('overlay:close', function () { if (C.mode !== 'off') afterScreenChange(); });
    A.bus.on('tab:change', function () { if (C.mode !== 'off') afterScreenChange(); });
    A.bus.on('qa:gesture', simulate);
    document.addEventListener('keydown', onGlobalKey);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && C.mode !== 'off' && C.core) C.core.feedLost(now());
    });

    if (A.presenter && typeof A.presenter.register === 'function') {
      A.presenter.register({ id: 'gesture', order: 80, build: buildPresenterSection });
    }
  });
})(window.AION);
