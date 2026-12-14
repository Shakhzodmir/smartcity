/**
 * ui.window - the frame of a window (search, emergency, settings): title row with a close button, and a body.
 * Added in the demo (not in Figma): a PROPOSAL so that all windows share one frame. The close button calls AION.overlay.close().
 *
 * props: {id (overlay id, used for data-qa "overlay.<id>.close"), titleKey (i18n key) | title, children (the body), class, wide: bool}
 * Returns the window element. The overlay manager adds role="dialog" and aria-modal; the title is the accessible name (aria-labelledby).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.ui.register('ui.window', {
    build: function (p) {
      var id = p.id || 'window';
      var titleId = 'ov-title-' + id;
      var title = h('h2', { class: 'ui-window__title', id: titleId });
      if (p.titleKey) {
        title.setAttribute('data-i18n', p.titleKey);
        title.textContent = A.i18n.t(p.titleKey);
      } else {
        title.textContent = p.title === undefined ? '' : String(p.title);
      }
      var close = h('button', {
        class: 'ui-window__close',
        qa: 'overlay.' + id + '.close',
        attrs: { type: 'button', 'aria-label': A.i18n.t('overlay.close'), 'data-i18n-attr': 'aria-label:overlay.close' },
        on: { click: function () { A.overlay.close(); } }
      }, h('span', { class: 'ui-window__close-x', text: '×', attrs: { 'aria-hidden': 'true' } }));
      return h('div', {
        class: ['ui-window', p.wide ? 'ui-window--wide' : '', p.class],
        attrs: { 'aria-labelledby': titleId },
        data: { window: id }
      },
      h('div', { class: 'ui-window__head' }, title, close),
      h('div', { class: 'ui-window__body' }, p.children));
    },
    kit: {
      group: 'Core',
      title: 'Window frame',
      proposal: true,
      notes: 'Added in demo: shared frame of the search, emergency and settings windows.',
      examples: [{ label: 'With text', props: { id: 'demo', title: 'Window title', children: 'Body content' } }],
      states: []
    }
  });
})(window.AION);
