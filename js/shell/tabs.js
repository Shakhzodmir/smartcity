/**
 * Shell part: the tab bar (Figma "Frame 38": four 326 x 216 buttons at stage x 243, y 270) and the four tab panels.
 *
 * The four tabs transit, weather, news, culture always exist. If an area registered the tab (AION.tabs.register) its mount() fills the panel;
 * if not, the panel shows a neutral "not built yet" note. Registered tabs are picked up by their `order`; labelKey and icon may be overridden
 * by the registration (icon: function (h) -> Element | image url | emoji string).
 * Switching: aria tablist / tab / tabpanel, roving tabindex, arrow keys, Home and End, and the 190 ms dissolve between the panels.
 * PROPOSAL: the Figma prototype switches to news and culture instantly and only dissolves to weather; here all four dissolve.
 * Clicking the active tab scrolls the content to the top (Figma interaction 1).
 * Error isolation: mount/show/hide/onLang of a tab are wrapped; a failing tab shows a small error panel in its own panel only.
 * mount() may be async (return a promise of the instance): show() and onLang() are replayed when it settles, a rejection shows the error panel.
 * Only these four ids can exist (store.tab cannot select another one): another registered id is reported and left out.
 * Bus: 'tab:change' (id) after a switch, 'tab:press' (id) on every tap or key press of a tab button, also on the active one.
 */
(function (A) {
  'use strict';

  var S = (A.shell = A.shell || {});
  var h = A.dom.h;

  var CANON = [
    { id: 'transit', order: 1, labelKey: 'tab.transit' },
    { id: 'weather', order: 2, labelKey: 'tab.weather' },
    { id: 'news', order: 3, labelKey: 'tab.news' },
    { id: 'culture', order: 4, labelKey: 'tab.culture' }
  ];

  var entries = [];
  var byId = {};
  var current = null;
  var pendingFade = null;

  function img(cls, src) {
    return h('img', { class: cls, attrs: { src: src, alt: '', draggable: 'false' } });
  }

  /** Built-in icons of the four Figma tabs. */
  function builtinIcon(id) {
    switch (id) {
      case 'transit': return img('sh-ticon sh-ticon--bus', 'assets/icons/sh-bus.png');
      case 'weather': return h('span', { class: 'sh-ticon sh-ticon--weather' }, img('sh-ticon__sun', 'assets/wx/sun-tab.svg'), img('sh-ticon__cloud', 'assets/wx/cloud-tab.svg'));
      case 'news': return h('span', { class: 'sh-ticon sh-ticon--news' }, img('sh-ticon__img', 'assets/icons/sh-news.png'));
      case 'culture': return '🎨';
      default: return null;
    }
  }

  function iconFor(def) {
    var custom = def.icon;
    if (typeof custom === 'function') {
      var el = A.guard('tab', def.id + ':icon', function () { return custom(h); }, null);
      if (el && el.nodeType) return el;
    } else if (typeof custom === 'string' && /[\/.]/.test(custom)) {
      return img('sh-ticon__img', custom);
    } else if (typeof custom === 'string' && custom) {
      return custom;
    }
    return builtinIcon(def.id) || '⭐';
  }

  /** The tabs to show: the four canonical ones (registered or not) plus any other registered tab, sorted by order. */
  function tabDefs() {
    var registered = A.tabs.list();
    var out = [];
    var used = {};
    CANON.forEach(function (c, i) {
      var reg = A.tabs.get(c.id);
      used[c.id] = true;
      out.push({
        id: c.id,
        order: reg && typeof reg.order === 'number' ? reg.order : c.order,
        labelKey: (reg && reg.labelKey) || c.labelKey,
        icon: reg && reg.icon,
        def: reg,
        seq: i
      });
    });
    registered.forEach(function (r) {
      if (used[r.id]) return;
      // store.tab (the one source of truth for the visible panel) only knows the four ids: a fifth button would show a panel that store.tab does not name (CT-12)
      A.report('shell', 'tab:' + r.id, new Error('ignored tab "' + r.id + '": the shell has the four tabs ' + CANON.map(function (c) { return c.id; }).join(', ') + ' and store.tab cannot select any other id'));
    });
    return out.sort(function (a, b) { return a.order - b.order || a.seq - b.seq; });
  }

  function showFailure(entry, err) {
    if (entry.failed) return;
    entry.failed = true;
    A.dom.clear(entry.panel);
    entry.panel.appendChild(A.errorPanel('tab', entry.id, err));
  }

  function isThenable(v) {
    return v !== null && (typeof v === 'object' || typeof v === 'function') && typeof v.then === 'function';
  }

  function fail(entry, where, err) {
    A.report('tab', entry.id + ':' + where, err);
    showFailure(entry, err);
  }

  function callTab(entry, method, arg) {
    // while an async mount() is still running there is no instance: settleMount() replays show() and onLang() when it arrives
    if (entry.failed || entry.pending) return;
    var inst = entry.inst;
    if (!inst || typeof inst[method] !== 'function') return;
    try {
      var result = inst[method](arg);
      if (isThenable(result)) result.then(null, function (err) { fail(entry, method, err); });
    } catch (err) {
      fail(entry, method, err);
    }
  }

  function settleMount(entry, inst) {
    entry.pending = false;
    if (entry.failed) return;
    entry.inst = inst || {};
    if (current === entry) callTab(entry, 'show');
    if (A.store.get('lang') !== entry.langAtMount) callTab(entry, 'onLang');
  }

  function mountPanel(entry) {
    if (!entry.def || typeof entry.def.mount !== 'function') {
      entry.panel.appendChild(h('div', { class: 'sh-missing', qa: 'tabpanel.' + entry.id + '.missing' },
        h('p', { class: 'sh-missing__title', attrs: { 'data-i18n': 'shell.tab.missing.title' }, text: A.i18n.t('shell.tab.missing.title') }),
        h('p', { class: 'sh-missing__text', attrs: { 'data-i18n': 'shell.tab.missing.text' }, text: A.i18n.t('shell.tab.missing.text') })));
      return;
    }
    try {
      var result = entry.def.mount(entry.panel, A.makeCtx({ id: entry.id, root: entry.panel }));
      if (isThenable(result)) {
        entry.inst = {};
        entry.pending = true;
        entry.langAtMount = A.store.get('lang');
        result.then(function (inst) { settleMount(entry, inst); }, function (err) {
          entry.pending = false;
          fail(entry, 'mount', err);
        });
      } else {
        entry.inst = result || {};
      }
    } catch (err) {
      entry.inst = {};
      fail(entry, 'mount', err);
    }
  }

  function activate(id, initial) {
    var next = byId[id];
    if (!next || next === current) return;
    var prev = current;
    current = next;

    entries.forEach(function (e) {
      var on = e === next;
      e.btn.setAttribute('aria-selected', on ? 'true' : 'false');
      e.btn.classList.toggle('is-active', on);
      e.btn.setAttribute('tabindex', on ? '0' : '-1');
    });

    if (pendingFade) {
      pendingFade.finish();
      pendingFade = null;
    }
    S.scrollTop(false);

    if (initial || !prev) {
      entries.forEach(function (e) { e.panel.hidden = e !== next; });
    } else {
      callTab(prev, 'hide');
      pendingFade = A.motion.crossfade(prev.panel, next.panel, A.motion.dur.fast);
    }
    callTab(next, 'show');
    A.bus.emit('tab:change', id);
  }

  S.tabList = function () { return entries.map(function (e) { return e.id; }); };

  S.mountTabs = function (stage) {
    var store = A.store;
    var defs = tabDefs();
    A.tabs.freeze(); // the tab files have all registered by now; a tab that registers later is reported by the registry (CT-12)

    var bar = h('div', {
      class: 'sh-tabbar',
      qa: 'tabbar',
      attrs: {
        role: 'tablist',
        'aria-label': A.i18n.t('shell.tabs.label'),
        'data-i18n-attr': 'aria-label:shell.tabs.label'
      }
    });

    defs.forEach(function (d) {
      var btn = A.ui.build('ui.tabButton', {
        id: d.id,
        labelKey: d.labelKey,
        icon: iconFor(d),
        active: false,
        onClick: function () {
          A.bus.emit('tab:press', d.id);
          if (store.get('tab') === d.id) S.scrollTop(true);
          else if (store.SCHEMA.tab.ok(d.id)) store.set('tab', d.id);
          else activate(d.id, false);
        }
      });
      var panel = h('section', {
        class: 'sh-panel',
        id: 'panel-' + d.id,
        qa: 'tabpanel.' + d.id,
        attrs: { role: 'tabpanel', 'aria-labelledby': 'tab-' + d.id, hidden: true },
        data: { tab: d.id }
      });
      var entry = { id: d.id, def: d.def, btn: btn, panel: panel, inst: null, failed: false, pending: false, langAtMount: null };
      entries.push(entry);
      byId[d.id] = entry;
      bar.appendChild(btn);
      S.panels.appendChild(panel);
      mountPanel(entry);
    });

    stage.appendChild(bar);
    S.tabbar = bar;

    var roving = A.a11y.rovingTabs(bar, {
      selector: '[role="tab"]',
      orientation: 'horizontal',
      activateOnFocus: true,
      onSelect: function (el) {
        var id = el.getAttribute('data-tab');
        if (store.SCHEMA.tab.ok(id)) store.set('tab', id);
        else activate(id, false);
      }
    });

    activate(byId[store.get('tab')] ? store.get('tab') : entries[0].id, true);
    roving.setActive(current.btn);
    store.on('tab', function (id) {
      activate(id, false);
      if (current) roving.setActive(current.btn);
    });

    store.on('lang', function () {
      A.i18n.apply(stage);
      entries.forEach(function (e) { callTab(e, 'onLang'); });
    });
  };
})(window.AION);
