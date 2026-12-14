/**
 * AION core 8/16: AION.a11y (docs/ARCHITECTURE.md 5.9).
 *
 *   init()                                  create the two (empty) live regions now: boot calls it, so the first announce() is spoken
 *   announce(text, politeness = 'polite')   speak a message through a hidden live region ('polite' | 'assertive')
 *   trapFocus(el) -> release                keep Tab and Shift+Tab inside el (and pull focus back when it escapes) until release()
 *   rovingTabs(listEl, opts) -> {items(), setActive(elOrIndex, {focus}), current(), destroy()}
 *       One tab stop for a row of buttons (tabindex 0 on the active one, -1 on the rest) with arrow keys, Home and End.
 *       opts: selector ('[role="tab"]'), orientation ('horizontal' | 'vertical' | 'both'), loop (true),
 *             activateOnFocus (true: moving the focus also calls onSelect), onSelect(el, index, event)
 */
(function (A) {
  'use strict';

  var regions = {};
  var settled = {};
  var flip = false;

  function kindOf(politeness) { return politeness === 'assertive' ? 'assertive' : 'polite'; }

  /** The live region of a kind; creates it when it is missing. A region that is created together with its text is often not spoken. */
  function region(politeness) {
    var kind = kindOf(politeness);
    if (regions[kind] && regions[kind].isConnected) return regions[kind];
    var el = document.createElement('div');
    el.className = 'ui-sr-only ui-live';
    el.setAttribute('aria-live', kind);
    el.setAttribute('aria-atomic', 'true');
    el.setAttribute('data-aion-live', kind);
    (document.body || document.documentElement).appendChild(el);
    regions[kind] = el;
    settled[kind] = false; // a screen reader needs a moment to notice a new region
    setTimeout(function () { settled[kind] = true; }, 120);
    return el;
  }

  function announce(text, politeness) {
    if (!text) return;
    var kind = kindOf(politeness);
    var el = region(kind);
    flip = !flip;
    // A repeated identical message is only read again when the text changes: toggle an invisible character.
    var msg = String(text) + (flip ? '\u200b' : '');
    if (!settled[kind]) {
      // The region is brand new (init() was not called, or it was removed from the page): let the screen reader notice it before it gets its text.
      setTimeout(function () { el.textContent = msg; }, 130);
      return;
    }
    el.textContent = msg;
  }

  /** Create the polite and the assertive region, empty, so the first message of the session is spoken (CT-14, RT-07). Safe to call twice. */
  function init() {
    if (typeof document === 'undefined') return false;
    region('polite');
    region('assertive');
    return true;
  }

  function trapFocus(el) {
    function onKey(e) {
      if (e.key !== 'Tab') return;
      var items = A.dom.focusables(el);
      if (!items.length) {
        e.preventDefault();
        if (el.focus) el.focus();
        return;
      }
      var first = items[0];
      var last = items[items.length - 1];
      var active = document.activeElement;
      if (!el.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && (active === first || active === el)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    function onFocusIn(e) {
      if (el.contains(e.target)) return;
      var items = A.dom.focusables(el);
      (items[0] || el).focus();
    }
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocusIn, true);
    return function release() {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocusIn, true);
    };
  }

  function rovingTabs(listEl, opts) {
    opts = opts || {};
    var selector = opts.selector || '[role="tab"]';
    var orientation = opts.orientation || 'horizontal';
    var loop = opts.loop !== false;
    var activateOnFocus = opts.activateOnFocus !== false;

    function items() { return A.dom.qsa(selector, listEl).filter(function (el) { return !el.hidden && !el.disabled; }); }

    function setActive(target, o) {
      var list = items();
      var el = typeof target === 'number' ? list[target] : target;
      if (!el) return null;
      list.forEach(function (it) { it.setAttribute('tabindex', it === el ? '0' : '-1'); });
      if (o && o.focus) el.focus();
      return el;
    }

    function current() {
      var list = items();
      for (var i = 0; i < list.length; i++) if (list[i].getAttribute('tabindex') === '0') return list[i];
      return list[0] || null;
    }

    function onKey(e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      var list = items();
      if (!list.length) return;
      var at = list.indexOf(document.activeElement);
      if (at < 0) at = list.indexOf(current());
      var next = at;
      var horizontal = orientation === 'horizontal' || orientation === 'both';
      var vertical = orientation === 'vertical' || orientation === 'both';
      switch (e.key) {
        case 'ArrowRight': if (!horizontal) return; next = at + 1; break;
        case 'ArrowLeft': if (!horizontal) return; next = at - 1; break;
        case 'ArrowDown': if (!vertical) return; next = at + 1; break;
        case 'ArrowUp': if (!vertical) return; next = at - 1; break;
        case 'Home': next = 0; break;
        case 'End': next = list.length - 1; break;
        default: return;
      }
      e.preventDefault();
      if (next >= list.length) next = loop ? 0 : list.length - 1;
      if (next < 0) next = loop ? list.length - 1 : 0;
      var el = setActive(list[next], { focus: true });
      if (el && activateOnFocus && typeof opts.onSelect === 'function') {
        A.guard('a11y', 'rovingTabs.onSelect', function () { return opts.onSelect(el, list.indexOf(el), e); });
      }
    }

    listEl.addEventListener('keydown', onKey);
    return {
      items: items,
      setActive: setActive,
      current: current,
      destroy: function () { listEl.removeEventListener('keydown', onKey); }
    };
  }

  A.a11y = { init: init, announce: announce, trapFocus: trapFocus, rovingTabs: rovingTabs };
})(window.AION);
