/**
 * AION core 11/16: AION.toast (docs/ARCHITECTURE.md 5.9).
 *
 *   show({text | key, vars, kind: 'info' | 'ok' | 'warn', ms}) -> {close()}
 * A toast is a short message at the bottom of the stage (role="status", so screen readers read it). `key` is an i18n key and is
 * translated when the toast is shown; `ms` defaults to 2600 (0 keeps it until close() or clear()). At most 3 are visible at once.
 */
(function (A) {
  'use strict';

  var KINDS = ['info', 'ok', 'warn'];
  var MAX = 3;
  var host = null;
  var active = [];

  function ensureHost() {
    if (host && host.isConnected) return host;
    var parent = (A.stage && A.stage.el) || document.body;
    host = A.dom.h('div', { class: 'ui-toast-host', qa: 'toast.host' });
    parent.appendChild(host);
    return host;
  }

  function remove(entry) {
    var at = active.indexOf(entry);
    if (at < 0) return;
    active.splice(at, 1);
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
  }

  function show(opts) {
    opts = opts || {};
    var text = opts.key ? A.i18n.t(opts.key, opts.vars) : String(opts.text === undefined ? '' : opts.text);
    var kind = KINDS.indexOf(opts.kind) >= 0 ? opts.kind : 'info';
    var ms = opts.ms === undefined ? 2600 : opts.ms;
    var el = A.dom.h('div', { class: 'ui-toast ui-toast--' + kind, qa: 'toast.item', attrs: { role: 'status' }, data: { kind: kind } },
      A.dom.h('span', { class: 'ui-toast__text', text: text }));
    var entry = { el: el, timer: null };
    ensureHost().appendChild(el);
    active.push(entry);
    while (active.length > MAX) remove(active[0]);
    A.motion.animate(el, [{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: A.motion.dur.fast });
    if (ms > 0) entry.timer = setTimeout(function () { remove(entry); }, ms);
    return { close: function () { remove(entry); } };
  }

  A.toast = {
    show: show,
    clear: function () { active.slice().forEach(remove); },
    count: function () { return active.length; }
  };
})(window.AION);
