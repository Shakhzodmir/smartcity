/**
 * UI Kit 11/12: the behaviour sections. Live where the page can read the truth, documented (kit-docs.js) where it cannot.
 *   behaviour-store      every key of AION.store.SCHEMA: default, the allowed values (the documented candidates that SCHEMA[key].ok accepts),
 *                        whether it is saved (AION.store.PERSISTED), the value on this page right now
 *   behaviour-url        the URL parameters of js/boot.js (and the two of this page), with the ones this page was opened with marked
 *   behaviour-keys       the keyboard shortcuts of the demo and of this page
 *   behaviour-qa         the QA hooks on window.__AION (present or missing, live) and the data-qa naming scheme
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var sections = (K.sections = K.sections || []);

  function h() { return A.dom.h.apply(null, arguments); }
  function t(key, vars) { return A.i18n.t(key, vars); }

  function show(v) { return v === null ? 'null' : typeof v === 'string' ? v : JSON.stringify(v); }

  // ---------------------------------------------------------------------------------------------------------------------------
  // store

  /** The values of `key` that the live schema accepts, out of the documented candidates. */
  function allowedValues(key) {
    var schema = A.store.SCHEMA[key];
    var candidates = (K.docs.STORE_VALUES || {})[key];
    if (!schema || !candidates) return null;
    return candidates.filter(function (v) { try { return schema.ok(v); } catch (err) { return false; } });
  }

  function buildStore() {
    var U = K.ui;
    var schema = A.store.SCHEMA || {};
    var saved = A.store.PERSISTED || [];
    var rows = Object.keys(schema).map(function (key) {
      var allowed = allowedValues(key);
      var isSaved = saved.indexOf(key) >= 0;
      var what = A.i18n.has('kit.doc.store.' + key) ? t('kit.doc.store.' + key) : '';
      return {
        cells: [
          U.code(key),
          U.code(show(schema[key].def)),
          allowed ? allowed.map(function (v, i) { return [i ? ' ' : '', U.code(show(v))]; }) : (key === 'overlay' ? t('kit.store.overlay') : t('kit.store.unlisted')),
          isSaved ? U.badge('ok', t('kit.store.saved')) : U.badge('info', t('kit.store.session')),
          U.code(show(A.store.get(key))),
          what
        ],
        data: { key: key, saved: isSaved ? '1' : '0' }
      };
    });
    return U.section({ id: 'behaviour-store', title: t('kit.sec.behaviour-store'), intro: t('kit.store.intro') },
      U.table({ qa: U.qa('store', 'table'), head: [t('kit.store.key'), t('kit.store.default'), t('kit.store.allowed'), t('kit.store.persist'), t('kit.store.now'), t('kit.store.what')], rows: rows, wide: true, rowHead: true }),
      U.note(t('kit.store.note')));
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // URL parameters

  var EXAMPLES = [
    { id: 'kit-night', url: 'ui-kit.html?qa=1&lang=en&day=night&wx=snow' },
    { id: 'kit-proposal', url: 'ui-kit.html?proposal=1' },
    { id: 'kit-search', url: 'ui-kit.html?q=window' },
    { id: 'demo-weather', url: 'index.html?qa=1&lang=ko&tab=weather&wx=rain&kiosk=1' }
  ];

  function buildUrl() {
    var U = K.ui;
    var D = K.docs;
    var now = A.params || {};
    var rows = D.URL_PARAMS.map(function (p) {
      var given = Object.prototype.hasOwnProperty.call(now, p.name);
      return {
        cells: [
          U.code('?' + p.name + '='),
          U.code(p.values),
          U.badge(p.scope === 'kit' ? 'proposal' : p.scope === 'demo' ? 'info' : 'group', t('kit.url.scope.' + p.scope)),
          D.text('url', p.id),
          given ? U.badge('ok', t('kit.url.given', { value: now[p.name] })) : ''
        ],
        data: { param: p.name, given: given ? '1' : '0' }
      };
    });
    var examples = h('ul', { class: 'kit-urls' }, EXAMPLES.map(function (ex) {
      return h('li', { class: 'kit-urls__item' }, U.code(ex.url),
        U.copyButton({ qa: U.qa('url', 'copy', ex.id), label: t('kit.copy.url', { url: ex.url }), text: ex.url, short: true }));
    }));
    return U.section({ id: 'behaviour-url', title: t('kit.sec.behaviour-url'), intro: t('kit.url.intro') },
      U.table({ qa: U.qa('url', 'table'), head: [t('kit.url.param'), t('kit.url.values'), t('kit.url.scope'), t('kit.url.what'), t('kit.url.now')], rows: rows, wide: true, rowHead: true }),
      U.subhead(t('kit.url.examples')),
      examples,
      U.note(t('kit.url.note')));
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // keyboard

  function buildKeys() {
    var U = K.ui;
    var D = K.docs;
    var rows = D.SHORTCUTS.map(function (s) {
      return {
        cells: [
          h('span', { class: 'kit-keys' }, s.keys.map(function (k, i) { return [i ? ' ' : '', h('kbd', { class: 'kit-kbd', text: k })]; })),
          D.text('keys', s.id),
          h('span', { class: 'kit-files' }, s.files.map(function (f, i) { return [i ? ' ' : '', U.code(f)]; }))
        ],
        data: { shortcut: s.id }
      };
    });
    return U.section({ id: 'behaviour-keys', title: t('kit.sec.behaviour-keys'), intro: t('kit.keys.intro') },
      U.table({ qa: U.qa('keys', 'table'), head: [t('kit.keys.keys'), t('kit.keys.what'), t('kit.keys.files')], rows: rows, wide: true }),
      U.note(t('kit.keys.note')));
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // QA hooks and data-qa names

  var QA_PATTERNS = [
    ['rail.search', 'kit.qa.p.rail'],
    ['tab.weather', 'kit.qa.p.tab'],
    ['transit.more.42', 'kit.qa.p.item'],
    ['header.daynight', 'kit.qa.p.header'],
    ['overlay.settings.lang.en', 'kit.qa.p.overlay'],
    ['kit.nav.ui.pill', 'kit.qa.p.kit']
  ];

  function buildQa() {
    var U = K.ui;
    var D = K.docs;
    var QA = window.__AION || {};
    var rows = D.QA_HOOKS.map(function (x) {
      var present = typeof QA[x.name] === x.kind || (x.kind === 'array' && Array.isArray(QA[x.name]));
      return {
        cells: [U.code('__AION.' + x.name + (x.kind === 'function' ? '()' : '')), x.kind, present ? U.badge('ok', t('kit.qa.present')) : U.badge('bad', t('kit.qa.absent')), U.p(D.text('qa', x.id), 'kit-table__text')],
        data: { hook: x.name, present: present ? '1' : '0' }
      };
    });
    var patterns = QA_PATTERNS.map(function (p) { return { cells: [U.code(p[0]), t(p[1])] }; });
    return U.section({ id: 'behaviour-qa', title: t('kit.sec.behaviour-qa'), intro: t('kit.qa.intro') },
      U.table({ qa: U.qa('qa', 'hooks'), head: [t('kit.qa.hook'), t('kit.qa.kind'), t('kit.qa.status'), t('kit.qa.what')], rows: rows, wide: true }),
      U.subhead(t('kit.qa.names')),
      U.p(t('kit.qa.names.intro'), 'kit-muted'),
      U.table({ qa: U.qa('qa', 'names'), head: [t('kit.qa.name'), t('kit.qa.meaning')], rows: patterns }),
      U.note(t('kit.qa.note')));
  }

  sections.push({ id: 'behaviour-store', group: 'behaviour', order: 10, titleKey: 'kit.sec.behaviour-store', build: buildStore });
  sections.push({ id: 'behaviour-url', group: 'behaviour', order: 20, titleKey: 'kit.sec.behaviour-url', build: buildUrl });
  sections.push({ id: 'behaviour-keys', group: 'behaviour', order: 30, titleKey: 'kit.sec.behaviour-keys', build: buildKeys });
  sections.push({ id: 'behaviour-qa', group: 'behaviour', order: 40, titleKey: 'kit.sec.behaviour-qa', build: buildQa });
})(window.AION);
