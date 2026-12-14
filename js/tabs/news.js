/**
 * Tab "news" (뉴스 / News): the content under the tab bar of the Figma screen "news" (frame 1:30112).
 *
 *   breaking panel   four headline cards (nw.card), each with a picture and a "read more" link
 *   right column     today's schedule, the emergency notice (with the report number), the FX panel, the stock panel (nw.quote tiles)
 *   history panel    "today in history": the heading and the facts, scrolling inside its own box (nw.history)
 *
 * The content comes from AION.data.news (a simulated feed, fictional articles; every number is invented) and is labelled with the "Demo" tag.
 * What is a PROPOSAL (not in Figma): the "read more" links open the card instead of a web page (one card open at a time, Escape or the close pill close it),
 * the quote tiles move every 2.5 s of clock time and flash green or red, the refresh button brings a new article in on top (with a "New" tag), the history
 * facts can be highlighted, the report row opens the emergency window, the "Demo" tag and the time of the last update.
 * The tab renders from snapshots (apply()): 'tick' only moves the tiles; 'refresh' and 'reset' draw the cards, the schedule, the notice and the history again.
 * Texts are data-i18n elements (translated by the shell on a language change); the texts with a variable are written again in onLang().
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.tabs.register({
    id: 'news',
    order: 3,
    labelKey: 'tab.news',

    mount: function (root, ctx) {
      var nw = A.nw;
      var t = ctx.t;
      var provider = ctx.data.news;
      var snap = provider.get();
      if (!snap) throw new Error('AION.data.news returned no snapshot');
      var last = snap;
      var cards = [];
      var tiles = {};

      function lang() { return ctx.store.get('lang') === 'en' ? 'en' : 'ko'; }

      // ---- the pieces that are written again ------------------------------------------------------------------------------------------
      var updated = h('span', { class: 'nw-updated', qa: 'news.updated' });
      var cardsHost = h('div', { class: 'nw-cards' });
      var scheduleList = h('ul', { class: 'nw-schedule' });
      var noticeText = nw.rich('p', 'nw-notice__text', snap.notice.key);
      var noticePhoto = ctx.ui.build('nw.photo', { art: snap.notice.art, class: 'nw-photo--notice' });
      var reportNum = h('b', { class: 'nw-report__num' });
      var reportBtn = h('button', {
        class: 'nw-report',
        qa: 'news.notice',
        attrs: { type: 'button' },
        on: { click: function () { ctx.overlay.open('emergency'); } }
      },
      h('span', { class: 'nw-report__label' }, nw.tx('span', 'nw-report__lead', 'news.notice.number'), ' ', reportNum),
      h('img', { class: 'nw-report__icon', attrs: { src: 'assets/news/nw-phone.svg', alt: '', width: 24, height: 32, draggable: 'false' } }));
      var fxList = h('ul', { class: 'nw-quotes' });
      var stockList = h('ul', { class: 'nw-quotes' });
      var history = ctx.ui.build('nw.history', { qa: 'news.history.card' });

      // ---- the panels ------------------------------------------------------------------------------------------------------------------
      var breaking = ctx.ui.build('nw.panel', {
        titleKey: 'news.title', class: 'nw-panel--breaking', qa: 'news.breaking', aside: [updated], demo: true, demoQa: 'news.demo', children: [cardsHost]
      });
      var side = h('div', { class: 'nw-side' },
        ctx.ui.build('nw.panel', { titleKey: 'news.schedule.title', class: 'nw-panel--schedule', qa: 'news.schedule', children: [scheduleList] }),
        ctx.ui.build('nw.panel', { titleKey: 'news.notice.title', class: 'nw-panel--notice', qa: 'news.emergency', children: [noticePhoto, noticeText, reportBtn] }),
        ctx.ui.build('nw.panel', { titleKey: 'news.fx.title', class: 'nw-panel--fx', qa: 'news.fx', children: [fxList] }),
        ctx.ui.build('nw.panel', { titleKey: 'news.stock.title', class: 'nw-panel--stock', qa: 'news.stock', children: [stockList] }));
      var historyPanel = ctx.ui.build('nw.panel', {
        labelKey: 'news.history.region',
        blur: false,
        class: 'nw-panel--history',
        qa: 'news.history',
        attrs: { tabindex: '0', role: 'region' },
        children: [history]
      });

      var view = h('div', { class: 'nw-root', qa: 'news.root' },
        h('div', { class: 'nw-layout' }, breaking, side),
        historyPanel);
      root.appendChild(view);

      // ---- rendering --------------------------------------------------------------------------------------------------------------------
      function openCard() {
        for (var i = 0; i < cards.length; i++) if (cards[i].nwCard.isOpen()) return cards[i];
        return null;
      }

      function writeOpenState() {
        var open = openCard();
        view.setAttribute('data-open', open ? open.nwCard.id : '');
      }

      function onCardToggle(open, card) {
        if (open) {
          cards.forEach(function (c) { if (c !== card && c.nwCard.isOpen()) c.nwCard.close(); });
        }
        writeOpenState();
      }

      /** The cards come in one after the other (refresh); nothing moves in QA mode and with reduced motion. */
      function staggerIn(list) {
        list.forEach(function (card, i) {
          ctx.motion.animate(card, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }],
            { duration: ctx.motion.dur.base, delay: i * 70, fill: 'backwards' });
        });
      }

      function renderCards(s, animateIn) {
        A.dom.clear(cardsHost);
        cards = s.articles.map(function (a) { return ctx.ui.build('nw.card', { article: a, onToggle: onCardToggle }); });
        cards.forEach(function (c) { cardsHost.appendChild(c); });
        view.setAttribute('data-articles', s.articles.map(function (a) { return a.id; }).join(','));
        writeOpenState();
        if (animateIn && !root.hidden) staggerIn(cards);
      }

      function renderSchedule(s) {
        A.dom.clear(scheduleList);
        s.schedule.forEach(function (r) {
          scheduleList.appendChild(h('li', { class: 'nw-schedule__row', data: { id: r.id } },
            h('span', { class: 'nw-schedule__time', text: r.time }),
            nw.tx('span', 'nw-schedule__sep', 'news.schedule.sep'),
            nw.tx('span', 'nw-schedule__text', r.key)));
        });
      }

      function renderNotice(s) {
        noticeText.setAttribute('data-nw-text', s.notice.key);
        nw.fill(noticeText, t(s.notice.key));
        A.dom.text(reportNum, s.notice.number);
        reportBtn.setAttribute('aria-label', t('news.notice.open', { number: s.notice.number }));
      }

      function renderQuotes(s) {
        var moved = s.changed || [];
        var fresh = !Object.keys(tiles).length;
        if (fresh) {
          s.fx.forEach(function (q) { tiles[q.id] = ctx.ui.build('nw.quote', { quote: q }); fxList.appendChild(tiles[q.id]); });
          s.stock.forEach(function (q) { tiles[q.id] = ctx.ui.build('nw.quote', { quote: q }); stockList.appendChild(tiles[q.id]); });
          return;
        }
        s.fx.concat(s.stock).forEach(function (q) {
          if (tiles[q.id]) tiles[q.id].nwQuote.update(q, moved.indexOf(q.id) >= 0);
        });
      }

      function renderUpdated(s) {
        var time = A.i18n.fmt.time(lang())(new Date(s.updatedISO));
        A.dom.text(updated, t('news.updated', { time: time }));
        updated.setAttribute('data-updated', s.updatedISO);
      }

      function renderAll(s, animateIn) {
        renderCards(s, animateIn);
        renderSchedule(s);
        renderNotice(s);
        renderUpdated(s);
        history.nwHistory.render(s.history);
        view.setAttribute('data-history', s.history.id);
      }

      function apply(s) {
        last = s;
        view.setAttribute('data-rev', String(s.rev));
        view.setAttribute('data-reason', s.reason);
        if (s.reason === 'refresh' || s.reason === 'reset') {
          if (s.reason === 'reset') {
            // back to the start look: new quote tiles (no flash left over), no highlighted fact, the history list at its top
            tiles = {};
            A.dom.clear(fxList);
            A.dom.clear(stockList);
            history.nwHistory.reset();
            historyPanel.scrollTop = 0;
          }
          renderAll(s, s.reason === 'refresh');
          if (s.reason === 'refresh' && s.articles[0] && s.articles[0].isNew && !root.hidden) {
            ctx.a11y.announce(t('news.new') + ': ' + t(s.articles[0].base + '.title'));
          }
        }
        renderQuotes(s);
      }

      // first draw
      view.setAttribute('data-source', snap.source);
      renderQuotes(snap);
      renderAll(snap, false);
      view.setAttribute('data-rev', String(snap.rev));
      view.setAttribute('data-reason', snap.reason);

      var offData = provider.subscribe(apply);

      // Escape closes the open card (the window manager takes Escape first when a window is open: the focus is inside it, not in this tab)
      function onKey(e) {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        var open = openCard();
        if (!open) return;
        var inside = open.contains(document.activeElement);
        open.nwCard.close();
        if (inside) open.nwCard.focusToggle();
        e.preventDefault();
      }
      root.addEventListener('keydown', onKey);

      return {
        // a visit starts with every card closed and the history list at its top (the shell has already scrolled the region to the top)
        show: function () {
          var open = openCard();
          if (open) open.nwCard.close();
          historyPanel.scrollTop = 0;
        },
        hide: function () {},
        // data-i18n texts are translated by the shell before this runs; these are the texts with a variable
        onLang: function () {
          nw.refreshText(view);
          renderUpdated(last);
          history.nwHistory.render(last.history);
          renderNotice(last);
        },
        destroy: function () {
          offData();
          root.removeEventListener('keydown', onKey);
        }
      };
    }
  });
})(window.AION);
