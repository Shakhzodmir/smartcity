/**
 * AION.wxScroll - makes a native scroller (overflow auto, hidden scrollbar) of the weather tab easy to use on a kiosk.
 *
 *   attach(el, {axis: 'x' | 'y', step: px | function, onChange: fn}) -> {update(), by(dir), atStart(), atEnd(), destroy()}
 *
 * What it adds to the browser's own scrolling (touch panning, trackpad and the arrow keys through AION.a11y.rovingTabs already work):
 *   - the mouse wheel scrolls a horizontal strip sideways (a vertical wheel turn is converted); at either end the wheel is left to the page
 *   - a mouse can drag the strip or list (the touch screen needs nothing: native panning); the click that ends a drag is swallowed so that
 *     letting go of a column does not select it
 *   - data-at-start / data-at-end on the element (and onChange) tell the arrow buttons when they have nothing left to do
 *   - by(dir) scrolls by one step (smooth, instantly in QA mode and with reduced motion)
 * Distances are in stage px: the stage is scaled by a transform, so screen movement is divided by AION.stage.scale.
 * PROPOSAL (not in Figma): the whole interaction of the lists.
 */
(function (A) {
  'use strict';

  var S = (A.wxScroll = {});
  var DRAG_PX = 6;

  function scale() {
    var s = A.stage && A.stage.scale;
    return s > 0 ? s : 1;
  }

  function instant() {
    return !!(A.store && (A.store.get('reduced') || A.store.get('qa')));
  }

  S.attach = function (el, opts) {
    opts = opts || {};
    var axis = opts.axis === 'y' ? 'y' : 'x';
    var prop = axis === 'x' ? 'scrollLeft' : 'scrollTop';
    var drag = null;
    var swallow = false;
    var swallowTimer = null;

    function size() { return axis === 'x' ? el.clientWidth : el.clientHeight; }
    function total() { return axis === 'x' ? el.scrollWidth : el.scrollHeight; }
    function max() { return Math.max(0, total() - size()); }
    function atStart() { return el[prop] <= 1; }
    function atEnd() { return el[prop] >= max() - 1; }

    function update() {
      var start = atStart();
      var end = atEnd();
      el.setAttribute('data-at-start', start ? '1' : '0');
      el.setAttribute('data-at-end', end ? '1' : '0');
      if (typeof opts.onChange === 'function') opts.onChange({ atStart: start, atEnd: end, pos: el[prop], max: max() });
    }

    function onWheel(e) {
      if (e.ctrlKey || axis !== 'x') return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // a sideways wheel or trackpad scrolls by itself
      var delta = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? size() : 1) / scale();
      if ((delta < 0 && atStart()) || (delta > 0 && atEnd())) return; // at the end: the page may use the wheel
      el.scrollLeft += delta;
      e.preventDefault();
    }

    function onDown(e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: el[prop], moved: false };
    }

    function onMove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = axis === 'x' ? e.clientX - drag.x : e.clientY - drag.y;
      if (!drag.moved) {
        if (Math.abs(d) < DRAG_PX) return;
        drag.moved = true;
        el.setAttribute('data-dragging', '1');
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* the pointer is already gone */ }
      }
      el[prop] = drag.start - d / scale();
      e.preventDefault();
    }

    function onUp() {
      if (!drag) return;
      var moved = drag.moved;
      drag = null;
      el.removeAttribute('data-dragging');
      if (moved) {
        swallow = true;
        if (swallowTimer !== null) clearTimeout(swallowTimer);
        swallowTimer = setTimeout(function () { swallow = false; swallowTimer = null; }, 0);
      }
    }

    function onClick(e) {
      if (!swallow) return;
      e.stopPropagation();
      e.preventDefault();
    }

    var raf = null;
    function onScroll() {
      if (raf !== null) return;
      var run = function () { raf = null; update(); };
      raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : setTimeout(run, 16);
    }

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('click', onClick, true);
    el.addEventListener('scroll', onScroll, { passive: true });

    function stepPx() {
      var s = typeof opts.step === 'function' ? opts.step() : opts.step;
      return s > 0 ? s : size() * 0.8;
    }

    var api = {
      update: update,
      atStart: atStart,
      atEnd: atEnd,
      /** Scroll one step: dir -1 (back) or 1 (forward). */
      by: function (dir) {
        var d = (dir < 0 ? -1 : 1) * stepPx();
        var o = { behavior: instant() ? 'auto' : 'smooth' };
        o[axis === 'x' ? 'left' : 'top'] = d;
        if (typeof el.scrollBy === 'function') el.scrollBy(o);
        else el[prop] += d;
      },
      /** Bring item `child` fully into view (keeps one neighbour visible when it can). */
      reveal: function (child) {
        if (!child || typeof child.scrollIntoView !== 'function') return;
        child.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: instant() ? 'auto' : 'smooth' });
      },
      destroy: function () {
        el.removeEventListener('wheel', onWheel);
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onUp);
        el.removeEventListener('click', onClick, true);
        el.removeEventListener('scroll', onScroll);
        if (swallowTimer !== null) clearTimeout(swallowTimer);
      }
    };
    return api;
  };
})(window.AION);
