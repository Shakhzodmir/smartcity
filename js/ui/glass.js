/**
 * ui.glass - a plain glass container (fill, border, optional blur). The look is the .ui-glass utility in css/base.css.
 *
 * props: {tag = 'div', radius: 14 | 16 | 20 | 22, blur: bool, soft: bool (the lighter card fill), thick: bool (2 px border), mid: bool (the 50 % border),
 *         round: bool, class, qa, attrs, data, style, on, text, children}
 */
(function (A) {
  'use strict';

  A.ui.register('ui.glass', {
    build: function (p) {
      return A.dom.h(p.tag || 'div', {
        class: [
          'ui-glass',
          p.blur ? 'ui-glass--blur' : '',
          p.soft ? 'ui-glass--soft' : '',
          p.thick ? 'ui-glass--thick' : '',
          p.mid ? 'ui-glass--mid' : '',
          p.round ? 'ui-glass--round' : '',
          p.radius ? 'ui-glass--r' + p.radius : '',
          p.class
        ],
        qa: p.qa,
        attrs: p.attrs,
        data: p.data,
        style: p.style,
        on: p.on,
        text: p.text
      }, p.children);
    },
    kit: {
      group: 'Core',
      title: 'Glass',
      proposal: false,
      examples: [
        { label: 'Panel (header, tabs, chips)', props: { radius: 20, text: 'Glass 20' } },
        { label: 'Card (bus and metro cards)', props: { radius: 14, soft: true, thick: true, blur: true, text: 'Glass card 14' } },
        { label: 'Notice bar', props: { radius: 22, thick: true, mid: true, blur: true, text: 'Glass notice 22' } }
      ],
      states: []
    }
  });
})(window.AION);
