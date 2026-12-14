/**
 * Tab "culture" (문화 / Culture): the content under the tab bar of the Figma screen "culture" (frame 1:30264).
 *
 *   section 1  the sight card (Gyeongbokgung Palace), below it the visitor tips and the quote side by side
 *   section 2  "best eats nearby": two restaurant cards          section 3  "best cafes nearby": two cafe cards
 *
 * The cards are components (js/ui/cu-*.js); the content comes from AION.data.culture (simulated, labelled with the "Demo" tag).
 * What is a PROPOSAL (not in Figma): every card opens its details, the quote card cycles (tap, and every 20 s while this tab is shown),
 * the "show route" buttons open the search window, the Demo tag. The 20 s timer is armed in show() and dropped in hide().
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.tabs.register({
    id: 'culture',
    order: 4,
    labelKey: 'tab.culture',

    mount: function (root, ctx) {
      var snap = ctx.data.culture.get();
      var sightCard = ctx.ui.build('cu.sightCard', { sight: snap.sights[0] });
      var tipsCard = ctx.ui.build('cu.tipsCard', { tips: snap.tips });
      var quoteCard = ctx.ui.build('cu.quoteCard', { quotes: snap.quotes });
      var eats = snap.restaurants.map(function (pl) { return ctx.ui.build('cu.placeCard', { place: pl }); });
      var cafes = snap.cafes.map(function (pl) { return ctx.ui.build('cu.placeCard', { place: pl }); });
      var cards = [sightCard, tipsCard].concat(eats, cafes);

      var stack = h('div', { class: 'cu-stack', qa: 'culture.root', data: { source: snap.source } },
        ctx.ui.build('cu.section', {
          class: 'cu-section--sight',
          qa: 'culture.section.sight',
          labelKey: 'culture.sight.title',
          children: [sightCard, h('div', { class: 'cu-row' }, tipsCard, quoteCard)]
        }),
        ctx.ui.build('cu.section', { class: 'cu-section--eats', qa: 'culture.section.eats', titleKey: 'culture.eats.title', children: eats }),
        ctx.ui.build('cu.section', { class: 'cu-section--cafes', qa: 'culture.section.cafes', titleKey: 'culture.cafes.title', children: cafes }),
        ctx.ui.build('cu.demoTag', { qa: 'culture.demo', class: 'cu-stack__demo' }));
      root.appendChild(stack);

      function collapseAll() {
        cards.forEach(function (c) { if (c.cuCard) c.cuCard.close(); });
      }
      // the session reset (idle mode, presenter "reset") puts the tab back to the start look
      var offReset = A.bus.on('reset', function () {
        collapseAll();
        if (quoteCard.cuQuote) {
          quoteCard.cuQuote.reset();
          if (quoteCard.cuQuote.isArmed()) quoteCard.cuQuote.arm();
        }
      });

      return {
        show: function () {
          if (quoteCard.cuQuote) quoteCard.cuQuote.arm();
        },
        hide: function () {
          if (quoteCard.cuQuote) quoteCard.cuQuote.disarm();
        },
        // texts are data-i18n elements and are translated by the shell (AION.i18n.apply) before this runs; the status chips follow the language themselves
        onLang: function () {},
        destroy: function () {
          offReset();
          if (quoteCard.cuQuote) quoteCard.cuQuote.disarm();
        }
      };
    }
  });
})(window.AION);
