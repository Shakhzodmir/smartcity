/**
 * UI Kit 5/12: the component sections, built from the registry (AION.ui.list()). Nothing here names a component: a component that
 * registers later (or whose kit metadata changes) simply shows up after AION.kit.refresh().
 *
 * One section per component (id = the registry name, so #ui.pill is a deep link):
 *   title, registry name (with a copy button), group, "Added in demo" badge (kit.proposal), the notes of the component,
 *   a backdrop select and a scale control (fit / 100 % / 50 %), one specimen per kit example and per declared state,
 *   a props table (read from the examples and the author notes), a usage snippet, the data-qa names of the specimens.
 *
 *   AION.kit.components.describeAll()         descriptions of the registry entries (AION.kit.logic.describe)
 *   AION.kit.components.renderAll(descs)      -> DocumentFragment: group headings and sections
 *   AION.kit.components.stats(descs)          -> {components, examples, states, proposals, failed}
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var C = (K.components = {});

  function h() { return A.dom.h.apply(null, arguments); }
  function t(key, vars) { return A.i18n.t(key, vars); }

  var failedNames = [];

  C.describeAll = function () {
    return A.ui.list().map(function (entry) { return K.logic.describe(entry); });
  };

  function sectionState(name) {
    var S = K.ui.state;
    return S.sections[name] || (S.sections[name] = { backdrop: 'page', scale: 'fit', open: {} });
  }

  function sourceNote(name) {
    var m = K.manifest;
    if (!m || !m.sources) return null;
    for (var i = 0; i < m.sources.length; i++) {
      if (m.sources[i].name === name) return { file: m.sources[i].file, text: (m.notes && m.notes[m.sources[i].file]) || '' };
    }
    return null;
  }

  function uniqueQa(root, extraNode) {
    var seen = {};
    var out = [];
    var nodes = A.dom.qsa('[data-qa]', root);
    if (extraNode && extraNode.getAttribute && extraNode.getAttribute('data-qa')) nodes.unshift(extraNode);
    nodes.forEach(function (n) {
      var v = n.getAttribute('data-qa');
      if (v && !seen[v]) { seen[v] = true; out.push(v); }
    });
    return out.sort();
  }

  function propsTable(d) {
    var U = K.ui;
    var rows = [];
    var declared = d.propsDoc;
    if (declared && declared.length) {
      declared.forEach(function (p) {
        if (!p || typeof p !== 'object') return;
        rows.push([U.code(String(p.name)), String(p.type || ''), String(p.values || p.default || ''), String(p.description || p.desc || '')]);
      });
      return U.table({ qa: U.qa(d.name, 'props-table'), head: [t('kit.props.name'), t('kit.props.type'), t('kit.props.values'), t('kit.props.about')], rows: rows });
    }
    var inferred = K.logic.inferProps({ examples: d.examples, states: d.states });
    var total = d.examples.length + d.states.length;
    inferred.forEach(function (p) {
      rows.push([
        U.code(p.name),
        p.types.join(' | '),
        p.values.map(function (v) { return U.code(v); }).reduce(function (acc, el, i) { if (i) acc.push(' '); acc.push(el); return acc; }, []),
        p.common ? t('kit.props.common') : p.used + ' / ' + total
      ]);
    });
    if (!rows.length) return h('p', { class: 'kit-muted', text: t('kit.props.none') });
    return U.table({ qa: U.qa(d.name, 'props-table'), head: [t('kit.props.name'), t('kit.props.type'), t('kit.props.values'), t('kit.props.used')], rows: rows });
  }

  function detailsBlock(d, key, titleText, body) {
    var st = sectionState(d.name);
    var el = h('details', { class: 'kit-details', data: { key: key } },
      h('summary', { class: 'kit-details__sum', qa: K.ui.qa(d.name, key), text: titleText }),
      h('div', { class: 'kit-details__body' }, body));
    if (st.open[key]) el.open = true;
    el.addEventListener('toggle', function () { st.open[key] = el.open; });
    return el;
  }

  function buildSection(d) {
    var U = K.ui;
    var F = K.frame;
    var L = K.logic;
    var st = sectionState(d.name);
    var failed = 0;
    var qaNames = [];

    function specimenFor(item, kind, index) {
      var props = item.props;
      var forced = '';
      if (kind === 'state') {
        var sp = L.stateProps(item.name, item.props);
        props = sp.props;
        forced = sp.added;
      }
      var label = kind === 'state' ? item.name : item.label;
      var copy = U.copyButton({
        qa: U.qa(d.name, kind === 'state' ? 'copy-state' : 'copy', index),
        label: t('kit.copy.usage', { label: label }),
        text: function () { return L.usageSnippet(d.name, props); },
        short: true
      });
      var spec = F.specimen(d.name, props, { label: label, kind: kind, actions: copy });
      if (spec.failed) {
        failed++;
        spec.figure.appendChild(h('p', { class: 'kit-spec__error', attrs: { role: 'note' }, text: t('kit.spec.failed') }));
      }
      if (forced) spec.figure.setAttribute('data-forced', forced);
      uniqueQa(spec.ctx, spec.node).forEach(function (q) { if (qaNames.indexOf(q) < 0) qaNames.push(q); });
      return spec;
    }

    function makeBox(kind, items) {
      var box = F.stagebox({ backdrop: st.backdrop, scale: st.scale });
      box.setAttribute('data-kind', kind);
      items.forEach(function (it, i) { F.add(box, specimenFor(it, kind === 'states' ? 'state' : 'example', i).figure); });
      return box;
    }

    var exBox = d.examples.length ? makeBox('examples', d.examples) : null;
    var stBox = d.states.length ? makeBox('states', d.states) : null;
    var boxes = [exBox, stBox].filter(Boolean);

    // ---- controls ----
    var select = h('select', {
      class: 'kit-select',
      qa: U.qa(d.name, 'backdrop'),
      attrs: { id: 'kit-bd-' + L.slug(d.name), 'aria-label': t('kit.comp.backdrop') + ': ' + d.name },
      on: {
        change: function () {
          st.backdrop = select.value;
          boxes.forEach(function (b) { F.setBackdrop(b, st.backdrop); });
          section.setAttribute('data-backdrop', st.backdrop);
        }
      }
    }, F.BACKDROPS.map(function (b) { return h('option', { attrs: { value: b }, text: t('kit.backdrop.' + b) }); }));
    select.value = st.backdrop;

    var scaleButtons = F.SCALES.map(function (s) {
      return h('button', {
        class: 'kit-btn kit-seg__btn',
        qa: U.qa(d.name, 'scale', s),
        attrs: { type: 'button', 'aria-pressed': st.scale === String(s) || st.scale === s ? 'true' : 'false', 'data-scale': String(s) },
        text: s === 'fit' ? t('kit.scale.fit') : s + '%',
        on: {
          click: function () {
            st.scale = String(s);
            scaleButtons.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-scale') === st.scale ? 'true' : 'false'); });
            boxes.forEach(function (b) { F.setScale(b, st.scale); });
            section.setAttribute('data-scale', st.scale);
          }
        }
      });
    });

    var head = h('header', { class: 'kit-comp__head' },
      h('div', { class: 'kit-comp__titles' },
        h('h3', { class: 'kit-comp__title', id: d.name + '--title', text: d.title }),
        h('p', { class: 'kit-comp__meta' },
          K.ui.code(d.name, 'kit-comp__name'),
          K.ui.copyButton({ qa: U.qa(d.name, 'copy-name'), label: t('kit.copy.name', { name: d.name }), text: d.name, short: true }),
          K.ui.badge('group', d.group),
          d.proposal ? K.ui.proposalBadge() : null,
          !d.hasKit ? K.ui.badge('warn', t('kit.comp.nokit')) : null)),
      h('p', { class: 'kit-comp__count', text: t('kit.comp.count', { examples: d.examples.length, states: d.states.length }) }));

    var bar = h('div', { class: 'kit-comp__bar' },
      h('label', { class: 'kit-field', attrs: { for: 'kit-bd-' + L.slug(d.name) } }, h('span', { class: 'kit-field__label', text: t('kit.comp.backdrop') }), select),
      h('div', { class: 'kit-field' },
        h('span', { class: 'kit-field__label', text: t('kit.comp.scale') }),
        h('div', { class: 'kit-seg', attrs: { role: 'group', 'aria-label': t('kit.comp.scale') + ': ' + d.name } }, scaleButtons)));

    var stageWrap = h('div', { class: 'kit-comp__stage' });
    if (exBox) stageWrap.appendChild(h('h4', { class: 'kit-comp__sub', text: t('kit.comp.examples') }));
    if (exBox) stageWrap.appendChild(exBox);
    if (stBox) stageWrap.appendChild(h('h4', { class: 'kit-comp__sub', text: t('kit.comp.states') }));
    if (stBox) stageWrap.appendChild(stBox);
    if (!exBox && !stBox) stageWrap.appendChild(h('p', { class: 'kit-muted', text: t('kit.comp.noExamples') }));
    if (stBox) stageWrap.appendChild(h('p', { class: 'kit-comp__forced', text: t('kit.comp.forced') }));

    var first = d.examples[0] || d.states[0] || { props: {} };
    var usageText = L.usageSnippet(d.name, first.props);
    var src = sourceNote(d.name);
    var propsBody = [
      h('p', { class: 'kit-muted', text: d.propsDoc ? t('kit.comp.props.declared') : t('kit.comp.props.note') }),
      propsTable(d)
    ];
    if (src) {
      propsBody.push(h('p', { class: 'kit-comp__file' }, t('kit.comp.file') + ' ', K.ui.code(src.file),
        ' ', K.ui.copyButton({ qa: U.qa(d.name, 'copy-file'), label: t('kit.copy.file', { file: src.file }), text: src.file, short: true })));
      if (src.text) propsBody.push(h('pre', { class: 'kit-notes', text: src.text }));
    } else if (d.hasKit) {
      propsBody.push(h('p', { class: 'kit-muted', text: t('kit.comp.nosource') }));
    }

    var section = h('section', {
      class: ['kit-comp', 'kit-panel'],
      id: d.name,
      qa: U.qa('comp', d.name),
      attrs: { 'aria-labelledby': d.name + '--title', tabindex: '-1' },
      data: {
        component: d.name,
        group: d.group,
        proposal: d.proposal ? '1' : '0',
        state: failed ? 'error' : 'ok',
        backdrop: st.backdrop,
        scale: st.scale,
        examples: d.examples.length,
        states: d.states.length,
        failed: failed
      }
    }, head, d.notes ? h('p', { class: 'kit-comp__notes', text: d.notes }) : null, bar, stageWrap,
    detailsBlock(d, 'props', t('kit.comp.props'), propsBody),
    detailsBlock(d, 'usage', t('kit.comp.usage'), [
      h('p', { class: 'kit-muted', text: t('kit.comp.usage.note') }),
      U.codeBlock(usageText, { qa: U.qa(d.name, 'usage-code'), copyQa: U.qa(d.name, 'copy-usage'), label: t('kit.copy.usage', { label: d.name }) })
    ]),
    detailsBlock(d, 'qa', t('kit.comp.qa') + ' (' + qaNames.length + ')', qaNames.length
      ? h('ul', { class: 'kit-chips' }, qaNames.map(function (n) { return h('li', null, K.ui.code(n)); }))
      : h('p', { class: 'kit-muted', text: t('kit.comp.qa.none') })));

    if (failed) failedNames.push(d.name);
    section.__boxes = boxes;
    return section;
  }

  C.renderAll = function (descs) {
    var L = K.logic;
    var frag = document.createDocumentFragment();
    failedNames = [];
    L.groupComponents(descs).forEach(function (g) {
      var gid = 'group-' + L.slug(g.group);
      var wrap = h('div', { class: 'kit-group', id: gid, qa: K.ui.qa('group', L.slug(g.group)), data: { group: g.group } },
        h('h2', { class: 'kit-group__title', text: g.group }),
        h('p', { class: 'kit-group__count', text: t('kit.group.count', { n: g.items.length }) }));
      frag.appendChild(wrap);
      g.items.forEach(function (d) {
        var sec;
        try {
          sec = buildSection(d);
        } catch (err) {
          A.report('kit', 'section:' + d.name, err);
          sec = h('section', { class: ['kit-comp', 'kit-panel'], id: d.name, qa: K.ui.qa('comp', d.name), data: { component: d.name, group: d.group, proposal: d.proposal ? '1' : '0', state: 'error' } },
            h('h3', { class: 'kit-comp__title', id: d.name + '--title', text: d.title }), h('p', { class: 'kit-spec__error', text: t('kit.spec.failed') }));
          failedNames.push(d.name);
        }
        frag.appendChild(sec);
      });
    });
    return frag;
  };

  C.stats = function (descs) {
    var s = { components: descs.length, examples: 0, states: 0, proposals: 0, failed: failedNames.length, failedNames: failedNames.slice() };
    descs.forEach(function (d) {
      s.examples += d.examples.length;
      s.states += d.states.length;
      if (d.proposal) s.proposals++;
    });
    return s;
  };

  /** After the sections are in the page: measure, scale, and keep watching. */
  C.layout = function (root) {
    A.dom.qsa('.kit-stagebox', root).forEach(function (box) { K.frame.layout(box); K.frame.watch(box); });
  };
})(window.AION);
