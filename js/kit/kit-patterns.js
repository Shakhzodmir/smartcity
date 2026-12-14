/**
 * UI Kit 10/12: the pattern sections.
 *   patterns-recipes   how components go together on a screen. Every piece is a registry component built by AION.ui.build with the props of ITS OWN
 *                      kit example (or kit state); nothing is drawn by hand here. A window is the real ov.window with the other pieces inside it.
 *                      A component that is not registered (any more) is left out and named under the picture.
 *   patterns-missing   the parts of the screen that are NOT in the registry, with the area that owns them and the file (AION.kit.docs)
 * A recipe part is {name, ex: index | [index, ...], state: name, props: overrides, children: [part]}; with neither ex nor state the first example is used.
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var sections = (K.sections = K.sections || []);
  var P = (K.patterns = {});

  function h() { return A.dom.h.apply(null, arguments); }
  function t(key, vars) { return A.i18n.t(key, vars); }

  /** id, the layout of the pieces, the backdrop, the files that assemble the screen in the demo, and the parts. */
  P.RECIPES = [
    { id: 'rail', layout: 'row', backdrop: 'clear', files: ['js/shell/rail.js'], parts: [{ name: 'ui.railButton', ex: [0, 1, 2, 3] }] },
    { id: 'tabs', layout: 'row', backdrop: 'clear', files: ['js/shell/tabs.js'], parts: [{ name: 'ui.tabButton', state: 'active' }, { name: 'ui.tabButton', ex: 0 }] },
    { id: 'transit', layout: 'stack', backdrop: 'clear', files: ['js/tabs/transit.js'],
      parts: [{ name: 'tr.noticeBar', ex: 0 }, { name: 'tr.routeCard', ex: [0, 1, 2] }, { name: 'tr.metroCard', ex: [0, 1] }, { name: 'tr.morePill', ex: 0 }] },
    { id: 'weather', layout: 'stack', backdrop: 'clear', files: ['js/tabs/weather.js'],
      parts: [{ name: 'wx.sourceTag', ex: 0 }, { name: 'wx.panel', ex: 0 }, { name: 'wx.panel', ex: 1 }, { name: 'wx.metricTile', ex: [0, 1, 2] }, { name: 'wx.bottomTile', ex: [0, 2] }] },
    { id: 'news', layout: 'stack', backdrop: 'clear', files: ['js/tabs/news.js'],
      parts: [{ name: 'nw.panel', ex: 0, children: [{ name: 'nw.card', ex: [0, 1] }] }, { name: 'nw.panel', ex: 1, children: [{ name: 'nw.quote', ex: [0, 1] }] }] },
    { id: 'culture', layout: 'stack', backdrop: 'clear', files: ['js/tabs/culture.js'],
      parts: [{ name: 'cu.section', ex: 0, children: [{ name: 'cu.placeCard', ex: [0, 1] }] }, { name: 'cu.section', ex: 1, children: [{ name: 'cu.sightCard', ex: 0 }] },
        { name: 'cu.quoteCard', ex: 0 }, { name: 'cu.tipsCard', ex: 0 }] },
    { id: 'search', layout: 'stack', backdrop: 'dark', files: ['js/overlays/search.js'],
      parts: [{ name: 'ov.window', ex: 0, props: { id: 'search', titleKey: 'overlay.search.title' }, children: [{ name: 'ov.field', ex: 1 }, { name: 'ov.group', ex: 0 }, { name: 'ov.empty', ex: 0 }] }] },
    { id: 'settings', layout: 'stack', backdrop: 'dark', files: ['js/overlays/settings.js'],
      parts: [{ name: 'ov.window', ex: 0, props: { id: 'settings', titleKey: 'overlay.settings.title' },
        children: [{ name: 'ov.segmented', ex: 0 }, { name: 'ov.select', ex: 0 }, { name: 'ov.check', ex: [0, 1] }, { name: 'ui.pill', ex: 0 }] }] },
    { id: 'emergency', layout: 'stack', backdrop: 'dark', files: ['js/overlays/emergency.js'],
      parts: [{ name: 'ov.window', ex: 0, props: { id: 'emergency', titleKey: 'emergency.title' }, children: [{ name: 'ov.callRow', ex: [0, 1] }] }] },
    { id: 'voice', layout: 'stack', backdrop: 'dark', files: ['js/features/voice-view.js', 'js/ui/vo-base.js'],
      parts: [{ name: 'vo.commandPanel', ex: 0 }, { name: 'vo.journeyPanel', ex: 0 }, { name: 'vo.cardRow', ex: 0 }] },
    { id: 'gesture', layout: 'row', backdrop: 'dark', files: ['js/features/gesture.js'],
      parts: [{ name: 'ge.indicator', ex: 0 }, { name: 'ge.cursor', ex: 0 }, { name: 'ge.help', ex: 0 }] }
  ];

  function copy(o) {
    var out = {};
    if (o) Object.keys(o).forEach(function (k) { out[k] = o[k]; });
    return out;
  }

  /** The props of a part for one example index (or state), from the kit metadata of the component. null when the component is not registered. */
  function propsFor(part, index) {
    var reg = A.ui.get ? A.ui.get(part.name) : null;
    if (!reg) return null;
    var kit = reg.kit || {};
    var base = {};
    if (part.state) {
      var st = (kit.states || []).filter(function (s) { return s.name === part.state; })[0];
      if (st) base = copy(st.props);
    } else if (kit.examples && kit.examples.length) {
      var ex = kit.examples[index] || kit.examples[0];
      base = copy(ex.props);
    }
    return base;
  }

  /**
   * Build the nodes of a list of parts: [Element, ...] (an `ex` list gives several elements). `missing` collects names of components that are not
   * registered, `used` the names that were built.
   */
  P.build = function (parts, missing, used) {
    var out = [];
    (parts || []).forEach(function (part) {
      var indexes = part.state ? [0] : Array.isArray(part.ex) ? part.ex : [part.ex || 0];
      indexes.forEach(function (index) {
        var props = propsFor(part, index);
        if (!props) {
          if (missing.indexOf(part.name) < 0) missing.push(part.name);
          return;
        }
        var p = copy(props);
        if (part.props) Object.keys(part.props).forEach(function (k) { p[k] = part.props[k]; });
        if (part.children) p.children = P.build(part.children, missing, used);
        if (used.indexOf(part.name) < 0) used.push(part.name);
        out.push({ node: A.ui.build(part.name, p) });
      });
    });
    return out;
  };

  function flatNames(parts, into) {
    (parts || []).forEach(function (p) {
      if (into.indexOf(p.name) < 0) into.push(p.name);
      flatNames(p.children, into);
    });
    return into;
  }
  P.componentNames = function (recipe) { return flatNames(recipe.parts, []); };

  // ---------------------------------------------------------------------------------------------------------------------------

  var state = { backdrop: 'auto', scale: 'fit' };

  function buildRecipes() {
    var U = K.ui;
    var F = K.frame;
    var boxes = [];

    var select = h('select', {
      class: 'kit-select',
      qa: U.qa('pat', 'backdrop'),
      attrs: { id: 'kit-pat-bd', 'aria-label': t('kit.pat.backdrop') },
      on: {
        change: function () {
          state.backdrop = select.value;
          boxes.forEach(function (b) { F.setBackdrop(b, state.backdrop === 'auto' ? b.getAttribute('data-auto') : state.backdrop); });
        }
      }
    }, [h('option', { attrs: { value: 'auto' }, text: t('kit.pat.backdrop.auto') })].concat(F.BACKDROPS.map(function (b) { return h('option', { attrs: { value: b }, text: t('kit.backdrop.' + b) }); })));
    select.value = state.backdrop;

    var scaleButtons = F.SCALES.map(function (s) {
      return h('button', {
        class: 'kit-btn kit-seg__btn',
        qa: U.qa('pat', 'scale', s),
        attrs: { type: 'button', 'aria-pressed': state.scale === String(s) ? 'true' : 'false', 'data-scale': String(s) },
        text: s === 'fit' ? t('kit.scale.fit') : s + '%',
        on: {
          click: function () {
            state.scale = String(s);
            scaleButtons.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-scale') === state.scale ? 'true' : 'false'); });
            boxes.forEach(function (b) { F.setScale(b, state.scale); });
          }
        }
      });
    });

    var items = P.RECIPES.map(function (recipe) {
      var missing = [];
      var used = [];
      var nodes = P.build(recipe.parts, missing, used);
      var backdrop = state.backdrop === 'auto' ? recipe.backdrop : state.backdrop;
      var box = F.stagebox({ backdrop: backdrop, scale: state.scale });
      box.setAttribute('data-auto', recipe.backdrop);
      var fig = F.composition(nodes, { label: used.join(' + '), code: true, layout: recipe.layout });
      F.add(box, fig.figure);
      boxes.push(box);
      var names = P.componentNames(recipe);
      var links = names.map(function (name) {
        var known = !!(A.ui.has && A.ui.has(name));
        return h('li', null, known
          ? h('a', { class: 'kit-link', qa: U.qa('pat', recipe.id, 'use', name), attrs: { href: '#' + name }, text: name })
          : h('span', { class: 'kit-link kit-link--missing', text: name }));
      });
      return h('li', { class: 'kit-pat', id: 'pattern-' + recipe.id, attrs: { tabindex: '-1' }, data: { pattern: recipe.id, parts: String(nodes.length), missing: String(missing.length), failed: fig.failed ? '1' : '0' } },
        h('h3', { class: 'kit-pat__title', text: t('kit.pat.' + recipe.id) }),
        U.p(t('kit.pat.' + recipe.id + '.desc'), 'kit-pat__desc'),
        box,
        fig.failed ? h('p', { class: 'kit-spec__error', attrs: { role: 'note' }, text: t('kit.spec.failed') }) : null,
        h('div', { class: 'kit-pat__uses' }, h('span', { class: 'kit-muted', text: t('kit.pat.uses') }), h('ul', { class: 'kit-chips' }, links)),
        h('p', { class: 'kit-pat__files kit-muted' }, t('kit.pat.files') + ' ', recipe.files.map(function (f, i) { return [i ? ' ' : '', U.code(f)]; })),
        missing.length ? U.p(t('kit.pat.missing', { names: missing.join(', ') }), 'kit-note') : null);
    });

    return U.section({ id: 'patterns-recipes', title: t('kit.sec.patterns-recipes'), intro: t('kit.pat.intro') },
      h('div', { class: 'kit-comp__bar kit-pat__bar' },
        h('label', { class: 'kit-field', attrs: { for: 'kit-pat-bd' } }, h('span', { class: 'kit-field__label', text: t('kit.comp.backdrop') }), select),
        h('div', { class: 'kit-field' },
          h('span', { class: 'kit-field__label', text: t('kit.comp.scale') }),
          h('div', { class: 'kit-seg', attrs: { role: 'group', 'aria-label': t('kit.comp.scale') } }, scaleButtons))),
      h('ol', { class: 'kit-pats' }, items));
  }

  function buildMissing() {
    var U = K.ui;
    var D = K.docs;
    var rows = D.NOT_IN_REGISTRY.map(function (x) {
      return { cells: [U.badge('group', x.area), U.code(x.file), U.p(D.text('nir', x.id), 'kit-table__text')], data: { part: x.id, area: x.area } };
    });
    return U.section({ id: 'patterns-missing', title: t('kit.sec.patterns-missing'), intro: t('kit.pat.missing.intro') },
      U.table({ qa: U.qa('pat', 'missing'), head: [t('kit.pat.col.area'), t('kit.pat.col.file'), t('kit.pat.col.what')], rows: rows, wide: true }));
  }

  sections.push({ id: 'patterns-recipes', group: 'patterns', order: 10, titleKey: 'kit.sec.patterns-recipes', build: buildRecipes });
  sections.push({ id: 'patterns-missing', group: 'patterns', order: 20, titleKey: 'kit.sec.patterns-missing', build: buildMissing });
})(window.AION);
