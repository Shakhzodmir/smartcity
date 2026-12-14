/**
 * nw.panel - one of the glass panels of the news tab (Figma "Overlay+Border+Shadow+OverlayBlur": radius 14, fill #badfff33, border 2 px #ffffffbf,
 * blur 5, shadow 0 8px 32px #00000033): the breaking-news panel, the four small panels of the right column, the history panel.
 * Built on ui.glass (soft + thick + radius 14); sizes, paddings and the title looks of each panel are in css/ui/nw-panel.css.
 *
 * props: {titleKey: i18n key of the visible title (h2) | labelKey: i18n key of an invisible name (a panel without a title),
 *         aside: [elements] and demo: true put elements at the right end of the title row: the extra elements first (the time of the last update),
 *         then the "Demo" tag (demoQa = its data-qa),
 *         blur: false for the history panel (Figma: no blur class there), tag ('section'), class, qa, attrs, data, children}
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var nw = A.nw;

  A.ui.register('nw.panel', {
    build: function (p) {
      var attrs = {};
      var head = null;
      if (p.attrs) for (var k in p.attrs) if (Object.prototype.hasOwnProperty.call(p.attrs, k)) attrs[k] = p.attrs[k];
      if (p.titleKey) {
        var id = nw.uid('nw-panel');
        var title = nw.tx('h2', 'nw-panel__title', p.titleKey, { id: id });
        attrs['aria-labelledby'] = id;
        var aside = (p.aside || []).slice();
        if (p.demo) aside.push(A.ui.build('nw.demoTag', { qa: p.demoQa }));
        head = aside.length ? h('div', { class: 'nw-panel__head' }, title, h('div', { class: 'nw-panel__aside' }, aside)) : title;
      } else if (p.labelKey) {
        attrs['aria-label'] = A.i18n.t(p.labelKey);
        attrs['data-i18n-attr'] = 'aria-label:' + p.labelKey;
      }
      return A.ui.build('ui.glass', {
        tag: p.tag || 'section',
        radius: 14,
        soft: true,
        thick: true,
        blur: p.blur !== false,
        class: ['nw-panel', p.class],
        qa: p.qa,
        attrs: attrs,
        data: p.data,
        children: [head, p.children]
      });
    },
    kit: {
      group: 'News',
      title: 'Glass panel with a title',
      proposal: false,
      notes: 'The glass panel of the news tab (breaking news, schedule, emergency, FX, stock, history). Sizes and title looks are in css/ui/nw-panel.css. The Demo tag and the update time at the end of the title row are PROPOSALs.',
      examples: [
        { label: 'Title, Bold 40 (schedule, emergency)', props: { titleKey: 'news.schedule.title', class: 'nw-panel--kit nw-panel--small' } },
        { label: 'Title, Regular 48 (FX, stock)', props: { titleKey: 'news.fx.title', class: 'nw-panel--kit nw-panel--market' } },
        { label: 'Title, Bold 48 with the Demo tag (breaking news)', props: { titleKey: 'news.title', class: 'nw-panel--kit nw-panel--breaking', demo: true, demoQa: 'news.kit.demo' } },
        { label: 'Without a title (history), no blur', props: { labelKey: 'news.history.region', blur: false, class: 'nw-panel--kit' } }
      ],
      states: []
    }
  });
})(window.AION);
