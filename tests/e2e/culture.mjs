/**
 * Browser tests of the CULTURE tab (js/tabs/culture.js, js/ui/cu-*.js), for tools/qa/run.mjs. Three scenarios:
 *
 *   culture         the tab as a visitor uses it: layout against the Figma frame, texts in both languages, every card opens and closes
 *                   (click or tap, Enter, Space), the five "show route" buttons, the quote card (tap, 20 s timer, pause while the tab is hidden),
 *                   the opening status, hover / focus / pressed states, keyboard order, language switch with everything open, session reset
 *   culture-motion  the real animations (no ?qa=1): the details open and close with a height animation that survives fast toggling;
 *                   reduced motion switches them off; the quote timer also works with a running clock
 *   culture-kit     ui-kit.html: every example and state of the kit metadata of the cu.* components builds without an error panel
 *
 * Run them in both browsers on the three screens and fail on controls nobody touched:
 *   node tools/qa/run.mjs tests/e2e/culture.mjs --viewport kiosk,laptop,phone --browser both --strict-controls
 * The shell and the presenter panel are tested by tests/e2e/shell.mjs (declareShellCovered), the controls of the UI Kit page itself by tests/e2e/kit.mjs
 * (declareKitCovered). Only the controls of THIS tab matter here: `culture` uses every one of them, the other scenarios declare them covered (t.exercise).
 *
 * Sizes are checked in design pixels (the 1920 x 3414 stage), so the same numbers hold on every screen: measured from getBoundingClientRect()
 * and divided by AION.stage.scale. The numbers come from the Figma frame "culture" (.work/figma/metadata-weather.xml, frames 1:30316 ...).
 */
import { declareShellCovered } from '../helpers/shell-controls.mjs';
import { declareKitCovered } from './kit.mjs'; // the kit page's own controls belong to the kit scenarios (this one wipes the root and builds its own samples)

const MAIN_URL = 'index.html?qa=1&kiosk=1&lang=ko&day=day&wx=clear';
const PLACES = ['eats1', 'eats2', 'cafe1', 'cafe2'];

/** The cards that open: qa id of the card, of the toggle button, of the route button (the tips card has none) and the i18n key of the route query. */
const CARDS = [
  { id: 'sight', card: 'culture.sight', more: 'culture.sight.more', route: 'culture.sight.route', routeKey: 'culture.sight.palace.route' },
  { id: 'tips', card: 'culture.tips', more: 'culture.tips.more', route: null, routeKey: null },
  ...PLACES.map((p) => ({ id: p, card: `culture.place.${p}`, more: `culture.place.${p}.more`, route: `culture.place.${p}.route`, routeKey: `culture.place.${p}.name` })),
];
const ROUTE_CARDS = CARDS.filter((c) => c.route);
/** data-qa of every control of this tab (the quote card is one button). */
const OWN_IDS = [...CARDS.flatMap((c) => [c.more, c.route].filter(Boolean)), 'culture.quote.next'];

/** Figma sizes (design px): [data-qa, x, y, width, height]; tolerance 1 px. y counts from the top of the stage with the tab scrolled to the top. */
const GEOMETRY = [
  ['culture.section.sight', 242, 518, 1436, 862],
  ['culture.section.eats', 242, 1395, 1436, 775],
  ['culture.section.cafes', 242, 2185, 1436, 772],
  ['culture.sight', 297.5, 551, 1325, 383],
  ['culture.tips', 297, 944, 643, 409],
  ['culture.quote', 980, 944, 643, 409],
  ['culture.place.eats1', 297, 1489.5, 1325, 323],
  ['culture.place.eats2', 297, 1826, 1325, 323],
  ['culture.place.cafe1', 297, 2272, 1325, 323],
  ['culture.place.cafe2', 297, 2601, 1325, 323],
];

const KO_TITLES = ['주변 문화 명소', '방문객을 위한 안내', '명언', '주변 맛집', '주변 커피숍'];
const EN_TITLES = ['Cultural places nearby', 'Tips for visitors', 'Quote', 'Best eats nearby', 'Best cafes nearby'];

// ---------------------------------------------------------------------------------------------------------------------------
// in-page helpers

/** Runs IN THE PAGE (installed as window.__cu once per page load; must not use anything from this file). */
function installProbe() {
  const A = window.AION;
  const qa = (id) => document.querySelector('[data-qa="' + id + '"]');
  const design = (el) => {
    const s = document.getElementById('stage').getBoundingClientRect();
    const sc = A.stage.scale;
    const r = el.getBoundingClientRect();
    return { x: (r.left - s.left) / sc, y: (r.top - s.top) / sc, w: r.width / sc, h: r.height / sc };
  };
  window.__cu = {
    calls: [],
    spy() {
      const o = A.overlay;
      if (!o.__cuSpy) {
        const orig = o.open;
        o.open = function (id, args) {
          window.__cu.calls.push({ id, args: args === undefined ? null : JSON.parse(JSON.stringify(args)) });
          return orig.apply(this, arguments);
        };
        o.__cuSpy = true;
      }
      return true;
    },
    clearCalls() { this.calls.length = 0; return true; },
    lastCall() { return this.calls.length ? this.calls[this.calls.length - 1] : null; },
    panelShown() {
      const p = document.getElementById('panel-culture');
      const cs = getComputedStyle(p);
      return !p.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.99 && p.getBoundingClientRect().width > 0;
    },
    box(id) { const el = qa(id); return el ? design(el) : null; },
    boxSel(sel, i) { const els = document.querySelectorAll(sel); return els[i || 0] ? design(els[i || 0]) : null; },
    count(sel) { return document.querySelectorAll(sel).length; },
    card(id) {
      const art = qa(id);
      const btn = art.querySelector('.cu-card__main');
      const det = art.querySelector('.cu-card__details');
      const r = det ? det.getBoundingClientRect() : null;
      return {
        expanded: btn.getAttribute('aria-expanded'),
        controlsOk: !det || document.getElementById(btn.getAttribute('aria-controls')) === det,
        hidden: det ? det.hidden : null,
        shown: det ? (!det.hidden && r.height > 0 && r.width > 0) : null,
        height: det ? design(det).h : 0, // design px, whatever the screen
        open: art.classList.contains('is-open'),
        anims: det ? det.getAnimations().length : 0,
        inlineHeight: det ? det.style.height : '',
        h: design(art).h,
      };
    },
    quote() {
      const art = qa('culture.quote');
      return {
        index: art.cuQuote.index(),
        id: art.getAttribute('data-quote'),
        text: art.querySelector('.cu-quote__text').textContent,
        by: art.querySelector('.cu-quote__by').textContent,
        armed: art.cuQuote.isArmed(),
        dots: [...art.querySelectorAll('.cu-quote__dot')].map((d) => d.classList.contains('is-on')),
      };
    },
    textMismatches() {
      const bad = [];
      document.querySelectorAll('#panel-culture [data-i18n]').forEach((el) => {
        const key = el.getAttribute('data-i18n');
        const want = A.i18n.t(key);
        if (el.textContent !== want) bad.push({ key, got: el.textContent, want });
      });
      document.querySelectorAll('#panel-culture [data-i18n-attr]').forEach((el) => {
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
      document.querySelectorAll('#panel-culture [aria-labelledby], #panel-culture [aria-describedby], #panel-culture [aria-controls]').forEach((el) => {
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
    /** Effective touch target of a control (design px): how far up and down from its centre it still receives the pointer. */
    hit(id) {
      const el = qa(id);
      const content = document.querySelector('.sh-content');
      const top = content.scrollTop;
      const sc = A.stage.scale;
      let r = el.getBoundingClientRect();
      const c = content.getBoundingClientRect();
      content.scrollTop = top + (r.top + r.height / 2 - (c.top + c.height / 2)) / sc; // bring it to the middle of the scrolled region, undone below
      r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const owns = (y) => { const e = document.elementFromPoint(cx, y); return !!e && (e === el || el.contains(e)); };
      let up = 0;
      let down = 0;
      while (up < 300 && owns(cy - (up + 1) * sc)) up++;
      while (down < 300 && owns(cy + (down + 1) * sc)) down++;
      content.scrollTop = top;
      return { h: up + down, own: r.height / sc };
    },
    nameOf(id) {
      const el = qa(id);
      const by = el.getAttribute('aria-labelledby');
      if (by) return by.split(/\s+/).map((x) => (document.getElementById(x) || {}).textContent || '').join(' ').trim();
      return (el.getAttribute('aria-label') || el.textContent || '').trim();
    },
    titles() {
      return [qa('culture.sight'), qa('culture.tips'), qa('culture.quote')].map((a) => a.querySelector('[id$="-title"]').textContent)
        .concat([...document.querySelectorAll('#panel-culture .cu-section__title')].map((e) => e.textContent));
    },
    chips() {
      return [...document.querySelectorAll('#panel-culture .cu-status')].map((c) => ({ card: c.closest('article').getAttribute('data-qa'), text: c.textContent.trim(), state: c.getAttribute('data-state') }));
    },
    images() {
      return [...document.querySelectorAll('#panel-culture img')].map((i) => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, alt: i.getAttribute('alt'), w: Math.round(design(i).w * 10) / 10, h: Math.round(design(i).h * 10) / 10 }));
    },
    links() {
      return document.querySelectorAll('#panel-culture a, #panel-culture [href], #panel-culture form, #panel-culture iframe').length;
    },
    overlay() {
      const host = document.querySelector('.ui-overlay');
      if (!host || host.hidden) return { open: null };
      const w = host.querySelector('[data-overlay-id]');
      const r = w ? w.getBoundingClientRect() : null;
      return { open: host.getAttribute('data-open'), id: w ? w.getAttribute('data-overlay-id') : null, visible: !!r && r.width > 0 && r.height > 0 };
    },
    /**
     * True when no card of the tab is pressed (a pressed card is drawn at 99 %) or in a transition. A tap keeps the :active state for a moment
     * after the finger is up, and sizes read in that moment are 1 % too small (quote card 404.9 instead of 409): measure at rest.
     */
    idle() {
      return [...document.querySelectorAll('#panel-culture .cu-card')].every((c) => {
        const m = new DOMMatrix(getComputedStyle(c).transform);
        return c.getAnimations().length === 0 && m.a === 1 && m.d === 1;
      });
    },
    quoteFit() {
      const art = qa('culture.quote');
      const sc = A.stage.scale;
      const by = art.querySelector('.cu-quote__by').getBoundingClientRect();
      const dots = art.querySelector('.cu-quote__dots').getBoundingClientRect();
      return { cardH: design(art).h, tipsH: design(qa('culture.tips')).h, sectionH: design(qa('culture.section.sight')).h, gapToDots: (dots.top - by.bottom) / sc };
    },
    /** Which ancestors of a card are scrolled, and where the stage is: opening a card must only scroll the content region. */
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
    contentScrollTop() { return document.querySelector('[data-qa="shell.content"]').scrollTop; },
    setContentScrollTop(v) { const c = document.querySelector('[data-qa="shell.content"]'); c.scrollTop = v; return c.scrollTop; },
    insideContent(id) {
      const c = document.querySelector('[data-qa="shell.content"]').getBoundingClientRect();
      const r = qa(id).getBoundingClientRect();
      return r.top >= c.top - 1 && r.bottom <= c.bottom + 1;
    },
    style(id) {
      const cs = getComputedStyle(qa(id));
      return { bg: cs.backgroundImage, outline: cs.outlineStyle + ' ' + cs.outlineWidth, transform: cs.transform, cursor: cs.cursor };
    },
    focusVisible() {
      const a = document.activeElement;
      return { qa: a && a.getAttribute ? a.getAttribute('data-qa') : null, visible: !!a && a.matches(':focus-visible') };
    },
  };
  return true;
}

function helpers(t) {
  const { page } = t;
  const h = {
    /** Call a function of window.__cu (JSON arguments). */
    cu: (call, ...args) => page.eval(`window.__cu.${call}(${args.map((a) => JSON.stringify(a)).join(',')})`),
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
    /** Open the culture tab with a click or tap on the tab bar. */
    openTab: async () => {
      await t.activate('qa=tab.culture');
      await h.until('the culture panel is shown', () => window.AION.store.get('tab') === 'culture' && window.__cu.panelShown());
      await page.settle();
    },
    /** Wait until a card is open (details visible) or closed (details hidden), animations done. */
    cardIs: async (c, open, how) => {
      try {
        return await h.until(`${c.id} ${open ? 'open' : 'closed'}${how ? ` (${how})` : ''}`, (id, want) => {
          const s = window.__cu.card(id);
          return s.expanded === String(want) && (want ? s.shown : s.hidden === true) && s.anims === 0;
        }, [c.card, open]);
      } catch (err) {
        // what the page looked like when the wait gave up (a recurring flake needs more than "timed out")
        const seen = await page.eval((id) => ({ card: window.__cu.card(id), focus: window.__cu.focusVisible(), idle: window.__cu.idle() }), { args: [c.card] }).catch(() => null);
        err.message += ` | seen: ${JSON.stringify(seen)}`;
        throw err;
      }
    },
    t: (key) => page.eval((k) => window.AION.i18n.t(k), { args: [key] }),
  };
  return h;
}

/**
 * Controls of other areas (the other tabs, the search window) are tested by their own scenarios: mark every data-qa that is not ours as covered.
 * It reads the page, hidden elements included, so a control of another tab that only shows up while that tab is visible is covered, too.
 */
async function coverForeign(t) {
  const ids = await t.page.eval(() => [...document.querySelectorAll('[data-qa]')].map((e) => e.getAttribute('data-qa')).filter((q) => q && q.indexOf('culture.') !== 0));
  t.exercise(...ids);
  for (const c of await t.controls()) if (c.qa && !c.qa.startsWith('culture.')) t.exercise(c.qa);
}

const bootChecks = async (t) => {
  const info = await t.page.eval(() => ({ errors: window.__AION.errors, missing: window.__AION.missingKeys }));
  t.expectEqual(info.errors, [], '__AION.errors is empty');
  t.expectEqual(info.missing, [], 'no i18n key is missing (QA mode lists them)');
};

/** Sections and cards have the sizes and places of the Figma frame (all closed, scrolled to the top). */
async function checkGeometry(t, h, label) {
  await h.until('no card is pressed or in a transition (sizes are read at rest)', () => window.__cu.idle());
  for (const [id, x, y, w, hh] of GEOMETRY) {
    const b = await h.cu('box', id);
    t.expect(b !== null, `${label}: ${id} exists`);
    const d = [b.x - x, b.y - y, b.w - w, b.h - hh].map((v) => Math.abs(v));
    t.expect(d.every((v) => v <= 1), `${label}: ${id} is ${w} x ${hh} at ${x},${y} (found ${b.w.toFixed(1)} x ${b.h.toFixed(1)} at ${b.x.toFixed(1)},${b.y.toFixed(1)})`);
  }
  const photo = await h.cu('boxSel', '.cu-sight__photo');
  t.expect(Math.abs(photo.w - 535) <= 1 && Math.abs(photo.h - 306.04) <= 1 && Math.abs(photo.x - 1025.5) <= 1 && Math.abs(photo.y - 589.48) <= 1,
    `${label}: the palace photo is 535 x 306 at 1025.5,589.5 (found ${photo.w.toFixed(1)} x ${photo.h.toFixed(1)} at ${photo.x.toFixed(1)},${photo.y.toFixed(1)})`);
  for (let i = 0; i < 4; i++) {
    const p = await h.cu('boxSel', '.cu-place__photo', i);
    t.expect(Math.abs(p.w - 578) <= 1 && Math.abs(p.h - 272) <= 1 && Math.abs(p.x - 324) <= 1, `${label}: place photo ${i + 1} is 578 x 272 at x 324 (found ${p.w.toFixed(1)} x ${p.h.toFixed(1)} at ${p.x.toFixed(1)})`);
  }
}

/** A saying must fit the quote card: the card, the tips card next to it and the sight section keep their Figma heights, the author ends above the dots. */
async function checkQuoteFit(t, h, label) {
  await h.until('no card is pressed or in a transition (sizes are read at rest)', () => window.__cu.idle());
  const f = await h.cu('quoteFit');
  t.expect(Math.abs(f.cardH - 409) <= 1 && Math.abs(f.tipsH - 409) <= 1 && Math.abs(f.sectionH - 862) <= 1,
    `${label}: the saying fits (quote card ${f.cardH.toFixed(1)}, tips card ${f.tipsH.toFixed(1)}, sight section ${f.sectionH.toFixed(1)} px high; Figma 409 / 409 / 862)`);
  t.expect(f.gapToDots >= 4, `${label}: the author line ends above the dots (${f.gapToDots.toFixed(1)} px)`);
}

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 1: the tab

const culture = {
  name: 'culture',
  url: MAIN_URL,
  viewports: ['kiosk', 'laptop', 'phone'],

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    const touch = t.viewport.touch;
    declareShellCovered(t);

    await t.step('boot: the quote timer is off while the tab is hidden; a click or tap on the tab shows it and arms the timer', async () => {
      await h.ready();
      await bootChecks(t);
      await coverForeign(t); // the first tab is shown at the start: its controls belong to its own scenario
      t.expectEqual((await h.state()).tab, 'transit', 'the app starts on the first tab');
      t.expectEqual(await page.eval(() => window.AION.store.get('lang')), 'ko', 'Korean');
      t.expectEqual((await h.cu('quote')).armed, false, 'the quote timer is not armed while another tab is shown');
      await h.openTab();
      const q = await h.cu('quote');
      t.expectEqual([q.index, q.id, q.armed], [0, 'q1', true], 'first quote, timer armed by show()');
      t.expect(await h.cu('count', '[data-qa^="culture."]') > 20, 'the tab has its data-qa ids');
    });

    await t.step('structure: three sections, six opening cards and the quote card, Demo label, photos, no links', async () => {
      t.expectEqual(await h.cu('count', '#panel-culture section.cu-section'), 3, 'three section panels');
      t.expectEqual(await h.cu('count', '#panel-culture article.cu-card'), 7, 'seven cards');
      t.expectEqual(await h.cu('count', '#panel-culture .cu-card__main'), 7, 'one main button per card');
      t.expectEqual(await h.cu('count', '#panel-culture .cu-card__details[hidden]'), 6, 'six cards with closed details');
      t.expectEqual(await page.attr('qa=culture.root', 'data-source'), 'demo', 'the provider says the content is a demo');
      t.expect(await page.isVisible('qa=culture.demo'), 'the Demo label is visible');
      t.expectEqual((await page.text('qa=culture.demo')).trim(), '데모', 'Korean Demo label');
      t.expectEqual(await page.attr('qa=culture.demo', 'title'), await h.t('culture.demo.title'), 'the Demo label explains itself in a tooltip');
      const imgs = await h.cu('images');
      t.expectEqual(imgs.length, 13, 'five photos and eight small icons');
      t.expectEqual(imgs.filter((i) => !i.ok).map((i) => i.src), [], 'every image loaded');
      t.expectEqual(imgs.filter((i) => i.src.endsWith('.jpg') && !(i.alt && i.alt.length > 3)).length, 0, 'every photo has a text alternative');
      t.expectEqual(imgs.filter((i) => i.src.endsWith('.svg') && i.alt !== '').length, 0, 'the icons are decorative (empty alt)');
      t.expectEqual(await h.cu('links'), 0, 'no links, forms or frames: the demo never leaves the page');
      t.expectEqual(await h.cu('danglingRefs'), [], 'aria-labelledby / describedby / controls point at existing ids');
      t.expectEqual(await h.cu('duplicateIds'), [], 'no duplicate ids on the page');
    });

    await t.step('layout: sections and cards have the sizes and places of the Figma frame (design px, +-1)', async () => {
      await checkGeometry(t, h, 'ko');
      await page.settle();
      await t.shot('closed-ko');
    });

    await t.step('texts: the Korean master strings, and every data-i18n element shows its translation', async () => {
      t.expectEqual(await h.cu('titles'), KO_TITLES, 'titles of the cards and sections (Figma wording)');
      t.expectEqual(await h.cu('textMismatches'), [], 'every element shows the text of its i18n key');
      const q = await h.cu('quote');
      t.expectEqual([q.text, q.by], ['“천 리 길도 한 걸음부터 시작된다.”', '- Lao Tzu'], 'the first quote is the one of the Figma frame');
      const first = await page.eval(() => document.querySelector('.cu-tips__list .cu-bullet').textContent);
      t.expectEqual(first, '한복 착용 시 무료 입장', 'first visitor tip');
      const fonts = await page.eval(async () => {
        await document.fonts.ready;
        const cs = getComputedStyle(document.querySelector('.cu-section__title'));
        return { family: cs.fontFamily, weight: cs.fontWeight, size: cs.fontSize, transform: cs.textTransform, lh: cs.lineHeight };
      });
      const glyphs = await page.eval(async () => {
        await document.fonts.ready;
        const cs = getComputedStyle(document.querySelector('.cu-section__title'));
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
        return { hangul: draw('문화'), nothing: draw(''), missing: draw('\uFFFF\uFFFF') };
      });
      t.expect(glyphs.hangul !== glyphs.nothing && glyphs.hangul !== glyphs.missing, 'Hangul is drawn with real glyphs (not empty, not the "missing glyph" box of a font that lacks Hangul)');
      t.expectMatch(fonts.family, /Barlow Condensed/, 'Barlow Condensed (with the Hangul fallback behind it)');
      t.expect(!/Agency|Segoe/i.test(fonts.family), 'no Agency FB / Segoe UI');
      t.expectEqual([fonts.weight, fonts.size, fonts.lh], ['700', '40px', '48px'], 'section title: Bold 40 / 48');
    });

    await t.step('controls: seven buttons with names, one data-qa each, nothing else is interactive', async () => {
      const own = (await t.controls()).filter((c) => c.qa && c.qa.startsWith('culture.'));
      t.expectEqual(own.map((c) => c.qa).sort(), [...CARDS.map((c) => c.more), 'culture.quote.next'].sort(), 'seven toggle buttons while everything is closed');
      t.expect(own.every((c) => c.name && c.name.trim().length > 0), `every control has an accessible name (${own.filter((c) => !c.name).map((c) => c.qa).join(', ')})`);
      t.expect(own.every((c) => String(c.tag).toLowerCase() === 'button'), 'they are real buttons');
      if (t.viewport.width >= 1900) t.expect(own.every((c) => c.ok44), 'all touch targets are at least 44 px on the kiosk screen');
      for (const c of CARDS) {
        const name = await h.cu('nameOf', c.more);
        t.expect(name.length > 3 && name.includes(await h.t(c.id === 'tips' ? 'culture.tips.title' : c.id === 'sight' ? 'culture.sight.title' : `culture.place.${c.id}.name`)), `${c.more}: the name is "details" plus the title of the card ("${name}")`);
      }
    });

    await t.step('every card opens and closes: click or tap, Enter, Space (aria-expanded, details, is-open, no leftovers)', async () => {
      for (const c of CARDS) {
        const before = await h.cu('card', c.card);
        t.expectEqual([before.expanded, before.hidden, before.open, before.controlsOk], ['false', true, false, true], `${c.id}: closed at the start, aria-controls points at the details`);
        await h.press(c.more);
        await h.cardIs(c, true, 'first click or tap');
        let s = await h.cu('card', c.card);
        t.expect(s.height > 60 && s.open && s.inlineHeight === '', `${c.id}: opened by a click or tap (details ${Math.round(s.height)} px high)`);
        if (c.route) {
          t.expect(await page.isVisible(`qa=${c.route}`), `${c.id}: the route button is visible in the opened card`);
          const hit = await h.cu('hit', c.route);
          t.expect(hit.h >= 79, `${c.id}: the touch target of the route button is ${hit.h.toFixed(0)} px high (the pill is ${hit.own.toFixed(0)}), 80 asked for`);
          const name = await h.cu('nameOf', c.route);
          t.expect(name.includes(await h.t('culture.route')) && name.includes(await h.t(c.id === 'sight' ? 'culture.sight.title' : `culture.place.${c.id}.name`)), `${c.id}: the route button is named "show route" + the card title ("${name}")`);
        } else {
          t.expectEqual(await page.eval(() => document.querySelectorAll('.cu-tips__details .cu-bullet').length), 3, 'tips: three more tips');
        }
        await h.press(c.more);
        await h.cardIs(c, false, 'second click or tap');
        s = await h.cu('card', c.card);
        t.expect(!s.open && s.expanded === 'false', `${c.id}: closed by a second click or tap`);
        // A tap leaves the button :active for about 150 ms after the finger is up (a browser timer that clears whatever is active then). A Space key
        // clicks only if the button is still :active at key up, so a Space pressed inside that window is lost (measured: 4 of 200 repeats on the phone
        // screen, always 135-194 ms after the tap; no such effect with a mouse). A pressed card is drawn at 99 %, so "idle" means the tap is over.
        await h.until('the tap is over (no card is pressed or in a transition)', () => window.__cu.idle());
        await page.focus(`qa=${c.more}`);
        await page.press('Enter');
        await h.cardIs(c, true, 'Enter');
        await page.press('Space');
        await h.cardIs(c, false, 'Space');
      }
      await checkGeometry(t, h, 'after closing');
    });

    await t.step('opening a card near the bottom scrolls it into view; closing everything gives the original sizes back', async () => {
      await h.cu('setContentScrollTop', 0);
      const stage0 = (await h.cu('scrollState', CARDS[5].card)).stage;
      for (const c of CARDS) {
        await h.press(c.more);
        await h.cardIs(c, true);
      }
      await h.until('the last card is fully inside the scroll region', (id) => window.__cu.insideContent(id), [CARDS[CARDS.length - 1].card], 8000);
      t.expect(await h.cu('contentScrollTop') > 0, 'the region scrolled to show the opened card');
      const after = await h.cu('scrollState', CARDS[5].card);
      t.expectEqual(after.scrolled, ['shell.content'], 'only the content region scrolled (no other ancestor, not the page)');
      t.expectEqual(after.stage, stage0, 'the stage did not move');
      await t.shot('all-open-ko');
      for (const c of CARDS) {
        await h.press(c.more);
        await h.cardIs(c, false);
      }
      await h.cu('setContentScrollTop', 0);
      await page.settle();
      await checkGeometry(t, h, 'all closed again');
    });

    await t.step('route buttons: the search window opens with the place name as the query (Korean)', async () => {
      await h.cu('spy');
      for (const c of ROUTE_CARDS) {
        await h.press(c.more);
        await h.cardIs(c, true);
        await h.cu('clearCalls');
        const want = await h.t(c.routeKey);
        t.expect(want.length > 1, `${c.id}: the query is a name (${want})`);
        await h.press(c.route);
        await h.until(`${c.id}: the search window is open`, () => window.__cu.overlay().visible && window.__cu.overlay().id === 'search');
        await coverForeign(t);
        t.expectEqual(await h.cu('lastCall'), { id: 'search', args: { query: want } }, `${c.id}: AION.overlay.open('search', {query}) with the name of the place`);
        t.expectEqual((await h.state()).overlay, 'search', `${c.id}: store.overlay is search`);
        await page.press('Escape');
        await h.until('the window is closed', () => window.__cu.overlay().open === null);
        const s = await h.cu('card', c.card);
        t.expectEqual([s.expanded, s.shown], ['true', true], `${c.id}: the card is still open after the window closed`);
        await h.press(c.more);
        await h.cardIs(c, false);
      }
      t.expectEqual((await h.cu('quote')).index, 0, 'the route buttons did not touch the quote');
    });

    await t.step('quote card: a click or tap shows the next saying, six sayings in a loop, the dots follow', async () => {
      const first = await h.cu('quote');
      t.expectEqual(first.dots, [true, false, false, false, false, false], 'six dots, the first is on');
      await checkQuoteFit(t, h, 'ko saying 1');
      const seen = [first.id];
      for (let i = 1; i <= 6; i++) {
        await h.press('culture.quote.next');
        await h.until(`saying ${i % 6}`, (n) => window.__cu.quote().index === n, [i % 6]);
        const q = await h.cu('quote');
        t.expectEqual(q.dots.map((d, k) => (d ? k : -1)).filter((k) => k >= 0), [i % 6], `dot ${i % 6} is on`);
        t.expect(q.text.startsWith('“') && q.text.endsWith('”') && q.by.startsWith('- '), `saying ${i % 6}: “quotation” and - author (${q.text.slice(0, 20)}...)`);
        await checkQuoteFit(t, h, `ko saying ${(i % 6) + 1}`);
        if (i < 6) seen.push(q.id);
      }
      t.expectEqual(new Set(seen).size, 6, 'six different sayings');
      t.expectEqual((await h.cu('quote')).id, 'q1', 'after six clicks the first one is back');
      t.expectEqual(await h.cu('textMismatches'), [], 'the saying on screen is the translation of its key');
      t.expect(await page.eval(() => window.__AION.errors.length === 0), 'no errors');
    });

    await t.step('quote timer: a new saying every 20 s (clock ticks), the count restarts after a click, and it stops while the tab is hidden', async () => {
      const at = async () => (await h.cu('quote')).index;
      const tick = (ms) => page.eval((m) => window.__AION.tick(m), { args: [ms] });
      const base = await at();
      await tick(19999);
      await page.settle();
      t.expectEqual(await at(), base, '19.999 s: still the same saying');
      await tick(1);
      await h.until('the saying changed after 20 s', (b) => window.__cu.quote().index === (b + 1) % 6, [base]);
      await tick(65000);
      await h.until('one step for a long pause, not three', (b) => window.__cu.quote().index === (b + 2) % 6, [base]);
      await page.settle();
      t.expectEqual(await at(), (base + 2) % 6, 'a pause of 65 s moves by one saying only');
      // a click restarts the count
      const b2 = await at();
      await tick(15000);
      await h.press('culture.quote.next');
      await h.until('clicked', (b) => window.__cu.quote().index === (b + 1) % 6, [b2]);
      await tick(19999);
      await page.settle();
      t.expectEqual(await at(), (b2 + 1) % 6, 'after a click the next change comes 20 s later, not at the old deadline');
      await tick(1);
      await h.until('changed 20 s after the click', (b) => window.__cu.quote().index === (b + 2) % 6, [b2]);
      // hidden tab: no timer
      const b3 = await at();
      await h.press('tab.transit');
      await h.until('the first tab is shown', () => window.AION.store.get('tab') === 'transit');
      await page.settle();
      await coverForeign(t);
      t.expectEqual((await h.cu('quote')).armed, false, 'the timer is off while another tab is shown');
      await tick(60000);
      await page.settle();
      t.expectEqual(await at(), b3, 'a hidden tab does not change its quote');
      await h.openTab();
      t.expectEqual((await h.cu('quote')).armed, true, 'showing the tab arms the timer again');
      await tick(19999);
      await page.settle();
      t.expectEqual(await at(), b3, 'the count starts when the tab is shown again, the time spent hidden does not count');
      await tick(1);
      await h.until('changed 20 s after the tab was shown', (b) => window.__cu.quote().index === (b + 1) % 6, [b3]);
      // a browser page nobody can see (screen off, window minimised): the ticks are ignored and do not use up the 20 s
      const b4 = await at();
      await page.eval(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); });
      await tick(25000);
      await page.settle();
      t.expectEqual(await at(), b4, 'a hidden page keeps its saying, however long it stays hidden');
      await page.eval(() => { delete document.hidden; });
      await tick(19999);
      await page.settle();
      t.expectEqual(await at(), b4, 'the time spent hidden does not count');
      await tick(1);
      await h.until('changed 20 s after the page became visible', (b) => window.__cu.quote().index === (b + 1) % 6, [b4]);
    });

    await t.step('opening status: follows the clock (open, closed with the opening time, closed day) and the language', async () => {
      const setTime = (iso) => page.eval((s) => window.__AION.setTime(s), { args: [iso] });
      // all five route cards have a chip (the closed ones too); the test looks at the two it opens
      const mine = ['culture.sight', 'culture.place.eats1'];
      const chipsOf = (state) => h.until(`chips ${state}`, (cards, st) => window.__cu.chips().filter((c) => cards.includes(c.card)).every((c) => c.state === st), [mine, state]);
      await h.press(CARDS[0].more);
      await h.cardIs(CARDS[0], true);
      await h.press('culture.place.eats1.more');
      await h.cardIs(CARDS[2], true);
      let chips = await h.cu('chips');
      const byCard = (id) => chips.find((c) => c.card === id);
      t.expectEqual([byCard('culture.sight').text, byCard('culture.sight').state], ['영업 중 · 18:00까지', 'open'], 'Friday 14:30: the palace is open until 18:00');
      t.expectEqual([byCard('culture.place.eats1').text, byCard('culture.place.eats1').state], ['영업 중 · 22:00까지', 'open'], 'the restaurant is open until 22:00');
      await setTime('2025-12-12T23:30:00+09:00');
      await chipsOf('closed');
      chips = await h.cu('chips');
      t.expectEqual(byCard('culture.place.eats1').text, '영업 종료', 'Friday 23:30: closed (the next opening is tomorrow, so no time is promised)');
      await setTime('2025-12-12T08:30:00+09:00');
      await chipsOf('closed');
      await h.until('the chip text follows the new time', () => window.__cu.chips().some((c) => /11:30/.test(c.text)));
      chips = await h.cu('chips');
      t.expectEqual(byCard('culture.place.eats1').text, '영업 종료 · 11:30에 영업 시작', 'Friday 08:30: closed, opens at 11:30');
      t.expectEqual(byCard('culture.sight').text, '영업 종료 · 09:00에 영업 시작', 'Friday 08:30: the palace opens at 09:00');
      await setTime('2025-12-16T10:00:00+09:00');
      await h.until('Tuesday', () => window.__cu.chips().some((c) => c.state === 'closedToday'));
      chips = await h.cu('chips');
      t.expectEqual([byCard('culture.sight').text, byCard('culture.sight').state], ['오늘 휴무', 'closedToday'], 'Tuesday: the palace is closed all day');
      await setTime('2025-12-12T14:30:00+09:00');
      await chipsOf('open');
      await h.press('culture.place.eats1.more');
      await h.cardIs(CARDS[2], false);
      await h.press(CARDS[0].more);
      await h.cardIs(CARDS[0], false);
    });

    if (!touch) {
      await t.step('states: hover veil, keyboard focus ring, pressed veil (drawn on the card)', async () => {
        const rest = await h.cu('style', 'culture.tips');
        t.expectEqual([rest.bg, rest.outline.startsWith('none') || rest.outline.startsWith('solid 0') || rest.outline.includes(' 0px')], ['none', true], 'at rest: no veil and no ring');
        await page.hover('qa=culture.tips.more');
        await h.until('hover veil', () => window.__cu.style('culture.tips').bg !== 'none');
        t.expectEqual((await h.cu('style', 'culture.quote')).bg, 'none', 'only the hovered card changes');
        await page.hover('qa=culture.quote.next');
        await h.until('hover moved', () => window.__cu.style('culture.tips').bg === 'none' && window.__cu.style('culture.quote').bg !== 'none');
        // keyboard focus: Tab from the first card
        await page.focus('qa=culture.sight.more');
        await page.press('Tab');
        t.expectEqual(await h.cu('focusVisible'), { qa: 'culture.tips.more', visible: true }, 'Tab moves to the tips card and :focus-visible matches');
        const ring = await h.cu('style', 'culture.tips');
        t.expectEqual(ring.outline, 'solid 4px', 'the focus ring is a 4 px outline on the card');
        t.expect((await h.cu('style', 'culture.sight')).outline.includes('0px') || (await h.cu('style', 'culture.sight')).outline.startsWith('none'), 'the card that lost the focus has no ring');
        // pressed: hold the mouse button down and look at the card
        const clicking = page.click('qa=culture.quote.next', { delay: 900 });
        let pressed = null;
        for (let i = 0; i < 40 && !pressed; i++) {
          await t.sleep(40);
          const s = await h.cu('style', 'culture.quote');
          if (s.transform !== 'none') pressed = s;
        }
        await clicking;
        t.expect(pressed !== null && pressed.bg !== 'none', `pressed: a darker veil and a slightly smaller card (${pressed ? pressed.transform : 'never seen'})`);
        await page.hover('qa=culture.sight.more');
        await page.hover('qa=culture.tips.more');
      });
    }

    await t.step('keyboard order: Tab goes through the cards, an opened card puts its route button right after its own button', async () => {
      await h.press('culture.place.eats2.more');
      await h.cardIs(CARDS[3], true);
      await page.focus('qa=culture.sight.more');
      const order = [];
      for (let i = 0; i < 7; i++) {
        await page.press('Tab');
        order.push((await page.focused()).qa);
      }
      t.expectEqual(order, ['culture.tips.more', 'culture.quote.next', 'culture.place.eats1.more', 'culture.place.eats2.more', 'culture.place.eats2.route', 'culture.place.cafe1.more', 'culture.place.cafe2.more'], 'reading order, the route button after its card');
      await h.press('culture.place.eats2.more');
      await h.cardIs(CARDS[3], false);
    });

    await t.step('language switch with every card open: English texts, no missing keys, route query in English, sizes of the closed layout unchanged', async () => {
      for (const c of CARDS) {
        await h.press(c.more);
        await h.cardIs(c, true);
      }
      await t.activate('qa=header.lang');
      await h.until('English', () => window.AION.store.get('lang') === 'en');
      await page.settle();
      t.expectEqual(await h.cu('titles'), EN_TITLES, 'English titles (sentence case in the data, "capitalize" in the CSS)');
      t.expectEqual(await h.cu('textMismatches'), [], 'every element shows the English text of its key');
      t.expectEqual((await page.text('qa=culture.demo')).trim(), 'Demo', 'English Demo label');
      const chips = await h.cu('chips');
      t.expectEqual(chips.find((c) => c.card === 'culture.sight').text, 'Open now · until 18:00', 'the status chips follow the language');
      t.expectEqual(await page.eval(() => getComputedStyle(document.querySelector('.cu-section__title')).textTransform), 'capitalize', 'English titles are capitalized by the CSS as in the design');
      await bootChecks(t);
      await h.cu('spy');
      await h.cu('clearCalls');
      await h.press('culture.place.eats2.route');
      await h.until('the search window opened', () => window.__cu.overlay().visible);
      await coverForeign(t);
      t.expectEqual(await h.cu('lastCall'), { id: 'search', args: { query: 'Solhyang Samgyetang' } }, 'English place name as the query');
      await page.press('Escape');
      await h.until('the window is closed', () => window.__cu.overlay().open === null);
      await h.cu('clearCalls');
      await h.press('culture.sight.route');
      await h.until('the search window opened', () => window.__cu.overlay().visible);
      t.expectEqual(await h.cu('lastCall'), { id: 'search', args: { query: 'Gyeongbokgung Palace' } }, 'English sight name as the query');
      await page.press('Escape');
      await h.until('the window is closed', () => window.__cu.overlay().open === null);
      await h.cu('setContentScrollTop', 0);
      await t.shot('all-open-en');
      for (const c of CARDS) {
        await h.press(c.more);
        await h.cardIs(c, false);
      }
      await h.cu('setContentScrollTop', 0);
      await page.settle();
      await checkGeometry(t, h, 'en');
      // every saying in English, too (all cards are closed here, so the row has its Figma height): back on the first one after six clicks
      const start = (await h.cu('quote')).index;
      for (let i = 0; i < 6; i++) {
        await checkQuoteFit(t, h, `en saying ${((start + i) % 6) + 1}`);
        await h.press('culture.quote.next');
        await h.until(`saying ${(start + i + 1) % 6}`, (n) => window.__cu.quote().index === n, [(start + i + 1) % 6]);
      }
      await t.shot('closed-en');
      await t.activate('qa=header.lang');
      await h.until('Korean again', () => window.AION.store.get('lang') === 'ko');
      await page.settle();
      t.expectEqual(await h.cu('textMismatches'), [], 'back in Korean: every element shows the Korean text again');
      t.expectEqual(await h.cu('titles'), KO_TITLES, 'Korean titles again');
    });

    await t.step('session reset: cards close and the quote goes back to the first saying; the tab starts clean when it is shown again', async () => {
      for (const c of [CARDS[0], CARDS[2], CARDS[5]]) {
        await h.press(c.more);
        await h.cardIs(c, true);
      }
      await h.press('culture.quote.next');
      await h.press('culture.quote.next');
      await h.until('third saying', () => window.__cu.quote().index !== 0);
      await page.eval(() => window.__AION.reset());
      await h.until('reset: first tab', () => window.AION.store.get('tab') === 'transit');
      await page.settle();
      await coverForeign(t);
      const states = await page.eval(() => ['culture.sight', 'culture.tips', 'culture.place.eats1', 'culture.place.eats2', 'culture.place.cafe1', 'culture.place.cafe2'].map((id) => window.__cu.card(id).expanded));
      t.expectEqual(states, ['false', 'false', 'false', 'false', 'false', 'false'], 'every card is closed after the reset');
      const q = await h.cu('quote');
      t.expectEqual([q.index, q.armed], [0, false], 'first saying, timer off (the tab is not shown)');
      await h.openTab();
      t.expectEqual(await h.cu('quote').then((x) => [x.index, x.armed]), [0, true], 'shown again: first saying, timer armed');
      await checkGeometry(t, h, 'after the reset');
    });

    await t.step('the quote card stays one button; the other cards have no hidden extra controls; no errors at the end', async () => {
      const own = (await t.controls()).filter((c) => c.qa && c.qa.startsWith('culture.'));
      t.expectEqual(own.length, 7, 'seven controls again');
      t.expectEqual(own.filter((c) => !c.qa).length, 0, 'every control has a data-qa');
      await bootChecks(t);
      await t.shot('final-ko');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 2: real animations and the live clock (no ?qa=1)

const motion = {
  name: 'culture-motion',
  url: 'index.html?kiosk=1&lang=ko&tab=culture',
  viewports: ['kiosk', 'laptop', 'phone'],
  // without ?qa=1 the weather provider would ask the real internet: the page is offline, those requests fail on purpose (not counted as problems)
  page: { offline: true },

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);
    t.exercise(...OWN_IDS);
    const eats1 = CARDS[2];

    await t.step('boot without ?qa=1: running clock, the tab is shown', async () => {
      await h.ready();
      await coverForeign(t);
      await page.emulateMedia({ reducedMotion: 'no-preference' }); // the OS of this computer may ask for reduced motion itself
      t.expectEqual(await page.eval(() => document.documentElement.getAttribute('data-aion-qa')), null, 'this page is not in QA mode');
      t.expectEqual(await page.eval(() => window.AION.clock.isFrozen()), false, 'the clock runs');
      await h.until('the culture panel is shown', () => window.AION.store.get('tab') === 'culture' && window.__cu.panelShown());
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });

    await t.step('a card opens and closes with a height animation that ends clean', async () => {
      // the click and the first look happen in ONE task, so a slow computer cannot let a 300 ms animation finish before it is looked at
      const clickAndLook = () => page.eval((id, card) => {
        document.querySelector('[data-qa="' + id + '"]').click();
        return window.__cu.card(card);
      }, { args: [eats1.more, eats1.card] });
      const mid = await clickAndLook();
      t.expect(mid.expanded === 'true' && mid.hidden === false, 'right after the click the details are in the page (opening)');
      t.expect(mid.anims >= 1, `the opening runs an animation (${mid.anims})`);
      await h.cardIs(eats1, true);
      let s = await h.cu('card', eats1.card);
      t.expectEqual([s.anims, s.inlineHeight, s.open], [0, '', true], 'open: no animation left, no inline height');
      const closing = await clickAndLook();
      t.expect(closing.expanded === 'false' && closing.anims >= 1, `closing runs an animation (${closing.anims})`);
      await h.cardIs(eats1, false);
      s = await h.cu('card', eats1.card);
      t.expectEqual([s.anims, s.hidden, s.open], [0, true, false], 'closed: hidden, no animation left');
      // and with a real click or tap
      await h.press(eats1.more);
      await h.cardIs(eats1, true);
      await h.press(eats1.more);
      await h.cardIs(eats1, false);
    });

    await t.step('fast toggling never leaves the card half open or hidden by an old animation', async () => {
      const sequences = [
        { name: 'open, close, open', clicks: 3, ends: true },
        { name: 'close, open (from open)', clicks: 2, ends: true },
        { name: 'close, open, close', clicks: 3, ends: false },
        { name: 'open, close', clicks: 2, ends: false },
      ];
      for (const seq of sequences) {
        await page.eval((id, n) => { const b = document.querySelector('[data-qa="' + id + '"]'); for (let i = 0; i < n; i++) b.click(); }, { args: [eats1.more, seq.clicks] });
        await h.cardIs(eats1, seq.ends);
        const s = await h.cu('card', eats1.card);
        t.expectEqual([s.expanded, s.anims, s.inlineHeight], [String(seq.ends), 0, ''], `${seq.name}: ends ${seq.ends ? 'open' : 'closed'} and clean`);
      }
      // reversals while an animation is half way: it is paused there (so the speed of the computer does not matter), then the next click comes
      for (const times of [2, 3, 2, 4]) {
        const startOpen = (await h.cu('card', eats1.card)).expanded === 'true';
        const states = await page.eval((id, card, n) => {
          const b = document.querySelector('[data-qa="' + id + '"]');
          const det = document.querySelector('[data-qa="' + card + '"] .cu-card__details');
          const out = [];
          for (let i = 0; i < n; i++) {
            b.click();
            const a = det.getAnimations()[0];
            out.push(a ? a.playState : 'none');
            if (a && i < n - 1) { a.pause(); a.currentTime = 150; }
          }
          return out;
        }, { args: [eats1.more, eats1.card, times] });
        t.expect(states.every((x) => x === 'running' || x === 'pending'), `${times} clicks: every click started an animation (${states.join(', ')})`);
        const ends = startOpen !== (times % 2 === 1);
        await h.cardIs(eats1, ends);
        await t.sleep(400); // an animation that was cancelled must not change anything later
        const s = await h.cu('card', eats1.card);
        t.expectEqual([s.expanded, s.shown === true || s.hidden === true, s.anims, s.inlineHeight], [String(ends), true, 0, ''], `${times} clicks with paused animations in between: ends ${ends ? 'open' : 'closed'}, nothing left over`);
      }
      if ((await h.cu('card', eats1.card)).expanded === 'true') {
        await h.press(eats1.more);
        await h.cardIs(eats1, false);
      }
    });

    await t.step('reduced motion: the details change at once, without an animation', async () => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const r = await page.eval((id, card) => {
        const b = document.querySelector('[data-qa="' + id + '"]');
        b.click();
        const a = window.__cu.card(card);
        const reduced = window.AION.motion.reduced();
        b.click();
        const c = window.__cu.card(card);
        return { reduced, opened: [a.expanded, a.hidden, a.anims], closed: [c.expanded, c.hidden, c.anims] };
      }, { args: [eats1.more, eats1.card] });
      t.expectEqual(r.reduced, true, 'the OS setting is seen');
      t.expectEqual(r.opened, ['true', false, 0], 'opened in the same task, no animation');
      t.expectEqual(r.closed, ['false', true, 0], 'closed in the same task, no animation');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    });

    await t.step('the quote timer also works with the running clock', async () => {
      const b = (await h.cu('quote')).index;
      await page.eval(() => window.__AION.tick(20500));
      await h.until('changed', (x) => window.__cu.quote().index === (x + 1) % 6, [b]);
      await h.press('culture.quote.next');
      await h.until('next by click', (x) => window.__cu.quote().index === (x + 2) % 6, [b]);
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 3: the UI Kit page

const kit = {
  name: 'culture-kit',
  url: 'ui-kit.html?qa=1&lang=ko&day=day&wx=clear',
  viewports: ['laptop'],

  async run(t) {
    const { page } = t;
    t.exercise(...OWN_IDS);

    await t.step('every cu.* component builds all its examples and states without an error panel, and the states look different', async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true && !!document.querySelector('#stage[data-kit-ready="1"]'), { timeout: 30000 });
      await page.settle();
      await declareKitCovered(t); // before the root is wiped: the kit page has hundreds of controls of its own
      const result = await page.eval(() => {
        const root = document.querySelector('[data-qa="kit.root"]');
        root.textContent = '';
        const out = { components: [], built: [], styles: {} };
        const wrapFor = () => {
          const wrap = document.createElement('div');
          wrap.style.cssText = 'display:block;margin:12px;padding:12px;background:#27508a;position:relative';
          wrap.setAttribute('inert', ''); // samples, not live controls: the runner does not count inert elements
          root.appendChild(wrap);
          return wrap;
        };
        for (const c of window.AION.ui.list().filter((x) => x.name.indexOf('cu.') === 0)) {
          out.components.push(c.name);
          const meta = c.kit;
          const items = [].concat((meta.examples || []).map((e) => ({ label: e.label, props: e.props })), (meta.states || []).map((s) => ({ label: 'state ' + s.name, props: s.props })));
          for (const it of items) {
            const wrap = wrapFor();
            const el = window.AION.ui.build(c.name, it.props);
            wrap.appendChild(el);
            const r = el.getBoundingClientRect();
            out.built.push({ name: c.name, label: it.label, error: el.classList.contains('ui-error'), w: Math.round(r.width), h: Math.round(r.height), group: meta.group, title: meta.title });
            if (/^state /.test(it.label) && el.classList.contains('cu-card')) {
              const cs = getComputedStyle(el);
              (out.styles[c.name] = out.styles[c.name] || {})[it.label] = { bg: cs.backgroundImage, outline: cs.outlineStyle + ' ' + cs.outlineWidth, transform: cs.transform, expanded: el.querySelector('.cu-card__main').getAttribute('aria-expanded'), details: el.querySelector('.cu-card__details') ? !el.querySelector('.cu-card__details').hidden : null };
            } else if (el.classList.contains('cu-card')) {
              const cs = getComputedStyle(el);
              (out.styles[c.name] = out.styles[c.name] || {}).rest = { bg: cs.backgroundImage, outline: cs.outlineStyle + ' ' + cs.outlineWidth, transform: cs.transform };
            }
          }
        }
        out.errors = window.__AION.errors;
        out.missing = window.__AION.missingKeys;
        return out;
      });
      t.expectEqual(result.components.sort(), ['cu.demoTag', 'cu.placeCard', 'cu.quoteCard', 'cu.section', 'cu.sightCard', 'cu.status', 'cu.tag', 'cu.tipsCard'], 'eight components of the culture tab are registered');
      t.expect(result.built.length >= 24, `${result.built.length} variants were built`);
      t.expectEqual(result.built.filter((b) => b.error).map((b) => `${b.name} ${b.label}`), [], 'no example turned into an error panel');
      t.expectEqual(result.built.filter((b) => !(b.w > 0 && b.h > 0)).map((b) => `${b.name} ${b.label}`), [], 'every example has a size');
      t.expectEqual(result.built.filter((b) => b.group !== 'Culture' || !b.title).length, 0, 'kit group "Culture" and a title for every component');
      for (const name of ['cu.sightCard', 'cu.tipsCard', 'cu.quoteCard', 'cu.placeCard']) {
        const s = result.styles[name];
        t.expect(s && s['state hover'].bg !== s.rest.bg, `${name}: the hover state has a veil`);
        t.expect(s['state pressed'].bg !== s.rest.bg && s['state pressed'].transform !== 'none', `${name}: the pressed state has a veil and is slightly smaller`);
        t.expectEqual(s['state focus'].outline, 'solid 4px', `${name}: the focus state has the 4 px ring`);
      }
      for (const name of ['cu.sightCard', 'cu.tipsCard', 'cu.placeCard']) {
        const s = result.styles[name]['state expanded'];
        t.expectEqual([s.expanded, s.details], ['true', true], `${name}: the expanded state shows the details`);
      }
      t.expectEqual(result.errors, [], 'no errors while building');
      t.expectEqual(result.missing, [], 'no missing i18n keys');
      t.note(`${result.built.length} variants: ${result.built.map((b) => `${b.name} ${b.label}`).join('; ')}`);
      await t.shot('components');
    });
  },
};

export default [culture, motion, kit];
