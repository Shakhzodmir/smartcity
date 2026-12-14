/**
 * cu.quoteCard - the quote card (Figma "Frame 87": 643 x 409, radius 16, title "명언" Bold 40 px, the saying Regular 41.777 px in 580 px).
 * The whole card is one button: a tap shows the next saying (PROPOSAL: Figma has no interaction here). The page also changes it by itself every
 * 20 s: the TAB owns that timer, it calls card.cuQuote.arm() when the tab is shown and card.cuQuote.disarm() when it is hidden. The timer reads
 * AION.clock (the 1 Hz tick; a frozen QA clock moves with __AION.tick(ms)), never setInterval.
 *
 * props: {quotes: AION.data.culture.get().quotes | none (read from the provider), index: start index (default 0), class, qa}
 * data-qa: culture.quote (card), culture.quote.next (the button)
 * card.cuQuote = {next(), reset(), arm(), disarm(), index(), isArmed()}
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var cu = A.cu;

  A.ui.register('cu.quoteCard', {
    build: function (p) {
      var quotes = p.quotes || (A.data.culture && A.data.culture.get().quotes);
      if (!quotes || !quotes.length) throw new Error('cu.quoteCard needs quotes or a registered culture provider');
      var L = A.cuLogic;
      var base = cu.uid('cu-quote');
      var ids = { title: base + '-title', text: base + '-text', by: base + '-by', lbl: base + '-lbl' };
      var index = p.index > 0 && p.index < quotes.length ? Math.floor(p.index) : 0;
      var lastMs = 0;
      var off = null;

      var textEl = cu.tx('span', 'cu-quote__text', quotes[index].textKey, { id: ids.text });
      var byEl = cu.tx('span', 'cu-quote__by', quotes[index].byKey, { id: ids.by });
      var body = h('span', { class: 'cu-quote__body' }, textEl, byEl);
      var dots = h('span', { class: 'cu-quote__dots', attrs: { 'aria-hidden': 'true' } }, quotes.map(function () { return h('i', { class: 'cu-quote__dot' }); }));

      var main = h('button', {
        class: 'cu-card__main cu-quote__main',
        qa: 'culture.quote.next',
        attrs: {
          type: 'button',
          'aria-labelledby': ids.lbl + ' ' + ids.title,
          'aria-describedby': ids.text + ' ' + ids.by
        }
      },
      cu.tx('span', 'cu-quote__title', 'culture.quote.title', { id: ids.title }),
      body,
      dots,
      h('span', { class: 'cu-card__chev cu-card__chev--next', attrs: { 'aria-hidden': 'true' } }),
      cu.srLabel(ids.lbl, 'culture.quote.next'));

      var card = A.ui.build('ui.glass', {
        tag: 'article',
        radius: 16,
        class: ['cu-card', 'cu-quote', p.class],
        qa: p.qa || 'culture.quote',
        attrs: { 'aria-labelledby': ids.title },
        children: [main]
      });

      function paint(announce) {
        var q = quotes[index];
        textEl.setAttribute('data-i18n', q.textKey);
        byEl.setAttribute('data-i18n', q.byKey);
        textEl.textContent = A.i18n.t(q.textKey);
        byEl.textContent = A.i18n.t(q.byKey);
        for (var i = 0; i < dots.children.length; i++) dots.children[i].classList.toggle('is-on', i === index);
        card.setAttribute('data-quote', q.id);
        card.setAttribute('data-index', String(index));
        if (announce) A.a11y.announce(textEl.textContent + ' ' + byEl.textContent);
      }

      function setIndex(i, announce) {
        index = ((i % quotes.length) + quotes.length) % quotes.length;
        paint(announce);
        A.motion.animate(body, [{ opacity: 0 }, { opacity: 1 }], { duration: A.motion.dur.base });
      }

      function nowMs() { return A.clock.now().getTime(); }

      function onTick() {
        if (!card.isConnected) {
          disarm();
          return;
        }
        if (typeof document !== 'undefined' && document.hidden) {
          lastMs = nowMs(); // a page nobody looks at does not use up the 20 s
          return;
        }
        var r = L.stepQuote({ index: index, lastMs: lastMs }, nowMs(), quotes.length, L.QUOTE_EVERY_MS);
        lastMs = r.lastMs;
        if (r.changed) setIndex(r.index, false);
      }

      function disarm() {
        if (off) off();
        off = null;
      }

      function arm() {
        disarm();
        lastMs = nowMs();
        off = A.clock.on('tick', onTick);
      }

      function next() {
        lastMs = nowMs(); // a saying the visitor asked for stays for the full 20 s
        setIndex(L.nextIndex(index, quotes.length), true);
      }

      main.addEventListener('click', next);
      paint(false);
      card.cuQuote = {
        next: next,
        reset: function () { lastMs = nowMs(); setIndex(0, false); },
        arm: arm,
        disarm: disarm,
        index: function () { return index; },
        isArmed: function () { return !!off; }
      };
      return card;
    },
    kit: {
      group: 'Culture',
      title: 'Quote card',
      proposal: false,
      examples: [
        { label: 'First saying (Figma text)', props: {} },
        { label: 'Another saying (the cycling is an addition)', props: { index: 3 } }
      ],
      states: [
        { name: 'hover', props: { class: 'is-hover' } },
        { name: 'pressed', props: { class: 'is-pressed' } },
        { name: 'focus', props: { class: 'is-focus' } }
      ]
    }
  });
})(window.AION);
