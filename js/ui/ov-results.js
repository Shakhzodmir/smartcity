/**
 * The result list of the search window (all PROPOSAL: Figma shows only the empty window).
 *
 *   ov.result  one result row (a button with role="option"): icon, title (the typed words marked), secondary line, kind chip
 *   ov.group   a titled group of rows (Bus / Metro / Places / News / Weather / Emergency), role="group"
 *   ov.empty   the "nothing found" panel with a hint and a few buttons that try another word
 *
 * ov.result props: {title, text, kind (text of the chip), icon (emoji), query (the words to mark), active: bool, domId, onPick(event), qa}
 * ov.group  props: {group (id), title (text), titleKey (instead of title: re-translated on a language change), count (text shown next to the title, e.g. "6 / 16"), rows (props of ov.result) | children, domId}
 * ov.empty  props: {title, hint, items: [{text, onPick, qa}], qa}
 * The rows are options of a listbox; the focus stays in the text field and the field points at the active row with aria-activedescendant,
 * so the rows are not in the tab order (tabindex -1) but can be clicked and tapped.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  function marked(text, query) {
    var pieces = A.searchIndex ? A.searchIndex.highlight(text, query || '') : [{ text: String(text), hit: false }];
    return pieces.map(function (piece) {
      return piece.hit ? h('mark', { class: 'ov-result__hit', text: piece.text }) : piece.text;
    });
  }

  A.ui.register('ov.result', {
    build: function (p) {
      var el = h('button', {
        class: ['ov-result', p.active ? 'is-active' : ''],
        id: p.domId,
        qa: p.qa,
        attrs: { type: 'button', role: 'option', tabindex: '-1', 'aria-selected': p.active ? 'true' : 'false' },
        on: p.onPick ? { click: p.onPick } : undefined
      },
      h('span', { class: 'ov-result__icon', attrs: { 'aria-hidden': 'true' }, text: p.icon || '' }),
      h('span', { class: 'ov-result__body' },
        h('span', { class: 'ov-result__title' }, marked(p.title, p.query)),
        p.text ? h('span', { class: 'ov-result__text' }, marked(p.text, p.query)) : null),
      p.kind ? h('span', { class: 'ov-result__kind', text: p.kind }) : null);
      return el;
    },
    kit: {
      group: 'Windows',
      title: 'Search result row',
      proposal: true,
      notes: 'PROPOSAL. One hit of the search window: icon, title with the typed words marked, a secondary line and a chip with the kind. The active row (arrow keys) is lighter.',
      examples: [
        { label: 'Bus route', props: { icon: '🚌', title: 'Express Route 42', text: 'Downtown → Airport Terminal 1', kind: 'Bus route', query: 'route 42', qa: 'kit.result.bus' } },
        { label: 'Place', props: { icon: '🏯', title: 'Gyeongbokgung Palace', text: 'Sight', kind: 'Sight', query: 'palace', qa: 'kit.result.place' } }
      ],
      states: [
        { name: 'active (keyboard)', props: { icon: '🚇', title: 'City Hall', text: 'LINE 1 · Station 2', kind: 'Metro station', query: 'hall', active: true, qa: 'kit.result.active' } }
      ]
    }
  });

  A.ui.register('ov.group', {
    build: function (p) {
      var titleId = p.domId || 'ov-group-' + (p.group || 'x');
      // the name has its own element: i18n.apply() replaces the text of an element with data-i18n and would wipe the count next to it
      var name = h('span', { class: 'ov-group__name', id: titleId });
      if (p.titleKey) {
        name.setAttribute('data-i18n', p.titleKey);
        name.textContent = A.i18n.t(p.titleKey);
      } else {
        name.textContent = p.title === undefined ? '' : String(p.title);
      }
      var title = h('div', { class: 'ov-group__title', attrs: { role: 'presentation' } }, name);
      if (p.count !== undefined && p.count !== null) title.appendChild(h('span', { class: 'ov-group__count', text: String(p.count), attrs: { 'aria-hidden': 'true' } }));
      var rows = p.children || (p.rows || []).map(function (row) { return A.ui.build('ov.result', row); });
      return h('div', { class: 'ov-group', attrs: { role: 'group', 'aria-labelledby': titleId }, data: { group: p.group } },
        title,
        h('div', { class: 'ov-group__list' }, rows));
    },
    kit: {
      group: 'Windows',
      title: 'Search result group',
      proposal: true,
      notes: 'PROPOSAL. A titled group of result rows (props.rows are the props of ov.result, or pass children). The window orders the groups by their best hit.',
      examples: [
        {
          label: 'Two rows',
          props: {
            group: 'transit',
            title: 'Bus',
            count: 2,
            domId: 'kit-group-bus',
            rows: [
              { icon: '🚌', title: 'Express Route 42', text: 'Downtown → Airport Terminal 1', kind: 'Bus route', query: 'route', qa: 'kit.group.row1' },
              { icon: '🚏', title: 'Market St', text: 'Express Route 42 · Stop 3', kind: 'Bus stop', query: 'route', qa: 'kit.group.row2' }
            ]
          }
        }
      ],
      states: []
    }
  });

  A.ui.register('ov.empty', {
    build: function (p) {
      var chips = (p.items || []).map(function (item) {
        return h('button', {
          class: 'ov-empty__chip ui-glass',
          qa: item.qa,
          attrs: { type: 'button' },
          on: item.onPick ? { click: item.onPick } : undefined,
          text: item.text
        });
      });
      return h('div', { class: 'ov-empty', qa: p.qa, attrs: { role: 'status' } },
        h('p', { class: 'ov-empty__title', text: p.title === undefined ? '' : p.title }),
        p.hint ? h('p', { class: 'ov-empty__hint', text: p.hint }) : null,
        chips.length ? h('div', { class: 'ov-empty__chips' }, chips) : null);
    },
    kit: {
      group: 'Windows',
      title: 'Search: nothing found',
      proposal: true,
      notes: 'PROPOSAL. Shown when a query has no hit: what was typed, a hint and a few words that always find something.',
      examples: [
        { label: 'No result', props: { title: 'No results for "xyz"', hint: 'Try one of these', items: [{ text: 'Route 42' }, { text: 'Palace' }, { text: 'Humidity' }], qa: 'kit.empty' } }
      ],
      states: []
    }
  });
})(window.AION);
