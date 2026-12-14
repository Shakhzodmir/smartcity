/**
 * AION core 10/16: AION.overlay - the window manager (docs/ARCHITECTURE.md 5.8).
 *
 *   register(id, {create(ctx) -> {el, onOpen(args), onClose()}})   a later register() of the same id replaces the earlier one
 *   open(id, args) -> bool    close() -> bool    has(id)    list()    current() -> id | null
 *
 * The manager owns everything around the window: backdrop (dim and blur from the tokens), focus trap, Escape, click outside,
 * role="dialog" + aria-modal, an accessible name, focus return to the element that opened it, and store.overlay (setting store.overlay opens and closes too).
 * One window at a time. create() runs once per id (the element is kept for the next open).
 *
 *   open(id, args) on the window that is already open hands the new args to onOpen again (only when args are given); it does not open the window a second
 *   time: no second overlay:open event and the focus stays where it is.
 *   Name: a window without aria-label / aria-labelledby gets aria-label = the text of "overlay.<id>.title" (it follows the language), else the id.
 *   Errors in create / onOpen / onClose (also a rejected promise of an async onOpen) are isolated and recorded. A failed create() or onOpen() shows the small error
 *   window instead (role alertdialog, with a name and a close button). A failed create() keeps its error window (create() runs once per id); after a
 *   failed onOpen() the instance is kept and the next open() calls onOpen again.
 *   Events: overlay:open (id) once the window is shown and focused, overlay:close (id) once it is gone. When onOpen closes its own window the order is
 *   still open, then close.
 */
(function (A) {
  'use strict';

  // null-prototype tables: the id "constructor" is an ordinary id
  var defs = Object.create(null);
  var order = [];
  var instances = Object.create(null);
  var current = null; // {id, inst, el, returnFocus, release, opening, failed, closedWhileOpening}; el is the window on screen (the instance's element or the error window)
  var host = null;
  var backdrop = null;
  var layer = null;
  var internalChange = false;
  var lastPointer = null;

  function internal(fn) {
    var was = internalChange;
    internalChange = true;
    try { fn(); } finally { internalChange = was; }
  }

  function isThenable(v) {
    return v !== null && (typeof v === 'object' || typeof v === 'function') && typeof v.then === 'function';
  }

  function pickOpener() {
    var a = document.activeElement;
    if (a && a !== document.body && a !== document.documentElement && !(host && host.contains(a))) return a;
    return lastPointer && lastPointer.isConnected ? lastPointer : null;
  }

  /** The attributes every window gets: role, modal, an accessible name (written now, so it never depends on a later i18n pass), a tab stop for the focus. */
  function describe(id, el) {
    if (!el.hasAttribute('role')) el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    if (!el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby')) {
      var key = 'overlay.' + id + '.title';
      var known = A.i18n.has(key);
      el.setAttribute('aria-label', known ? A.i18n.t(key) : id);
      if (known) {
        var spec = el.getAttribute('data-i18n-attr');
        el.setAttribute('data-i18n-attr', (spec ? spec + ';' : '') + 'aria-label:' + key);
      }
    }
    el.setAttribute('data-overlay-id', id);
  }

  function errorWindow(id, err) {
    return A.errorPanel ? A.errorPanel('overlay', id, err, { window: true }) : document.createElement('div');
  }

  function instantiate(id) {
    var def = defs[id];
    var inst;
    try {
      inst = def.create(A.makeCtx({ id: id, close: close }));
      if (isThenable(inst)) {
        A.watchPromise('overlay', id + ':create', inst);
        throw new Error('create() must return {el, onOpen, onClose}, not a Promise');
      }
      if (!inst || !inst.el || !inst.el.nodeType) throw new Error('create() must return {el, onOpen, onClose}');
    } catch (err) {
      A.report('overlay', id + ':create', err);
      inst = { el: errorWindow(id, err), failed: true };
    }
    describe(id, inst.el);
    instances[id] = inst;
    return inst;
  }

  function focusInside(el) {
    var target = el.querySelector('[data-autofocus]') || A.dom.focusables(el)[0] || el;
    if (target && target.focus) target.focus({ preventScroll: true });
  }

  /** The window c failed while it was open: report it and put the small error window in its place (the instance stays for the next open). */
  function failWindow(c, where, err) {
    A.report('overlay', c.id + ':' + where, err);
    if (current !== c || c.failed) return;
    c.failed = true;
    var el = errorWindow(c.id, err);
    describe(c.id, el);
    c.release();
    if (c.el.parentNode === layer) layer.replaceChild(el, c.el);
    else layer.appendChild(el);
    c.el = el;
    c.release = A.a11y.trapFocus(el);
    if (!c.opening) {
      A.i18n.apply(el);
      focusInside(el);
    }
  }

  /** Call onOpen(args) of the open window; a throw or a rejected promise turns the window into the error window. */
  function deliver(c, args) {
    var inst = c.inst;
    if (c.failed || typeof inst.onOpen !== 'function') return;
    try {
      var result = inst.onOpen(args);
      if (isThenable(result)) result.then(null, function (err) { failWindow(c, 'onOpen', err); });
    } catch (err) {
      failWindow(c, 'onOpen', err);
    }
  }

  function closeCurrent(opts) {
    var c = current;
    if (!c) return;
    current = null;
    c.release();
    if (typeof c.inst.onClose === 'function') A.guard('overlay', c.id + ':onClose', function () { return c.inst.onClose(); });
    if (c.el.parentNode === layer) layer.removeChild(c.el);
    if (!opts.switching) {
      host.hidden = true;
      host.removeAttribute('data-open');
      internal(function () { A.store.set('overlay', null); });
      var back = c.returnFocus;
      if (back && back.isConnected && back.focus) back.focus({ preventScroll: true });
    }
    // a window that is closed from inside its own onOpen has not announced that it opened yet: open() emits both, in that order
    if (c.opening) c.closedWhileOpening = true;
    else A.bus.emit('overlay:close', c.id);
  }

  function open(id, args) {
    if (!host) return false;
    if (!defs[id]) {
      A.report('overlay', id, new Error('no overlay is registered with the id "' + id + '"'));
      internal(function () { A.store.set('overlay', current ? current.id : null); });
      return false;
    }
    if (current && current.id === id) {
      // the window is open already: the new arguments still reach it (a "show route" button, a voice command), but nothing else happens
      if (args !== undefined) deliver(current, args);
      return true;
    }
    var returnFocus = current ? current.returnFocus : pickOpener();
    if (current) closeCurrent({ switching: true });
    var inst = instances[id] || instantiate(id);
    var c = { id: id, inst: inst, el: inst.el, returnFocus: returnFocus, release: null, opening: true, failed: !!inst.failed, closedWhileOpening: false };
    layer.appendChild(c.el);
    host.hidden = false;
    host.setAttribute('data-open', id);
    c.release = A.a11y.trapFocus(c.el);
    current = c;
    internal(function () { A.store.set('overlay', id); });
    deliver(c, args);
    if (current === c) {
      A.i18n.apply(c.el);
      focusInside(c.el);
      var dur = A.motion.dur.fast;
      A.motion.animate(backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: dur });
      A.motion.animate(layer, [{ opacity: 0, transform: 'scale(0.97)' }, { opacity: 1, transform: 'scale(1)' }], { duration: dur });
    }
    c.opening = false;
    A.bus.emit('overlay:open', id);
    if (c.closedWhileOpening) A.bus.emit('overlay:close', id);
    return true;
  }

  function close() {
    if (!current) return false;
    closeCurrent({});
    return true;
  }

  function onKey(e) {
    if (e.key === 'Escape' && current && !e.defaultPrevented) {
      e.preventDefault();
      close();
    }
  }

  A.overlay = {
    register: function (id, def) {
      if (typeof id !== 'string' || !def || typeof def.create !== 'function') {
        A.report('overlay', String(id), new Error('register(id, {create}) needs an id and a create function'));
        return;
      }
      if (current && current.id === id) close();
      delete instances[id];
      if (!defs[id]) order.push(id);
      defs[id] = def;
    },
    open: open,
    close: close,
    has: function (id) { return !!defs[id]; },
    list: function () { return order.slice(); },
    current: function () { return current ? current.id : null; },

    /** Create the host inside the stage and start listening. Without a stage (ui-kit.html) overlays stay unavailable. */
    init: function () {
      var parent = A.stage && A.stage.el;
      if (!parent || host) return;
      backdrop = A.dom.h('div', { class: 'ui-overlay__backdrop', qa: 'overlay.backdrop', attrs: { 'aria-hidden': 'true' }, on: { click: function () { close(); } } });
      layer = A.dom.h('div', { class: 'ui-overlay__layer' });
      host = A.dom.h('div', { class: 'ui-overlay', attrs: { hidden: true } }, backdrop, layer);
      parent.appendChild(host);
      document.addEventListener('keydown', onKey);
      document.addEventListener('pointerdown', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('button, [role="button"], a[href], [tabindex]') : null;
        if (t && !(host && host.contains(t))) lastPointer = t;
      }, true);
      A.store.on('overlay', function (v) {
        if (internalChange) return;
        if (v) open(v);
        else close();
      });
      A.store.on('lang', function () { if (current) A.i18n.apply(current.el); });
    }
  };
})(window.AION);
