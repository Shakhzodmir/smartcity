/**
 * The presenter panel: tools for whoever shows the demo, OUTSIDE the stage (docs/ARCHITECTURE.md section 3). Desktop only: hidden with
 * ?kiosk=1 and (by css) on narrow windows. It is not part of the kiosk look.
 *   weather mode (clear, snow, overcast, rain, storm: sets wx and wxSource 'manual'), day / night / auto, language, fullscreen, reset.
 * Other areas may add sections (time scrubber, scenarios, voice and gesture toggles):
 *   AION.presenter.register({id, order, build(ctx) -> Element})   (works at load time, before and after the panel is built; the same id replaces)
 * The registry itself lives in the core (js/core/registries.js); this file builds the panel and attaches itself to it.
 * Every button has a data-qa: presenter.wx.<mode>, presenter.day.<auto|day|night>, presenter.lang.<ko|en>, presenter.fullscreen, presenter.reset.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var panel = null;
  var body = null;
  var refreshers = [];

  function t(key) { return A.i18n.t(key); }

  function label(key) {
    return h('span', { class: 'pr-btn__text', attrs: { 'data-i18n': key }, text: t(key) });
  }

  /** A toggle button; isOn() decides aria-pressed after every state change. */
  function button(qa, key, onClick, isOn) {
    var b = h('button', { class: 'pr-btn', qa: qa, attrs: { type: 'button', 'aria-pressed': 'false' }, on: { click: onClick } }, label(key));
    if (isOn) refreshers.push(function () { b.setAttribute('aria-pressed', isOn() ? 'true' : 'false'); });
    return b;
  }

  function group(titleKey, kids) {
    return h('section', { class: 'pr-group' },
      h('h3', { class: 'pr-group__title', attrs: { 'data-i18n': titleKey }, text: t(titleKey) }),
      h('div', { class: 'pr-row', attrs: { role: 'group', 'aria-label': t(titleKey), 'data-i18n-attr': 'aria-label:' + titleKey } }, kids));
  }

  function toggleFullscreen() {
    var doc = document;
    if (doc.fullscreenElement) {
      if (doc.exitFullscreen) {
        var out = doc.exitFullscreen();
        if (out && out.catch) out.catch(function () {});
      }
      return;
    }
    var el = doc.documentElement;
    if (!el.requestFullscreen) {
      A.toast.show({ key: 'pr.fullscreen.unavailable', kind: 'warn' });
      return;
    }
    var p = el.requestFullscreen();
    if (p && p.catch) p.catch(function () { A.toast.show({ key: 'pr.fullscreen.unavailable', kind: 'warn' }); });
  }

  function addExtra(def, replaced) {
    if (replaced) {
      var old = body.querySelector('[data-pr-extra="' + replaced.id + '"]');
      if (old && old.parentNode) old.parentNode.removeChild(old);
    }
    var el = A.guard('presenter', def.id + ':build', function () { return def.build(A.makeCtx({ id: def.id })); }, null);
    if (!el || !el.nodeType) {
      if (el && typeof el.then === 'function') A.report('presenter', def.id + ':build', new Error('build() must return an Element, not a Promise (a section is built synchronously)'));
      return;
    }
    el.setAttribute('data-pr-extra', def.id);
    var orders = {};
    A.presenter.sections().forEach(function (d) { orders[d.id] = d.order; });
    var after = null;
    var list = body.querySelectorAll('[data-pr-extra]');
    for (var i = 0; i < list.length; i++) {
      var o = orders[list[i].getAttribute('data-pr-extra')];
      if (typeof o === 'number' && o > def.order) { after = list[i]; break; }
    }
    body.insertBefore(el, after);
  }

  A.ready(function mountPresenter() {
    if (A.page !== 'demo' || !A.stage.el || A.params.kiosk === '1') return;
    var store = A.store;

    var wx = A.store.WX.map(function (id) {
      return button('presenter.wx.' + id, 'pr.wx.' + id, function () { A.derive.setWx(id); }, function () { return store.get('wx') === id; });
    });
    var day = ['auto', 'day', 'night'].map(function (id) {
      return button('presenter.day.' + id, 'pr.day.' + id, function () { store.set('dayMode', id); }, function () { return store.get('dayMode') === id; });
    });
    var lang = ['ko', 'en'].map(function (id) {
      return button('presenter.lang.' + id, 'pr.lang.' + id, function () { store.set('lang', id); }, function () { return store.get('lang') === id; });
    });

    // one fixed label and aria-pressed for the state: a label that changes AND aria-pressed read as a double negative ("leave full screen, pressed")
    var fs = h('button', { class: 'pr-btn', qa: 'presenter.fullscreen', attrs: { type: 'button', 'aria-pressed': 'false' }, on: { click: toggleFullscreen } }, label('pr.fullscreen'));
    refreshers.push(function () { fs.setAttribute('aria-pressed', document.fullscreenElement ? 'true' : 'false'); });

    var reset = h('button', {
      class: 'pr-btn pr-btn--danger',
      qa: 'presenter.reset',
      attrs: { type: 'button' },
      on: { click: function () { A.reset(); A.toast.show({ key: 'pr.reset.done', kind: 'ok' }); } }
    }, label('pr.reset'));

    body = h('div', { class: 'pr__body' },
      group('pr.wx', wx),
      group('pr.day', day),
      group('pr.lang', lang),
      group('pr.view', [fs, reset]));

    panel = h('aside', {
      class: 'pr',
      id: 'presenter',
      qa: 'presenter',
      attrs: { 'aria-label': t('pr.title'), 'data-i18n-attr': 'aria-label:pr.title' }
    },
    h('header', { class: 'pr__head' },
      h('h2', { class: 'pr__title', attrs: { 'data-i18n': 'pr.title' }, text: t('pr.title') }),
      h('p', { class: 'pr__note', attrs: { 'data-i18n': 'pr.note' }, text: t('pr.note') }),
      h('a', { class: 'pr-btn pr-link', qa: 'presenter.figma', attrs: { href: 'https://www.figma.com/design/peiZQa6PwfqnA52K5l0ojY/SMART-CITY', target: '_blank', rel: 'noopener noreferrer', 'data-i18n': 'pr.figma' }, text: t('pr.figma') })),
    body);

    document.body.appendChild(panel);
    document.body.classList.add('pr-on');
    A.presenter.el = panel;

    A.presenter.sections().sort(function (a, b) { return a.order - b.order; }).forEach(function (d) { addExtra(d, null); });
    A.presenter.attach(addExtra);

    function refresh() { refreshers.forEach(function (fn) { fn(); }); }
    refresh();
    store.on('*', refresh);
    store.on('lang', function () { A.i18n.apply(panel); refresh(); });
    document.addEventListener('fullscreenchange', refresh);
  });
})(window.AION);
