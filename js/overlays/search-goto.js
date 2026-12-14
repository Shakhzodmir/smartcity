/**
 * Search window, 3/4: going to a result. Called after the window has closed.
 *
 *   AION.searchGoto.go(doc) -> {via: 'overlay' | 'element' | 'tab' | 'none', el}
 *   AION.searchGoto.find(doc) -> the element a result leads to, or null
 *   AION.searchGoto.pulse(el)   mark an element for 1.8 s with data-search-hit="true" (a short glow, css/overlays/search.css)
 *   AION.searchGoto.PULSE_MS
 *
 * What it does for a doc (the shape is described in js/overlays/search-sources.js):
 *   - target.overlay: opens that window (the emergency lines);
 *   - otherwise: switches to doc.tab, finds the card ([data-search-id="<doc.id>"] first, then the data-qa ids of target.select), opens it when it is
 *     collapsible (a target.open toggle that says aria-expanded="false" is clicked), scrolls the content region so that the card is near its top
 *     (smooth, instant with reduced motion), marks it with data-search-hit for a short pulse and puts the keyboard focus on it;
 *   - when the card cannot be found (a tab owner renamed it): only the tab is switched, so the result still leads to the right place.
 * Tab owners: to make a card findable by its doc, put data-search-id="<doc id>" on it (the ids are listed by AION.searchSources.collect()).
 */
(function (A) {
  'use strict';

  var PULSE_MS = 1800;
  var MARGIN = 40;
  var timer = null;
  var marked = null;

  function esc(s) { return String(s).replace(/["\\]/g, ''); }
  function byQa(id) { return document.querySelector('[data-qa="' + esc(id) + '"]'); }
  function visible(el) { return !!el && !el.closest('[hidden]') && el.getClientRects().length > 0; }

  function find(doc) {
    var el = doc && doc.id ? document.querySelector('[data-search-id="' + esc(doc.id) + '"]') : null;
    if (el && visible(el)) return el;
    var list = (doc && doc.target && doc.target.select) || [];
    for (var i = 0; i < list.length; i++) {
      el = byQa(list[i]);
      if (el && visible(el)) return el;
    }
    return null;
  }

  function openCollapsibles(doc) {
    ((doc.target && doc.target.open) || []).forEach(function (qa) {
      var t = byQa(qa);
      if (t && visible(t) && t.getAttribute('aria-expanded') === 'false') t.click();
    });
  }

  function scrollTo(el) {
    var sc = A.shell && A.shell.content;
    if (!sc || !sc.contains(el)) return;
    var scale = A.stage && A.stage.scale > 0 ? A.stage.scale : 1;
    var delta = (el.getBoundingClientRect().top - sc.getBoundingClientRect().top) / scale;
    var top = Math.max(0, Math.round(sc.scrollTop + delta - MARGIN));
    if (A.motion.reduced() || typeof sc.scrollTo !== 'function') sc.scrollTop = top;
    else sc.scrollTo({ top: top, behavior: 'smooth' });
  }

  function clearPulse() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (marked) marked.removeAttribute('data-search-hit');
    marked = null;
  }

  function pulse(el) {
    clearPulse();
    el.setAttribute('data-search-hit', 'true');
    marked = el;
    timer = setTimeout(clearPulse, PULSE_MS);
  }

  function focusOn(el) {
    var f = el.matches && el.matches(A.dom.FOCUSABLE) ? el : el.querySelector(A.dom.FOCUSABLE);
    if (f && f.focus) f.focus({ preventScroll: true });
  }

  function go(doc) {
    if (!doc || !doc.target) return { via: 'none', el: null };
    var o = doc.target.overlay;
    if (o && o.id) {
      A.overlay.open(o.id, o.args || {});
      return { via: 'overlay', el: null };
    }
    var tabs = A.shell && A.shell.tabIds ? A.shell.tabIds() : [];
    if (doc.tab && tabs.indexOf(doc.tab) >= 0) A.store.set('tab', doc.tab);
    var el = find(doc);
    if (!el) return { via: doc.tab ? 'tab' : 'none', el: null };
    openCollapsibles(doc);
    scrollTo(el);
    pulse(el);
    focusOn(el);
    return { via: 'element', el: el };
  }

  A.searchGoto = { go: go, find: find, pulse: pulse, PULSE_MS: PULSE_MS };
})(window.AION);
