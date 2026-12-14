/**
 * cu.tipsCard - "tips for visitors" (Figma "Frame 86": 643 x 409, radius 16, title Bold 38 px, six bullets 28 px in a 570 x 310 list).
 * The upper part is one button that opens three more tips (PROPOSAL: Figma has no interaction here).
 *
 * props: {tips: AION.data.culture.get().tips | none (read from the provider), expanded: bool, class, qa}
 * data-qa: culture.tips (card), culture.tips.more (main button)
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var cu = A.cu;

  A.ui.register('cu.tipsCard', {
    build: function (p) {
      var tips = p.tips || (A.data.culture && A.data.culture.get().tips);
      if (!tips) throw new Error('cu.tipsCard needs tips or a registered culture provider');
      var base = cu.uid('cu-tips');
      var ids = { title: base + '-title', list: base + '-list', lbl: base + '-lbl', details: base + '-details' };

      var main = h('button', {
        class: 'cu-card__main cu-tips__main',
        qa: 'culture.tips.more',
        attrs: {
          type: 'button',
          'aria-expanded': 'false',
          'aria-controls': ids.details,
          'aria-labelledby': ids.lbl + ' ' + ids.title,
          'aria-describedby': ids.list
        }
      },
      cu.tx('span', 'cu-tips__title', 'culture.tips.title', { id: ids.title }),
      h('span', { class: 'cu-tips__list', id: ids.list }, tips.itemKeys.map(function (k) { return cu.tx('span', 'cu-bullet', k); })),
      h('span', { class: 'cu-card__chev', attrs: { 'aria-hidden': 'true' } }),
      cu.srLabel(ids.lbl, 'culture.more'));

      var details = h('div', { class: 'cu-card__details cu-tips__details', id: ids.details, attrs: { hidden: true } },
        h('div', { class: 'cu-details cu-tips__more' }, tips.moreKeys.map(function (k) { return cu.tx('span', 'cu-bullet', k); })));

      var card = A.ui.build('ui.glass', {
        tag: 'article',
        radius: 16,
        class: ['cu-card', 'cu-tips', p.class],
        qa: p.qa || 'culture.tips',
        attrs: { 'aria-labelledby': ids.title },
        children: [main, details]
      });
      card.cuCard = cu.bindToggle(card, main, details);
      if (p.expanded) {
        main.setAttribute('aria-expanded', 'true');
        card.classList.add('is-open');
        details.hidden = false;
      }
      return card;
    },
    kit: {
      group: 'Culture',
      title: 'Visitor tips card',
      proposal: false,
      examples: [{ label: 'Six bullets (the three more tips are an addition)', props: {} }],
      states: [
        { name: 'expanded', props: { expanded: true } },
        { name: 'hover', props: { class: 'is-hover' } },
        { name: 'pressed', props: { class: 'is-pressed' } },
        { name: 'focus', props: { class: 'is-focus' } }
      ]
    }
  });
})(window.AION);
