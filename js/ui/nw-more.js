/**
 * nw.moreLink - the "더 보기 -> / read more ->" link under the photo of a news card (Figma: 172 x 41, text Regular 35 px, a 33 px arrow line,
 * drop-shadow 0 4px 2px #00000040). In Figma it is a link that opens the newspaper's web page; here (PROPOSAL) it is a toggle button that opens the
 * longer text inside the card: aria-expanded says which, the text and the arrow follow ("close", the arrow turns up).
 *
 * props: {open: bool, controls (id of the block it opens, for aria-controls), labelledBy (id of the headline: the name becomes "read more <headline>"),
 *         onClick, qa, class}
 * The returned button has .nwMore = {set(open)}: set() writes aria-expanded, the text (data-i18n key) and the arrow.
 * The touch target is extended to 80 px with an invisible area (the Figma link is 41 px high).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.ui.register('nw.moreLink', {
    build: function (p) {
      var open = !!p.open;
      var textId = A.nw.uid('nw-more-text');
      var text = A.nw.tx('span', 'nw-more__text', open ? 'news.close' : 'news.more', { id: textId });
      var arrow = h('img', { class: 'nw-more__arrow', attrs: { src: 'assets/news/nw-arrow.svg', alt: '', width: 34, height: 15, draggable: 'false' } });
      var attrs = { type: 'button', 'aria-expanded': open ? 'true' : 'false' };
      if (p.controls) attrs['aria-controls'] = p.controls;
      attrs['aria-labelledby'] = p.labelledBy ? textId + ' ' + p.labelledBy : textId;
      var btn = h('button', {
        class: ['nw-more', open ? 'is-open' : '', p.class],
        qa: p.qa,
        attrs: attrs,
        on: p.onClick ? { click: p.onClick } : undefined
      }, text, arrow);
      btn.nwMore = {
        set: function (value) {
          value = !!value;
          btn.setAttribute('aria-expanded', value ? 'true' : 'false');
          btn.classList.toggle('is-open', value);
          var key = value ? 'news.close' : 'news.more';
          text.setAttribute('data-i18n', key);
          text.textContent = A.i18n.t(key);
        }
      };
      return btn;
    },
    kit: {
      group: 'News',
      title: 'Read more link (toggle)',
      proposal: true,
      notes: 'The read more link of a news card (172 x 41, 80 px touch target). In Figma it opens a web page; here it toggles the longer text of the card: aria-expanded, the text becomes close and the arrow turns up.',
      // the qa ids are unique on the kit page (a page that shows every example at once must not have two controls with one id)
      examples: [
        { label: 'Closed (Figma look)', props: { qa: 'news.kit.more.closed' } },
        { label: 'Open: "close", the arrow turns up', props: { open: true, qa: 'news.kit.more.open' } }
      ],
      states: [
        { name: 'hover', props: { class: 'is-hover', qa: 'news.kit.more.hover' } },
        { name: 'focus', props: { class: 'is-focus', qa: 'news.kit.more.focus' } },
        { name: 'pressed', props: { class: 'is-pressed', qa: 'news.kit.more.pressed' } }
      ]
    }
  });
})(window.AION);
