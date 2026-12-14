/**
 * Browser tests of the NEWS tab (js/tabs/news.js, js/ui/nw-*.js, js/data/news.js), for tools/qa/run.mjs. Three scenarios:
 *
 *   news         the tab as a visitor uses it (?qa=1: the Figma comp numbers, frozen clock): layout against the Figma frame, Korean and English texts,
 *                every card opens and closes (toggle, close pill, Enter, Space, Escape, one at a time), the quote tiles move and flash when the clock
 *                ticks, the refresh button brings a new article in on top, the history list scrolls and its facts can be highlighted, the report row
 *                opens the emergency window, hover / focus / pressed states, keyboard order, language switch with everything open, session reset
 *   news-motion  the real animations (no ?qa=1): a card opens and closes with a height animation that survives fast toggling, the tiles flash, the cards
 *                come in one after the other after a refresh, reduced motion switches all of it off, the live feed moves with the running clock
 *   news-kit     ui-kit.html: every example and state of the kit metadata of the nw.* components builds without an error panel, the states look different
 *
 * Run them in both browsers on the three screens and fail on controls nobody touched:
 *   node tools/qa/run.mjs tests/e2e/news.mjs --viewport kiosk,laptop,phone --browser both --strict-controls
 * The shell and the presenter panel are tested by tests/e2e/shell.mjs (declareShellCovered). Only the controls of THIS tab matter here:
 * `news` uses every one of them, the other scenarios mark theirs as covered (t.exercise).
 *
 * Sizes are checked in design pixels (the 1920 x 3414 stage), so the same numbers hold on every screen: measured from getBoundingClientRect()
 * and divided by AION.stage.scale. The numbers come from the Figma frame "news" (.work/figma/ctx-news-clear.txt).
 */
import { declareShellCovered } from '../helpers/shell-controls.mjs';

const MAIN_URL = 'index.html?qa=1&kiosk=1&lang=ko&day=day&wx=clear&tab=news';
const IDS = ['a1', 'a2', 'a3', 'a4'];
const FACT_YEARS = [1935, 1906, 1957, 1969, 644, 1534, 1992];
const QUOTE_IDS = ['krwusd', 'eurusd', 'krwjpy', 'spx', 'kosdaq', 'xauusd'];
/** data-qa of every control of this tab while all cards are closed. */
const CLOSED_IDS = [...IDS.map((id) => `news.more.${id}`), 'news.notice', 'news.history', ...FACT_YEARS.map((y) => `news.fact.${y}`)];
const ART = { a1: 'heritage', a2: 'market', a3: 'summit', a4: 'gallery', a5: 'transit', a6: 'city' };

/** The numbers of the Figma comp (and of ?qa=1 before any tick): label, value, change, direction. */
const COMP = {
  krwusd: ['KRW to USD', '1,438.82', '+0.21%', 'up'],
  eurusd: ['EUR to USD', '1,438.82', '-0.21%', 'down'],
  krwjpy: ['KRW to JPY', '0.1062', '-0.03%', 'down'],
  spx: ['SPX', '6,791.69', '-0.79%', 'down'],
  kosdaq: ['KOSDAQ (KQ11)', '883.08', '+1.27%', 'up'],
  xauusd: ['XAUUSD', '4,107.82', '-1.21%', 'down'],
};

/**
 * Figma sizes (design px): [data-qa, x, y, width, height]. y counts from the top of the stage with the tab scrolled to the top. Position tolerance 1.5 px
 * (the Figma frame has half pixels), size tolerance 1 px.
 */
const GEOMETRY = [
  ['news.breaking', 243, 518, 1065, 1825],
  ['news.schedule', 1352, 518, 326, 235],
  ['news.emergency', 1352, 773.33, 326, 489],
  ['news.fx', 1352, 1282.67, 326, 520],
  ['news.stock', 1352, 1823, 326, 520],
  ['news.notice', 1373, 1209.33, 284, 38],
  ['news.quote.krwusd', 1373, 1373.67, 284, 127.33],
  ['news.quote.eurusd', 1373, 1514, 284, 127.33],
  ['news.quote.krwjpy', 1373, 1654.33, 284, 127.33],
  ['news.quote.spx', 1373, 1914, 284, 127.33],
  ['news.quote.kosdaq', 1373, 2054.33, 284, 127.33],
  ['news.quote.xauusd', 1373, 2194.67, 284, 127.33],
  ['news.history', 243, 2363, 1436, 664],
  ['news.history.card', 298, 2398, 1326, 739],
];
/** The same for parts found by a CSS selector: [selector, index, x, y, width, height]. */
const GEOMETRY_SEL = [
  ['.nw-card', 0, 283, 642.5, 990, 392],
  ['.nw-card', 1, 283, 1067, 990, 392],
  ['.nw-card', 2, 283, 1491.5, 990, 392],
  ['.nw-card', 3, 283, 1916, 990, 392],
  ['.nw-card .nw-photo', 0, 923, 687.5, 320, 261],
  ['.nw-card .nw-photo', 1, 923, 1112, 320, 261],
  ['.nw-card .nw-photo', 2, 923, 1536.5, 320, 261],
  ['.nw-card .nw-photo', 3, 923, 1961, 320, 261],
  ['.nw-card .nw-more', 0, 1071, 973.5, 172, 41],
  ['.nw-card .nw-more', 1, 1071, 1398, 172, 41],
  ['.nw-card .nw-more', 2, 1071, 1822.5, 172, 41],
  ['.nw-card .nw-more', 3, 1071, 2247, 172, 41],
  ['.nw-schedule', 0, 1390, 606, 250, 132],
  ['.nw-photo--notice', 0, 1394, 870, 242, 173],
  ['.nw-notice__text', 0, 1373, 1076.67, 284, 99],
  ['.nw-history__heading', 0, 328, 2426, 1266, 42],
  ['.nw-hitem', 0, 328, 2495, 1266, 36],
  ['.nw-hitem', 1, 328, 2561, 1266, 73],
  ['.nw-hitem', 2, 328, 2664, 1266, 73],
  ['.nw-hitem', 3, 328, 2767, 1266, 36],
  ['.nw-hitem', 4, 328, 2833, 1266, 73],
  ['.nw-hitem', 5, 328, 2936, 1266, 73],
  ['.nw-hitem', 6, 328, 3039, 1266, 73],
];

const KO = {
  titles: ['속보', '오늘의 일정', '비상', '외환', '주식'],
  schedule: ['10:00 – 시청 브리핑', '14:00 – 스마트시티 포럼', '16:00 – 교통 정책 회의', '19:00 – 문화행사 개막식'],
  heading: '오늘의 역사 월요일 11월 3일',
  updated: '14:30 갱신',
  more: '더 보기',
  close: '닫기',
  isNew: '새 소식',
  demo: '데모',
  up: '상승',
  down: '하락',
  firstTitle: '달빛골, 한국 한옥 여행의 중심지',
  firstFact: '1935년 – 일본 도쿄에서 열린 경기에서 한국인 마라톤 선수 손기정이 남자 마라톤 세계 신기록을 세움.',
};
const EN = {
  titles: ['Breaking News', 'Today\'s events', 'Emergency', 'FX Market', 'Stock'],
  schedule: ['10:00 – City Hall Briefing', '14:00 – Smart City Forum', '16:00 – Transport Policy Meeting', '19:00 – Cultural Event Opening'],
  heading: 'Today in history Monday, November 3',
  more: 'read more',
  close: 'close',
  isNew: 'New',
  demo: 'Demo',
  up: 'up',
  down: 'down',
  firstTitle: 'Dalbitgol, a new heart of Korean hanok travel',
  firstFact: '1935 — Korean runner Sohn Kee-chung sets a new men\'s marathon world record in Tokyo, Japan.',
};

// ---------------------------------------------------------------------------------------------------------------------------
// in-page helpers

/** Runs IN THE PAGE (installed as window.__nw once per page load; must not use anything from this file). */
function installProbe() {
  const A = window.AION;
  const qa = (id) => document.querySelector('[data-qa="' + id + '"]');
  const sc = () => A.stage.scale;
  const design = (el) => {
    const s = document.getElementById('stage').getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: (r.left - s.left) / sc(), y: (r.top - s.top) / sc(), w: r.width / sc(), h: r.height / sc() };
  };
  const lineH = (el) => parseFloat(getComputedStyle(el).lineHeight) || 1;
  const rangeRect = (el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    return r.getBoundingClientRect();
  };
  const linesOf = (el) => Math.round(rangeRect(el).height / sc() / lineH(el));
  const content = () => document.querySelector('[data-qa="shell.content"]');
  const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

  window.__nw = {
    calls: [],
    /** Record every AION.overlay.open call (the tab calls it through ctx.overlay, the same object). */
    spy() {
      const o = A.overlay;
      if (!o.__nwSpy) {
        const orig = o.open;
        o.open = function (id, args) {
          window.__nw.calls.push({ id, args: args === undefined ? null : JSON.parse(JSON.stringify(args)) });
          return orig.apply(this, arguments);
        };
        o.__nwSpy = true;
      }
      return true;
    },
    clearCalls() { this.calls.length = 0; return true; },
    lastCall() { return this.calls.length ? this.calls[this.calls.length - 1] : null; },
    panelShown() {
      const p = document.getElementById('panel-news');
      const cs = getComputedStyle(p);
      return !p.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.99 && p.getBoundingClientRect().width > 0;
    },
    box(id) { const el = qa(id); return el ? design(el) : null; },
    boxSel(sel, i) { const els = document.querySelectorAll(sel); return els[i || 0] ? design(els[i || 0]) : null; },
    count(sel) { return document.querySelectorAll(sel).length; },
    root() {
      const d = qa('news.root').dataset;
      return { source: d.source, rev: d.rev, reason: d.reason, articles: d.articles, open: d.open, history: d.history };
    },
    cards() {
      return [...document.querySelectorAll('#panel-news .nw-card')].map((c) => {
        const tag = c.querySelector('.nw-card__new');
        const img = c.querySelector('.nw-photo__img');
        return {
          id: c.getAttribute('data-article'),
          title: c.querySelector('.nw-card__title').textContent,
          body: c.querySelector('.nw-card__body').textContent,
          byline: c.querySelector('.nw-card__byline').textContent,
          art: c.getAttribute('data-art'),
          photo: (img.getAttribute('src').match(/nw-art-(\w+)\.svg$/) || [])[1] || null,
          isNew: !!tag,
          newText: tag ? tag.textContent : null,
          long: [...c.querySelectorAll('.nw-card__long')].map((p) => p.textContent),
        };
      });
    },
    card(id) {
      const art = qa('news.card.' + id);
      if (!art) return null;
      const btn = qa('news.more.' + id);
      const more = art.querySelector('.nw-card__more');
      const r = more.getBoundingClientRect();
      const pill = qa('news.close.' + id);
      const pr = pill.getBoundingClientRect();
      return {
        expanded: btn.getAttribute('aria-expanded'),
        controlsOk: document.getElementById(btn.getAttribute('aria-controls')) === more,
        hidden: more.hidden,
        shown: !more.hidden && r.height > 0 && r.width > 0,
        height: design(more).h,
        open: art.classList.contains('is-open'),
        dataOpen: art.getAttribute('data-open'),
        arrowOpen: btn.classList.contains('is-open'),
        label: btn.querySelector('.nw-more__text').textContent,
        name: norm((btn.getAttribute('aria-labelledby') || '').split(/\s+/).map((x) => (document.getElementById(x) || {}).textContent || '').join(' ')),
        anims: more.getAnimations().length,
        inlineHeight: more.style.height,
        h: design(art).h,
        y: design(art).y,
        pillVisible: !more.hidden && pr.width > 0 && pr.height > 0,
        long: [...art.querySelectorAll('.nw-card__long')].map((p) => p.textContent),
      };
    },
    quotes() {
      return [...document.querySelectorAll('#panel-news li.nw-quote')].map((li) => ({
        id: li.getAttribute('data-id'),
        group: li.getAttribute('data-group'),
        label: li.querySelector('.nw-quote__label').textContent,
        value: li.querySelector('.nw-quote__value').textContent,
        change: li.querySelector('.nw-quote__change').textContent,
        sr: li.querySelector('.ui-sr-only').textContent,
        dir: li.getAttribute('data-dir'),
        move: li.getAttribute('data-move'),
        rev: li.getAttribute('data-rev'),
        flash: li.getAttribute('data-flash'),
        color: getComputedStyle(li.querySelector('.nw-quote__change')).color,
        arrow: getComputedStyle(li.querySelector('.nw-quote__arrow'), '::before').backgroundColor,
        clip: getComputedStyle(li.querySelector('.nw-quote__arrow'), '::before').clipPath,
      }));
    },
    /** The provider's view of the same tiles. */
    provider() {
      const s = A.data.news.get();
      return s.fx.concat(s.stock).map((q) => ({ id: q.id, label: q.label, value: q.valueText, change: q.changeText, dir: q.dir, move: q.move }));
    },
    flashes() {
      return [...document.querySelectorAll('#panel-news li.nw-quote')].map((li) => {
        const f = li.querySelector('.nw-quote__flash');
        const a = f.getAnimations();
        return { id: li.getAttribute('data-id'), rev: Number(li.getAttribute('data-rev')), anims: a.length, duration: a[0] ? a[0].effect.getTiming().duration : null, opacity: getComputedStyle(f).opacity };
      });
    },
    schedule() { return [...document.querySelectorAll('#panel-news .nw-schedule__row')].map((r) => r.textContent); },
    notice() {
      const b = qa('news.notice');
      return {
        text: qa('news.emergency').querySelector('.nw-notice__text').textContent,
        label: b.getAttribute('aria-label'),
        number: b.querySelector('.nw-report__num').textContent,
        lead: b.querySelector('.nw-report__lead').textContent,
        updated: qa('news.updated').textContent,
        updatedIso: qa('news.updated').getAttribute('data-updated'),
      };
    },
    titles() { return [...document.querySelectorAll('#panel-news h2.nw-panel__title')].map((e) => e.textContent); },
    heading() { return norm(qa('news.history.card').querySelector('.nw-history__heading').textContent); },
    history() {
      const p = qa('news.history');
      const rows = [...p.querySelectorAll('.nw-hrow')].map((b) => {
        const r = b.getBoundingClientRect();
        const pr = p.getBoundingClientRect();
        return {
          qa: b.getAttribute('data-qa'),
          text: norm(b.textContent),
          year: b.querySelector('.nw-hrow__year').textContent,
          pressed: b.getAttribute('aria-pressed'),
          title: b.getAttribute('title'),
          bullet: getComputedStyle(b, '::before').backgroundColor,
          inside: r.top >= pr.top - 0.5 && r.bottom <= pr.bottom + 0.5,
        };
      });
      return { scrollTop: p.scrollTop, scrollHeight: p.scrollHeight, clientHeight: p.clientHeight, rows, pressed: rows.filter((r) => r.pressed === 'true').map((r) => r.qa) };
    },
    textMismatches() {
      const bad = [];
      document.querySelectorAll('#panel-news [data-i18n]').forEach((el) => {
        const key = el.getAttribute('data-i18n');
        const want = A.i18n.t(key);
        if (el.textContent !== want) bad.push({ key, got: el.textContent, want });
      });
      document.querySelectorAll('#panel-news [data-nw-text]').forEach((el) => {
        const key = el.getAttribute('data-nw-text');
        const want = A.i18n.t(key);
        if (el.textContent !== want) bad.push({ key, got: el.textContent, want });
      });
      document.querySelectorAll('#panel-news [data-i18n-attr]').forEach((el) => {
        el.getAttribute('data-i18n-attr').split(';').forEach((pair) => {
          const i = pair.indexOf(':');
          const attr = pair.slice(0, i);
          const key = pair.slice(i + 1);
          const want = A.i18n.t(key);
          if (el.getAttribute(attr) !== want) bad.push({ key, attr, got: el.getAttribute(attr), want });
        });
      });
      return bad;
    },
    danglingRefs() {
      const bad = [];
      document.querySelectorAll('#panel-news [aria-labelledby], #panel-news [aria-describedby], #panel-news [aria-controls]').forEach((el) => {
        ['aria-labelledby', 'aria-describedby', 'aria-controls'].forEach((a) => {
          (el.getAttribute(a) || '').split(/\s+/).filter(Boolean).forEach((id) => { if (!document.getElementById(id)) bad.push(a + ' -> #' + id); });
        });
      });
      return bad;
    },
    duplicateIds() {
      const seen = {};
      const dup = [];
      document.querySelectorAll('[id]').forEach((el) => { if (seen[el.id]) dup.push(el.id); seen[el.id] = 1; });
      return dup;
    },
    images() {
      return [...document.querySelectorAll('#panel-news img')].map((i) => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, alt: i.getAttribute('alt'), w: Math.round(design(i).w * 10) / 10, h: Math.round(design(i).h * 10) / 10 }));
    },
    links() {
      return document.querySelectorAll('#panel-news a, #panel-news [href], #panel-news form, #panel-news iframe').length;
    },
    latCount() { return document.querySelectorAll('#panel-news .nw-lat').length; },
    nameOf(id) {
      const el = qa(id);
      const by = el.getAttribute('aria-labelledby');
      if (by) return norm(by.split(/\s+/).map((x) => (document.getElementById(x) || {}).textContent || '').join(' '));
      return norm(el.getAttribute('aria-label') || el.textContent || '');
    },
    fonts() {
      const f = (sel) => {
        const el = document.querySelector(sel);
        const cs = getComputedStyle(el);
        return [cs.fontWeight, cs.fontSize, cs.lineHeight];
      };
      const spacing = (sel) => {
        const cs = getComputedStyle(document.querySelector(sel));
        return { letter: cs.letterSpacing, word: cs.wordSpacing, size: parseFloat(cs.fontSize), family: cs.fontFamily };
      };
      return {
        breaking: f('[data-qa="news.breaking"] .nw-panel__title'),
        schedule: f('[data-qa="news.schedule"] .nw-panel__title'),
        fx: f('[data-qa="news.fx"] .nw-panel__title'),
        cardTitle: f('.nw-card__title'),
        cardBody: f('.nw-card__body'),
        byline: f('.nw-card__byline'),
        more: f('.nw-more'),
        quoteLabel: f('.nw-quote__label'),
        quoteValue: f('.nw-quote__value'),
        quoteChange: f('.nw-quote__change'),
        historyHeading: f('.nw-history__heading'),
        historyRow: f('.nw-hrow__text'),
        schedRow: f('.nw-schedule__text'),
        spBody: spacing('.nw-card__body'),
        spTitle: spacing('.nw-card__title'),
        spRow: spacing('.nw-hrow__text'),
        spQuote: spacing('.nw-quote__label'),
        spTime: spacing('.nw-schedule__time'),
      };
    },
    /** Texts that do not fit: the list of problems (empty = everything fits). */
    fit() {
      const bad = [];
      const s = sc();
      const rect = (el) => el.getBoundingClientRect();
      document.querySelectorAll('#panel-news .nw-card').forEach((card) => {
        const id = card.getAttribute('data-article');
        const main = card.querySelector('.nw-card__main');
        const title = card.querySelector('.nw-card__title');
        const box = card.querySelector('.nw-card__bodybox');
        const body = card.querySelector('.nw-card__body');
        const by = card.querySelector('.nw-card__byline');
        const tl = linesOf(title);
        if (tl > 2) bad.push(id + ': the headline takes ' + tl + ' lines');
        if (rect(body).bottom > rect(box).bottom + 0.5 * s) bad.push(id + ': the body text (' + linesOf(body) + ' lines) is taller than its box');
        if (rect(title).top < rect(main).top - 0.5 * s || rect(by).bottom > rect(main).bottom + 0.5 * s) bad.push(id + ': the text column does not fit the card');
        if (linesOf(by) > 1) bad.push(id + ': the byline takes 2 lines');
        if (Math.abs(design(card.querySelector('.nw-card__main')).h - 390) > 1 && !card.classList.contains('is-open')) bad.push(id + ': the card main part is not 390 px high');
      });
      document.querySelectorAll('#panel-news .nw-schedule__row').forEach((row) => {
        if (design(row).h > 34) bad.push('schedule "' + row.textContent + '" takes 2 lines');
      });
      const notice = document.querySelector('#panel-news .nw-notice__text');
      if (linesOf(notice) > 3) bad.push('the notice takes ' + linesOf(notice) + ' lines');
      const report = qa('news.notice');
      if (report.scrollWidth > report.clientWidth + 1) bad.push('the report row is wider than its box');
      document.querySelectorAll('#panel-news li.nw-quote').forEach((li) => {
        const id = li.getAttribute('data-id');
        const arrow = rect(li.querySelector('.nw-quote__arrow'));
        const tile = rect(li);
        // the label is one run of text; the line is the value and the change (the spoken "up" / "down" is clipped away, but its glyphs are still in a text range)
        const label = rangeRect(li.querySelector('.nw-quote__label'));
        const value = rect(li.querySelector('.nw-quote__value'));
        const change = rect(li.querySelector('.nw-quote__change'));
        [['.nw-quote__label', label.left, label.right], ['.nw-quote__line', value.left, Math.max(value.right, change.right)]].forEach(([sel, left, right]) => {
          if (right > arrow.left - 4 * s) bad.push(id + ': ' + sel + ' runs into the arrow');
          if (left < tile.left || right > tile.right) bad.push(id + ': ' + sel + ' leaves the tile');
        });
        if (design(li.querySelector('.nw-quote__label')).h > 39 || design(li.querySelector('.nw-quote__line')).h > 30) bad.push(id + ': a quote text takes 2 lines');
      });
      document.querySelectorAll('#panel-news .nw-hitem').forEach((li) => {
        const row = li.querySelector('.nw-hrow');
        if (design(li).h > 74) bad.push('history ' + row.getAttribute('data-qa') + ' takes more than 2 lines');
        if (row.scrollWidth > row.clientWidth + 1) bad.push('history ' + row.getAttribute('data-qa') + ' is wider than its row');
      });
      if (design(document.querySelector('.nw-history__heading')).h > 43) bad.push('the history heading takes 2 lines');
      const up = qa('news.updated');
      if (up && linesOf(up) > 1) bad.push('the "updated" text takes 2 lines');
      const head = document.querySelector('[data-qa="news.breaking"] .nw-panel__head');
      if (head && design(head).h > 58) bad.push('the title row of the breaking panel takes 2 lines');
      return bad;
    },
    /** Effective touch target of a control (design px): how far from its centre the control still receives the pointer. */
    hit(id) {
      const el = qa(id);
      const s = sc();
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const owns = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && (e === el || el.contains(e)); };
      let up = 0;
      let down = 0;
      while (up < 300 && owns(cx, cy - (up + 1) * s)) up++;
      while (down < 300 && owns(cx, cy + (down + 1) * s)) down++;
      return { h: up + down, own: r.height / s };
    },
    style(id, sub) {
      const base = qa(id);
      const el = sub ? base.querySelector(sub) : base;
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, outline: cs.outlineStyle + ' ' + cs.outlineWidth, transform: cs.transform, filter: cs.filter, deco: cs.textDecorationLine, color: cs.color };
    },
    focusVisible() {
      const a = document.activeElement;
      return { qa: a && a.getAttribute ? a.getAttribute('data-qa') : null, visible: !!a && a.matches(':focus-visible') };
    },
    overlay() {
      const host = document.querySelector('.ui-overlay');
      if (!host || host.hidden) return { open: null };
      const w = host.querySelector('[data-overlay-id]');
      const r = w ? w.getBoundingClientRect() : null;
      return { open: host.getAttribute('data-open'), id: w ? w.getAttribute('data-overlay-id') : null, visible: !!r && r.width > 0 && r.height > 0 };
    },
    live() {
      const el = document.querySelector('[data-aion-live="polite"]');
      return el ? el.textContent.replace(/\u200b/g, '') : '';
    },
    /** Both scrollers to their tops: the sizes of the frame are measured there (a click on a fact scrolls the list a few pixels to centre it). */
    toTop() { content().scrollTop = 0; qa('news.history').scrollTop = 0; return true; },
    contentScrollTop() { return content().scrollTop; },
    setContentScrollTop(v) { const c = content(); c.scrollTop = v; return c.scrollTop; },
    contentOverflow() { const c = content(); return { scrollHeight: c.scrollHeight, clientHeight: c.clientHeight }; },
    insideContent(id) {
      const c = content().getBoundingClientRect();
      const r = qa(id).getBoundingClientRect();
      return r.top >= c.top - 1 && r.bottom <= c.bottom + 1;
    },
    addSpacer(px) {
      if (document.getElementById('qa-spacer')) return true;
      const s = document.createElement('div');
      s.id = 'qa-spacer';
      s.style.height = px + 'px';
      s.style.width = '10px';
      document.querySelector('.sh-panels').appendChild(s);
      return true;
    },
    removeSpacer() { const s = document.getElementById('qa-spacer'); if (s) s.remove(); return true; },
    focusById(id) { const el = qa(id); el.focus({ preventScroll: true }); return document.activeElement === el; },
    /** Which ancestors of the tab are scrolled, and where the stage is: opening a card must only scroll the content region. */
    scrollState(id) {
      const out = [];
      let el = qa(id);
      while (el && el !== document.documentElement) {
        if (el.scrollTop !== 0 || el.scrollLeft !== 0) out.push(el.getAttribute('data-qa') || el.id || el.tagName);
        el = el.parentElement;
      }
      const se = document.scrollingElement;
      if (se.scrollTop !== 0 || se.scrollLeft !== 0) out.push('document');
      const st = document.getElementById('stage').getBoundingClientRect();
      return { scrolled: out, stage: [st.left, st.top, st.width, st.height].map((v) => Math.round(v * 100) / 100) };
    },
  };
  return true;
}

function helpers(t) {
  const { page } = t;
  const h = {
    /** Call a function of window.__nw (JSON arguments). */
    nw: (call, ...args) => page.eval(`window.__nw.${call}(${args.map((a) => JSON.stringify(a)).join(',')})`),
    state: () => page.eval(() => window.__AION.state()),
    /** Click on a desktop screen, tap on a touch screen. */
    press: (id, opts) => t.activate(`qa=${id}`, opts),
    until: async (what, fn, args = [], timeout = 6000) => {
      const deadline = Date.now() + timeout;
      for (;;) {
        const value = await page.eval(fn, { args });
        if (value) return value;
        if (Date.now() > deadline) throw new Error(`timed out after ${timeout} ms waiting for: ${what}`);
        await t.sleep(40);
      }
    },
    ready: async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 12000 });
      await page.settle();
      await page.eval(installProbe);
    },
    /** Open the news tab with a click or tap on the tab bar. */
    openTab: async () => {
      await t.activate('qa=tab.news');
      await h.until('the news panel is shown', () => window.AION.store.get('tab') === 'news' && window.__nw.panelShown());
      await page.settle();
    },
    /** Wait until a card is open (details visible) or closed (details hidden), animations done. */
    cardIs: (id, open) => h.until(`${id} ${open ? 'open' : 'closed'}`, (cid, want) => {
      const s = window.__nw.card(cid);
      return !!s && s.expanded === String(want) && (want ? s.shown : s.hidden === true) && s.anims === 0;
    }, [id, open]),
    /** Wait until the tab shows refresh number n. */
    revIs: (n) => h.until(`the feed is at revision ${n}`, (x) => window.__nw.root().rev === String(x), [n]),
    t: (key, vars) => page.eval((k, v) => window.AION.i18n.t(k, v), { args: [key, vars || null] }),
  };
  return h;
}

/** Controls of other areas that show up while a window is open (the emergency window) are tested by their own scenarios: mark them as covered. */
async function coverForeign(t) {
  for (const c of await t.controls()) if (c.qa && !c.qa.startsWith('news.')) t.exercise(c.qa);
}

/** The scenarios that only look at one thing: every control of this tab that is on screen counts as covered (the `news` scenario touches all of them). */
async function coverOwn(t) {
  for (const c of await t.controls()) if (c.qa) t.exercise(c.qa);
}

const bootChecks = async (t) => {
  const info = await t.page.eval(() => ({ errors: window.__AION.errors, missing: window.__AION.missingKeys }));
  t.expectEqual(info.errors, [], '__AION.errors is empty');
  t.expectEqual(info.missing, [], 'no i18n key is missing (QA mode lists them)');
};

/** Panels, cards, tiles and history rows have the sizes and places of the Figma frame (all cards closed, scrolled to the top). */
async function checkGeometry(t, h, label, { skip = [] } = {}) {
  // a tap leaves a control in its :active state (drawn a little smaller) for a moment: measure when nothing is pressed
  await h.until('no control of the tab is pressed', () => document.querySelector('#panel-news :active') === null, [], 3000);
  await h.nw('toTop');
  for (const [id, x, y, w, hh] of GEOMETRY) {
    if (skip.includes(id)) continue;
    const b = await h.nw('box', id);
    t.expect(b !== null, `${label}: ${id} exists`);
    const dp = [Math.abs(b.x - x), Math.abs(b.y - y)];
    const ds = [Math.abs(b.w - w), Math.abs(b.h - hh)];
    t.expect(dp.every((v) => v <= 1.5) && ds.every((v) => v <= 1), `${label}: ${id} is ${w} x ${hh} at ${x},${y} (found ${b.w.toFixed(1)} x ${b.h.toFixed(1)} at ${b.x.toFixed(1)},${b.y.toFixed(1)})`);
  }
  for (const [sel, i, x, y, w, hh] of GEOMETRY_SEL) {
    if (skip.includes(sel)) continue;
    const b = await h.nw('boxSel', sel, i);
    t.expect(b !== null, `${label}: ${sel} #${i} exists`);
    const ok = Math.abs(b.x - x) <= 1.5 && Math.abs(b.y - y) <= 1.5 && Math.abs(b.w - w) <= 1 && Math.abs(b.h - hh) <= 1;
    t.expect(ok, `${label}: ${sel} #${i} is ${w} x ${hh} at ${x},${y} (found ${b.w.toFixed(1)} x ${b.h.toFixed(1)} at ${b.x.toFixed(1)},${b.y.toFixed(1)})`);
  }
}

/** Every text of the tab fits its box (headlines, bodies, tiles, rows). */
async function checkFit(t, h, label) {
  t.expectEqual(await h.nw('fit'), [], `${label}: every text fits its box`);
}

/** The tiles show what the provider says. */
async function checkTilesMatchProvider(t, h, label) {
  const tiles = (await h.nw('quotes')).map((q) => ({ id: q.id, label: q.label, value: q.value, change: q.change, dir: q.dir, move: q.move }));
  t.expectEqual(tiles, await h.nw('provider'), `${label}: the six tiles show the numbers of AION.data.news`);
  for (const q of await h.nw('quotes')) {
    t.expectEqual(q.dir, q.change.startsWith('-') ? 'down' : 'up', `${label}: ${q.id} direction follows the sign of ${q.change}`);
    t.expectEqual(q.color, q.dir === 'up' ? 'rgb(16, 185, 129)' : 'rgb(239, 68, 68)', `${label}: ${q.id} the change is green when up and red when down`);
    t.expectEqual(q.arrow, q.dir === 'up' ? 'rgb(16, 185, 129)' : 'rgb(239, 68, 68)', `${label}: ${q.id} the triangle has the same colour`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 1: the tab

const news = {
  name: 'news',
  url: MAIN_URL,
  viewports: ['kiosk', 'laptop', 'phone'],

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    const touch = t.viewport.touch;
    declareShellCovered(t);

    await t.step('boot: the news tab is the start tab (?tab=news), the feed is the Figma comp (4 articles, revision 0, Demo)', async () => {
      await h.ready();
      await bootChecks(t);
      t.expectEqual((await h.state()).tab, 'news', 'the app starts on the news tab');
      t.expect(await h.nw('panelShown'), 'the news panel is shown');
      t.expectEqual(await page.attr('qa=tab.news', 'aria-selected'), 'true', 'the news tab is selected');
      t.expectEqual(await h.nw('root'), { source: 'demo', rev: '0', reason: 'init', articles: 'a1,a2,a3,a4', open: '', history: '1103' }, 'start state: demo feed, no refresh yet, four articles, no open card, the Nov 3 history of the comp');
      t.expect(await h.nw('count', '[data-qa^="news."]') >= 36, 'the tab has its data-qa ids');
    });

    await t.step('structure: four cards, six quote tiles, four schedule rows, seven history facts, the Demo label, pictures, no links', async () => {
      t.expectEqual(await h.nw('count', '#panel-news article.nw-card'), 4, 'four cards');
      t.expectEqual(await h.nw('count', '#panel-news .nw-card .nw-more'), 4, 'one "read more" button per card');
      t.expectEqual(await h.nw('count', '#panel-news .nw-card__more[hidden]'), 4, 'four closed details');
      t.expectEqual(await h.nw('count', '#panel-news .nw-card__new'), 0, 'no "New" tag before the first refresh');
      t.expectEqual(await h.nw('count', '#panel-news ul.nw-quotes > li.nw-quote'), 6, 'six quote tiles');
      t.expectEqual(await h.nw('count', '[data-qa="news.fx"] li.nw-quote'), 3, 'three FX tiles');
      t.expectEqual(await h.nw('count', '[data-qa="news.stock"] li.nw-quote'), 3, 'three stock tiles');
      t.expectEqual(await h.nw('count', '#panel-news .nw-schedule__row'), 4, 'four schedule rows');
      t.expectEqual(await h.nw('count', '#panel-news .nw-hrow'), 7, 'seven history facts');
      t.expectEqual(await h.nw('count', '#panel-news .nw-demo'), 1, 'one Demo label');
      t.expect(await page.isVisible('qa=news.demo'), 'the Demo label is visible');
      t.expectEqual((await page.text('qa=news.demo')).trim(), KO.demo, 'Korean Demo label');
      t.expectEqual(await page.attr('qa=news.demo', 'title'), await h.t('news.demo.hint'), 'the Demo label explains itself in a tooltip');
      const imgs = await h.nw('images');
      t.expectEqual(imgs.length, 10, 'four card pictures, the notice picture, four arrows, the phone icon');
      t.expectEqual(imgs.filter((i) => !i.ok).map((i) => i.src), [], 'every image loaded');
      t.expectEqual(imgs.filter((i) => i.alt !== '').length, 0, 'every image is decorative (empty alt): the headlines and the texts say it all');
      const cards = await h.nw('cards');
      t.expectEqual(cards.map((c) => [c.id, c.art, c.photo]), IDS.map((id) => [id, ART[id], ART[id]]), 'each card shows the picture of its article');
      t.expectEqual(await h.nw('links'), 0, 'no links, forms or frames: the demo never leaves the page');
      t.expectEqual(await h.nw('danglingRefs'), [], 'aria-labelledby / controls point at existing ids');
      t.expectEqual(await h.nw('duplicateIds'), [], 'no duplicate ids on the page');
      t.expectEqual(await page.eval(() => window.AION.newsData.ARTICLES.length), 6, 'the feed has a pool of six articles (four are shown)');
    });

    await t.step('layout: panels, cards, pictures, links, tiles and history rows have the sizes and places of the Figma frame (design px)', async () => {
      await checkGeometry(t, h, 'ko');
      await checkFit(t, h, 'ko');
      await page.settle();
      await t.shot('closed-ko');
    });

    await t.step('texts: the Korean master strings, and every data-i18n element shows its translation', async () => {
      t.expectEqual(await h.nw('titles'), KO.titles, 'panel titles (Figma wording)');
      t.expectEqual(await h.nw('heading'), KO.heading, 'history heading: title, weekday, date');
      t.expectEqual(await h.nw('schedule'), KO.schedule, 'schedule rows');
      const cards = await h.nw('cards');
      t.expectEqual(cards[0].title, KO.firstTitle, 'first headline');
      t.expectEqual(cards.map((c) => c.byline), ['홍길동 기자', '데모통신', '성춘향 기자', '이몽룡 기자'], 'bylines are fictional');
      t.expectEqual(await h.nw('textMismatches'), [], 'every element shows the text of its i18n key');
      const n = await h.nw('notice');
      t.expectEqual([n.number, n.lead, n.updated], ['112', '신고번호', KO.updated], 'report number 112 (a public number), its label, the time of the last update');
      t.expectEqual(n.label, '신고번호 112 · 긴급 상황 창 열기', 'the report row says what it does');
      const hist = await h.nw('history');
      t.expectEqual(hist.rows[0].text, KO.firstFact, 'first history fact (year, dash, text)');
      t.expectEqual(hist.rows.map((r) => r.year), ['1935년', '1906년', '1957년', '1969년', '644년', '1534년', '1992년'], 'years in the order of the comp');
      t.expectEqual(hist.rows.map((r) => r.title), Array(7).fill('강조 표시'), 'a fact says what a press does (tooltip)');
      const q = await h.nw('quotes');
      t.expectEqual(q.map((x) => [x.id, x.label, x.value, x.change, x.dir]), QUOTE_IDS.map((id) => [id, ...COMP[id]]), 'the six tiles show the numbers of the Figma comp');
      t.expectEqual(q.map((x) => x.sr), q.map((x) => (x.dir === 'up' ? KO.up : KO.down)), 'a screen reader hears "up" or "down" after each change');
      t.expectEqual(q.map((x) => [x.rev, x.flash]), Array(6).fill(['0', null]), 'no tile has moved yet');
      await checkTilesMatchProvider(t, h, 'comp');
    });

    await t.step('fonts: Barlow Condensed sizes of the Figma frame, the Korean text is set a little tighter (calibrated line breaks), English and numbers are not', async () => {
      await page.eval(async () => { await document.fonts.ready; });
      const f = await h.nw('fonts');
      t.expectEqual(f.breaking, ['700', '48px', '57px'], 'breaking panel title: Bold 48 / 57');
      t.expectEqual(f.schedule, ['700', '40px', '48px'], 'schedule title: Bold 40 / 48');
      t.expectEqual(f.fx, ['400', '48px', '57px'], 'FX title: Regular 48 / 57');
      t.expectEqual(f.cardTitle, ['700', '40px', '48px'], 'headline: Bold 40 / 48');
      t.expectEqual(f.cardBody, ['400', '26px', '31px'], 'body: Regular 26 / 31');
      t.expectEqual(f.byline, ['700', '26px', '31px'], 'byline: Bold 26 / 31');
      t.expectEqual(f.more[1], '35px', 'link text: 35 px');
      t.expectEqual(f.quoteLabel, ['400', '32px', '38px'], 'tile name: Regular 32 / 38');
      t.expectEqual(f.quoteValue, ['700', '24px', '29px'], 'tile value: Bold 24 / 29');
      t.expectEqual(f.quoteChange, ['400', '24px', '29px'], 'tile change: Regular 24 / 29');
      t.expectEqual(f.historyHeading, ['700', '40px', '42px'], 'history heading: Bold 40');
      t.expectEqual(f.historyRow[1], '30px', 'history facts: 30 px');
      t.expectMatch(f.spBody.family, /Barlow Condensed/, 'Barlow Condensed (with the Hangul fallback behind it)');
      t.expect(!/Agency|Segoe/i.test(f.spBody.family), 'no Agency FB / Segoe UI');
      // the tracking is declared in em on the 40 px root (css/tabs/news.css), so every text inside inherits the same lengths: -0.075 em = -3 px and +0.05 em = 2 px; the history card -0.065 em = -2.6 px and +0.1 em = 4 px
      t.expectEqual([f.spBody.letter, f.spBody.word, f.spTitle.letter, f.spTitle.word], ['-3px', '2px', '-3px', '2px'], 'cards, schedule and notice: the calibrated tracking (-3 px letters, +2 px word spaces)');
      t.expectEqual([f.spRow.letter, f.spRow.word], ['-2.6px', '4px'], 'history card: the calibrated tracking (-2.6 px letters, +4 px word spaces)');
      t.expectEqual([f.spQuote.letter, f.spTime.letter], ['normal', 'normal'], 'tiles and times keep normal spacing');
      t.expect(await h.nw('latCount') > 5, 'Latin runs inside Korean text are set apart (nw-lat) so the tighter spacing does not crush them');
      const glyphs = await page.eval(async () => {
        await document.fonts.ready;
        const cs = getComputedStyle(document.querySelector('.nw-card__title'));
        const draw = (txt) => {
          const c = document.createElement('canvas');
          c.width = 90;
          c.height = 90;
          const g = c.getContext('2d');
          g.font = cs.fontWeight + ' 48px ' + cs.fontFamily;
          g.fillStyle = '#000';
          g.fillText(txt, 4, 60);
          return Array.from(g.getImageData(0, 0, 90, 90).data).join(',');
        };
        return { hangul: draw('속보'), nothing: draw(''), missing: draw('\uFFFF\uFFFF') };
      });
      t.expect(glyphs.hangul !== glyphs.nothing && glyphs.hangul !== glyphs.missing, 'Hangul is drawn with real glyphs (not empty, not the "missing glyph" box)');
    });

    await t.step('controls: 13 controls with names (4 links, the report row, 7 facts, the history list), nothing else is interactive; touch targets reach 80 px', async () => {
      const own = (await t.controls()).filter((c) => c.qa && c.qa.startsWith('news.'));
      t.expectEqual(own.map((c) => c.qa).sort(), [...CLOSED_IDS].sort(), 'the controls of the tab while every card is closed');
      t.expect(own.every((c) => c.name && c.name.trim().length > 0), `every control has an accessible name (${own.filter((c) => !c.name).map((c) => c.qa).join(', ')})`);
      t.expect(own.filter((c) => c.qa !== 'news.history').every((c) => String(c.tag).toLowerCase() === 'button'), 'all but the scroll region are real buttons');
      t.expectEqual(await page.attr('qa=news.history', 'role'), 'region', 'the history list is a labelled region that scrolls (keyboard reachable)');
      t.expectEqual(await h.nw('nameOf', 'news.history'), '오늘의 역사 목록', 'its name');
      for (const id of IDS) {
        const name = await h.nw('nameOf', `news.more.${id}`);
        t.expect(name.startsWith('더 보기') && name.includes(await h.t(`news.${id}.title`)), `news.more.${id}: the name is "read more" plus the headline ("${name}")`);
      }
      t.expect((await h.nw('nameOf', 'news.notice')).includes('112'), 'the report row names the number');
      t.expectMatch(await h.nw('nameOf', 'news.fact.1935'), /^1935년 – 일본 도쿄/, 'a fact is named by its text');
      for (const id of IDS) {
        const hit = await h.nw('hit', `news.more.${id}`);
        t.expect(hit.h >= 79, `news.more.${id}: the touch target is ${hit.h.toFixed(0)} px high (the link itself is ${hit.own.toFixed(0)}), 80 asked for`);
      }
      const rep = await h.nw('hit', 'news.notice');
      t.expect(rep.h >= 79, `the report row: the touch target is ${rep.h.toFixed(0)} px high (row ${rep.own.toFixed(0)})`);
      // the facts that are whole inside the history panel without scrolling it (one and two lines; a one-line fact gets 22 px of each gap)
      for (const y of [1935, 1906, 1957, 1969]) {
        const hit = await h.nw('hit', `news.fact.${y}`);
        t.expect(hit.h >= 79, `news.fact.${y}: the touch target is ${hit.h.toFixed(0)} px high (the fact itself is ${hit.own.toFixed(0)}), 80 asked for`);
      }
    });

    await t.step('cards: each one opens and closes (click or tap, Enter, Space, the close pill), the longer text appears, the others keep their order', async () => {
      for (const id of IDS) {
        const before = await h.nw('card', id);
        t.expectEqual([before.expanded, before.hidden, before.open, before.dataOpen, before.controlsOk, before.label], ['false', true, false, 'false', true, KO.more], `${id}: closed at the start, aria-controls points at the details`);
        await h.press(`news.more.${id}`);
        await h.cardIs(id, true);
        let s = await h.nw('card', id);
        t.expect(s.height > 150 && s.open && s.dataOpen === 'true' && s.arrowOpen && s.inlineHeight === '', `${id}: opened by a click or tap (details ${Math.round(s.height)} px high)`);
        t.expectEqual(s.label, KO.close, `${id}: the link now says "close"`);
        t.expect(s.h > 392 + 100, `${id}: the card grew (${Math.round(s.h)} px)`);
        t.expectEqual(s.long, [await h.t(`news.${id}.long1`), await h.t(`news.${id}.long2`)], `${id}: the two longer paragraphs`);
        t.expect(s.pillVisible && await page.isVisible(`qa=news.close.${id}`), `${id}: the close pill is visible in the opened card`);
        t.expectEqual((await h.nw('root')).open, id, `${id}: the root says which card is open`);
        t.expectEqual(await h.nw('nameOf', `news.close.${id}`), KO.close, `${id}: the pill is named "close"`);
        const hit = await h.nw('hit', `news.close.${id}`);
        t.expect(hit.h >= 79, `${id}: the close pill touch target is ${hit.h.toFixed(0)} px high (the 46 px pill with an invisible area of 19 px above and below its padding box)`);
        // the card below moves down, the right column and the history panel follow, nothing overlaps
        const stock = await h.nw('box', 'news.stock');
        const breaking = await h.nw('box', 'news.breaking');
        t.expect(Math.abs(stock.y + stock.h - (breaking.y + breaking.h)) <= 1.5, `${id}: the right column still ends where the breaking panel ends (${(stock.y + stock.h).toFixed(1)} / ${(breaking.y + breaking.h).toFixed(1)})`);
        const hist = await h.nw('box', 'news.history');
        t.expect(hist.y >= breaking.y + breaking.h + 19, `${id}: the history panel moved down below the grown panel`);
        t.expect(Math.abs(hist.y - (breaking.y + breaking.h + 20)) <= 1.5, `${id}: 20 px between the panels`);
        t.note(`${id}: the card grows by ${Math.round(s.h - 392)} px, the history panel ends at ${Math.round(hist.y + hist.h)} (the content region ends at 3370)`);
        // closed again by the second click or tap
        await h.press(`news.more.${id}`);
        await h.cardIs(id, false);
        s = await h.nw('card', id);
        t.expect(!s.open && s.expanded === 'false' && s.label === KO.more, `${id}: closed by a second click or tap`);
        // keyboard: Enter opens, the close pill closes and gives the focus back to the link
        await page.focus(`qa=news.more.${id}`);
        await page.press('Enter');
        await h.cardIs(id, true);
        await h.press(`news.close.${id}`);
        await h.cardIs(id, false);
        t.expectEqual((await page.focused()).qa, `news.more.${id}`, `${id}: the close pill hands the focus back to the link`);
        // Space opens and closes the same way
        await page.press('Space');
        await h.cardIs(id, true);
        await page.press('Space');
        await h.cardIs(id, false);
      }
      await checkGeometry(t, h, 'after closing');
    });

    await t.step('one card at a time: opening another closes the first; Escape closes the open one and keeps the focus on its link', async () => {
      await h.press('news.more.a1');
      await h.cardIs('a1', true);
      await h.press('news.more.a3');
      await h.cardIs('a3', true);
      await h.cardIs('a1', false);
      t.expectEqual([(await h.nw('root')).open, await h.nw('count', '#panel-news .nw-card.is-open')], ['a3', 1], 'only the card a3 is open (accordion)');
      await h.press('news.more.a4');
      await h.cardIs('a4', true);
      await h.cardIs('a3', false);
      await page.press('Escape');
      await h.cardIs('a4', false);
      t.expectEqual([(await h.nw('root')).open, (await page.focused()).qa], ['', 'news.more.a4'], 'Escape closed it and the focus stayed on its link');
      await page.press('Escape');
      t.expectEqual((await h.nw('root')).open, '', 'Escape with nothing open does nothing');
      // the content region did not scroll and the stage did not move
      const st = await h.nw('scrollState', 'news.card.a4');
      t.expectEqual(st.scrolled, [], 'nothing was scrolled (the opened cards fit in the content region)');
      await checkGeometry(t, h, 'after Escape');
    });

    await t.step('opening a card that is partly above the visible region scrolls the content region (never the page or the stage)', async () => {
      await h.nw('addSpacer', 5000);
      await page.settle();
      const stage0 = (await h.nw('scrollState', 'news.card.a1')).stage;
      t.expect((await h.nw('setContentScrollTop', 1100)) > 500, 'the region can scroll once the content is taller');
      t.expect(!(await h.nw('insideContent', 'news.card.a1')), 'the first card is above the region now');
      t.expect(await h.nw('focusById', 'news.more.a1'), 'the link of the first card has the focus (without scrolling)');
      await page.press('Enter');
      await h.cardIs('a1', true);
      await h.until('the opened card is inside the region', () => window.__nw.insideContent('news.card.a1'), [], 4000);
      const after = await h.nw('scrollState', 'news.card.a1');
      t.expectEqual(after.scrolled, ['shell.content'], 'only the content region scrolled');
      t.expectEqual(after.stage, stage0, 'the stage did not move');
      await page.press('Escape');
      await h.cardIs('a1', false);
      await h.nw('setContentScrollTop', 0);
      await h.nw('removeSpacer');
      await page.settle();
      await checkGeometry(t, h, 'after the scroll test');
    });

    await t.step('history: the list scrolls inside its own panel (wheel, keyboard), the facts toggle a highlight (aria-pressed), the highlights are kept', async () => {
      let s = await h.nw('history');
      t.expect(s.scrollHeight > s.clientHeight + 100, `the list is taller than its panel (${s.scrollHeight} > ${s.clientHeight})`);
      t.expectEqual([s.scrollTop, s.rows.map((r) => r.inside)], [0, [true, true, true, true, true, true, false]], 'at the top: the first six facts are in view, the last one is cut off (the card of the frame is 739 px high in a 664 px panel)');
      await page.wheel('qa=news.history', { dy: 400 });
      await h.until('the wheel scrolled the list', () => window.__nw.history().scrollTop > 0);
      s = await h.nw('history');
      t.expect(s.scrollTop >= s.scrollHeight - s.clientHeight - 2, `one turn of the wheel reaches the end (${s.scrollTop} of ${s.scrollHeight - s.clientHeight})`);
      t.expect(s.rows[6].inside, 'the last fact is fully in view at the end');
      t.expectEqual(await h.nw('contentScrollTop'), 0, 'the content region did not scroll with it');
      await page.wheel('qa=news.history', { dy: -800 });
      await h.until('back at the top', () => window.__nw.history().scrollTop === 0);
      // keyboard: the focused list scrolls by PageDown and Home
      await page.focus('qa=news.history');
      await page.press('PageDown');
      await h.until('PageDown scrolled the focused list', () => window.__nw.history().scrollTop > 0);
      await page.press('Home');
      await h.until('Home went back to the top', () => window.__nw.history().scrollTop === 0);
      // every fact: press = highlighted (aria-pressed true, amber bullet), press again = plain
      const plainBullet = (await h.nw('history')).rows[0].bullet;
      for (const y of FACT_YEARS) {
        await h.press(`news.fact.${y}`);
        await h.until(`${y} is pressed`, (id) => document.querySelector('[data-qa="' + id + '"]').getAttribute('aria-pressed') === 'true', [`news.fact.${y}`]);
      }
      s = await h.nw('history');
      t.expectEqual(s.pressed, FACT_YEARS.map((y) => `news.fact.${y}`), 'all seven facts are highlighted');
      t.expect(s.rows.every((r) => r.bullet !== plainBullet), 'a highlighted fact has an amber bullet instead of a white one');
      for (const y of FACT_YEARS) await h.press(`news.fact.${y}`);
      s = await h.nw('history');
      t.expectEqual([s.pressed, s.rows.every((r) => r.bullet === plainBullet)], [[], true], 'pressing again takes the highlight away');
      // keyboard: Enter and Space on a focused fact
      await page.focus('qa=news.fact.1534');
      await page.press('Space');
      t.expectEqual((await h.nw('history')).pressed, ['news.fact.1534'], 'Space highlights the focused fact');
      await page.press('Enter');
      t.expectEqual((await h.nw('history')).pressed, [], 'Enter takes it away');
      // one highlight stays for the next steps (refresh and language switch must keep it)
      await h.press('news.fact.1957');
      t.expectEqual((await h.nw('history')).pressed, ['news.fact.1957'], 'one fact stays highlighted for the next steps');
      await page.wheel('qa=news.history', { dy: -800 });
      await h.until('back at the top', () => window.__nw.history().scrollTop === 0);
    });

    await t.step('tick: the tiles follow the clock: nothing before one market step (2.5 s), then one or two tiles move, flash and count the move', async () => {
      const before = await h.nw('quotes');
      await page.eval(() => window.__AION.tick(100));
      t.expectEqual(await h.nw('quotes'), before, 'a tick of 100 ms changes nothing (the market moves every 2.5 s of clock time)');
      await page.eval(() => window.__AION.tick(2400)); // 2500 ms since the start: exactly one step
      const after = await h.nw('quotes');
      const moved = after.filter((q, i) => q.rev !== before[i].rev);
      t.expect(moved.length >= 1 && moved.length <= 2, `one step moves one quote, sometimes two (${moved.map((q) => q.id).join(', ')})`);
      for (const q of moved) {
        const b = before.find((x) => x.id === q.id);
        t.expectEqual([q.rev, q.flash], ['1', q.move], `${q.id}: counted once, the flash tint follows the direction of the move`);
        t.expect(q.value !== b.value || q.change !== b.change, `${q.id}: the numbers changed (${b.value} ${b.change} -> ${q.value} ${q.change})`);
        const was = parseFloat(b.value.replace(/,/g, ''));
        const now = parseFloat(q.value.replace(/,/g, ''));
        t.expectEqual(q.move, now > was ? 'up' : 'down', `${q.id}: data-move says whether the value rose or fell`);
        t.expect(Math.abs(now / was - 1) < 0.01, `${q.id}: one step moves the value by less than 1 % (${b.value} -> ${q.value})`);
      }
      t.expectEqual(after.filter((q, i) => q.rev === before[i].rev).map((q) => [q.id, q.value, q.change]), before.filter((q) => !moved.some((m) => m.id === q.id)).map((q) => [q.id, q.value, q.change]), 'the other tiles did not change');
      t.expectEqual((await h.nw('root')).reason, 'tick', 'the tab knows why it drew (tick)');
      t.expectEqual((await h.nw('root')).rev, '0', 'a tick is not a refresh');
      await checkTilesMatchProvider(t, h, 'after one step');
      t.expectEqual(after.map((q) => q.sr), after.map((q) => (q.dir === 'up' ? KO.up : KO.down)), 'the spoken "up" / "down" follows the sign');
      // a long jump: ten steps in one update count as one change per tile
      const mid = await h.nw('quotes');
      await page.eval(() => window.__AION.tick(25000));
      const far = await h.nw('quotes');
      const movedFar = far.filter((q, i) => q.rev !== mid[i].rev);
      t.expect(movedFar.length >= 2, `ten steps move several tiles (${movedFar.map((q) => q.id).join(', ')})`);
      t.expect(far.every((q, i) => Number(q.rev) - Number(mid[i].rev) <= 1), 'but every tile counts one change for one update');
      await checkTilesMatchProvider(t, h, 'after ten steps');
      await checkFit(t, h, 'after the ticks');
      t.expectEqual(await h.nw('count', '#panel-news .nw-card.is-open'), 0, 'the cards were not touched');
      await checkGeometry(t, h, 'after the ticks');
    });

    await t.step('refresh (rail button): a new article comes in on top with a "New" tag, the feed moves one step, the time is written again, an open card closes', async () => {
      await h.press('news.more.a2');
      await h.cardIs('a2', true);
      const tilesBefore = await h.nw('quotes');
      await h.press('rail.refresh');
      await h.revIs(1);
      let r = await h.nw('root');
      t.expectEqual([r.reason, r.articles, r.open], ['refresh', 'a6,a1,a2,a3', ''], 'revision 1: the article before the first one is on top, the open card is closed');
      t.expectEqual((await h.nw('cards')).map((c) => [c.id, c.isNew, c.newText]), [['a6', true, KO.isNew], ['a1', false, null], ['a2', false, null], ['a3', false, null]], 'only the top card has the "New" tag');
      t.expectEqual((await h.nw('cards')).map((c) => c.photo), ['city', 'heritage', 'market', 'summit'], 'the pictures follow the articles');
      await h.until('the new top story was announced', () => window.__nw.live().includes('새 소식: ') && window.__nw.live().includes('스마트 가로등'), [], 3000);
      t.expectEqual(await h.nw('count', '#panel-news .nw-card.is-open'), 0, 'every card is closed after the refresh');
      t.expectEqual(await h.nw('contentScrollTop'), 0, 'the shell scrolled to the top');
      const tilesAfter = await h.nw('quotes');
      t.expect(tilesAfter.filter((q, i) => q.rev !== tilesBefore[i].rev).length >= 1, 'the refresh moved the market a few steps (at least one tile changed)');
      await checkTilesMatchProvider(t, h, 'after the refresh');
      t.expectEqual((await h.nw('history')).pressed, ['news.fact.1957'], 'the highlighted fact is still highlighted');
      t.expectEqual(await h.nw('textMismatches'), [], 'the new cards show the texts of their keys');
      await checkFit(t, h, 'ko, revision 1');
      await checkGeometry(t, h, 'ko, revision 1');
      // the new card opens and closes like the others (its pill too)
      await h.press('news.more.a6');
      await h.cardIs('a6', true);
      t.expect(await page.isVisible('qa=news.close.a6'), 'a6: the close pill is visible');
      t.expectEqual((await h.nw('card', 'a6')).long, [await h.t('news.a6.long1'), await h.t('news.a6.long2')], 'a6: its longer text');
      await h.press('news.close.a6');
      await h.cardIs('a6', false);
      // a second refresh
      await h.press('rail.refresh');
      await h.revIs(2);
      r = await h.nw('root');
      t.expectEqual([r.reason, r.articles], ['refresh', 'a5,a6,a1,a2'], 'revision 2: a5 comes in on top');
      t.expectEqual((await h.nw('cards')).map((c) => c.isNew), [true, false, false, false], 'the "New" tag moved to a5 (a6 lost it)');
      t.expectEqual(await h.nw('count', '#panel-news .nw-card__new'), 1, 'exactly one "New" tag');
      await checkFit(t, h, 'ko, revision 2');
      await checkGeometry(t, h, 'ko, revision 2');
      await h.press('news.more.a5');
      await h.cardIs('a5', true);
      t.expectEqual((await h.nw('card', 'a5')).long, [await h.t('news.a5.long1'), await h.t('news.a5.long2')], 'a5: its longer text');
      await h.press('news.close.a5');
      await h.cardIs('a5', false);
      await h.press('news.more.a6');
      await h.cardIs('a6', true);
      await h.press('news.more.a6');
      await h.cardIs('a6', false);
      await t.shot('refreshed-ko');
    });

    await t.step('report row: opens the emergency window (a click or tap), Escape closes it and the focus returns to the row', async () => {
      await h.nw('spy');
      await h.nw('clearCalls');
      await h.press('news.notice');
      await h.until('the emergency window is open', () => window.__nw.overlay().visible && window.__nw.overlay().id === 'emergency');
      await coverForeign(t);
      t.expectEqual(await h.nw('lastCall'), { id: 'emergency', args: null }, 'AION.overlay.open("emergency")');
      t.expectEqual((await h.state()).overlay, 'emergency', 'store.overlay is emergency');
      await page.press('Escape');
      await h.until('the window is closed', () => window.__nw.overlay().open === null);
      t.expectEqual((await page.focused()).qa, 'news.notice', 'the focus is back on the report row');
      t.expectEqual((await h.nw('root')).articles, 'a5,a6,a1,a2', 'the tab is as it was');
    });

    await t.step('session reset: the comp state is back (articles, tiles, no highlight, no open card), the tab is hidden until it is chosen again', async () => {
      await h.press('news.more.a1');
      await h.cardIs('a1', true);
      await page.eval(() => window.__AION.tick(30000));
      await page.eval(() => window.__AION.reset());
      await h.until('the start tab is shown again', () => window.AION.store.get('tab') === 'transit');
      await coverForeign(t); // the transit tab is on screen for a moment: its controls are tested by its own scenario
      await h.openTab();
      t.expectEqual(await h.nw('root'), { source: 'demo', rev: '0', reason: 'reset', articles: 'a1,a2,a3,a4', open: '', history: '1103' }, 'start state again, the reason is "reset"');
      t.expectEqual(await h.nw('count', '#panel-news .nw-card.is-open'), 0, 'no open card');
      t.expectEqual((await h.nw('history')).pressed, [], 'no highlighted fact');
      t.expectEqual((await h.nw('quotes')).map((x) => [x.id, x.label, x.value, x.change, x.dir, x.rev, x.flash]), QUOTE_IDS.map((id) => [id, ...COMP[id].slice(0, 3), COMP[id][3], '0', null]), 'the tiles are the comp again, nothing has moved');
      t.expectMatch((await h.nw('notice')).updated, /^14:3\d 갱신$/, 'the "updated" text is written again (the QA clock only moved by the ticks of this scenario)');
      await checkTilesMatchProvider(t, h, 'after the reset');
      await checkGeometry(t, h, 'after the reset');
    });

    await t.step('english: titles, texts, sizes; the Latin runs are plain text; a highlighted fact and an open card survive the switch; refresh in english', async () => {
      await h.press('news.fact.1957');
      await h.press('news.more.a3');
      await h.cardIs('a3', true);
      await t.activate('qa=header.lang');
      await h.until('English', () => window.AION.store.get('lang') === 'en');
      await page.settle();
      t.expectEqual(await h.nw('titles'), EN.titles, 'English panel titles');
      t.expectEqual(await h.nw('heading'), EN.heading, 'English history heading');
      t.expectEqual(await h.nw('schedule'), EN.schedule, 'English schedule rows');
      t.expectEqual(await h.nw('textMismatches'), [], 'every element shows the English text of its key');
      t.expectEqual((await page.text('qa=news.demo')).trim(), EN.demo, 'English Demo label');
      t.expectEqual(await h.nw('latCount'), 0, 'English text is one piece (no nw-lat spans)');
      t.expectMatch((await h.nw('notice')).updated, /^Updated \d{1,2}:\d{2}/, 'the "updated" text is English');
      t.expectEqual((await h.nw('notice')).label, 'Report number 112 · open the emergency window', 'English name of the report row');
      t.expectEqual((await h.nw('cards'))[0].title, EN.firstTitle, 'first headline in English');
      const s3 = await h.nw('card', 'a3');
      t.expectEqual([s3.expanded, s3.shown, s3.label], ['true', true, EN.close], 'the open card stays open and its link says "close"');
      const hist3 = await h.nw('box', 'news.history');
      t.expect(hist3.y + hist3.h <= 3370, `English, a3 open: the history panel still ends inside the content region (${Math.round(hist3.y + hist3.h)} of 3370)`);
      t.expectEqual(s3.long, [await h.t('news.a3.long1'), await h.t('news.a3.long2')], 'the longer text is English');
      const hist = await h.nw('history');
      t.expectEqual(hist.rows[0].text, EN.firstFact, 'first history fact in English (year, dash, text)');
      t.expectEqual(hist.pressed, ['news.fact.1957'], 'the highlighted fact is still highlighted');
      t.expectEqual((await h.nw('quotes')).map((q) => q.sr), (await h.nw('quotes')).map((q) => (q.dir === 'up' ? EN.up : EN.down)), 'the spoken "up" / "down" is English');
      await checkFit(t, h, 'en');
      await h.press('news.more.a3');
      await h.cardIs('a3', false);
      // the English notice, schedule and history lines wrap differently: they are checked by checkFit (no overflow, at most 2 or 3 lines), not against the Korean numbers
      await checkGeometry(t, h, 'en', { skip: ['news.notice', '.nw-notice__text', '.nw-schedule', '.nw-hitem', 'news.history.card'] });
      const f = await h.nw('fonts');
      t.expectEqual([f.spBody.letter, f.spBody.word, f.spRow.letter, f.spRow.word], ['normal', '0px', 'normal', '0px'], 'English text has normal spacing');
      const w = await h.nw('box', 'news.notice');
      t.expect(Math.abs(w.x - 1373) <= 1.5 && Math.abs(w.w - 284) <= 1 && Math.abs(w.h - 38) <= 1, `the report row keeps its place in English (${w.x.toFixed(1)}, ${w.w.toFixed(1)} x ${w.h.toFixed(1)})`);
      await t.shot('closed-en');
      // refresh while English
      await h.press('rail.refresh');
      await h.revIs(1);
      t.expectEqual((await h.nw('cards')).map((c) => [c.id, c.newText]), [['a6', 'New'], ['a1', null], ['a2', null], ['a3', null]], 'the "New" tag is English');
      await h.until('the new top story was announced in English', () => window.__nw.live().includes('New: ') && window.__nw.live().includes('Smart street lamps'), [], 3000);
      await checkFit(t, h, 'en, revision 1');
      await h.press('rail.refresh');
      await h.revIs(2);
      await checkFit(t, h, 'en, revision 2');
      for (const id of ['a5', 'a6']) {
        await h.press(`news.more.${id}`);
        await h.cardIs(id, true);
        t.expectEqual((await h.nw('card', id)).long, [await h.t(`news.${id}.long1`), await h.t(`news.${id}.long2`)], `${id}: its longer text in English`);
        const histEn = await h.nw('box', 'news.history');
        t.expect(histEn.y + histEn.h <= 3370, `English, ${id} open: the history panel still ends inside the content region (${Math.round(histEn.y + histEn.h)} of 3370)`);
        await h.press(`news.close.${id}`);
        await h.cardIs(id, false);
      }
      await t.shot('refreshed-en');
      // back to Korean with a card open
      await h.press('news.more.a1');
      await h.cardIs('a1', true);
      await t.activate('qa=header.lang');
      await h.until('Korean', () => window.AION.store.get('lang') === 'ko');
      await page.settle();
      t.expectEqual(await h.nw('titles'), KO.titles, 'Korean panel titles again');
      t.expectEqual(await h.nw('textMismatches'), [], 'every element shows the Korean text of its key');
      const s1 = await h.nw('card', 'a1');
      t.expectEqual([s1.expanded, s1.shown, s1.label], ['true', true, KO.close], 'the open card stayed open');
      t.expect(await h.nw('latCount') > 5, 'the Latin runs inside Korean text are set apart again');
      t.expectEqual((await h.nw('history')).pressed, ['news.fact.1957'], 'the highlighted fact survived both switches');
      await h.press('news.close.a1');
      await h.cardIs('a1', false);
      await h.press('news.fact.1957');
      t.expectEqual((await h.nw('history')).pressed, [], 'and a second press takes the highlight away');
      await bootChecks(t);
      // the feed is at revision 2 now: a session reset brings the comp (articles a1 .. a4) back for the steps that follow
      await page.eval(() => window.__AION.reset());
      await h.until('the start tab is shown again', () => window.AION.store.get('tab') === 'transit');
      await coverForeign(t);
      await h.openTab();
      t.expectEqual((await h.nw('root')).articles, 'a1,a2,a3,a4', 'the comp feed is back');
    });

    await t.step('leaving and coming back: a card that was open is closed again, the history list starts at its top', async () => {
      await h.press('news.more.a2');
      await h.cardIs('a2', true);
      await page.wheel('qa=news.history', { dy: 400 });
      await h.until('the list scrolled', () => window.__nw.history().scrollTop > 0);
      await t.activate('qa=tab.transit');
      await h.until('transit is shown', () => window.AION.store.get('tab') === 'transit');
      await coverForeign(t);
      await h.openTab();
      t.expectEqual([(await h.nw('card', 'a2')).expanded, (await h.nw('root')).open, (await h.nw('history')).scrollTop], ['false', '', 0], 'a2 closed, nothing open, the list at its top');
      await checkGeometry(t, h, 'after coming back');
    });

    if (!touch) {
      await t.step('states: hover, keyboard focus ring, pressed (links, report row, facts)', async () => {
        const restArrow = await h.nw('style', 'news.more.a1', '.nw-more__arrow');
        const restText = await h.nw('style', 'news.more.a1', '.nw-more__text');
        t.expectEqual([restArrow.transform, restText.deco], ['none', 'none'], 'at rest: the arrow is still and the text is not underlined');
        await page.hover('qa=news.more.a1');
        await h.until('hover on the link', () => window.__nw.style('news.more.a1', '.nw-more__arrow').transform !== 'none');
        t.expectEqual((await h.nw('style', 'news.more.a1', '.nw-more__text')).deco, 'underline', 'hover: the text is underlined and the arrow moves right');
        t.expectEqual((await h.nw('style', 'news.more.a2', '.nw-more__arrow')).transform, 'none', 'only the hovered link changes');
        const restRow = await h.nw('style', 'news.fact.1935');
        await page.hover('qa=news.fact.1935');
        await h.until('hover on a fact', () => window.__nw.style('news.fact.1935').bg !== 'rgba(0, 0, 0, 0)');
        t.expect((await h.nw('style', 'news.fact.1935')).bg !== restRow.bg, 'hover: a fact gets a light fill');
        const restReport = await h.nw('style', 'news.notice');
        await page.hover('qa=news.notice');
        await h.until('hover on the report row', () => window.__nw.style('news.notice').filter !== 'none');
        t.expect((await h.nw('style', 'news.notice')).filter !== restReport.filter, 'hover: the report row gets brighter');
        // keyboard focus: Tab from the first link
        await page.focus('qa=news.more.a1');
        await page.press('Tab');
        t.expectEqual(await h.nw('focusVisible'), { qa: 'news.more.a2', visible: true }, 'Tab moves to the next link and :focus-visible matches');
        t.expectEqual((await h.nw('style', 'news.more.a2')).outline, 'solid 4px', 'the focus ring is a 4 px outline');
        t.expect((await h.nw('style', 'news.more.a1')).outline.includes('0px') || (await h.nw('style', 'news.more.a1')).outline.startsWith('none'), 'the link that lost the focus has no ring');
        // pressed: hold the mouse button down on a link, a fact and the report row
        for (const [id, want] of [['news.more.a1', 'matrix(0.96'], ['news.fact.1935', 'matrix(0.995'], ['news.notice', 'matrix(0.97']]) {
          const clicking = page.click(`qa=${id}`, { delay: 900 });
          let pressed = null;
          for (let i = 0; i < 40 && !pressed; i++) {
            await t.sleep(40);
            const s = await h.nw('style', id);
            if (s.transform.startsWith(want)) pressed = s;
          }
          await clicking;
          t.expect(pressed !== null, `${id}: pressed makes it slightly smaller (${want}...)`);
          if (id === 'news.notice') {
            await h.until('the window opened', () => window.__nw.overlay().id === 'emergency');
            await page.press('Escape');
            await h.until('the window is closed', () => window.__nw.overlay().open === null);
          }
          if (id === 'news.more.a1') {
            await h.cardIs('a1', true); // the click that ended the press opened the card
            await h.press('news.more.a1');
            await h.cardIs('a1', false);
          }
          if (id === 'news.fact.1935') await h.press('news.fact.1935'); // the click that ended the press highlighted the fact: take it away again
        }
        t.expectEqual((await h.nw('history')).pressed, [], 'no fact is left highlighted');
        await page.hover('qa=news.more.a2');
      });
    }

    await t.step('keyboard order: Tab goes through the links, the report row, the history list and its facts; the focus ring of the list is inside its panel', async () => {
      await page.focus('qa=news.more.a1');
      const order = [];
      for (let i = 0; i < 7; i++) {
        await page.press('Tab');
        order.push((await page.focused()).qa);
      }
      t.expectEqual(order, ['news.more.a2', 'news.more.a3', 'news.more.a4', 'news.notice', 'news.history', 'news.fact.1935', 'news.fact.1906'], 'reading order: cards, report row, history list, facts');
      await page.focus('qa=news.notice');
      await page.press('Tab');
      t.expectEqual(await h.nw('focusVisible'), { qa: 'news.history', visible: true }, 'Tab reaches the history list and the ring is drawn');
      t.expectEqual((await h.nw('style', 'news.history')).outline, 'solid 4px', 'the list has the 4 px focus ring');
      await h.press('news.more.a2');
      await h.cardIs('a2', true);
      await page.focus('qa=news.more.a1');
      const open = [];
      for (let i = 0; i < 4; i++) {
        await page.press('Tab');
        open.push((await page.focused()).qa);
      }
      t.expectEqual(open, ['news.more.a2', 'news.close.a2', 'news.more.a3', 'news.more.a4'], 'an opened card puts its close pill right after its own link');
      await page.press('Shift+Tab');
      await page.press('Shift+Tab');
      await page.press('Shift+Tab');
      t.expectEqual((await page.focused()).qa, 'news.more.a2', 'Shift+Tab goes back the same way');
      await h.press('news.more.a2');
      await h.cardIs('a2', false);
    });

    await t.step('no errors, no missing keys, every control of the tab is still named, once more the comp layout', async () => {
      const own = (await t.controls()).filter((c) => c.qa && c.qa.startsWith('news.'));
      t.expectEqual(own.map((c) => c.qa).sort(), [...CLOSED_IDS].sort(), 'the controls are the same thirteen again');
      t.expect(own.every((c) => c.qa && c.name && c.name.trim().length > 0), 'every one has a data-qa and a name');
      await bootChecks(t);
      await checkGeometry(t, h, 'end');
      await t.shot('final-ko');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 2: real animations and the live clock (no ?qa=1)

const motion = {
  name: 'news-motion',
  url: 'index.html?kiosk=1&lang=ko&tab=news&idle=0',
  viewports: ['kiosk', 'laptop', 'phone'],
  // without ?qa=1 the weather provider would ask the real internet: the page is offline, those requests fail on purpose (not counted as problems)
  page: { offline: true },

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);
    // the links and pills of all six articles are used by the scenario "news"; the facts depend on the date here (the history set nearest to today): coverOwn() at the end
    t.exercise(...Object.keys(ART).flatMap((id) => [`news.more.${id}`, `news.close.${id}`]));

    await t.step('boot without ?qa=1: running clock, the live feed (not the comp), the tab is shown', async () => {
      await h.ready();
      await coverForeign(t);
      await page.emulateMedia({ reducedMotion: 'no-preference' }); // the OS of this computer may ask for reduced motion itself
      t.expectEqual(await page.eval(() => document.documentElement.getAttribute('data-aion-qa')), null, 'this page is not in QA mode');
      t.expectEqual(await page.eval(() => window.AION.clock.isFrozen()), false, 'the clock runs');
      await h.until('the news panel is shown', () => window.AION.store.get('tab') === 'news' && window.__nw.panelShown());
      await bootChecks(t);
      const live = await page.eval(() => {
        const A = window.AION;
        const parts = A.clock.parts();
        const set = A.newsData.nearestHistory(parts.month, parts.day, A.newsData.HISTORY);
        return { set: set.id, month: set.month, day: set.day, year: parts.year };
      });
      const r = await h.nw('root');
      t.expectEqual([r.source, r.rev, r.articles, r.history], ['demo', '0', 'a1,a2,a3,a4', live.set], 'live feed: the history set nearest to today is shown');
      const heading = await h.nw('heading');
      t.expect(heading.includes(`${live.month}월 ${live.day}일`), `the heading shows the date of that set (${heading})`);
      t.expectMatch((await h.nw('notice')).updated, /^\d\d:\d\d 갱신$/, 'the "updated" text shows the time of the start');
      const eur = (await h.nw('quotes')).find((q) => q.id === 'eurusd');
      t.expect(/^1\.\d{4}$/.test(eur.value) && Math.abs(parseFloat(eur.value) / 1.1635 - 1) < 0.03, `EUR to USD is a euro rate, not the copied KRW row of the comp (${eur.value})`);
      await checkTilesMatchProvider(t, h, 'live');
      await checkFit(t, h, 'live ko');
    });

    await t.step('the quotes move by themselves with the running clock (one step every 2.5 s) and the tiles show what the provider says', async () => {
      const sum = () => page.eval(() => window.__nw.quotes().reduce((n, q) => n + Number(q.rev), 0));
      const before = await sum();
      await h.until('a quote moved on its own', (b) => window.__nw.quotes().reduce((n, q) => n + Number(q.rev), 0) > b, [before], 9000);
      await checkTilesMatchProvider(t, h, 'running');
      t.expectEqual((await h.nw('root')).rev, '0', 'moving quotes are not a refresh');
    });

    await t.step('a tile that moved flashes: one 900 ms opacity animation on its tint, gone afterwards; in the same direction as the move', async () => {
      const r = await page.eval(() => {
        const before = window.__nw.quotes().map((q) => Number(q.rev));
        window.__AION.tick(2600); // at least one step, in the same task as the look
        const quotes = window.__nw.quotes();
        const flashes = window.__nw.flashes();
        return quotes.map((q, i) => ({ id: q.id, moved: Number(q.rev) > before[i], move: q.move, flash: q.flash, anims: flashes[i].anims, duration: flashes[i].duration }));
      });
      const moved = r.filter((x) => x.moved);
      t.expect(moved.length >= 1, `the tick moved ${moved.length} tile(s)`);
      for (const x of moved) {
        t.expect(x.anims >= 1 && x.duration === 900, `${x.id}: a 900 ms animation runs on the tint (${x.anims} animation(s), ${x.duration} ms)`);
        t.expectEqual(x.flash, x.move, `${x.id}: the tint is the colour of the move (${x.move})`);
      }
      await h.until('the flashes are over', () => window.__nw.flashes().every((f) => f.anims === 0 && f.opacity === '0'), [], 4000);
    });

    await t.step('a card opens and closes with a height animation that ends clean', async () => {
      // the click and the first look happen in ONE task, so a slow computer cannot let a 300 ms animation finish before it is looked at
      const clickAndLook = (id) => page.eval((cid) => {
        document.querySelector('[data-qa="news.more.' + cid + '"]').click();
        return window.__nw.card(cid);
      }, { args: [id] });
      const mid = await clickAndLook('a2');
      t.expect(mid.expanded === 'true' && mid.hidden === false, 'right after the click the details are in the page (opening)');
      t.expect(mid.anims >= 1, `the opening runs an animation (${mid.anims})`);
      await h.cardIs('a2', true);
      let s = await h.nw('card', 'a2');
      t.expectEqual([s.anims, s.inlineHeight, s.open], [0, '', true], 'open: no animation left, no inline height');
      const closing = await clickAndLook('a2');
      t.expect(closing.expanded === 'false' && closing.anims >= 1, `closing runs an animation (${closing.anims})`);
      await h.cardIs('a2', false);
      s = await h.nw('card', 'a2');
      t.expectEqual([s.anims, s.hidden, s.open], [0, true, false], 'closed: hidden, no animation left');
      await h.press('news.more.a2');
      await h.cardIs('a2', true);
      await h.press('news.close.a2');
      await h.cardIs('a2', false);
    });

    await t.step('fast toggling never leaves the card half open or hidden by an old animation', async () => {
      const sequences = [
        { name: 'open, close, open', clicks: 3, ends: true },
        { name: 'close, open (from open)', clicks: 2, ends: true },
        { name: 'close, open, close', clicks: 3, ends: false },
        { name: 'open, close', clicks: 2, ends: false },
      ];
      for (const seq of sequences) {
        await page.eval((n) => { const b = document.querySelector('[data-qa="news.more.a3"]'); for (let i = 0; i < n; i++) b.click(); }, { args: [seq.clicks] });
        await h.cardIs('a3', seq.ends);
        const s = await h.nw('card', 'a3');
        t.expectEqual([s.expanded, s.anims, s.inlineHeight], [String(seq.ends), 0, ''], `${seq.name}: ends ${seq.ends ? 'open' : 'closed'} and clean`);
      }
      // reversals while an animation is half way: it is paused there (so the speed of the computer does not matter), then the next click comes
      for (const times of [2, 3, 2, 4]) {
        const startOpen = (await h.nw('card', 'a3')).expanded === 'true';
        const states = await page.eval((n) => {
          const b = document.querySelector('[data-qa="news.more.a3"]');
          const det = document.querySelector('[data-qa="news.card.a3"] .nw-card__more');
          const out = [];
          for (let i = 0; i < n; i++) {
            b.click();
            const a = det.getAnimations()[0];
            out.push(a ? a.playState : 'none');
            if (a && i < n - 1) { a.pause(); a.currentTime = 150; }
          }
          return out;
        }, { args: [times] });
        t.expect(states.every((x) => x === 'running' || x === 'pending'), `${times} clicks: every click started an animation (${states.join(', ')})`);
        const ends = startOpen !== (times % 2 === 1);
        await h.cardIs('a3', ends);
        await t.sleep(400); // an animation that was cancelled must not change anything later
        const s = await h.nw('card', 'a3');
        t.expectEqual([s.expanded, s.shown === true || s.hidden === true, s.anims, s.inlineHeight], [String(ends), true, 0, ''], `${times} clicks with paused animations in between: ends ${ends ? 'open' : 'closed'}, nothing left over`);
      }
      if ((await h.nw('card', 'a3')).expanded === 'true') {
        await h.press('news.more.a3');
        await h.cardIs('a3', false);
      }
    });

    await t.step('opening one card while another is open: the first closes with its animation, only the second stays', async () => {
      await h.press('news.more.a1');
      await h.cardIs('a1', true);
      await h.press('news.more.a4');
      await h.cardIs('a4', true);
      await h.cardIs('a1', false);
      t.expectEqual([(await h.nw('root')).open, await h.nw('count', '#panel-news .nw-card.is-open')], ['a4', 1], 'only a4 is open');
      await h.press('news.close.a4');
      await h.cardIs('a4', false);
    });

    await t.step('refresh: the cards come in one after the other (70 ms apart), the animation ends clean; the tiles flash too', async () => {
      const r = await page.eval(() => {
        window.AION.data.news.refresh();
        return [...document.querySelectorAll('#panel-news .nw-card')].map((c) => {
          const a = c.getAnimations();
          return { id: c.getAttribute('data-article'), anims: a.length, delay: a[0] ? a[0].effect.getTiming().delay : null };
        });
      });
      t.expectEqual(r.map((x) => x.id), ['a6', 'a1', 'a2', 'a3'], 'the new article is on top');
      t.expect(r.every((x) => x.anims >= 1), `every card has an animation right after the refresh (${r.map((x) => x.anims).join(', ')})`);
      t.expectEqual(r.map((x) => x.delay), [0, 70, 140, 210], 'they start 70 ms apart');
      await h.until('the animations are over', () => [...document.querySelectorAll('#panel-news .nw-card')].every((c) => c.getAnimations().length === 0), [], 4000);
      const end = await page.eval(() => [...document.querySelectorAll('#panel-news .nw-card')].map((c) => { const cs = getComputedStyle(c); return [cs.opacity, cs.transform]; }));
      t.expectEqual(end, Array(4).fill(['1', 'none']), 'every card is fully visible and in place afterwards');
      await h.revIs(1);
      t.expectEqual((await h.nw('cards')).map((c) => c.isNew), [true, false, false, false], 'the "New" tag is on the top card');
      // and the real button
      await h.press('rail.refresh');
      await h.revIs(2);
      await h.until('the animations are over', () => [...document.querySelectorAll('#panel-news .nw-card')].every((c) => c.getAnimations().length === 0), [], 4000);
      t.expectEqual((await h.nw('root')).articles, 'a5,a6,a1,a2', 'the rail button refreshed the feed again');
      await checkTilesMatchProvider(t, h, 'after the refreshes');
      await checkFit(t, h, 'live ko after refreshes');
      t.expectMatch((await h.nw('notice')).updated, /^\d\d:\d\d 갱신$/, 'the time of the last update is written again');
    });

    await t.step('reduced motion: cards open and close at once, tiles do not flash, the new cards do not slide in', async () => {
      await h.until('the flashes and slides of the earlier steps are over', () => window.__nw.flashes().every((f) => f.anims === 0) && [...document.querySelectorAll('#panel-news .nw-card')].every((c) => c.getAnimations().length === 0), [], 5000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const r = await page.eval(() => {
        const b = document.querySelector('[data-qa="news.more.a1"]');
        b.click();
        const a = window.__nw.card('a1');
        b.click();
        const c = window.__nw.card('a1');
        window.__AION.tick(2600);
        const flashes = window.__nw.flashes();
        window.AION.data.news.refresh();
        const cards = [...document.querySelectorAll('#panel-news .nw-card')].map((x) => x.getAnimations().length);
        return { reduced: window.AION.motion.reduced(), opened: [a.expanded, a.hidden, a.anims], closed: [c.expanded, c.hidden, c.anims], flashes: flashes.map((f) => f.anims), moved: flashes.reduce((n, f) => n + f.rev, 0), cards };
      });
      t.expectEqual(r.reduced, true, 'the OS setting is seen');
      t.expectEqual(r.opened, ['true', false, 0], 'opened in the same task, no animation');
      t.expectEqual(r.closed, ['false', true, 0], 'closed in the same task, no animation');
      t.expect(r.moved > 0, 'the tick still moved the tiles');
      t.expectEqual(r.flashes, Array(6).fill(0), 'but no tile flashes');
      t.expectEqual(r.cards, [0, 0, 0, 0], 'the refresh draws the cards without a slide');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });

    await t.step('the controls that are on screen are tested by the scenario "news"', async () => {
      await coverOwn(t);
      await bootChecks(t);
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 3: the UI Kit page

const kit = {
  name: 'news-kit',
  url: 'ui-kit.html?qa=1&lang=ko&day=day&wx=clear',
  viewports: ['laptop'],

  async run(t) {
    const { page } = t;

    await t.step('the kit page shows all eight nw.* components with every example and state, none of them failed, no data-qa is used twice', async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 12000 });
      await page.settle();
      const r = await page.eval(() => {
        const A = window.AION;
        const comps = A.ui.list().filter((x) => x.name.indexOf('nw.') === 0).map((x) => ({ name: x.name, group: x.kit.group, title: x.kit.title, examples: (x.kit.examples || []).length, states: (x.kit.states || []).length }));
        const sections = comps.map((c) => {
          const sec = document.getElementById(c.name);
          return {
            name: c.name,
            found: !!sec,
            specimens: sec ? sec.querySelectorAll('.kit-ctx').length : 0,
            failed: sec ? sec.querySelectorAll('.kit-spec__error, .ui-error').length : -1,
            want: c.examples + c.states,
          };
        });
        const qa = [...document.querySelectorAll('[id^="nw."] [data-qa^="news."]')].map((e) => e.getAttribute('data-qa'));
        const buttons = [...document.querySelectorAll('[id^="nw."] .kit-ctx button')];
        return {
          comps,
          sections,
          failedNames: A.kit.state().stats.failedNames,
          duplicates: qa.filter((q, i) => qa.indexOf(q) !== i),
          buttonsWithoutQa: buttons.filter((b) => !b.getAttribute('data-qa')).length,
          errors: window.__AION.errors,
          missing: window.__AION.missingKeys,
        };
      });
      t.expectEqual(r.comps.map((c) => c.name).sort(), ['nw.card', 'nw.demoTag', 'nw.history', 'nw.historyItem', 'nw.moreLink', 'nw.panel', 'nw.photo', 'nw.quote'], 'eight components of the news tab are registered');
      t.expectEqual(r.comps.filter((c) => c.group !== 'News' || !c.title).length, 0, 'kit group "News" and a title for every component');
      t.expectEqual(r.sections.filter((x) => !x.found).map((x) => x.name), [], 'every component has its section on the page');
      t.expectEqual(r.sections.filter((x) => x.specimens !== x.want).map((x) => `${x.name}: ${x.specimens} of ${x.want}`), [], 'a specimen for every example and state');
      t.expectEqual(r.sections.filter((x) => x.failed !== 0).map((x) => x.name), [], 'no specimen turned into an error panel');
      t.expectEqual(r.failedNames.filter((n) => n.indexOf('nw.') === 0), [], 'the kit page lists no failed nw.* component');
      t.expectEqual([r.duplicates, r.buttonsWithoutQa], [[], 0], 'every sample button has a data-qa and no id is used twice');
      t.expectEqual([r.errors, r.missing], [[], []], 'no errors and no missing i18n keys while the page is built');
      t.note(`${r.sections.map((x) => `${x.name} ${x.specimens}`).join(', ')}`);
    });

    await t.step('the states look different: hover, pressed, focus, highlighted, flash; the open examples show the longer text', async () => {
      const out = await page.eval(() => {
        // samples of my own, built next to the page (inert: a picture, not a control), so the check does not depend on how the kit page frames its specimens
        const scope = document.getElementById('stage');
        const wrap = document.createElement('div');
        wrap.id = 'nw-samples';
        wrap.setAttribute('inert', '');
        wrap.style.cssText = 'position:absolute;left:0;top:0;width:900px;opacity:0;pointer-events:none';
        scope.appendChild(wrap);
        const built = {};
        for (const c of window.AION.ui.list().filter((x) => x.name.indexOf('nw.') === 0)) {
          const meta = c.kit;
          const items = [].concat((meta.examples || []).map((e) => ({ label: e.label, props: e.props })), (meta.states || []).map((s) => ({ label: 'state ' + s.name, props: s.props })));
          for (const it of items) {
            const el = window.AION.ui.build(c.name, it.props);
            wrap.appendChild(el);
            (built[c.name] = built[c.name] || {})[it.label] = el;
          }
        }
        const cs = (el, pseudo) => getComputedStyle(el, pseudo || null);
        const pick = (name, label) => built[name][label];
        const more = (label) => {
          const el = pick('nw.moreLink', label);
          return { transform: cs(el).transform, arrow: cs(el.querySelector('.nw-more__arrow')).transform, deco: cs(el.querySelector('.nw-more__text')).textDecorationLine, outline: cs(el).outlineStyle + ' ' + cs(el).outlineWidth, expanded: el.getAttribute('aria-expanded'), text: el.querySelector('.nw-more__text').textContent };
        };
        const item = (label) => {
          const el = pick('nw.historyItem', label).querySelector('.nw-hrow');
          return { bg: cs(el).backgroundColor, transform: cs(el).transform, outline: cs(el).outlineStyle + ' ' + cs(el).outlineWidth, pressed: el.getAttribute('aria-pressed'), bullet: cs(el, '::before').backgroundColor };
        };
        const quote = (label) => {
          const el = pick('nw.quote', label);
          return { flash: cs(el.querySelector('.nw-quote__flash')).opacity, flashBg: cs(el.querySelector('.nw-quote__flash')).backgroundColor, change: cs(el.querySelector('.nw-quote__change')).color };
        };
        const open = pick('nw.card', 'Open: the longer text and a close pill (PROPOSAL)');
        const result = {
          more: { rest: more('Closed (Figma look)'), open: more('Open: "close", the arrow turns up'), hover: more('state hover'), pressed: more('state pressed'), focus: more('state focus') },
          item: { rest: item('One line'), marked: item('Highlighted (aria-pressed)'), hover: item('state hover'), pressed: item('state pressed'), focus: item('state focus') },
          quote: { up: quote('Up (green, triangle up)'), down: quote('Down (red, triangle down)'), flashUp: quote('state flash up (PROPOSAL)'), flashDown: quote('state flash down (PROPOSAL)') },
          card: {
            openHidden: open.querySelector('.nw-card__more').hidden,
            closePill: !!open.querySelector('[data-qa="news.close.a2"]'),
            newTag: !!pick('nw.card', 'With the "New" tag after a refresh (PROPOSAL)').querySelector('.nw-card__new'),
            closedHidden: pick('nw.card', 'Closed, one-line headline (Figma look)').querySelector('.nw-card__more').hidden,
            stateOpen: !pick('nw.card', 'state open').querySelector('.nw-card__more').hidden,
          },
          demo: pick('nw.demoTag', 'Default').textContent,
          errors: window.__AION.errors,
        };
        wrap.remove();
        return result;
      });
      const s = out;
      t.expectEqual([s.more.rest.arrow, s.more.rest.deco, s.more.rest.expanded, s.more.rest.text], ['none', 'none', 'false', '더 보기'], 'link at rest');
      t.expectEqual([s.more.open.expanded, s.more.open.text], ['true', '닫기'], 'open link: "close"');
      t.expect(/^matrix\(\s*(6\.12323e-17|0), -1, 1, (6\.12323e-17|0), 0, 0\)$/.test(s.more.open.arrow), `open link: the arrow is turned up (${s.more.open.arrow})`);
      t.expect(s.more.hover.arrow !== 'none' && s.more.hover.deco === 'underline', 'link hover: the arrow moves and the text is underlined');
      t.expect(s.more.pressed.transform.startsWith('matrix(0.96'), 'link pressed: slightly smaller');
      t.expectEqual(s.more.focus.outline, 'solid 4px', 'link focus: the 4 px ring');
      t.expect(s.item.hover.bg !== s.item.rest.bg, 'fact hover: a light fill');
      t.expect(s.item.pressed.bg !== s.item.rest.bg && s.item.pressed.transform !== 'none', 'fact pressed: a stronger fill and slightly smaller');
      t.expectEqual(s.item.focus.outline, 'solid 4px', 'fact focus: the 4 px ring');
      t.expectEqual([s.item.marked.pressed, s.item.rest.pressed], ['true', 'false'], 'the highlighted example is aria-pressed');
      t.expect(s.item.marked.bullet !== s.item.rest.bullet, 'a highlighted fact has an amber bullet');
      t.expectEqual([s.quote.up.flash, s.quote.flashUp.flash, s.quote.flashDown.flash], ['0', '0.75', '0.75'], 'the flash states show the tint, the others do not');
      t.expect(s.quote.flashUp.flashBg !== s.quote.flashDown.flashBg, 'flash up is green and flash down is red');
      t.expect(s.quote.up.change !== s.quote.down.change, 'up and down have different colours');
      t.expectEqual(s.card, { openHidden: false, closePill: true, newTag: true, closedHidden: true, stateOpen: true }, 'the open examples show the longer text and the close pill, the closed ones do not; the "New" tag example has the tag');
      t.expectEqual(s.demo, '데모', 'the Demo tag');
      t.expectEqual(s.errors, [], 'no errors while building');
      await t.shot('components');
    });

    await t.step('the controls that are on screen (the kit page itself and the inert specimens) are tested by the scenarios of their own areas', async () => {
      for (const c of await t.controls()) if (c.qa) t.exercise(c.qa);
    });
  },
};

export default [news, motion, kit];
