/**
 * cu.section - one of the three big glass panels of the culture tab (Figma "Frame 74", "Frame 76", "Frame 77": 1436 px wide, radius 14,
 * fill #badfff33, border 2 px #ffffffbf). Uses ui.glass (soft + thick + radius 14); the paddings are in css/ui/cu-section.css.
 *
 * props: {titleKey: i18n key of the visible title (h2, Bold 40 px) | labelKey: i18n key of an invisible name (a panel without a title),
 *         class, qa, children}
 */
(function (A) {
  'use strict';

  A.ui.register('cu.section', {
    build: function (p) {
      var attrs = {};
      var children = [];
      if (p.titleKey) {
        var id = A.cu.uid('cu-section');
        children.push(A.cu.tx('h2', 'cu-section__title', p.titleKey, { id: id }));
        attrs['aria-labelledby'] = id;
      } else if (p.labelKey) {
        attrs['aria-label'] = A.i18n.t(p.labelKey);
        attrs['data-i18n-attr'] = 'aria-label:' + p.labelKey;
      }
      return A.ui.build('ui.glass', {
        tag: 'section',
        radius: 14,
        soft: true,
        thick: true,
        class: ['cu-section', p.class],
        qa: p.qa,
        attrs: attrs,
        children: [children, p.children]
      });
    },
    kit: {
      group: 'Culture',
      title: 'Section panel',
      proposal: false,
      examples: [
        { label: 'With a title (eats, cafes)', props: { titleKey: 'culture.eats.title' } },
        { label: 'Without a title (the sight panel)', props: { labelKey: 'culture.sight.title' } }
      ],
      states: []
    }
  });

})(window.AION);
