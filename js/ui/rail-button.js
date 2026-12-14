/**
 * ui.railButton - a round-square button of the left rail (Figma: 80.7 px, radius 21, blur 7, emoji 41.8 px).
 *
 * props: {emoji, labelKey (i18n key of the accessible name, re-translated on language change) | label, qa, onClick, pressed: bool, class}
 * The emoji is a character, drawn by the visitor's system emoji font (the Figma design does the same).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.ui.register('ui.railButton', {
    build: function (p) {
      var attrs = { type: 'button' };
      if (p.labelKey) {
        attrs['aria-label'] = A.i18n.t(p.labelKey);
        attrs['data-i18n-attr'] = 'aria-label:' + p.labelKey;
      } else if (p.label) {
        attrs['aria-label'] = p.label;
      }
      if (p.pressed !== undefined) attrs['aria-pressed'] = p.pressed ? 'true' : 'false';
      return h('button', { class: ['ui-rail-btn', p.class], qa: p.qa, attrs: attrs, on: p.onClick ? { click: p.onClick } : undefined },
        h('span', { class: 'ui-rail-btn__emoji', text: p.emoji || '', attrs: { 'aria-hidden': 'true' } }));
    },
    kit: {
      group: 'Core',
      title: 'Rail button',
      proposal: false,
      examples: [
        { label: 'Search', props: { emoji: '🔍', label: 'Search' } },
        { label: 'Emergency', props: { emoji: '🚨', label: 'Emergency' } },
        { label: 'Settings', props: { emoji: '⚙️', label: 'Settings' } },
        { label: 'Refresh', props: { emoji: '🔄', label: 'Refresh' } }
      ],
      states: [
        { name: 'hover', props: { emoji: '🔍', label: 'Search', class: 'is-hover' } },
        { name: 'focus', props: { emoji: '🔍', label: 'Search', class: 'is-focus' } },
        { name: 'pressed', props: { emoji: '🔍', label: 'Search', class: 'is-pressed' } }
      ]
    }
  });
})(window.AION);
