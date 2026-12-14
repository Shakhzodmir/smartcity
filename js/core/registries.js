/**
 * AION core 12/16: the registries (docs/ARCHITECTURE.md 5.10 - 5.12) and the shared error panel.
 *
 *  AION.ui     register(name, {build(props) -> Element, kit: {group, title, examples: [{label, props}], states: [...], proposal}})
 *              build(name, props) -> Element (a small error element when the component is unknown or throws)   has(name)   list()   get(name)
 *  AION.tabs   register({id, order, labelKey, icon, mount(root, ctx) -> {show(), hide(), onLang?(), destroy?()}})
 *              list() sorted by order, then registration   get(id)   ids()   freeze() (the shell calls it once the tab bar is built)
 *              `icon` (optional): a function (h) -> Element, an image url (contains "/" or "."), or a short emoji string.
 *              A tab registered after freeze() is reported: it cannot appear any more (tabs register when their file loads).
 *  AION.data   register(name, {get(), subscribe(fn) -> off, refresh() -> Promise, start(), stop()})  -> the wrapped provider, also at AION.data[name]
 *              names()  has(name)  startAll()  stopAll()  refreshAll() -> Promise
 *              Every call into a provider and every subscriber callback is isolated: an exception is reported and does not travel on.
 *              A name that is already a member of AION.data (register, has, names ... or a helper such as weatherKind) is refused.
 *  AION.presenter  register({id, order, build(ctx) -> Element})  a section of the presenter panel; the registry lives here so that a file may
 *              register at LOAD time whatever its position in the load order; the panel itself is js/features/presenter.js. The same id replaces.
 *              sections()  attach(sink)  el
 *  AION.errorPanel(area, id, err, opts) -> Element   the small panel that replaces a broken tab, window or component
 * The registries are null-prototype tables: a name such as "constructor" is an ordinary name, never a member of Object.prototype.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  function qaId(s) { return String(s).toLowerCase().replace(/[^a-z0-9._-]+/g, '-'); }

  // ---- error panel ------------------------------------------------------------------------------------------
  A.errorPanel = function (area, id, err, opts) {
    opts = opts || {};
    var detail = area + ':' + id;
    // inside a window the panel is the dialog itself: an alertdialog with a name (the overlay manager adds aria-modal); elsewhere a plain alert
    var attrs = { role: opts.window ? 'alertdialog' : 'alert' };
    if (opts.window) {
      attrs['aria-label'] = A.i18n.t('error.title');
      attrs['data-i18n-attr'] = 'aria-label:error.title';
    }
    var panel = h('div', {
      class: ['ui-error', opts.window ? 'ui-error--window' : '', opts.small ? 'ui-error--small' : ''],
      qa: 'error.' + qaId(area) + '.' + qaId(id),
      attrs: attrs,
      data: { area: area, errorId: id }
    },
    h('p', { class: 'ui-error__title', attrs: { 'data-i18n': 'error.title' }, text: A.i18n.t('error.title') }),
    h('p', { class: 'ui-error__text', attrs: { 'data-i18n': 'error.detail' }, text: A.i18n.t('error.detail') }),
    h('p', { class: 'ui-error__id', text: detail }));
    if (opts.window) {
      panel.appendChild(h('button', {
        class: 'ui-error__close',
        qa: 'overlay.' + qaId(id) + '.close',
        attrs: { type: 'button', 'data-i18n': 'overlay.close', 'data-i18n-attr': 'aria-label:overlay.close' },
        text: A.i18n.t('overlay.close'),
        on: { click: function () { A.overlay.close(); } }
      }));
    }
    return panel;
  };

  // ---- ui ----------------------------------------------------------------------------------------------------
  var comps = Object.create(null);
  var compOrder = [];

  A.ui = {
    register: function (name, def) {
      if (typeof name !== 'string' || !def || typeof def.build !== 'function') {
        A.report('ui', String(name), new Error('register(name, {build, kit}) needs a name and a build function'));
        return;
      }
      if (!comps[name]) compOrder.push(name);
      comps[name] = def;
    },

    build: function (name, props) {
      var def = comps[name];
      if (!def) {
        A.report('ui', String(name), new Error('unknown component "' + name + '"'));
        return A.errorPanel('ui', name, null, { small: true });
      }
      var el = A.guard('ui', name + ':build', function () {
        var out = def.build(props || {});
        if (out && typeof out.then === 'function') {
          A.watchPromise('ui', name + ':build', out); // the rejection of an async build is recorded as well: it holds the real cause
          throw new Error('build() must return an Element, not a Promise (a component is built synchronously)');
        }
        if (!out || !out.nodeType) throw new Error('build() must return an Element');
        return out;
      }, null);
      return el || A.errorPanel('ui', name, null, { small: true });
    },

    has: function (name) { return !!comps[name]; },
    get: function (name) { return comps[name] || null; },
    list: function () { return compOrder.map(function (n) { return { name: n, kit: comps[n].kit || null }; }); }
  };

  // ---- tabs --------------------------------------------------------------------------------------------------
  var tabDefs = Object.create(null);
  var tabSeq = [];
  var tabsFrozen = false;

  A.tabs = {
    register: function (def) {
      if (!def || typeof def.id !== 'string' || typeof def.mount !== 'function') {
        A.report('tabs', def && def.id ? def.id : 'unknown', new Error('register({id, order, labelKey, icon, mount}) needs an id and a mount function'));
        return;
      }
      if (tabsFrozen) {
        A.report('tabs', def.id, new Error('registered after the shell built the tab bar: this tab will not appear (register a tab when its file loads, not later)'));
      }
      if (tabSeq.indexOf(def.id) < 0) tabSeq.push(def.id);
      tabDefs[def.id] = def;
    },
    get: function (id) { return tabDefs[id] || null; },
    ids: function () { return A.tabs.list().map(function (t) { return t.id; }); },
    list: function () {
      return tabSeq.map(function (id, i) { return { def: tabDefs[id], seq: i }; })
        .sort(function (a, b) {
          var oa = typeof a.def.order === 'number' ? a.def.order : 1000 + a.seq;
          var ob = typeof b.def.order === 'number' ? b.def.order : 1000 + b.seq;
          return oa - ob || a.seq - b.seq;
        })
        .map(function (x) { return x.def; });
    },
    /** The shell calls this once the tab bar is built: later registrations are reported instead of being ignored silently. */
    freeze: function () { tabsFrozen = true; },
    isFrozen: function () { return tabsFrozen; }
  };

  // ---- data providers ----------------------------------------------------------------------------------------
  var data = A.data = A.data || {};
  var providers = Object.create(null);
  var providerNames = [];

  function wrapProvider(name, p) {
    function call(method, fallback) {
      return function () {
        var args = arguments;
        if (typeof p[method] !== 'function') return fallback;
        return A.guard('data', name + ':' + method, function () { return p[method].apply(p, args); }, fallback);
      };
    }
    return {
      name: name,
      raw: p,
      get: call('get', undefined),
      start: call('start', undefined),
      stop: call('stop', undefined),
      refresh: function () {
        // not through A.guard: a returned promise is handled right here (guard would report its rejection a second time)
        var r;
        try {
          r = typeof p.refresh === 'function' ? p.refresh() : undefined;
        } catch (err) {
          A.report('data', name + ':refresh', err);
          return Promise.resolve();
        }
        return Promise.resolve(r).catch(function (err) { A.report('data', name + ':refresh', err); });
      },
      subscribe: function (fn) {
        if (typeof p.subscribe !== 'function' || typeof fn !== 'function') return function () {};
        var off = A.guard('data', name + ':subscribe', function () {
          return p.subscribe(function (value) { A.guard('data', name + ':subscriber', function () { return fn(value); }); });
        });
        return typeof off === 'function' ? off : function () {};
      }
    };
  }

  data.register = function (name, provider) {
    if (typeof name !== 'string' || !provider) {
      A.report('data', String(name), new Error('register(name, provider) needs a name and a provider object'));
      return null;
    }
    if (!providers[name] && name in data) {
      A.report('data', name, new Error('"' + name + '" is already a member of AION.data (a registry method or a helper): choose another provider name'));
      return null;
    }
    if (providerNames.indexOf(name) < 0) providerNames.push(name);
    providers[name] = wrapProvider(name, provider);
    data[name] = providers[name];
    return providers[name];
  };
  data.has = function (name) { return !!providers[name]; };
  data.names = function () { return providerNames.slice(); };
  data.startAll = function () { providerNames.forEach(function (n) { providers[n].start(); }); };
  data.stopAll = function () { providerNames.forEach(function (n) { providers[n].stop(); }); };
  data.refreshAll = function () {
    return Promise.all(providerNames.map(function (n) { return providers[n].refresh(); })).then(function () {});
  };

  // ---- presenter sections --------------------------------------------------------------------------------------
  // Only the registry lives in the core (so that register() works at load time, whatever the position of the caller in the load order);
  // the panel is built by js/features/presenter.js, which attach()es a sink that receives every section registered later.
  var sections = [];
  var sink = null;
  var presenter = A.presenter = A.presenter || {};
  if (presenter.el === undefined) presenter.el = null;

  function sectionAt(id) {
    for (var i = 0; i < sections.length; i++) if (sections[i].id === id) return i;
    return -1;
  }

  presenter.register = function (def) {
    if (!def || typeof def.id !== 'string' || typeof def.build !== 'function') {
      A.report('presenter', def && def.id ? def.id : 'unknown', new Error('register({id, order, build}) needs an id and a build function'));
      return;
    }
    var at = sectionAt(def.id);
    var replaced = at >= 0 ? sections[at] : null;
    def.order = typeof def.order === 'number' ? def.order : (replaced ? replaced.order : 100 + sections.length);
    if (replaced) sections[at] = def;
    else sections.push(def);
    if (sink) A.guard('presenter', def.id + ':attach', function () { sink(def, replaced); });
  };
  /** The registered sections in registration order (the panel sorts them by `order`). */
  presenter.sections = function () { return sections.slice(); };
  /** For js/features/presenter.js: fn(def, replacedDef | null) is called for every section registered from now on. */
  presenter.attach = function (fn) { sink = typeof fn === 'function' ? fn : null; };
})(window.AION);
