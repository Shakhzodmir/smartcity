/**
 * "Today in history" parts of the news tab.
 *
 *   nw.historyItem  one fact: a toggle button (PROPOSAL) "1935년 – text" with a square bullet. Pressing it highlights the fact (aria-pressed),
 *                   for the reader who wants to keep a place while the list scrolls. Hover, pressed and focus states are in css/ui/nw-history.css.
 *   nw.history      the inner card of the history panel (Figma 1:30242: fill #badfff59, border 1 px, radius 16): the heading
 *                   "오늘의 역사   월요일  11월 3일" (Bold 40) and the list of facts (Regular 30, the year Bold, gap 30)
 *
 * nw.history props: {history: {month, day, year, facts: [{year, key}]}, class, qa, onToggle(year, pressed)}
 * The returned card has .nwHistory = {render(history), reset(), pressedYears()}. render() writes the heading and the rows again (the year and the date
 * are texts with variables, so they cannot be data-i18n elements: the tab calls render() again after a language change); the highlighted facts
 * stay highlighted through render() (they are kept by year), reset() clears them.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var nw = A.nw;

  var SHORT_ROW_MAX = 50; // px: one line is 36, two lines are 73

  function lang() {
    return A.store && A.store.get('lang') === 'en' ? 'en' : 'ko';
  }

  /** "월요일  11월 3일" / "Monday, November 3": the weekday and the day of the history date in the current language (zone Asia/Seoul, noon KST so the day cannot slip). */
  function dateText(history) {
    var date = new Date(Date.UTC(history.year, history.month - 1, history.day, 3, 0, 0));
    var f = A.i18n.fmt.date(lang());
    return A.i18n.t('news.history.date', { weekday: f(date, 'weekday'), monthDay: f(date, 'monthDay') });
  }

  // ---- nw.historyItem ------------------------------------------------------------------------------------------------------------------
  /** props: {year, factKey, pressed, onToggle(pressed), qa (default 'news.fact.<year>'), class}. The <li> has .nwItem = {set(pressed)}. */
  A.ui.register('nw.historyItem', {
    build: function (p) {
      var btn = h('button', {
        class: ['nw-hrow', p.class],
        qa: p.qa || 'news.fact.' + p.year,
        attrs: {
          type: 'button',
          'aria-pressed': p.pressed ? 'true' : 'false',
          title: A.i18n.t('news.history.mark'),
          'data-i18n-attr': 'title:news.history.mark'
        },
        on: {
          click: function () {
            var on = btn.getAttribute('aria-pressed') !== 'true';
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            if (p.onToggle) p.onToggle(on);
          }
        }
      },
      h('span', { class: 'nw-hrow__year', text: A.i18n.t('news.history.year', { year: p.year }) }),
      h('span', { class: 'nw-hrow__sep', text: A.i18n.t('news.history.sep') }),
      nw.rich('span', 'nw-hrow__text', p.factKey));
      var li = h('li', { class: 'nw-hitem' }, btn);
      li.nwItem = {
        set: function (on) { btn.setAttribute('aria-pressed', on ? 'true' : 'false'); }
      };
      return li;
    },
    kit: {
      group: 'News',
      title: 'History fact (toggle)',
      proposal: true,
      notes: 'One fact of the history list. PROPOSAL: a toggle button that highlights the fact (aria-pressed) so that a reader keeps a place in the scrolling list; the Figma row is plain text.',
      // the qa ids are unique on the kit page (the history card example below has the ids news.fact.<year> itself)
      examples: [
        { label: 'One line', props: { year: 1935, factKey: 'news.h.1103.1935', qa: 'news.kit.fact.one' } },
        { label: 'Two lines', props: { year: 1906, factKey: 'news.h.1103.1906', qa: 'news.kit.fact.two' } },
        { label: 'Highlighted (aria-pressed)', props: { year: 1957, factKey: 'news.h.1103.1957', pressed: true, qa: 'news.kit.fact.marked' } }
      ],
      states: [
        { name: 'hover', props: { year: 1969, factKey: 'news.h.1103.1969', class: 'is-hover', qa: 'news.kit.fact.hover' } },
        { name: 'focus', props: { year: 1969, factKey: 'news.h.1103.1969', class: 'is-focus', qa: 'news.kit.fact.focus' } },
        { name: 'pressed', props: { year: 1969, factKey: 'news.h.1103.1969', class: 'is-pressed', qa: 'news.kit.fact.pressed' } }
      ]
    }
  });

  // ---- nw.history ----------------------------------------------------------------------------------------------------------------------
  A.ui.register('nw.history', {
    build: function (p) {
      var pressed = {};
      var title = nw.tx('span', 'nw-history__title', 'news.history.title');
      var date = h('span', { class: 'nw-history__date' });
      var list = h('ul', { class: 'nw-history__list' });
      var card = A.ui.build('ui.glass', {
        radius: 16,
        class: ['nw-history', p.class],
        qa: p.qa,
        children: [
          h('h2', { class: 'nw-history__heading' }, title, '   ', date),
          list
        ]
      });

      // a fact of one line is 36 px high: it is marked so that the css gives it a touch target of 80 px (the height is only known once it is laid out,
      // and it changes with the language and with fonts, so it is observed; offsetHeight is in design px whatever the stage scale is)
      var sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(function (entries) {
        entries.forEach(function (e) {
          var height = e.target.offsetHeight;
          if (height > 0) e.target.classList.toggle('is-short', height < SHORT_ROW_MAX);
        });
      }) : null;

      function render(history) {
        nw.fill(date, dateText(history));
        if (sizes) sizes.disconnect();
        A.dom.clear(list);
        (history.facts || []).forEach(function (f) {
          list.appendChild(A.ui.build('nw.historyItem', {
            year: f.year,
            factKey: f.key,
            pressed: !!pressed[f.year],
            onToggle: function (on) {
              if (on) pressed[f.year] = true;
              else delete pressed[f.year];
              if (p.onToggle) p.onToggle(f.year, on);
            }
          }));
        });
        if (sizes) A.dom.qsa('.nw-hitem', list).forEach(function (li) { sizes.observe(li); });
      }
      if (p.history) render(p.history);

      card.nwHistory = {
        render: render,
        reset: function () {
          pressed = {};
          A.dom.qsa('.nw-hrow', list).forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
        },
        pressedYears: function () { return Object.keys(pressed).map(Number); }
      };
      return card;
    },
    kit: {
      group: 'News',
      title: 'History card (heading and facts)',
      proposal: false,
      notes: 'The inner card of the history panel: heading with the date, then the facts. The list scrolls inside the panel and is a keyboard-focusable region (PROPOSAL).',
      examples: [
        {
          label: 'November 3 (Figma comp, first facts)',
          props: {
            history: {
              month: 11, day: 3, year: 2025,
              facts: [
                { year: 1935, key: 'news.h.1103.1935' },
                { year: 1906, key: 'news.h.1103.1906' },
                { year: 1957, key: 'news.h.1103.1957' },
                { year: 1969, key: 'news.h.1103.1969' }
              ]
            }
          }
        }
      ],
      states: []
    }
  });
})(window.AION);
