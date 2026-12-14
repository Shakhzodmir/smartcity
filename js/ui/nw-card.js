/**
 * nw.card - one headline card of the breaking-news panel (Figma "Frame 1:30166 .. 1:30196": 990 x 392, radius 16, fill #badfff59, border 1 px #ffffffbf).
 *
 *   left   headline (Bold 40, shadow), body text (Regular 26, a 164 px box), byline (Bold 26, shadow)
 *   right  the picture (320 x 261) and the "read more" link (nw.moreLink)
 *
 * PROPOSAL (Figma: the link opens a web page): the link opens the card. The card grows by a block with the longer text (two paragraphs) and a "close"
 * pill; aria-expanded on the link is the one place the state lives, data-open on the card mirrors it for css and tests.
 *
 * props: {article: {id, art, base ('news.a1' -> keys .title .body .long1 .long2 .byline), isNew},
 *         open: bool, onToggle(open, card), qa (default 'news.card.<id>'), class}
 * The returned element has .nwCard = {id, isOpen(), open(), close(), toggle(), focusToggle()}.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var nw = A.nw;

  /** Scroll the content region just enough to show the card that was opened (not at all when it is visible). The scroller is .sh-content: its scrollTop is set directly, never scrollIntoView (it would also move overflow:hidden ancestors, the stage). */
  function reveal(card) {
    var sc = A.shell && A.shell.content;
    if (!sc || typeof card.getBoundingClientRect !== 'function') return;
    var scale = (A.stage && A.stage.scale) || 1;
    var cr = sc.getBoundingClientRect();
    var r = card.getBoundingClientRect();
    var below = (r.bottom - cr.bottom) / scale;
    var above = (cr.top - r.top) / scale;
    var delta = 0;
    if (below > 0) delta = Math.min(below + 20, Math.max(0, (r.top - cr.top) / scale - 20));
    else if (above > 0) delta = -(above + 20);
    if (!delta) return;
    var top = Math.max(0, sc.scrollTop + delta);
    if (typeof sc.scrollTo === 'function') sc.scrollTo({ top: top, behavior: A.motion.reduced() ? 'auto' : 'smooth' });
    else sc.scrollTop = top;
  }

  A.ui.register('nw.card', {
    build: function (p) {
      var art = p.article || {};
      var id = art.id || 'a0';
      var base = art.base || 'news.' + id;
      var titleId = nw.uid('nw-title');
      var moreId = nw.uid('nw-long');
      var qaBase = p.qa || 'news.card.' + id;
      var card;

      function toggleOpen() { set(!isOpen()); }

      var toggle = A.ui.build('nw.moreLink', {
        open: !!p.open,
        controls: moreId,
        labelledBy: titleId,
        qa: 'news.more.' + id,
        onClick: toggleOpen
      });

      var foot = h('div', { class: 'nw-card__foot' },
        A.ui.build('ui.pill', { key: 'news.close', qa: 'news.close.' + id, class: 'nw-card__close', onClick: function () { set(false); if (toggle.focus) toggle.focus({ preventScroll: true }); } }));

      var more = h('div', { class: 'nw-card__more', id: moreId, attrs: { hidden: !p.open } },
        nw.rich('p', 'nw-card__long', base + '.long1'),
        nw.rich('p', 'nw-card__long', base + '.long2'),
        foot);

      var children = [
        h('div', { class: 'nw-card__main' },
          h('div', { class: 'nw-card__text' },
            nw.rich('h3', 'nw-card__title', base + '.title', { id: titleId }),
            h('div', { class: 'nw-card__bodybox' }, nw.rich('p', 'nw-card__body', base + '.body')),
            nw.tx('p', 'nw-card__byline', base + '.byline')),
          h('div', { class: 'nw-card__side' },
            A.ui.build('nw.photo', { art: art.art, class: 'nw-photo--card' }),
            toggle)),
        art.isNew ? nw.tx('span', ['nw-card__new', 'ui-glass', 'ui-glass--round'], 'news.new') : null,
        more
      ];

      card = A.ui.build('ui.glass', {
        tag: 'article',
        radius: 16,
        class: ['nw-card', p.open ? 'is-open' : '', art.isNew ? 'is-new' : '', p.class],
        qa: qaBase,
        attrs: { 'aria-labelledby': titleId },
        data: { article: id, open: p.open ? 'true' : 'false', art: art.art },
        children: children
      });

      var animate = nw.collapsible(more);

      function isOpen() { return toggle.getAttribute('aria-expanded') === 'true'; }

      function set(open) {
        open = !!open;
        if (open === isOpen()) return;
        toggle.nwMore.set(open);
        card.classList.toggle('is-open', open);
        card.setAttribute('data-open', open ? 'true' : 'false');
        animate(open, function () { if (open) reveal(card); });
        if (p.onToggle) p.onToggle(open, card);
      }

      card.nwCard = {
        id: id,
        isOpen: isOpen,
        open: function () { set(true); },
        close: function () { set(false); },
        toggle: toggleOpen,
        focusToggle: function () { if (toggle.focus) toggle.focus({ preventScroll: true }); }
      };
      return card;
    },
    kit: {
      group: 'News',
      title: 'Headline card',
      proposal: false,
      notes: 'One headline card of the breaking-news panel (990 x 392). PROPOSAL: its link opens the card to a longer, clearly invented text and a close pill; one card is open at a time and Escape closes it.',
      examples: [
        { label: 'Closed, one-line headline (Figma look)', props: { article: { id: 'a1', art: 'heritage', base: 'news.a1', isNew: false } } },
        { label: 'Closed, two-line headline', props: { article: { id: 'a3', art: 'summit', base: 'news.a3', isNew: false } } },
        { label: 'Open: the longer text and a close pill (PROPOSAL)', props: { article: { id: 'a2', art: 'market', base: 'news.a2', isNew: false }, open: true } },
        { label: 'With the "New" tag after a refresh (PROPOSAL)', props: { article: { id: 'a5', art: 'transit', base: 'news.a5', isNew: true } } }
      ],
      states: [
        { name: 'open', props: { article: { id: 'a4', art: 'gallery', base: 'news.a4', isNew: false }, open: true } }
      ]
    }
  });
})(window.AION);
