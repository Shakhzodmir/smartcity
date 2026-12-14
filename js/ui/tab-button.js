/**
 * ui.tabButton - one button of the tab bar (Figma: 326 x 216, radius 20, icon at the top, label 40 px at the bottom;
 * the active tab has a 4 px white border, the others 1 px #ffffffbf).
 *
 * props: {id, labelKey (i18n key, re-translated on language change) | label, icon: Element | emoji string, active: bool,
 *         qa (default "tab.<id>"), onClick, class}
 * Semantics: role="tab", id "tab-<id>", aria-controls "panel-<id>", aria-selected, roving tabindex (0 on the active one, -1 on the others).
 * The shell (js/shell/tabs.js) switches the active state by changing aria-selected and the class is-active.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.ui.register('ui.tabButton', {
    build: function (p) {
      var icon = p.icon;
      if (typeof icon === 'string') icon = h('span', { class: 'ui-tab-btn__emoji', text: icon, attrs: { 'aria-hidden': 'true' } });
      var label = h('span', { class: 'ui-tab-btn__label' });
      if (p.labelKey) {
        label.setAttribute('data-i18n', p.labelKey);
        label.textContent = A.i18n.t(p.labelKey);
      } else {
        label.textContent = p.label === undefined ? '' : String(p.label);
      }
      return h('button', {
        class: ['ui-tab-btn', p.active ? 'is-active' : '', p.class],
        id: 'tab-' + p.id,
        qa: p.qa || 'tab.' + p.id,
        attrs: {
          type: 'button',
          role: 'tab',
          'aria-selected': p.active ? 'true' : 'false',
          'aria-controls': 'panel-' + p.id,
          tabindex: p.active ? '0' : '-1'
        },
        data: { tab: p.id },
        on: p.onClick ? { click: p.onClick } : undefined
      }, h('span', { class: 'ui-tab-btn__icon', attrs: { 'aria-hidden': 'true' } }, icon), label);
    },
    kit: {
      group: 'Core',
      title: 'Tab button',
      proposal: false,
      examples: [
        { label: 'Inactive (emoji icon)', props: { id: 'culture', label: 'Culture', icon: '🎨' } }
      ],
      states: [
        { name: 'active', props: { id: 'culture', label: 'Culture', icon: '🎨', active: true } },
        { name: 'hover', props: { id: 'culture', label: 'Culture', icon: '🎨', class: 'is-hover' } },
        { name: 'focus', props: { id: 'culture', label: 'Culture', icon: '🎨', class: 'is-focus' } }
      ]
    }
  });
})(window.AION);
