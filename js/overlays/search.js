/**
 * Search window, 4/4 (Figma: "Search" / "검색", ICONS frame 1:33405, MAIN 1:4152 / 1:4102): the title, the field with the placeholder and the magnifier.
 * The window is the design as long as nothing is typed. PROPOSAL (Figma shows no results): live search while typing over the demo data, the results
 * under the field in groups (Bus, Metro, Places, News, Weather, Emergency), keyboard (Up and Down move through the results while the focus stays in the
 * field, Enter opens the active one, Escape closes the window), a "nothing found" panel with words to try.
 *
 * What it searches: AION.searchSources.collect() at the moment the window opens (the providers of the tabs and the emergency lines, both languages,
 * Hangul typed half way and initial consonants too: AION.searchIndex). What a result does: AION.searchGoto.go() after the window has closed
 * (switch the tab, scroll to the card, open it, short pulse; the emergency lines open the emergency window).
 * AION.overlay.open('search', {query: 'Solhyang Samgyetang'}) opens it with that query typed in (the "show route" buttons of the culture tab).
 * Everything around the window (backdrop, focus trap, Escape, outside click, focus return) is the overlay manager's.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var PER_GROUP = 6;
  var MAX_TOTAL = 24;
  var ONE_GROUP_MAX = 12; // when only one group has hits it may show more of them

  function qaId(id) { return String(id).replace(/[^A-Za-z0-9]+/g, '.'); }

  A.overlay.register('search', {
    create: function (ctx) {
      var X = A.searchIndex;
      var state = { index: null, docs: [], query: '', flat: [], active: -1 };
      var offLang = null;
      var composing = false;

      var field = ctx.ui.build('ov.field', {
        controls: 'ov-search-results',
        onInput: function (value) { state.query = value; render(); },
        onSubmit: function () { openActive(); }
      });
      var input = field.ovField.input;

      var listbox = h('div', {
        class: 'ov-search__list',
        id: 'ov-search-results',
        attrs: { role: 'listbox', hidden: true, 'aria-label': ctx.t('search.results.aria'), 'data-i18n-attr': 'aria-label:search.results.aria' }
      });
      var message = h('div', { class: 'ov-search__message', attrs: { hidden: true } });
      var live = h('p', { class: 'ui-sr-only', attrs: { role: 'status' } });
      var panel = h('div', { class: 'ov-search__panel' }, listbox, message);
      var el = ctx.ui.build('ov.window', { id: 'search', titleKey: 'overlay.search.title', children: [field, panel, live] });

      function rows() { return A.dom.qsa('.ov-result', listbox); }

      function setExpanded(on) {
        input.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (!on) input.removeAttribute('aria-activedescendant');
      }

      function setActive(i, reveal) {
        var list = rows();
        if (!list.length) {
          state.active = -1;
          return;
        }
        state.active = ((i % list.length) + list.length) % list.length;
        list.forEach(function (row, k) {
          var on = k === state.active;
          row.classList.toggle('is-active', on);
          row.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        var row = list[state.active];
        input.setAttribute('aria-activedescendant', row.id);
        if (reveal) {
          var top = row.offsetTop;
          var bottom = top + row.offsetHeight;
          if (state.active === 0) listbox.scrollTop = 0;
          else if (top < listbox.scrollTop) listbox.scrollTop = Math.max(0, top - 10);
          else if (bottom > listbox.scrollTop + listbox.clientHeight) listbox.scrollTop = bottom - listbox.clientHeight + 10;
        }
      }

      function pick(doc) {
        ctx.overlay.close(); // the focus goes back to the button that opened the window; the result then takes it
        A.searchGoto.go(doc);
      }

      function openActive() {
        var r = state.flat[state.active >= 0 ? state.active : 0];
        if (r) pick(r.doc);
        else field.ovField.focus();
      }

      function tryWord(text) {
        field.ovField.set(text);
        state.query = text;
        render();
        field.ovField.focus();
      }

      function showNone(q) {
        var lang = ctx.i18n.lang();
        var items = X.suggest(state.docs, lang, 4).map(function (s, i) {
          return { text: s.title, qa: 'overlay.search.suggest.' + (i + 1), onPick: function () { tryWord(s.title); } };
        });
        var title = ctx.t('search.none.title', { q: q.trim() });
        message.textContent = '';
        message.appendChild(ctx.ui.build('ov.empty', { title: title, hint: items.length ? ctx.t('search.none.hint') : '', items: items, qa: 'overlay.search.none' }));
        message.hidden = false;
        live.textContent = title;
      }

      function render() {
        var q = state.query;
        var lang = ctx.i18n.lang();
        listbox.textContent = '';
        message.textContent = '';
        listbox.hidden = true;
        message.hidden = true;
        state.flat = [];
        state.active = -1;
        setExpanded(false);
        if (!state.index || !q.trim() || !X.tokens(q).length) {
          live.textContent = '';
          return;
        }
        var res = state.index.query(q, { lang: lang, perGroup: PER_GROUP, maxTotal: MAX_TOTAL });
        if (res.groups.length === 1 && res.groups[0].found > res.groups[0].results.length) {
          res = state.index.query(q, { lang: lang, perGroup: ONE_GROUP_MAX, maxTotal: ONE_GROUP_MAX });
        }
        if (!res.total) {
          showNone(q);
          return;
        }
        var n = 0;
        res.groups.forEach(function (g) {
          var built = g.results.map(function (r) {
            var i = n;
            n += 1;
            state.flat.push(r);
            return ctx.ui.build('ov.result', {
              title: r.title,
              text: r.text,
              kind: ctx.t('search.kind.' + r.doc.kind),
              icon: r.doc.icon,
              query: q,
              domId: 'ov-res-' + i,
              qa: 'overlay.search.result.' + qaId(r.id),
              onPick: function () { pick(r.doc); }
            });
          });
          listbox.appendChild(ctx.ui.build('ov.group', { group: g.group, titleKey: 'search.group.' + g.group, count: g.found > g.results.length ? g.results.length + ' / ' + g.found : String(g.found), domId: 'ov-group-' + g.group, children: built }));
        });
        listbox.hidden = false;
        setExpanded(true);
        setActive(0, true);
        live.textContent = ctx.t('search.count', { n: res.total });
      }

      input.addEventListener('compositionstart', function () { composing = true; });
      input.addEventListener('compositionend', function () { composing = false; });
      input.addEventListener('keydown', function (e) {
        if (e.isComposing || composing || e.keyCode === 229) return; // Hangul being composed: Enter belongs to the input method
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          if (!state.flat.length) return;
          e.preventDefault();
          setActive(state.active + (e.key === 'ArrowDown' ? 1 : -1), true);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          openActive();
        }
      });

      return {
        el: el,
        onOpen: function (args) {
          state.docs = A.searchSources.collect();
          state.index = X.create(state.docs);
          var q = args && typeof args.query === 'string' ? args.query.trim() : '';
          field.ovField.set(q);
          state.query = q;
          render();
          offLang = ctx.store.on('lang', render);
        },
        onClose: function () {
          if (offLang) offLang();
          offLang = null;
          composing = false;
          state.index = null;
          state.docs = [];
          state.flat = [];
          listbox.textContent = '';
          message.textContent = '';
        }
      };
    }
  });
})(window.AION);
