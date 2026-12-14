/**
 * AION core 7/16: AION.motion (docs/ARCHITECTURE.md 5.7). Durations and easing of the Figma prototype, and WAAPI helpers.
 *
 *   dur   {instant: 0, fast: 190, base: 300, slow: 400, progress: 1500}  ms (css/tokens.css has the same numbers)
 *   ease  {out: 'cubic-bezier(0, 0, 0.58, 1)'}  Figma "ease out" is the CSS ease-out curve
 *   reduced() / immediate()   true when the in-app setting, the OS setting or QA mode asks for no motion
 *   animate(el, keyframes, opts) -> Promise (with .cancel() and .finish())   WAAPI; resolves at once when immediate()
 *   expand(el, open)         height 0 <-> auto, the "variant swap" feel of the prototype; sets el.hidden at the end
 *   crossfade(outEl, inEl, ms) -> Promise (with .finish())   dissolve; outEl ends hidden, inEl visible; both are siblings in one grid cell
 *   Both are re-entrant: the last call wins. A new call cancels the animation that an earlier call still runs on the same element and continues from
 *   where it had got to; the earlier call no longer decides that element's `hidden` when it ends.
 *   loop(fn(dt, t)) -> stop  one shared requestAnimationFrame loop, paused while the page is hidden
 * animate() only decorates a change: the caller sets the final state itself (class, attribute), so nothing depends on the animation ending.
 */
(function (A) {
  'use strict';

  var dur = { instant: 0, fast: 190, base: 300, slow: 400, progress: 1500 };
  var ease = { out: 'cubic-bezier(0, 0, 0.58, 1)', linear: 'linear', inOut: 'cubic-bezier(0.42, 0, 0.58, 1)' };

  function osReduced() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (err) {
      return false;
    }
  }

  function reduced() {
    return !!(A.store && (A.store.get('reduced') || A.store.get('qa'))) || osReduced();
  }

  function settled() {
    var p = Promise.resolve();
    p.cancel = function () {};
    p.finish = function () {};
    return p;
  }

  function animate(el, keyframes, opts) {
    if (!el || typeof el.animate !== 'function' || reduced()) return settled();
    var anim;
    try {
      anim = el.animate(keyframes, Object.assign({ duration: dur.base, easing: ease.out, fill: 'none' }, opts || {}));
    } catch (err) {
      A.report('motion', 'animate', err);
      return settled();
    }
    var p = new Promise(function (resolve) {
      anim.addEventListener('finish', function () { resolve(); });
      anim.addEventListener('cancel', function () { resolve(); });
    });
    p.cancel = function () { anim.cancel(); };
    p.finish = function () { try { anim.finish(); } catch (err) { anim.cancel(); } };
    p.animation = anim;
    return p;
  }

  // ---- expand and crossfade: the last call wins ---------------------------------------------------------------
  // Every call claims the elements it works on. A running animation of an earlier call on such an element is cancelled, and the earlier call may not
  // decide the element's `hidden` any more when it ends (CT-03: a close animation used to hide a block that a later open() had just shown).
  var inflight = new WeakMap(); // element -> the Animation that the latest expand/crossfade call runs on it
  var owners = new WeakMap(); // element -> the token of the latest call that claimed it

  function take(el, tok) {
    var old = inflight.get(el);
    if (old) {
      inflight.delete(el);
      try { old.cancel(); } catch (err) { /* already gone */ }
    }
    owners.set(el, tok);
  }
  function owns(el, tok) { return owners.get(el) === tok; }
  function track(el, anim) { if (anim) inflight.set(el, anim); }
  function untrack(el, anim) { if (anim && inflight.get(el) === anim) inflight.delete(el); }

  /** Opacity that an earlier fade has reached on el (so the next fade starts there, not with a jump); `rest` when nothing runs on it. */
  function fadeStart(el, rest) {
    if (!inflight.has(el) || typeof getComputedStyle !== 'function') return rest;
    var o = Number(getComputedStyle(el).opacity);
    return isFinite(o) ? o : rest;
  }

  function expand(el, open) {
    if (!el) return settled();
    // where an earlier expand/crossfade had got to (its animation moves the layout height), measured before it is cancelled
    var shown = !el.hidden;
    var current = inflight.has(el) && shown ? el.offsetHeight : null;
    var tok = {};
    if (open) {
      take(el, tok);
      el.hidden = false;
      if (reduced()) return settled();
      var to = el.scrollHeight;
      var openAnim = animate(el, [{ height: (current === null ? 0 : current) + 'px', overflow: 'hidden' }, { height: to + 'px', overflow: 'hidden' }], { duration: dur.base });
      track(el, openAnim.animation);
      openAnim.then(function () { untrack(el, openAnim.animation); });
      return openAnim;
    }
    var from = shown ? (current === null ? el.offsetHeight : current) : 0;
    take(el, tok);
    if (reduced() || !shown) {
      el.hidden = true;
      return settled();
    }
    var p = animate(el, [{ height: from + 'px', overflow: 'hidden' }, { height: '0px', overflow: 'hidden' }], { duration: dur.base, fill: 'forwards' });
    track(el, p.animation);
    var done = p.then(function () {
      untrack(el, p.animation);
      if (!owns(el, tok)) return; // a later call took the element over (it cancelled this animation): it decides what is visible now
      el.hidden = true;
      if (p.animation) p.animation.cancel();
    });
    done.cancel = p.cancel;
    done.finish = p.finish;
    return done;
  }

  function crossfade(outEl, inEl, ms) {
    var time = ms === undefined || ms === null ? dur.fast : ms;
    var out = outEl && outEl !== inEl ? outEl : null;
    var outFrom = out ? fadeStart(out, 1) : 1;
    var inFrom = inEl ? fadeStart(inEl, 0) : 0;
    var tok = {};
    if (out) take(out, tok);
    if (inEl) take(inEl, tok);
    if (inEl) inEl.hidden = false;
    if (reduced() || time <= 0 || typeof (inEl || outEl || {}).animate !== 'function') {
      if (out) out.hidden = true;
      return settled();
    }
    var anims = [];
    var outAnim = null;
    var inAnim = null;
    if (out) {
      outAnim = out.animate([{ opacity: outFrom }, { opacity: 0 }], { duration: time, easing: ease.out, fill: 'forwards' });
      anims.push(outAnim);
      track(out, outAnim);
    }
    if (inEl) {
      inAnim = inEl.animate([{ opacity: inFrom }, { opacity: 1 }], { duration: time, easing: ease.out });
      anims.push(inAnim);
      track(inEl, inAnim);
    }
    var finished = false;
    function end() {
      if (finished) return;
      finished = true;
      if (out && owns(out, tok)) out.hidden = true; // not when a later call made this element its incoming (or outgoing) one
      anims.forEach(function (a) { try { a.cancel(); } catch (err) { /* already gone */ } });
      if (out) untrack(out, outAnim);
      if (inEl) untrack(inEl, inAnim);
    }
    var p = Promise.all(anims.map(function (a) { return a.finished.catch(function () {}); })).then(end);
    p.cancel = end;
    p.finish = end;
    return p;
  }

  // ---- shared animation-frame loop ------------------------------------------------------------------------
  var loops = [];
  var rafId = 0;
  var last = 0;

  function frame(ts) {
    rafId = 0;
    if (!loops.length) return;
    var dt = last ? Math.min(ts - last, 100) : 0;
    last = ts;
    var list = loops.slice();
    for (var i = 0; i < list.length; i++) {
      (function (entry) { A.guard('motion', 'loop', function () { return entry.fn(dt, ts); }); })(list[i]);
    }
    request();
  }

  function request() {
    if (rafId || !loops.length || typeof requestAnimationFrame !== 'function') return;
    if (typeof document !== 'undefined' && document.hidden) return; // visibilitychange restarts it
    rafId = requestAnimationFrame(frame);
  }

  var watching = false;
  function watchVisibility() {
    if (watching || typeof document === 'undefined' || !document.addEventListener) return;
    watching = true;
    document.addEventListener('visibilitychange', function () {
      last = 0;
      request();
    });
  }

  function loop(fn) {
    var entry = { fn: fn };
    watchVisibility(); // not at load time: this file must not touch the DOM until it is used
    loops.push(entry);
    request();
    return function stop() {
      var at = loops.indexOf(entry);
      if (at >= 0) loops.splice(at, 1);
    };
  }

  A.motion = {
    dur: dur,
    ease: ease,
    reduced: reduced,
    immediate: reduced,
    animate: animate,
    expand: expand,
    crossfade: crossfade,
    loop: loop
  };
})(window.AION);
