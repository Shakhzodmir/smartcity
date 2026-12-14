/**
 * UI Kit 3/12: the small building blocks of the kit page itself (not components of the design): copy buttons with feedback, a local toast,
 * badges, tables, code blocks, section shells. They are plain DOM built with AION.dom.h; classes start with "kit-".
 *
 *   AION.kit.ui.qa(...parts)                 'kit.' + the parts, each cleaned for a data-qa value (dots stay: kit.ui.pill.backdrop)
 *   AION.kit.ui.copyText(text) -> Promise<boolean>   clipboard API, then execCommand('copy'); false when both are blocked
 *   AION.kit.ui.copyButton({qa, label, text, source}) -> <button>   data-state "copied" | "blocked" for 1.8 s, a toast says what happened;
 *                                            when copying is blocked the `source` element (or the text in the toast) is selected for Ctrl+C
 *   AION.kit.ui.toast(message, kind)         kit-local toast (the demo toast needs the stage, which this page does not have)
 *   AION.kit.ui.badge(kind, text, extra)     small label ('group' | 'proposal' | 'ok' | 'warn' | 'bad' | 'info')
 *   AION.kit.ui.table(opts)                  {head: [cell], rows: [[cell]], caption, qa, wide}; a cell is text or an Element
 *   AION.kit.ui.codeBlock(text, opts)        {qa, copyQa, label}: <pre><code> with a copy button
 *   AION.kit.ui.rich(text) / p(text, cls) / note(text)   `code` spans in a string become <code> elements
 *   AION.kit.ui.section(opts, ...children)   <section class="kit-sec"> with the heading, an optional intro, {id, title, intro, qa}
 *   AION.kit.ui.state                        shared page state, set by kit-app.js
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var U = (K.ui = {});

  function h() { return A.dom.h.apply(null, arguments); }
  function t(key, vars) { return A.i18n.t(key, vars); }

  U.state = { toastHost: null, scope: null, sections: {}, query: '', proposalOnly: false };

  U.qa = function () {
    var L = K.logic;
    var parts = Array.prototype.slice.call(arguments).filter(function (p) { return p !== undefined && p !== null && p !== ''; });
    return ['kit'].concat(parts.map(function (p) { return L.qaId(p); })).join('.');
  };

  // ---------------------------------------------------------------------------------------------------------------------------
  // clipboard

  function execCopy(text) {
    var ta = null;
    try {
      ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.setAttribute('aria-hidden', 'true');
      ta.className = 'kit-copy-buffer';
      (document.body || document.documentElement).appendChild(ta);
      ta.select();
      var ok = !!(document.execCommand && document.execCommand('copy'));
      return ok;
    } catch (err) {
      return false;
    } finally {
      if (ta && ta.parentNode) ta.parentNode.removeChild(ta);
    }
  }

  /** Copy text. Resolves true when the text reached the clipboard, false when the browser said no (never rejects). */
  U.copyText = function (text) {
    var value = String(text === undefined || text === null ? '' : text);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(value).then(function () { return true; }, function () { return execCopy(value); });
      }
    } catch (err) { /* fall through to execCommand */ }
    return Promise.resolve(execCopy(value));
  };

  function selectNode(node) {
    try {
      var sel = window.getSelection();
      var range = document.createRange();
      range.selectNodeContents(node);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (err) { /* selecting is only a courtesy */ }
  }

  var copyTimers = typeof WeakMap === 'function' ? new WeakMap() : null;

  function setCopyState(btn, state) {
    btn.setAttribute('data-state', state);
    var label = btn.querySelector('.kit-copy__label');
    if (label) label.textContent = t(state === 'copied' ? 'kit.copy.done' : state === 'blocked' ? 'kit.copy.blocked' : btn.getAttribute('data-label-key') || 'kit.copy');
    if (copyTimers) {
      window.clearTimeout(copyTimers.get(btn));
      if (state !== 'idle') copyTimers.set(btn, window.setTimeout(function () { setCopyState(btn, 'idle'); }, 1800));
    }
  }

  /**
   * opts: {qa, label (accessible name, e.g. "Copy usage of ui.pill"), text (string or function returning it), source (element to select when
   * the clipboard is blocked), short (icon-sized button), labelKey (i18n key of the visible word, default kit.copy)}
   */
  U.copyButton = function (opts) {
    var labelKey = opts.labelKey || 'kit.copy';
    var btn = h('button', {
      class: ['kit-btn', 'kit-copy', opts.short ? 'kit-copy--short' : ''],
      qa: opts.qa,
      attrs: { type: 'button', 'aria-label': opts.label, 'data-state': 'idle', 'data-label-key': labelKey },
      on: {
        click: function () {
          var text = typeof opts.text === 'function' ? opts.text() : opts.text;
          U.copyText(text).then(function (ok) {
            if (!btn.isConnected && !document.body.contains(btn)) return;
            setCopyState(btn, ok ? 'copied' : 'blocked');
            if (ok) {
              U.toast(t('kit.copy.toast', { text: String(text).length > 60 ? String(text).slice(0, 57) + '...' : text }), 'ok');
            } else {
              if (opts.source) selectNode(opts.source);
              U.toast(t('kit.copy.toast.blocked'), 'warn');
            }
          });
        }
      }
    }, h('span', { class: 'kit-copy__icon', attrs: { 'aria-hidden': 'true' } }), h('span', { class: 'kit-copy__label', text: t(labelKey) }));
    return btn;
  };

  // ---------------------------------------------------------------------------------------------------------------------------
  // toast

  var toastTimer = 0;

  U.toast = function (message, kind) {
    var host = U.state.toastHost;
    if (!host) return;
    host.setAttribute('data-kind', kind || 'info');
    host.textContent = String(message);
    host.hidden = false;
    host.setAttribute('data-shown', '1');
    if (A.a11y && A.a11y.announce) A.a11y.announce(String(message));
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      host.removeAttribute('data-shown');
      host.hidden = true;
    }, 2600);
  };

  // ---------------------------------------------------------------------------------------------------------------------------
  // small pieces

  U.badge = function (kind, text, extra) {
    return h('span', { class: ['kit-badge', 'kit-badge--' + kind, extra && extra.class ? extra.class : ''], text: text, data: extra && extra.data ? extra.data : undefined });
  };

  /** Group chip and the "Added in demo" badge of a component. */
  U.proposalBadge = function () {
    return h('span', { class: 'kit-badge kit-badge--proposal', attrs: { title: t('kit.proposal.hint') }, data: { kind: 'proposal' }, text: t('kit.proposal') });
  };

  /** A tiny element that shows `text` in the code font. */
  U.code = function (text, extra) {
    return h('code', { class: ['kit-code', extra || ''], text: text });
  };

  /** Text with `code` spans -> an array of strings and <code> elements (no innerHTML). A page font draws "--" like a long dash, so names go in code. */
  U.rich = function (text) {
    return String(text == null ? '' : text).split('`').map(function (part, i) { return i % 2 ? U.code(part) : part; }).filter(function (x) { return x !== ''; });
  };

  /** A paragraph of rich text (see U.rich). */
  U.p = function (text, cls, attrs) {
    return h('p', { class: cls || '', attrs: attrs || undefined }, U.rich(text));
  };

  /** The note box of the sections. */
  U.note = function (text) { return U.p(text, 'kit-note'); };

  /** {head, rows, caption, qa, wide} -> a scrolling wrapper with a table (so a wide table never widens the page). */
  U.table = function (opts) {
    var rows = opts.rows || [];
    var table = h('table', { class: ['kit-table', opts.wide ? 'kit-table--wide' : ''], qa: opts.qa },
      opts.caption ? h('caption', { class: 'kit-table__caption', text: opts.caption }) : null,
      opts.head ? h('thead', null, h('tr', null, opts.head.map(function (c) { return h('th', { attrs: { scope: 'col' } }, c); }))) : null,
      h('tbody', null, rows.map(function (r) {
        var cells = r.cells || r;
        return h('tr', { data: r.data || undefined }, cells.map(function (c, i) {
          var rowHead = opts.rowHead && i === 0;
          return h(rowHead ? 'th' : 'td', { attrs: rowHead ? { scope: 'row' } : {} }, c);
        }));
      })));
    return h('div', { class: 'kit-table-wrap', attrs: { tabindex: '-1' } }, table);
  };

  /** <pre><code> plus a copy button. opts: {qa, copyQa, label (aria-label of the copy button), lang} */
  U.codeBlock = function (text, opts) {
    opts = opts || {};
    var code = h('code', { class: 'kit-codeblock__code', text: text });
    var pre = h('pre', { class: 'kit-codeblock__pre', qa: opts.qa }, code);
    var wrap = h('div', { class: 'kit-codeblock' }, pre);
    if (opts.copyQa) {
      wrap.appendChild(U.copyButton({ qa: opts.copyQa, label: opts.label || t('kit.copy'), text: text, source: code, short: true }));
    }
    return wrap;
  };

  /** opts: {id, title, intro, qa, kind}; children are appended after the heading. */
  U.section = function (opts) {
    var kids = Array.prototype.slice.call(arguments, 1);
    var heading = h('h2', { class: 'kit-sec__title', id: opts.id + '--title', text: opts.title });
    var head = h('header', { class: 'kit-sec__head' }, heading, opts.intro ? U.p(opts.intro, 'kit-sec__intro') : null);
    var sec = h('section', {
      class: ['kit-sec', 'kit-panel', opts.kind ? 'kit-sec--' + opts.kind : ''],
      id: opts.id,
      qa: opts.qa || U.qa('sec', opts.id),
      attrs: { 'aria-labelledby': opts.id + '--title', tabindex: '-1' },
      data: { section: opts.id }
    }, head);
    A.dom.append.apply(null, [sec].concat(kids));
    return sec;
  };

  /** A sub-heading inside a section. */
  U.subhead = function (text, id) {
    return h('h3', { class: 'kit-sub', id: id, text: text });
  };

  /** A key/value row of a definition list: dl > (dt, dd) pairs. rows: [[term, value]] */
  U.defs = function (rows, cls) {
    var dl = h('dl', { class: ['kit-defs', cls || ''] });
    rows.forEach(function (r) {
      dl.appendChild(h('dt', null, r[0]));
      dl.appendChild(h('dd', null, r[1]));
    });
    return dl;
  };

  /** Format a ratio as "4.52:1". */
  U.ratioText = function (r) { return (Math.round(r * 100) / 100).toFixed(2) + ':1'; };

  /** The pass/fail word of a contrast ratio as a badge. */
  U.gradeBadge = function (ratio) {
    var g = K.logic.grade(ratio);
    var kind = g === 'AAA' || g === 'AA' ? 'ok' : g === 'AA large' ? 'warn' : 'bad';
    return U.badge(kind, g === 'fail' ? t('kit.grade.fail') : g === 'AA large' ? t('kit.grade.large') : g, { data: { grade: g } });
  };
})(window.AION);
