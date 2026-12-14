/**
 * AION core 2/16: AION.dom - small element builder. Never builds markup from strings except svg() for our own trusted svg.
 *
 *   h('button', {class: 'ui-pill', qa: 'transit.more.42', attrs: {type: 'button'}, on: {click: fn}}, 'text', childElement)
 *
 * props: class (string | array | {name: bool}), id, text, attrs{}, data{}, on{event: fn | [fn, options]},
 *        style{'--custom-property': value} (custom properties only), qa ('area.name' -> data-qa).
 * Children: strings and numbers become text nodes, null/undefined/false/true are skipped, arrays are flattened.
 * A tag that starts with "svg:" (or the tag "svg") creates an SVG element: h('svg:path', {attrs: {d: '...'}}).
 */
(function (A) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function createEl(tag) {
    if (tag === 'svg') return document.createElementNS(SVG_NS, 'svg');
    if (typeof tag === 'string' && tag.indexOf('svg:') === 0) return document.createElementNS(SVG_NS, tag.slice(4));
    return document.createElement(tag);
  }

  function classString(c) {
    if (!c) return '';
    if (typeof c === 'string') return c;
    if (Array.isArray(c)) return c.map(classString).filter(Boolean).join(' ');
    var out = [];
    for (var k in c) if (Object.prototype.hasOwnProperty.call(c, k) && c[k]) out.push(k);
    return out.join(' ');
  }

  function kebab(s) {
    return String(s).replace(/[A-Z]/g, function (m) { return '-' + m.toLowerCase(); });
  }

  function setAttr(el, name, value) {
    if (value === null || value === undefined || value === false) el.removeAttribute(name);
    else el.setAttribute(name, value === true ? '' : String(value));
  }

  function applyProps(el, props) {
    var k;
    if (props.class) el.setAttribute('class', classString(props.class));
    if (props.id) el.id = props.id;
    if (props.text !== undefined && props.text !== null) el.textContent = String(props.text);
    if (props.attrs) for (k in props.attrs) if (Object.prototype.hasOwnProperty.call(props.attrs, k)) setAttr(el, k, props.attrs[k]);
    if (props.data) for (k in props.data) if (Object.prototype.hasOwnProperty.call(props.data, k)) setAttr(el, 'data-' + kebab(k), props.data[k]);
    if (props.qa) el.setAttribute('data-qa', props.qa);
    if (props.style) {
      for (k in props.style) {
        if (!Object.prototype.hasOwnProperty.call(props.style, k)) continue;
        if (k.indexOf('--') !== 0) {
          A.report('dom', 'style', new Error('h(): style accepts custom properties only, got "' + k + '"'));
          continue;
        }
        el.style.setProperty(k, String(props.style[k]));
      }
    }
    if (props.on) {
      for (k in props.on) {
        if (!Object.prototype.hasOwnProperty.call(props.on, k)) continue;
        var h = props.on[k];
        if (Array.isArray(h)) el.addEventListener(k, h[0], h[1]);
        else if (typeof h === 'function') el.addEventListener(k, h);
      }
    }
  }

  function append(parent, child) {
    if (child === null || child === undefined || child === false || child === true) return;
    if (Array.isArray(child)) {
      for (var i = 0; i < child.length; i++) append(parent, child[i]);
      return;
    }
    if (typeof child === 'string' || typeof child === 'number') {
      parent.appendChild(document.createTextNode(String(child)));
      return;
    }
    if (child.nodeType) parent.appendChild(child);
  }

  var dom = {
    SVG_NS: SVG_NS,

    /** Create an element. See the file header. */
    h: function (tag, props) {
      var el = createEl(tag);
      if (props) applyProps(el, props);
      for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
      return el;
    },

    /** Append children (same rules as h) to an existing element; returns the element. */
    append: function (el) {
      for (var i = 1; i < arguments.length; i++) append(el, arguments[i]);
      return el;
    },

    /** First match or null. */
    qs: function (sel, rootEl) { return (rootEl || document).querySelector(sel); },

    /** All matches as a real array. */
    qsa: function (sel, rootEl) { return Array.prototype.slice.call((rootEl || document).querySelectorAll(sel)); },

    /** Remove all children. */
    clear: function (el) {
      while (el.firstChild) el.removeChild(el.firstChild);
      return el;
    },

    /** Replace the text of an element (no markup). */
    text: function (el, value) {
      var s = value === null || value === undefined ? '' : String(value);
      if (el.textContent !== s) el.textContent = s;
      return el;
    },

    /** Parse TRUSTED STATIC svg markup (our own files). Never pass user or data-driven strings here. */
    svg: function (markup) {
      var t = document.createElement('template');
      t.innerHTML = String(markup).trim();
      return t.content.firstElementChild;
    },

    /** Add or remove a class; returns the element. */
    toggle: function (el, name, on) {
      el.classList.toggle(name, !!on);
      return el;
    },

    /** Selector of elements that can take keyboard focus. */
    FOCUSABLE: 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]',

    /** Focusable elements inside root that are rendered (not display:none / hidden). */
    focusables: function (rootEl) {
      return dom.qsa(dom.FOCUSABLE, rootEl).filter(function (el) {
        return !el.hidden && !el.closest('[hidden]') && !el.closest('[inert]') && (el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0);
      });
    }
  };

  A.dom = dom;
})(window.AION);
