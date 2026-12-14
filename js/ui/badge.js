/**
 * ui.badge - the route number badge of the bus cards (Figma "Paragraph+Background": bus icon 44 x 48 and the number, Bold 50 px,
 * on the route gradient, radius 16, border 1 px #ffffffbf).
 *
 * props: {text, tone: 'red' | 'green' | 'blue' | 'orange', icon: false to hide the bus icon, class, qa}
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var TONES = ['red', 'green', 'blue', 'orange'];

  A.ui.register('ui.badge', {
    build: function (p) {
      var tone = TONES.indexOf(p.tone) >= 0 ? p.tone : 'blue';
      return h('div', { class: ['ui-badge', 'ui-badge--' + tone, p.class], qa: p.qa },
        p.icon === false ? null : h('img', { class: 'ui-badge__icon', attrs: { src: 'assets/icons/sh-bus.png', alt: '', width: 44, height: 48, draggable: 'false' } }),
        h('span', { class: 'ui-badge__text', text: p.text === undefined ? '' : p.text }));
    },
    kit: {
      group: 'Core',
      title: 'Route badge',
      proposal: false,
      examples: [
        { label: 'Red (express 42)', props: { text: '42', tone: 'red' } },
        { label: 'Green (local 85)', props: { text: '85', tone: 'green' } },
        { label: 'Blue (regular 101)', props: { text: '101', tone: 'blue' } },
        { label: 'Orange, no icon (PROPOSAL tone)', props: { text: '3', tone: 'orange', icon: false } }
      ],
      states: []
    }
  });
})(window.AION);
