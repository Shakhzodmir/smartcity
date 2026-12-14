/**
 * ui.pill - the "more" pill under the cards (Figma: 159 x 46, radius 20, text Bold 32 px). A button.
 *
 * props: {text | key (i18n key, re-translated on language change), onClick, qa, expanded: bool (sets aria-expanded), controls (id for aria-controls), class}
 * The touch target is extended to 80 px high with an invisible area (the Figma pill is only 46 px high).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.ui.register('ui.pill', {
    build: function (p) {
      var attrs = { type: 'button' };
      if (p.expanded !== undefined) attrs['aria-expanded'] = p.expanded ? 'true' : 'false';
      if (p.controls) attrs['aria-controls'] = p.controls;
      var label = h('span', { class: 'ui-pill__text' });
      if (p.key) {
        label.setAttribute('data-i18n', p.key);
        label.textContent = A.i18n.t(p.key);
      } else {
        label.textContent = p.text === undefined ? '' : String(p.text);
      }
      return h('button', {
        class: ['ui-pill', 'ui-glass', p.class],
        qa: p.qa,
        attrs: attrs,
        on: p.onClick ? { click: p.onClick } : undefined
      }, label);
    },
    kit: {
      group: 'Core',
      title: 'Pill ("more")',
      proposal: false,
      examples: [{ label: 'Default', props: { text: 'More' } }],
      states: [
        { name: 'hover', props: { text: 'More', class: 'is-hover' } },
        { name: 'focus', props: { text: 'More', class: 'is-focus' } },
        { name: 'pressed', props: { text: 'More', class: 'is-pressed' } },
        { name: 'expanded', props: { text: 'More', expanded: true } }
      ]
    }
  });
})(window.AION);
