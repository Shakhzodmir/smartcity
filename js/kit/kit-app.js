/**
 * UI Kit 1/12: the page (ui-kit.html). Mounts in AION.ready, after the core is up and every file is loaded (so this file may be the first of
 * js/kit/ and still use the others). body[data-page="kit"] means boot started only the core: no stage, no shell, no overlay host.
 *
 * The scope element is <div id="stage" class="kit-scope">: it has the ID of the demo stage (the css of the areas scopes its state rules with
 * #stage[data-lang|data-day|data-fx|data-reduced|data-wx]) but not the class .stage (the layout of the 1920 x 3414 box). AION.stage.el stays
 * null, so the shell, overlays and the demo toast keep out. The scope mirrors the store the same way core/stage.js does for the demo.
 *
 * The controls of the top bar work through the REAL store: lang, dayMode, textScale, reduced (persisted like in the demo, except in QA mode)
 * and AION.derive.setWx (not persisted). One language, one day part and one weather mode for the whole page.
 *
 * Sections are added by the other kit files: (AION.kit.sections = AION.kit.sections || []).push({id, group, order, titleKey, build(ctx)}).
 * Components come from the registry (kit-components.js). AION.kit.refresh() re-renders everything (a component that registers later, a language).
 *
 *   AION.kit.refresh()          re-render the page body now
 *   AION.kit.state()            {lang, day, wx, textScale, reduced, query, proposalOnly, shown, total, stats, manifestStale}
 *   AION.kit.goTo(id)           scroll to a section or component (clears the filters when the target is hidden)
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var GROUPS = ['foundations', 'icons', 'components', 'patterns', 'behaviour', 'brand', 'accessibility'];
  var WX = ['clear', 'snow', 'overcast', 'rain', 'storm'];

  var dom = null;
  var app = {
    scope: null, root: null, top: null, nav: null, main: null, status: null, empty: null,
    descs: [], stats: null, shown: 0, total: 0, manifestStale: [], tokens: null, rendered: false,
    rendering: false, pendingRefresh: 0, activeId: '', navOpen: false, settingsOpen: false
  };
  K.app = app;

  function h() { return A.dom.h.apply(null, arguments); }
  function t(key, vars) { return A.i18n.t(key, vars); }
  function ui() { return K.ui; }

  // ---------------------------------------------------------------------------------------------------------------------------
  // scope and store mirror

  function applyScopeAttrs() {
    var s = A.store;
    var scope = app.scope;
    if (!scope) return;
    scope.setAttribute('data-wx', s.get('wx'));
    scope.setAttribute('data-day', s.get('daypart'));
    scope.setAttribute('data-day-mode', s.get('dayMode'));
    scope.setAttribute('data-lang', s.get('lang'));
    scope.setAttribute('data-reduced', s.get('reduced') ? '1' : '0');
    scope.setAttribute('data-text-scale', String(s.get('textScale')));
    scope.style.setProperty('--text-scale', String(s.get('textScale')));
    document.documentElement.setAttribute('lang', s.get('lang'));
  }

  function readTokenValues(el, names) {
    var cs = window.getComputedStyle(el);
    var out = {};
    names.forEach(function (n) { out[n] = cs.getPropertyValue(n).trim(); });
    return out;
  }

  /**
   * The values of every token of the manifest as the page sees them: `root` (:root, the file css/tokens.css), and `day` / `night` (the stage scope
   * with its day attribute flipped and put back at once; the night rules and the text-size multiplier of the settings window live on #stage).
   */
  function readLiveTokens() {
    var m = K.manifest;
    var names = (m && m.tokens ? m.tokens : []).map(function (x) { return x.name; });
    var scope = app.scope;
    var current = scope.getAttribute('data-day');
    var root = readTokenValues(document.documentElement, names);
    scope.setAttribute('data-day', 'day');
    var day = readTokenValues(scope, names);
    scope.setAttribute('data-day', 'night');
    var night = readTokenValues(scope, names);
    scope.setAttribute('data-day', current);
    return { root: root, day: day, night: night };
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // top bar

  function seg(labelKey, qaName, items, isOn, onPick) {
    var buttons = items.map(function (it) {
      return h('button', {
        class: 'kit-btn kit-seg__btn',
        qa: ui().qa(qaName, it.id),
        attrs: { type: 'button', 'aria-pressed': 'false', 'data-value': String(it.value !== undefined ? it.value : it.id) },
        on: { click: function () { onPick(it); } }
      }, it.text ? it.text : h('span', { attrs: { 'data-i18n': it.key }, text: t(it.key) }));
    });
    var group = h('div', { class: 'kit-seg', attrs: { role: 'group', 'data-i18n-attr': 'aria-label:' + labelKey, 'aria-label': t(labelKey) } }, buttons);
    group.__sync = function () {
      buttons.forEach(function (b, i) { b.setAttribute('aria-pressed', isOn(items[i]) ? 'true' : 'false'); });
    };
    return group;
  }

  function control(labelKey, node) {
    return h('div', { class: 'kit-ctl' }, h('span', { class: 'kit-ctl__label', attrs: { 'data-i18n': labelKey }, text: t(labelKey) }), node);
  }

  function toggle(qaName, key, isOn, onToggle) {
    var btn = h('button', {
      class: 'kit-btn kit-toggle',
      qa: ui().qa(qaName),
      attrs: { type: 'button', 'aria-pressed': 'false' },
      on: { click: function () { onToggle(!isOn()); } }
    }, h('span', { class: 'kit-toggle__box', attrs: { 'aria-hidden': 'true' } }), h('span', { attrs: { 'data-i18n': key }, text: t(key) }));
    btn.__sync = function () { btn.setAttribute('aria-pressed', isOn() ? 'true' : 'false'); };
    return btn;
  }

  var syncers = [];

  function buildTopBar() {
    var S = ui().state;
    var store = A.store;
    syncers = [];

    var langSeg = seg('kit.ctl.lang', 'lang', [{ id: 'ko', value: 'ko', text: '한국어' }, { id: 'en', value: 'en', text: 'English' }],
      function (it) { return store.get('lang') === it.value; }, function (it) { store.set('lang', it.value); });
    var daySeg = seg('kit.ctl.day', 'day', [{ id: 'day', value: 'day', key: 'kit.day.day' }, { id: 'night', value: 'night', key: 'kit.day.night' }],
      function (it) { return store.get('daypart') === it.value; }, function (it) { store.set('dayMode', it.value); });
    var wxSeg = seg('kit.ctl.wx', 'wx', WX.map(function (w) { return { id: w, value: w, key: 'kit.wx.' + w }; }),
      function (it) { return store.get('wx') === it.value; }, function (it) { A.derive.setWx(it.value); });
    var textSeg = seg('kit.ctl.text', 'text', [1, 1.15, 1.3].map(function (v) { return { id: String(Math.round(v * 100)), value: v, text: Math.round(v * 100) + '%' }; }),
      function (it) { return store.get('textScale') === it.value; }, function (it) { store.set('textScale', it.value); });
    var proposalBtn = toggle('proposal', 'kit.ctl.proposal', function () { return S.proposalOnly; }, function (on) { S.proposalOnly = on; applyFilters(); syncTop(); });
    var reducedBtn = toggle('reduced', 'kit.ctl.reduced', function () { return !!store.get('reduced'); }, function (on) { store.set('reduced', on); });
    syncers = [langSeg, daySeg, wxSeg, textSeg, proposalBtn, reducedBtn];

    var search = h('input', {
      class: 'kit-search__input',
      qa: ui().qa('search'),
      attrs: { type: 'search', placeholder: t('kit.search.placeholder'), 'data-i18n-attr': 'placeholder:kit.search.placeholder;aria-label:kit.search.label', 'aria-label': t('kit.search.label'), autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' },
      on: {
        input: function () { S.query = search.value; applyFilters(); syncTop(); },
        keydown: function (e) {
          if (e.key === 'Escape') {
            if (search.value) { search.value = ''; S.query = ''; applyFilters(); syncTop(); } else search.blur();
          }
        }
      }
    });
    var clear = h('button', {
      class: 'kit-btn kit-search__clear',
      qa: ui().qa('search', 'clear'),
      attrs: { type: 'button', hidden: true, 'data-i18n-attr': 'aria-label:kit.search.clear', 'aria-label': t('kit.search.clear') },
      on: { click: function () { search.value = ''; S.query = ''; applyFilters(); syncTop(); search.focus(); } }
    }, h('span', { attrs: { 'aria-hidden': 'true' }, text: '×' }));
    app.search = search;
    app.searchClear = clear;

    var menu = h('button', {
      class: 'kit-btn kit-top__menu',
      qa: ui().qa('nav', 'toggle'),
      attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'kit-nav', 'data-i18n-attr': 'aria-label:kit.nav.toggle', 'aria-label': t('kit.nav.toggle') },
      on: { click: function () { setNavOpen(!app.navOpen); } }
    }, h('span', { class: 'kit-top__bars', attrs: { 'aria-hidden': 'true' } }), h('span', { class: 'kit-top__menu-text', attrs: { 'data-i18n': 'kit.nav.menu' }, text: t('kit.nav.menu') }));
    app.menu = menu;

    var settingsBtn = h('button', {
      class: 'kit-btn kit-top__settings',
      qa: ui().qa('settings', 'toggle'),
      attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'kit-settings' },
      on: { click: function () { setSettingsOpen(!app.settingsOpen); } }
    }, h('span', { attrs: { 'data-i18n': 'kit.settings' }, text: t('kit.settings') }));
    app.settingsBtn = settingsBtn;

    var status = h('p', { class: 'kit-status', qa: ui().qa('status'), attrs: { role: 'status', 'aria-live': 'polite' } });
    app.status = status;

    var settings = h('div', { class: 'kit-settings', id: 'kit-settings', qa: ui().qa('settings') },
      control('kit.ctl.lang', langSeg), control('kit.ctl.day', daySeg), control('kit.ctl.wx', wxSeg), control('kit.ctl.text', textSeg),
      h('div', { class: 'kit-ctl kit-ctl--toggles' }, proposalBtn, reducedBtn));
    app.settings = settings;

    var brand = h('a', { class: 'kit-brand', qa: ui().qa('brand'), attrs: { href: '#overview', 'data-i18n-attr': 'aria-label:kit.brand.label', 'aria-label': t('kit.brand.label') } },
      h('span', { class: 'kit-brand__mark', text: 'AION' }), h('span', { class: 'kit-brand__sub', attrs: { 'data-i18n': 'kit.brand.sub' }, text: t('kit.brand.sub') }));

    var top = h('header', { class: 'kit-top', qa: ui().qa('top') },
      h('div', { class: 'kit-top__row' }, menu, brand, h('div', { class: 'kit-search', attrs: { role: 'search' } }, search, clear), status, settingsBtn), settings);
    app.top = top;
    return top;
  }

  function syncTop() {
    syncers.forEach(function (s) { if (s.__sync) s.__sync(); });
    var S = ui().state;
    app.searchClear.hidden = !S.query;
    app.scope.setAttribute('data-proposal-only', S.proposalOnly ? '1' : '0');
    app.menu.setAttribute('aria-expanded', app.navOpen ? 'true' : 'false');
    app.settingsBtn.setAttribute('aria-expanded', app.settingsOpen ? 'true' : 'false');
  }

  function setNavOpen(on) {
    app.navOpen = !!on;
    app.scope.setAttribute('data-nav-open', app.navOpen ? '1' : '0');
    syncTop();
  }

  function setSettingsOpen(on) {
    app.settingsOpen = !!on;
    app.scope.setAttribute('data-settings-open', app.settingsOpen ? '1' : '0');
    syncTop();
    measureTop();
  }

  function measureTop() {
    if (!app.top || !app.scope) return;
    app.scope.style.setProperty('--kit-top-h', Math.ceil(app.top.getBoundingClientRect().height) + 'px');
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // body: sections, nav

  function registeredSections(group) {
    return (K.sections || []).filter(function (s) { return s.group === group; }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }

  function guardedSection(def, ctx) {
    var out = A.guard('kit', 'section:' + def.id, function () { return def.build(ctx); }, null);
    if (out) return out;
    return h('section', { class: 'kit-sec kit-panel', id: def.id, qa: ui().qa('sec', def.id), data: { section: def.id, state: 'error' }, attrs: { tabindex: '-1' } },
      h('h2', { class: 'kit-sec__title', text: t(def.titleKey) }), h('p', { class: 'kit-spec__error', text: t('kit.spec.failed') }));
  }

  function buildOverview(ctx) {
    var U = ui();
    var s = ctx.stats;
    var stale = ctx.manifestStale;
    var tiles = [
      ['components', s.components], ['examples', s.examples], ['states', s.states], ['proposals', s.proposals],
      ['tokens', (K.manifest && K.manifest.tokens ? K.manifest.tokens.length : 0)], ['assets', (K.manifest && K.manifest.assets ? K.manifest.assets.length : 0)]
    ];
    var health = [];
    health.push(h('li', { class: 'kit-health__item', data: { ok: s.failed ? '0' : '1' } },
      U.badge(s.failed ? 'bad' : 'ok', s.failed ? t('kit.health.bad') : t('kit.health.ok')), ' ',
      s.failed ? t('kit.health.failed', { n: s.failed, names: s.failedNames.join(', ') }) : t('kit.health.specimens', { n: s.examples + s.states })));
    health.push(h('li', { class: 'kit-health__item', data: { ok: stale.length ? '0' : '1', manifest: stale.length ? 'stale' : 'fresh' } },
      U.badge(stale.length ? 'warn' : 'ok', stale.length ? t('kit.health.stale') : t('kit.health.fresh')), ' ',
      stale.length ? t('kit.health.stale.text', { n: stale.length, names: stale.slice(0, 4).map(function (x) { return x.name; }).join(', ') }) : t('kit.health.fresh.text'), ' ',
      U.code('node tools/build-kit-manifest.mjs')));
    return U.section({ id: 'overview', title: t('kit.sec.overview'), intro: t('kit.overview.intro'), kind: 'overview' },
      h('ul', { class: 'kit-tiles', attrs: { 'aria-label': t('kit.overview.stats') } }, tiles.map(function (x) {
        return h('li', { class: 'kit-tile', data: { stat: x[0] } }, h('span', { class: 'kit-tile__n', text: String(x[1]) }), h('span', { class: 'kit-tile__l', text: t('kit.stat.' + x[0]) }));
      })),
      h('ul', { class: 'kit-health', attrs: { 'aria-label': t('kit.overview.health') } }, health),
      h('div', { class: 'kit-howto' },
        h('h3', { class: 'kit-sub', text: t('kit.overview.how') }),
        h('ul', { class: 'kit-list' }, ['kit.how.1', 'kit.how.2', 'kit.how.3', 'kit.how.4'].map(function (k) { return h('li', { text: t(k) }); }))));
  }

  var NAV_GROUP_KEYS = {
    foundations: 'kit.nav.foundations', icons: 'kit.nav.icons', components: 'kit.nav.components', patterns: 'kit.nav.patterns',
    behaviour: 'kit.nav.behaviour', brand: 'kit.nav.brand', accessibility: 'kit.nav.accessibility'
  };

  function navLink(id, text, extra) {
    return h('a', {
      class: ['kit-nav__link', extra || ''],
      qa: ui().qa('nav', id),
      attrs: { href: '#' + id, 'data-target': id },
      on: { click: function () { if (window.matchMedia && window.matchMedia('(max-width: 960px)').matches) setNavOpen(false); } }
    }, text);
  }

  function buildNav(ctx, sectionsByGroup) {
    var L = K.logic;
    var list = h('ul', { class: 'kit-nav__list' });
    list.appendChild(h('li', { class: 'kit-nav__item' }, navLink('overview', t('kit.sec.overview'))));
    GROUPS.forEach(function (g) {
      var secs = sectionsByGroup[g] || [];
      if (g !== 'components' && !secs.length) return;
      var inner = h('ul', { class: 'kit-nav__sublist' });
      if (g === 'components') {
        L.groupComponents(ctx.descs).forEach(function (grp) {
          var gid = 'group-' + L.slug(grp.group);
          var items = h('ul', { class: 'kit-nav__sublist kit-nav__sublist--deep' }, grp.items.map(function (d) {
            return h('li', { class: 'kit-nav__item', data: { component: d.name, proposal: d.proposal ? '1' : '0' } }, navLink(d.name, d.title, d.proposal ? 'is-proposal' : ''));
          }));
          inner.appendChild(h('li', { class: 'kit-nav__item kit-nav__item--group', data: { group: grp.group } }, navLink(gid, grp.group, 'kit-nav__grouplink'), items));
        });
      } else {
        secs.forEach(function (s) { inner.appendChild(h('li', { class: 'kit-nav__item' }, navLink(s.id, t(s.titleKey)))); });
      }
      list.appendChild(h('li', { class: 'kit-nav__item kit-nav__item--section' }, h('p', { class: 'kit-nav__head', text: t(NAV_GROUP_KEYS[g]) }), inner));
    });
    return list;
  }

  function renderBody() {
    var U = ui();
    var L = K.logic;
    if (app.rendering) { app.pendingRefresh = 1; return; }
    app.rendering = true;
    var scrollY = window.scrollY;
    try {
      applyScopeAttrs();
      var live = readLiveTokens();
      app.tokens = live;
      app.manifestStale = L.compareTokens(K.manifest ? K.manifest.tokens : [], live.root);
      app.descs = K.components.describeAll();
      var compFrag = K.components.renderAll(app.descs);
      app.stats = K.components.stats(app.descs);
      var ctx = { lang: A.store.get('lang'), descs: app.descs, stats: app.stats, tokens: live, manifestStale: app.manifestStale, app: app };

      var byGroup = {};
      GROUPS.forEach(function (g) { byGroup[g] = registeredSections(g); });

      var frag = document.createDocumentFragment();
      frag.appendChild(buildOverview(ctx));
      GROUPS.forEach(function (g) {
        if (g === 'components') {
          frag.appendChild(h('div', { class: 'kit-components', id: 'components', qa: U.qa('sec', 'components'), data: { section: 'components' }, attrs: { tabindex: '-1' } },
            h('header', { class: 'kit-sec__head kit-sec__head--plain' },
              h('h2', { class: 'kit-sec__title', id: 'components--title', text: t('kit.sec.components') }),
              h('p', { class: 'kit-sec__intro', text: t('kit.components.intro') })),
            compFrag,
            app.empty = h('div', { class: 'kit-empty kit-panel', qa: U.qa('empty'), attrs: { hidden: true, role: 'note' } },
              h('p', { text: t('kit.empty') }),
              h('button', { class: 'kit-btn kit-btn--solid', qa: U.qa('empty', 'reset'), attrs: { type: 'button' }, text: t('kit.empty.reset'), on: { click: resetFilters } }))));
          return;
        }
        byGroup[g].forEach(function (def) { frag.appendChild(guardedSection(def, ctx)); });
      });

      A.dom.clear(app.main);
      app.main.appendChild(frag);
      A.dom.clear(app.navHost).appendChild(buildNav(ctx, byGroup));
      K.components.layout(app.main);
      K.frame.prune();
      (K.afterRender || []).forEach(function (fn, i) { A.guard('kit', 'after:' + i, fn); });
      A.i18n.apply(app.scope);
      applyFilters();
      syncTop();
      app.rendered = true;
      app.scope.setAttribute('data-kit-ready', '1');
      app.scope.setAttribute('data-manifest', app.manifestStale.length ? 'stale' : 'fresh');
      window.scrollTo(0, scrollY);
    } finally {
      app.rendering = false;
    }
    if (app.pendingRefresh) { app.pendingRefresh = 0; renderBody(); return; }
    updateActive();
    if (app.hashPending) handleHash();
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // filters, deep links, scroll spy

  function applyFilters() {
    var U = ui();
    var L = K.logic;
    var S = U.state;
    if (!app.main) return;
    var res = L.filterComponents(app.descs, { query: S.query, proposalOnly: S.proposalOnly });
    var visible = {};
    res.items.forEach(function (d) { visible[d.name] = true; });
    A.dom.qsa('.kit-comp[data-component]', app.main).forEach(function (el) { el.hidden = !visible[el.getAttribute('data-component')]; });
    A.dom.qsa('.kit-group', app.main).forEach(function (g) {
      var any = A.dom.qsa('.kit-comp[data-group]', app.main).some(function (c) { return c.getAttribute('data-group') === g.getAttribute('data-group') && !c.hidden; });
      g.hidden = !any;
    });
    A.dom.qsa('.kit-nav__item[data-component]', app.navHost).forEach(function (li) { li.hidden = !visible[li.getAttribute('data-component')]; });
    A.dom.qsa('.kit-nav__item--group', app.navHost).forEach(function (li) {
      li.hidden = !A.dom.qsa('.kit-nav__item[data-component]', li).some(function (x) { return !x.hidden; });
    });
    app.shown = res.items.length;
    app.total = app.descs.length;
    if (app.empty) app.empty.hidden = res.items.length > 0 || app.descs.length === 0;
    var filtered = !!(S.query || S.proposalOnly);
    app.status.textContent = filtered ? t('kit.status.filtered', { shown: app.shown, total: app.total }) : t('kit.status.all', { total: app.total });
    app.scope.setAttribute('data-filtered', filtered ? '1' : '0');
    app.scope.setAttribute('data-shown', String(app.shown));
    updateActive();
  }

  function resetFilters() {
    var S = ui().state;
    S.query = '';
    S.proposalOnly = false;
    if (app.search) app.search.value = '';
    applyFilters();
    syncTop();
  }

  function goTo(id, opts) {
    var el = id ? document.getElementById(id) : null;
    if (!el) return false;
    if (el.hidden || (el.closest && el.closest('[hidden]'))) resetFilters();
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start', behavior: 'auto' });
    if (!(opts && opts.noFocus) && typeof el.focus === 'function') { try { el.focus({ preventScroll: true }); } catch (err) { /* old browsers */ } }
    setActive(id);
    return true;
  }
  K.goTo = goTo;

  function handleHash() {
    var id = K.logic.anchorFromHash(window.location.hash);
    if (!id) { app.hashPending = false; return; }
    if (goTo(id)) { app.hashPending = false; return; }
    // a component that registers later: keep the wish until the next render
    app.hashPending = true;
  }

  function setActive(id) {
    app.activeId = id;
    A.dom.qsa('.kit-nav__link', app.navHost).forEach(function (a) {
      var on = a.getAttribute('data-target') === id;
      if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
    });
    var cur = app.navHost && app.navHost.querySelector('[aria-current]');
    if (cur && app.navScroller) {
      var box = app.navScroller;
      var r = cur.getBoundingClientRect();
      var b = box.getBoundingClientRect();
      if (r.height && (r.top < b.top + 8 || r.bottom > b.bottom - 8)) box.scrollTop += r.top - b.top - b.height / 3;
    }
  }

  var spyQueued = false;
  function updateActive() {
    if (!app.main) return;
    var topLine = (parseFloat(app.scope.style.getPropertyValue('--kit-top-h')) || 90) + 24;
    var best = '';
    var list = A.dom.qsa('.kit-sec, .kit-comp, .kit-group, .kit-components', app.main);
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.hidden || !el.id || el.closest('[hidden]')) continue;
      var r = el.getBoundingClientRect();
      if (r.height === 0) continue;
      if (r.top <= topLine) best = el.id;
      else break;
    }
    if (!best && list.length) best = 'overview';
    // a section that contains the active component is replaced by the component itself (the most specific wins)
    if (best !== app.activeId) setActive(best);
  }

  function onScroll() {
    if (spyQueued) return;
    spyQueued = true;
    window.requestAnimationFrame(function () { spyQueued = false; updateActive(); });
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // mount

  function wrapRegister() {
    var reg = A.ui.register;
    if (reg.__kitWrapped) return;
    var wrapped = function () {
      var out = reg.apply(this, arguments);
      K.refreshSoon();
      return out;
    };
    wrapped.__kitWrapped = true;
    A.ui.register = wrapped;
  }

  var refreshTimer = 0;
  K.refreshSoon = function () {
    if (!app.rendered) return;
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(function () { K.refresh(); }, 0);
  };

  K.refresh = function () {
    if (!app.scope || !app.scope.isConnected) return false; // another area removed the page (the kit scenarios of the other areas do)
    renderBody();
    return true;
  };

  K.state = function () {
    var S = ui().state;
    var st = A.store;
    return {
      lang: st.get('lang'), day: st.get('daypart'), wx: st.get('wx'), textScale: st.get('textScale'), reduced: !!st.get('reduced'),
      query: S.query, proposalOnly: S.proposalOnly, shown: app.shown, total: app.total, stats: app.stats,
      manifestStale: app.manifestStale.map(function (x) { return x.name; }), active: app.activeId
    };
  };

  function mount() {
    var rootEl = document.getElementById('kit-root') || document.querySelector('[data-qa="kit.root"]');
    if (!rootEl) { A.report('kit', 'mount', new Error('ui-kit.html has no #kit-root')); return; }
    var U = ui();
    var S = U.state;
    var params = A.params || {};
    if (typeof params.q === 'string') S.query = params.q.slice(0, 80);
    if (params.proposal === '1') S.proposalOnly = true;

    // keep the weather where the page put it: the data providers must not override the choice of the visitor
    A.derive.setWx(A.store.get('wx'));

    var scope = h('div', { class: 'kit-scope', id: 'stage', attrs: { 'data-kit': 'scope', 'data-fx': A.store.get('fx') } });
    app.scope = scope;
    S.scope = scope;
    var sky = h('div', { class: 'kit-sky', attrs: { 'aria-hidden': 'true' } }, K.frame.backdropLayers());
    var toastHost = h('div', { class: 'kit-toast', qa: U.qa('toast'), attrs: { hidden: true, 'aria-hidden': 'true' } });
    S.toastHost = toastHost;
    var skip = h('a', { class: 'kit-skip', qa: U.qa('skip'), attrs: { href: '#overview', 'data-i18n': 'kit.skip' }, text: t('kit.skip') });

    app.navHost = h('div', { class: 'kit-nav__host' });
    app.navScroller = h('nav', { class: 'kit-nav kit-panel', id: 'kit-nav', qa: U.qa('nav'), attrs: { 'aria-label': t('kit.nav.label'), 'data-i18n-attr': 'aria-label:kit.nav.label' } }, app.navHost);
    // ui-kit.html already wraps the page in the one <main>; this is the content region inside it
    app.main = h('div', { class: 'kit-main', id: 'kit-main', qa: U.qa('main'), attrs: { role: 'region', 'aria-label': t('kit.main.label'), 'data-i18n-attr': 'aria-label:kit.main.label' } });
    app.scrim = h('div', { class: 'kit-scrim', attrs: { 'aria-hidden': 'true' }, on: { click: function () { setNavOpen(false); } } });
    var layout = h('div', { class: 'kit-layout' }, app.navScroller, app.main);
    scope.appendChild(sky);
    scope.appendChild(skip);
    scope.appendChild(buildTopBar());
    scope.appendChild(layout);
    scope.appendChild(app.scrim);
    scope.appendChild(toastHost);

    A.dom.clear(rootEl);
    rootEl.appendChild(scope);
    app.root = rootEl;
    applyScopeAttrs();
    if (S.proposalOnly) scope.setAttribute('data-proposal-only', '1');
    if (S.query) app.search.value = S.query;

    var store = A.store;
    function alive() { return app.scope && app.scope.isConnected; }
    ['lang', 'daypart', 'wx'].forEach(function (key) {
      store.on(key, function () { if (alive()) { renderBody(); syncTop(); } });
    });
    store.on('textScale', function () { if (alive()) { applyScopeAttrs(); syncTop(); measureTop(); K.frame.layoutAll(); } });
    store.on('reduced', function () { if (alive()) { applyScopeAttrs(); syncTop(); } });
    store.on('dayMode', function () { if (alive()) syncTop(); });
    store.on('lang', function () { if (alive()) A.i18n.apply(app.top); });

    window.addEventListener('hashchange', function () { if (alive()) handleHash(); });
    window.addEventListener('scroll', function () { if (alive()) onScroll(); }, { passive: true });
    window.addEventListener('resize', function () { if (alive()) { measureTop(); onScroll(); } });
    document.addEventListener('keydown', function (e) {
      if (!alive()) return;
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var tag = (document.activeElement && document.activeElement.tagName) || '';
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (document.activeElement && document.activeElement.isContentEditable)) return;
        e.preventDefault();
        app.search.focus();
        app.search.select();
      } else if (e.key === 'Escape' && app.navOpen) {
        setNavOpen(false);
        app.menu.focus();
      }
    });
    if (typeof ResizeObserver === 'function') new ResizeObserver(function () { window.requestAnimationFrame(measureTop); }).observe(app.top);
    K.frame.watchFonts();
    wrapRegister();

    app.hashPending = !!window.location.hash;
    renderBody();
    measureTop();
    A.guard('kit', 'announce', function () { A.a11y.announce(t('kit.ready')); });
  }

  A.ready(mount);
})(window.AION);
