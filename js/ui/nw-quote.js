/**
 * nw.quote - one tile of the FX or stock panel (Figma: 284 wide, 127 - 128 high, radius 16, fill #badfff59, border 1 px #ffffffbf): the name (Regular 32),
 * the value (Bold 24, white) and the change (Regular 24; green #10b981 up, red #ef4444 down), then a triangle that points up or down.
 * It is a list item (<li>) of the panel's <ul>, plain text for a screen reader ("KRW to USD 1,438.82 +0.21% up"); it is not a control.
 *
 * props: {quote: {id, label, valueText, changeText, dir: 'up' | 'down', move: 'up' | 'down' | null}, class, qa (default 'news.quote.<id>')}
 * The returned element has .nwQuote = {update(quote, moved)}. update() writes the texts and the direction; with moved = true the tile also
 * flashes (PROPOSAL: a short green or red tint, 900 ms) and counts the change in data-rev. QA mode and reduced motion switch the tint off, so the
 * tile always shows the state in attributes too: data-dir (sign of the change), data-move (direction of the last move), data-rev (number of moves seen).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var nw = A.nw;

  var FLASH_MS = 900; // PROPOSAL

  A.ui.register('nw.quote', {
    build: function (p) {
      var q = p.quote || {};
      var rev = 0;
      var flash = h('span', { class: 'nw-quote__flash', attrs: { 'aria-hidden': 'true' } });
      var label = h('span', { class: 'nw-quote__label' });
      var value = h('b', { class: 'nw-quote__value' });
      var change = h('span', { class: 'nw-quote__change' });
      var word = nw.tx('span', 'ui-sr-only', q.dir === 'down' ? 'news.quote.down' : 'news.quote.up');
      var arrow = h('span', { class: 'nw-quote__arrow', attrs: { 'aria-hidden': 'true' } });

      var tile = A.ui.build('ui.glass', {
        tag: 'li',
        radius: 16,
        class: ['nw-quote', p.class],
        qa: p.qa || 'news.quote.' + (q.id || 'x'),
        data: { id: q.id, group: q.group, rev: '0' },
        children: [
          flash,
          h('span', { class: 'nw-quote__text' },
            label,
            h('span', { class: 'nw-quote__line' }, value, change, word)),
          arrow
        ]
      });

      function write(next) {
        A.dom.text(label, next.label);
        A.dom.text(value, next.valueText);
        A.dom.text(change, next.changeText);
        var dir = next.dir === 'down' ? 'down' : 'up';
        tile.setAttribute('data-dir', dir);
        var key = dir === 'down' ? 'news.quote.down' : 'news.quote.up';
        if (word.getAttribute('data-i18n') !== key) {
          word.setAttribute('data-i18n', key);
          word.textContent = A.i18n.t(key);
        }
        if (next.move) tile.setAttribute('data-move', next.move);
      }
      write(q);

      tile.nwQuote = {
        update: function (next, moved) {
          write(next);
          if (!moved) return;
          rev += 1;
          tile.setAttribute('data-rev', String(rev));
          tile.setAttribute('data-flash', next.move || next.dir);
          A.motion.animate(flash, [{ opacity: 0.75 }, { opacity: 0 }], { duration: FLASH_MS });
        }
      };
      return tile;
    },
    kit: {
      group: 'News',
      title: 'Quote tile (FX, stock)',
      proposal: false,
      notes: 'One FX or stock tile (284 x 127): name, value, change and a triangle. A list item, not a control. PROPOSAL: after a market step the tile flashes green or red for 900 ms; QA mode and reduced motion show the move in attributes only.',
      examples: [
        { label: 'Up (green, triangle up)', props: { quote: { id: 'krwusd', label: 'KRW to USD', valueText: '1,438.82', changeText: '+0.21%', dir: 'up', move: null } } },
        { label: 'Down (red, triangle down)', props: { quote: { id: 'eurusd', label: 'EUR to USD', valueText: '1,438.82', changeText: '-0.21%', dir: 'down', move: null } } },
        { label: 'A long name', props: { quote: { id: 'kosdaq', label: 'KOSDAQ (KQ11)', valueText: '883.08', changeText: '+1.27%', dir: 'up', move: null } } }
      ],
      states: [
        // own qa ids: the examples above already use news.quote.krwusd and so on (an id must not appear twice on the kit page)
        { name: 'flash up (PROPOSAL)', props: { quote: { id: 'krwusd', label: 'KRW to USD', valueText: '1,439.02', changeText: '+0.23%', dir: 'up', move: 'up' }, class: 'is-flash-up', qa: 'news.kit.quote.flash-up' } },
        { name: 'flash down (PROPOSAL)', props: { quote: { id: 'spx', label: 'SPX', valueText: '6,790.11', changeText: '-0.81%', dir: 'down', move: 'down' }, class: 'is-flash-down', qa: 'news.kit.quote.flash-down' } }
      ]
    }
  });
})(window.AION);
