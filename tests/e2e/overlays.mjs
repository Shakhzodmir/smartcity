/**
 * Browser tests of the three windows of the rail: SEARCH, EMERGENCY INFO and SETTINGS (js/overlays/search*.js, emergency*.js, settings*.js,
 * js/ui/ov-*.js), for tools/qa/run.mjs. Three scenarios:
 *
 *   overlays          the windows as a visitor uses them: size and place against the Figma frames, every control and what it does
 *                     (search: typing, results, keys, a click on a result of every kind, the "show route" buttons of the culture tab, no result;
 *                     emergency: the four lines only pretend to call; settings: every setting changes the page behind the window, Reset),
 *                     Escape, the close button and the backdrop, the focus going back to the button that opened the window
 *   overlays-motion   the real animations (no ?qa=1): the close button dissolves the window in 190 ms, Escape does not, reduced motion switches the dissolve off
 *   overlays-kit      ui-kit.html: every example and state of the ov.* components builds without an error panel
 *
 * Run them in both browsers on the three screens and fail on controls nobody touched:
 *   node tools/qa/run.mjs tests/e2e/overlays.mjs --viewport kiosk,laptop,phone --browser both --strict-controls
 * The shell and the presenter panel are tested by tests/e2e/shell.mjs (declareShellCovered); the cards a search result leads to belong to the tabs
 * (their controls are declared exercised here, coverForeign). Only the controls of the three windows matter: every one of them is used by `overlays`.
 *
 * Sizes are checked in design pixels (the 1920 x 3414 stage), so the same numbers hold on every screen: measured from getBoundingClientRect() and
 * divided by AION.stage.scale. The numbers come from the Figma frames (ICONS 1:33405 / 1:33673 / 1:34109 and the Korean MAIN frames 1:4127 / 1:4177 /
 * 1:4225; measured in .work/qa/overlays-compare.md): left edge x 415, width 1159, top 320 / 240 / 260, heights 365 / 633 / 664.
 */
import { declareShellCovered } from '../helpers/shell-controls.mjs';
import { declareKitCovered } from './kit.mjs'; // the kit page's own controls belong to the kit scenarios (this one wipes the root and builds its own samples)

const MAIN_URL = 'index.html?qa=1&kiosk=1&lang=ko&day=day&wx=clear';
const WINDOWS = ['search', 'emergency', 'settings'];

/** Figma frames (design px): top of the window, design height (the settings window grows below the designed part: its extra block is a PROPOSAL). */
const FRAME = { search: { y: 320, h: 365 }, emergency: { y: 240, h: 633 }, settings: { y: 260, h: 664 } };
const TITLE = { ko: { search: '검색', emergency: '비상 안내', settings: '설정' }, en: { search: 'Search', emergency: 'Emergency info', settings: 'Settings' } };
const LINES = ['rescue', 'fire', 'hospital', 'police'];

/** A result of every kind: what is typed, the doc id of the row, the tab it leads to, the card (data-qa ids, first one found) and the toggle that opens it. */
const GOTO = [
  { q: 'route 85', doc: 'bus:85', tab: 'transit', cards: ['transit.card.85'], open: 'transit.more.85' },
  { q: 'market st', doc: 'stop:42:2', tab: 'transit', cards: ['transit.card.42'], open: 'transit.more.42' },
  { q: 'extended hours', doc: 'notice:b3', tab: 'transit', cards: ['transit.notice.root', 'transit.notice'], open: null },
  { q: 'line 2', doc: 'line:2', tab: 'transit', cards: ['metro.card.2'], open: 'metro.line.2' },
  { q: 'palace', doc: 'sight:palace', tab: 'culture', cards: ['culture.sight'], open: 'culture.sight.more' },
  { q: 'solhyang', doc: 'place:eats2', tab: 'culture', cards: ['culture.place.eats2'], open: 'culture.place.eats2.more' },
  { q: 'dalbitgol', doc: 'news:a1', tab: 'news', cards: ['news.card.a1'], open: 'news.more.a1' },
  { q: 'forum', doc: 'schedule:s2', tab: 'news', cards: ['news.schedule'], open: null },
  { q: 'humidity', doc: 'wx:humidity', tab: 'weather', cards: ['weather.tile.humidity'], open: null },
];

/** The data-qa of a result row (js/overlays/search.js: every run of other characters becomes a dot). */
const rowQa = (doc) => `overlay.search.result.${doc.replace(/[^A-Za-z0-9]+/g, '.')}`;
const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol;

// ---------------------------------------------------------------------------------------------------------------------------
// in-page helpers

/** Functions that run IN THE PAGE (installed once per page load as window.__ov; they must not use anything from this file). */
function installProbe() {
  const A = window.AION;
  const qa = (id) => document.querySelector('[data-qa="' + id + '"]');
  const design = (el) => {
    const s = document.getElementById('stage').getBoundingClientRect();
    const k = A.stage.scale;
    const r = el.getBoundingClientRect();
    return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
  };
  const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const frame = () => document.querySelector('.ui-overlay__layer > .ui-window');
  window.__ov = {
    box(id) { const el = qa(id); return el ? design(el) : null; },
    boxSel(sel, i) { const els = document.querySelectorAll(sel); return els[i || 0] ? design(els[i || 0]) : null; },
    /** the window frame: id, role, modal, accessible name, box in design px (relative to the stage) */
    win() {
      const el = frame();
      if (!el) return null;
      const lb = el.getAttribute('aria-labelledby');
      const title = lb ? document.getElementById(lb) : null;
      const out = design(el);
      out.id = el.getAttribute('data-overlay-id');
      out.role = el.getAttribute('role');
      out.modal = el.getAttribute('aria-modal');
      out.name = title ? title.textContent.trim() : (el.getAttribute('aria-label') || '');
      out.titleFont = title ? parseFloat(getComputedStyle(title).fontSize) : 0;
      return out;
    },
    openId() { return A.store.get('overlay'); },
    gone() { return !frame() && A.store.get('overlay') === null; },
    focusInside() { const w = frame(); return !!w && w.contains(document.activeElement); },
    focusQa() { const e = document.activeElement; return e && e.getAttribute ? e.getAttribute('data-qa') : null; },
    focusIn(id) { const el = qa(id); return !!el && el.contains(document.activeElement); },
    state() { return A.store.snapshot(); },
    stageAttrs() {
      const s = document.getElementById('stage');
      return {
        lang: s.getAttribute('data-lang'), day: s.getAttribute('data-day'), dayMode: s.getAttribute('data-day-mode'), fx: s.getAttribute('data-fx'),
        reduced: s.getAttribute('data-reduced'), textScale: s.getAttribute('data-text-scale'), autorefresh: s.getAttribute('data-autorefresh'),
        notify: s.getAttribute('data-notify'), sound: s.getAttribute('data-sound'), ov: s.getAttribute('data-ov'),
      };
    },
    prefs() { return { autoRefresh: A.prefs.get('autoRefresh'), notifications: A.prefs.get('notifications'), sound: A.prefs.get('sound') }; },
    sound() { return { count: A.sound.count(), last: A.sound.names().slice(-1)[0] || null }; },
    checked(id) { const el = qa(id); return el ? el.getAttribute('aria-checked') : null; },
    attr(id, name) { const el = qa(id); return el ? el.getAttribute(name) : null; },
    text(id) { const el = qa(id); return el ? el.textContent.trim() : null; },
    visible(id) { return shown(qa(id)); },
    count(sel) { return document.querySelectorAll(sel).length; },
    fontSize(sel) { const el = document.querySelector(sel); return el ? parseFloat(getComputedStyle(el).fontSize) : 0; },
    /** the search window: the typed text, the rows (qa ids), the group titles with their counts, the active row, the status line */
    search() {
      const input = qa('overlay.search.input');
      const rows = [...document.querySelectorAll('.ov-result')];
      const active = rows.find((r) => r.classList.contains('is-active')) || null;
      return {
        value: input ? input.value : null,
        placeholder: input ? input.getAttribute('placeholder') : null,
        expanded: input ? input.getAttribute('aria-expanded') : null,
        activeDescendant: input ? input.getAttribute('aria-activedescendant') : null,
        rows: rows.map((r) => r.getAttribute('data-qa')),
        activeQa: active ? active.getAttribute('data-qa') : null,
        activeId: active ? active.id : null,
        selected: rows.filter((r) => r.getAttribute('aria-selected') === 'true').length,
        groups: [...document.querySelectorAll('.ov-group')].map((g) => ({ group: g.getAttribute('data-group'), name: g.querySelector('.ov-group__name').textContent, count: (g.querySelector('.ov-group__count') || {}).textContent || '', rows: g.querySelectorAll('.ov-result').length })),
        clear: shown(qa('overlay.search.clear')),
        none: shown(qa('overlay.search.none')),
        noneText: qa('overlay.search.none') ? qa('overlay.search.none').textContent.trim() : '',
        chips: [...document.querySelectorAll('[data-qa^="overlay.search.suggest."]')].map((c) => c.textContent.trim()),
        status: [...document.querySelectorAll('.ov-search__panel ~ [role="status"], .ui-window [role="status"].ui-sr-only')].map((s) => s.textContent.trim()).filter(Boolean),
        listVisible: shown(document.getElementById('ov-search-results')),
      };
    },
    /** where a result led to: the pulsing card, the tab, the scroll, whether the card lies in the content region */
    arrived(cardIds) {
      const hit = document.querySelector('[data-search-hit]');
      const content = A.shell.content;
      const c = content.getBoundingClientRect();
      let card = null;
      for (const id of cardIds) { const el = qa(id); if (el && shown(el)) { card = el; break; } }
      const r = card ? card.getBoundingClientRect() : null;
      return {
        tab: A.store.get('tab'),
        hit: hit ? hit.getAttribute('data-qa') : null,
        cardFound: card ? card.getAttribute('data-qa') : null,
        cardIsHit: !!card && hit === card,
        inView: !!r && r.top >= c.top - 2 && r.top < c.bottom - 20,
        scrollTop: content.scrollTop,
        focusInCard: !!card && card.contains(document.activeElement),
        hasFocusable: !!card && (card.matches(A.dom.FOCUSABLE) || !!card.querySelector(A.dom.FOCUSABLE)),
      };
    },
    expanded(id) { const el = qa(id); return el ? el.getAttribute('aria-expanded') : null; },
    /** the emergency lines */
    lines() {
      return [...document.querySelectorAll('.ov-callrow')].map((li) => {
        const b = li.querySelector('.ov-call');
        const d = li.querySelector('.ov-callrow__detail');
        const hang = li.querySelector('.ov-callrow__hangup');
        return {
          id: li.getAttribute('data-call'), state: li.getAttribute('data-state'), expanded: b.getAttribute('aria-expanded'),
          detail: shown(d), status: li.querySelector('.ov-callrow__status-text') ? li.querySelector('.ov-callrow__status-text').textContent.trim() : '',
          hangup: shown(hang), name: b.getAttribute('aria-label'), text: b.textContent.trim().replace(/\s+/g, ' '),
        };
      });
    },
    toasts() { return [...document.querySelectorAll('[data-qa="toast.item"]')].map((e) => ({ text: e.textContent.trim(), shown: shown(e) })); },
    toastHostShown() { const host = document.querySelector('.ui-toast-host'); return host ? getComputedStyle(host).display !== 'none' : null; },
    toast(text) { window.AION.toast.show({ text }); return true; },
    probeCount() { return window.__ovRefresh || 0; },
    addProbeProvider() {
      if (A.data.has('ovprobe')) return false;
      window.__ovRefresh = 0;
      A.data.register('ovprobe', { get() { return null; }, subscribe() { return function () {}; }, start() {}, stop() {}, refresh() { window.__ovRefresh += 1; return Promise.resolve(); } });
      return true;
    },
    hrefs() { return { tel: document.querySelectorAll('a[href^="tel:"], a[href^="sms:"]').length, links: document.querySelectorAll('.ui-overlay a[href]').length }; },
    ringing() { return A.sound.count(); },
    /** the window text, to look for phone numbers: everything in it, and what is on screen */
    windowText() { const w = frame(); return w ? { all: w.textContent.replace(/\s+/g, ' '), visible: w.innerText.replace(/\s+/g, ' ') } : { all: '', visible: '' }; },
    activeInfo() { const e = document.activeElement; return { tag: e ? e.tagName : null, qa: e && e.getAttribute ? e.getAttribute('data-qa') : null, role: e && e.getAttribute ? e.getAttribute('role') : null }; },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// the helpers of a scenario

function helpers(t) {
  const { page } = t;
  const h = {
    /** Call a function of window.__ov (JSON arguments). */
    ov: (call, ...args) => page.eval(`window.__ov.${call}(${args.map((a) => JSON.stringify(a)).join(',')})`),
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
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 15000 });
      await page.settle();
      await page.eval(installProbe);
    },
    /** The controls of the other areas that are on screen are not tested here: declare them exercised (the tabs have their own scenarios). */
    cover: async () => {
      for (const c of await t.controls()) {
        if (!c.qa) continue;
        if (!c.qa.startsWith('overlay.')) t.exercise(c.qa);
        // the rows of a result list change with every query: the effect of a row is tested with real clicks on one row of each kind
        else if (c.qa.startsWith('overlay.search.result.') || c.qa.startsWith('overlay.search.suggest.')) t.exercise(c.qa);
      }
    },
    /** Back to the start state: no window, language ko, day, the first tab, scrolled to the top, no toast. */
    fresh: async () => {
      await page.eval(() => {
        const A = window.AION;
        A.overlay.close();
        A.reset();
        A.store.set('fx', 'high');
        A.store.set('reduced', false);
        A.store.set('lang', 'ko');
        A.store.set('dayMode', 'day');
        A.store.set('tab', 'transit');
        A.shell.content.scrollTop = 0;
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      });
      await page.settle();
    },
    /** Open a window with the rail button (a real click or tap) and wait until it is on screen. */
    open: async (id) => {
      await h.press(`rail.${id}`);
      await h.until(`${id} window visible`, (x) => window.__ov.openId() === x && !!window.__ov.win(), [id]);
      await page.settle();
      return h.ov('win');
    },
    closed: async (what) => h.until(`${what}: the window is closed`, () => window.__ov.gone()),
    typeQuery: async (text) => {
      await page.type('qa=overlay.search.input', text, { clear: true });
    },
    rows: async () => (await h.ov('search')).rows,
  };
  return h;
}

// ---------------------------------------------------------------------------------------------------------------------------
// the main scenario

const main = {
  name: 'overlays',
  url: MAIN_URL,
  viewports: ['kiosk', 'laptop', 'phone'],
  page: { locale: 'ko-KR', timezone: 'Asia/Seoul' },
  timeout: 15000,

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    const only = (process.env.OV_PARTS || 'frame,search,emergency,settings,cross').split(',');
    const part = (name) => only.includes(name);
    const step = (name, fn) => t.step(name, async () => { await h.fresh(); await fn(); await h.cover(); }, { soft: true });

    declareShellCovered(t);
    await t.step('boot: the page is ready, the three windows are registered', async () => {
      await h.ready();
      await h.cover();
      const st = await h.state();
      t.expectEqual([st.overlay, st.tab, st.lang], [null, 'transit', 'ko'], 'start state: no window, transit tab, Korean');
      t.expect(await page.eval(() => window.AION.stage.scale > 0), 'the stage has a scale');
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no error was reported while booting');
      const phones = await page.eval(() => window.AION.emergencyData.PUBLIC);
      t.expectEqual(phones, ['119', '112', '120', '110'], 'the only phone numbers of the demo are the public ones');
    });

    // -------------------------------------------------------------------------------------------------------------------
    // the frame: size, place, title, close button, focus, Escape, backdrop (both languages)
    if (part('frame')) {
      for (const lang of ['ko', 'en']) {
        for (const id of WINDOWS) {
          await step(`${id} (${lang}): the window sits where the Figma frame has it and closes by Escape, the X and the backdrop`, async () => {
            if (lang === 'en') await page.eval(() => window.AION.store.set('lang', 'en'));
            const w = await h.open(id);
            t.expectEqual([w.role, w.modal], ['dialog', 'true'], 'role=dialog aria-modal=true');
            t.expectEqual(w.name, TITLE[lang][id], 'the window is named like its title');
            t.expect(near(w.x, 415, 1.5) && near(w.y, FRAME[id].y, 1.5) && near(w.w, 1159, 1.5), `place and width: x ${w.x.toFixed(1)}, y ${w.y.toFixed(1)}, width ${w.w.toFixed(1)} (Figma: 415, ${FRAME[id].y}, 1159)`);
            if (id === 'settings') t.expect(w.h >= FRAME[id].h - 2, `the settings window is at least as high as the frame (${w.h.toFixed(1)} >= ${FRAME[id].h})`);
            else t.expect(near(w.h, FRAME[id].h, 2), `height ${w.h.toFixed(1)} (Figma: ${FRAME[id].h})`);
            const wantTitle = lang === 'en' || id === 'settings' ? 128 : 96;
            t.expect(near(w.titleFont, wantTitle, wantTitle * 0.08), `the title is set at about ${wantTitle} px (${w.titleFont.toFixed(1)}; Hangul is set a little smaller, see css/ui/ov-window.css)`);
            const x = await h.ov('box', `overlay.${id}.close`);
            t.expect(near(x.x - w.x + x.w / 2, 1057, 2.5) && near(x.y - w.y + x.h / 2, 106, 2.5), `the close button is centred on the Figma X glyph (${(x.x - w.x + x.w / 2).toFixed(1)}, ${(x.y - w.y + x.h / 2).toFixed(1)}; Figma 1057, 106)`);
            t.expect(await h.ov('focusInside'), 'the focus moved into the window');
            t.expectEqual((await h.ov('stageAttrs')).ov, id, 'the stage knows which window is open (data-ov)');
            await t.shot(`window-${id}-${lang}`);
            // the focus stays inside: Tab and Shift+Tab
            for (let i = 0; i < 14; i++) {
              await page.press(i % 3 === 2 ? 'Shift+Tab' : 'Tab');
              if (!(await h.ov('focusInside'))) throw new Error(`${id}: the focus left the window after ${i + 1} key presses (${JSON.stringify(await h.ov('activeInfo'))})`);
            }
            // Escape
            await page.press('Escape');
            await h.closed('Escape');
            t.expectEqual(await h.ov('focusQa'), `rail.${id}`, 'Escape returns the focus to the rail button');
            // the close button
            await h.open(id);
            await h.press(`overlay.${id}.close`);
            await h.closed('the close button');
            t.expectEqual(await h.ov('focusQa'), `rail.${id}`, 'the close button returns the focus to the rail button');
            // the backdrop (a point far from the window)
            await h.open(id);
            const b = await page.rect('qa=overlay.backdrop');
            await page.activate('qa=overlay.backdrop', { dx: -(b.width / 2 - 6), dy: -(b.height / 2 - 6) });
            await h.closed('the backdrop');
            t.expectEqual(await h.ov('focusQa'), `rail.${id}`, 'a click on the backdrop returns the focus to the rail button');
          });
        }
      }

      await step('the rail switches from one window to another, the stage dims and blurs what is behind them, the rail stays on top', async () => {
        await h.open('search');
        await h.press('rail.emergency');
        await h.until('the emergency window replaced the search window', () => window.__ov.openId() === 'emergency' && window.__ov.win() && window.__ov.win().id === 'emergency');
        await h.press('rail.settings');
        await h.until('the settings window replaced it', () => window.__ov.openId() === 'settings' && window.__ov.win() && window.__ov.win().id === 'settings');
        const look = await page.eval(() => {
          const bd = document.querySelector('.ui-overlay__backdrop');
          const cs = getComputedStyle(bd);
          const rail = document.querySelector('.sh-rail');
          const rz = Number(getComputedStyle(rail).zIndex);
          const oz = Number(getComputedStyle(document.querySelector('.ui-overlay')).zIndex);
          return { blur: cs.backdropFilter || cs.webkitBackdropFilter, railZ: rz, overlayZ: oz };
        });
        t.expect(/blur\(40px\)/.test(look.blur), `the backdrop blurs the screen behind the window like the Figma modal state (${look.blur})`);
        t.expect(look.railZ > look.overlayZ, `the rail stays above the backdrop (z ${look.railZ} > ${look.overlayZ})`);
        await page.press('Escape');
        await h.closed('Escape');
      });
    }

    // -------------------------------------------------------------------------------------------------------------------
    // SEARCH
    if (part('search')) {
      await step('search: the window is the design while nothing is typed (field, placeholder, magnifier), the field has the focus', async () => {
        const w = await h.open('search');
        const f = await h.ov('box', 'overlay.search.input');
        const field = await page.eval(() => { const b = window.__ov.boxSel('.ov-field', 0); return b; });
        t.expect(near(field.x - w.x, 78, 1.5) && near(field.y - w.y, 223, 1.5) && near(field.w, 1003, 1.5) && near(field.h, 87, 1.5), `the field: x ${(field.x - w.x).toFixed(1)}, y ${(field.y - w.y).toFixed(1)}, ${field.w.toFixed(1)} x ${field.h.toFixed(1)} (Figma 78, 223, 1003 x 87)`);
        t.expect(f.w > 600, 'the text input fills the field');
        const s = await h.ov('search');
        t.expectEqual(s.placeholder, '검색어를 입력하고 누르세요...', 'the Korean placeholder of the design');
        t.expectEqual([s.value, s.rows.length, s.clear, s.none, s.listVisible], ['', 0, false, false, false], 'nothing typed: no result, no clear button');
        t.expectEqual(await h.ov('focusQa'), 'overlay.search.input', 'the field has the focus (autofocus)');
        const mag = await h.ov('box', 'overlay.search.submit');
        t.expect(mag && near(mag.x - w.x + mag.w / 2, 78 + 1003 - 27 - 23, 3), 'the magnifier button sits at the right end of the field');
        await page.eval(() => window.AION.store.set('lang', 'en'));
        t.expectEqual((await h.ov('search')).placeholder, 'Enter search term and press', 'the English placeholder follows the language while the window is open');
        await page.eval(() => window.AION.store.set('lang', 'ko'));
      });

      await step('search: typing finds things in the demo data, grouped, with a count; clear empties the field', async () => {
        await h.open('search');
        await h.typeQuery('bus');
        await h.until('results for bus', () => window.__ov.search().rows.length > 0);
        let s = await h.ov('search');
        t.expect(s.groups.length >= 1 && s.groups[0].group === 'transit', `the Bus group comes first (${JSON.stringify(s.groups)})`);
        t.expect(s.rows.includes(rowQa('bus:85')) && s.rows.includes(rowQa('bus:101')), 'the routes of the buses whose name has "bus" are found');
        t.expect(/^\d+ \/ \d+$/.test(s.groups[0].count), `the group says how many of the hits are shown (${s.groups[0].count})`);
        t.expectEqual([s.expanded, s.selected, s.activeDescendant === s.activeId], ['true', 1, true], 'the list is expanded, exactly one row is selected, the field points at it (aria-activedescendant)');
        t.expectEqual(s.clear, true, 'the clear button shows up as soon as something is typed');
        t.expect(s.status.some((x) => /\d/.test(x)), `a status line announces the number of results (${JSON.stringify(s.status)})`);
        await h.press('overlay.search.clear');
        s = await h.ov('search');
        t.expectEqual([s.value, s.rows.length, s.clear, s.listVisible], ['', 0, false, false], 'clear: the field is empty again, the results are gone');
        t.expectEqual(await h.ov('focusQa'), 'overlay.search.input', 'the focus is back in the field after clear');
        // several words, upper case, a typo-free partial word
        await h.typeQuery('UNIV route');
        await h.until('results for univ route', () => window.__ov.search().rows.length > 0);
        s = await h.ov('search');
        t.expect(s.rows.some((r) => r.startsWith('overlay.search.result.stop.')), 'two words (and capitals) find a stop of a route');
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('search: Korean works, half a syllable and the initial consonants too; English finds the Korean name and the other way round', async () => {
        await h.open('search');
        await h.typeQuery('마켓');
        await h.until('results for 마켓', () => window.__ov.search().rows.length > 0);
        t.expectEqual((await h.rows())[0], rowQa('stop:42:2'), '"마켓" finds the stop "마켓 거리" first');
        await h.typeQuery('ㅁㅋ');
        await h.until('results for ㅁㅋ', () => window.__ov.search().rows.length > 0);
        t.expect((await h.rows()).includes(rowQa('stop:42:2')), 'the initial consonants ㅁㅋ find "마켓 거리"');
        await h.typeQuery('경복');
        await h.until('results for 경복', () => window.__ov.search().rows.length > 0);
        t.expectEqual((await h.rows())[0], rowQa('sight:palace'), '"경복" finds the palace');
        await h.typeQuery('palace');
        await h.until('palace in English', () => window.__ov.search().rows.length > 0);
        t.expectEqual((await h.rows())[0], rowQa('sight:palace'), 'the English word finds the same card while the page is Korean');
        await h.typeQuery('119');
        await h.until('results for 119', () => window.__ov.search().rows.length > 0);
        t.expectEqual((await h.rows())[0], rowQa('em:rescue'), '"119" finds the emergency line');
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('search: the keys: Up and Down move (and wrap), Enter opens the active result, Enter on an empty field does nothing', async () => {
        await h.open('search');
        await page.press('Enter');
        t.expectEqual(await h.ov('openId'), 'search', 'Enter on an empty field keeps the window open');
        await h.typeQuery('route');
        await h.until('results for route', () => window.__ov.search().rows.length >= 3);
        let s = await h.ov('search');
        const first = s.rows[0];
        t.expectEqual(s.activeQa, first, 'the first row is active');
        await page.press('ArrowDown');
        s = await h.ov('search');
        t.expectEqual(s.activeQa, s.rows[1], 'Down moves to the second row');
        t.expectEqual([s.selected, s.activeDescendant === s.activeId], [1, true], 'one row selected, aria-activedescendant follows');
        await page.press('ArrowUp');
        await page.press('ArrowUp');
        s = await h.ov('search');
        t.expectEqual(s.activeQa, s.rows[s.rows.length - 1], 'Up from the first row wraps to the last');
        await page.press('ArrowDown');
        s = await h.ov('search');
        t.expectEqual(s.activeQa, first, 'Down from the last row wraps to the first');
        t.expectEqual(await h.ov('focusQa'), 'overlay.search.input', 'the focus stays in the field the whole time');
        await page.press('ArrowDown');
        await page.press('Enter');
        await h.closed('Enter');
        const st = await h.state();
        t.expect(['transit', 'culture', 'news', 'weather'].includes(st.tab), 'Enter on a result closed the window and went to a tab');
      });

      await step('search: Enter is ignored while a Hangul syllable is being composed (the input method owns the key)', async () => {
        await h.open('search');
        await h.typeQuery('route');
        await h.until('results for route', () => window.__ov.search().rows.length > 0);
        await page.eval(() => { document.querySelector('[data-qa="overlay.search.input"]').dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); });
        await page.press('Enter');
        t.expectEqual(await h.ov('openId'), 'search', 'Enter during a composition does not open a result');
        await page.eval(() => { document.querySelector('[data-qa="overlay.search.input"]').dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })); });
        await page.press('Enter');
        await h.closed('Enter after the composition');
      });

      for (const g of GOTO) {
        await step(`search: a click on a result of the kind "${g.doc}" closes the window and leads to the card (${g.tab})`, async () => {
          await h.open('search');
          await h.typeQuery(g.q);
          await h.until(`the row ${g.doc}`, (qa) => !!document.querySelector('[data-qa="' + qa + '"]'), [rowQa(g.doc)]);
          await h.press(rowQa(g.doc));
          await h.closed('the click on the result');
          await page.settle();
          const a = await h.ov('arrived', g.cards);
          t.expectEqual(a.tab, g.tab, `the tab is ${g.tab}`);
          t.expect(a.cardFound !== null, `the card is on screen (${g.cards.join(' or ')})`);
          t.expect(a.cardIsHit && a.hit === a.cardFound, `the card pulses (data-search-hit is on ${a.cardFound}, found on ${a.hit})`);
          t.expect(a.inView, `the card was scrolled into the content region (scrollTop ${a.scrollTop})`);
          t.expect(!a.hasFocusable || a.focusInCard, 'the keyboard focus is on the card (when it has something to focus)');
          if (g.open) t.expectEqual(await h.ov('expanded', g.open), 'true', `the card is opened (${g.open})`);
          await h.cover();
          // the pulse is short
          await h.until('the pulse ends', () => !document.querySelector('[data-search-hit]'), [], 5000);
          const live = await h.ov('count', '[data-search-hit]');
          t.expectEqual(live, 0, 'the pulse is gone after a short while');
        });
      }

      await step('search: an emergency result opens the emergency window on that line; the focus returns to the rail button afterwards', async () => {
        await h.open('search');
        await h.typeQuery('police');
        await h.until('the row em:police', (qa) => !!document.querySelector('[data-qa="' + qa + '"]'), [rowQa('em:police')]);
        await h.press(rowQa('em:police'));
        await h.until('the emergency window', () => window.__ov.openId() === 'emergency' && !!window.__ov.win() && window.__ov.win().id === 'emergency');
        await page.settle();
        t.expectEqual(await h.ov('focusQa'), 'overlay.emergency.call.police', 'the police line has the focus');
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('search: the magnifier button does what Enter does', async () => {
        await h.open('search');
        await h.typeQuery('line 3');
        await h.until('results for line 3', () => window.__ov.search().rows.length > 0);
        await h.press('overlay.search.submit');
        await h.closed('the magnifier');
        t.expectEqual((await h.state()).tab, 'transit', 'the metro line is on the transit tab');
        await h.until('the metro card pulses', () => !!document.querySelector('[data-qa="metro.card.3"][data-search-hit]'));
      });

      await step('search: nothing found shows a hint and words to try; a word to try fills the field', async () => {
        await h.open('search');
        await h.typeQuery('zzzqx');
        await h.until('the empty state', () => window.__ov.search().none);
        let s = await h.ov('search');
        t.expect(s.noneText.includes('zzzqx'), `the empty state says what was typed (${s.noneText})`);
        t.expect(s.chips.length >= 3, `at least three words to try (${JSON.stringify(s.chips)})`);
        t.expectEqual([s.rows.length, s.listVisible], [0, false], 'no rows');
        await h.press('overlay.search.suggest.1');
        await h.until('results for the suggestion', () => window.__ov.search().rows.length > 0);
        s = await h.ov('search');
        t.expect(s.value === s.chips[0] || s.value.length > 0, `the suggestion is in the field (${s.value})`);
        t.expectEqual(s.none, false, 'the empty state is gone');
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('search: the window follows the language while it is open (results are re-written)', async () => {
        await h.open('search');
        await h.typeQuery('palace');
        await h.until('results for palace', () => window.__ov.search().rows.length > 0);
        const ko = await page.eval(() => document.querySelector('.ov-result .ov-result__title').textContent);
        await page.eval(() => window.AION.store.set('lang', 'en'));
        await h.until('the English title', () => /Palace/.test(document.querySelector('.ov-result .ov-result__title').textContent));
        const group = await page.eval(() => document.querySelector('.ov-group__name').textContent);
        t.expect(ko.includes('경복궁') && group === 'Places', `Korean title "${ko}", then the English group "${group}"`);
        await page.eval(() => window.AION.store.set('lang', 'ko'));
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('search: the "show route" button of the culture tab opens the window with the name of the place in the field', async () => {
        await h.press('tab.culture');
        await h.until('the culture tab', () => window.AION.store.get('tab') === 'culture');
        await page.settle();
        await h.cover();
        await h.press('culture.place.eats2.more');
        await h.until('the card is open', () => window.__ov.expanded('culture.place.eats2.more') === 'true');
        await page.settle();
        await h.cover();
        await h.press('culture.place.eats2.route');
        await h.until('the search window', () => window.__ov.openId() === 'search' && !!window.__ov.win());
        await page.settle();
        const s = await h.ov('search');
        t.expectEqual(s.value, '솔향 삼계탕', 'the Korean name of the place is in the field');
        t.expectEqual(s.rows[0], rowQa('place:eats2'), 'and its card is the first result');
        await page.press('Escape');
        await h.closed('Escape');
        t.expectEqual(await h.ov('focusQa'), 'culture.place.eats2.route', 'Escape returns the focus to the button that opened the window');
        // Enter leads back to the card
        await h.press('culture.place.eats2.route');
        await h.until('the search window again', () => window.__ov.openId() === 'search' && !!window.__ov.win());
        await page.press('Enter');
        await h.closed('Enter');
        const a = await h.ov('arrived', ['culture.place.eats2']);
        t.expect(a.cardIsHit && a.tab === 'culture', 'Enter leads to the card of the place');
        // the same through the API, with an English query
        await page.eval(() => window.AION.store.set('lang', 'en'));
        await page.eval(() => window.AION.overlay.open('search', { query: 'Solhyang Samgyetang' }));
        await h.until('the window with the query', () => window.__ov.openId() === 'search' && !!window.__ov.win());
        const e = await h.ov('search');
        t.expectEqual([e.value, e.rows[0]], ['Solhyang Samgyetang', rowQa('place:eats2')], 'AION.overlay.open("search", {query}) starts with that query');
        await page.press('Escape');
        await h.closed('Escape');
      });
    }

    // -------------------------------------------------------------------------------------------------------------------
    // EMERGENCY INFO
    if (part('emergency')) {
      for (const lang of ['ko', 'en']) {
        await step(`emergency (${lang}): the four lines of the design, the bullets, only public numbers`, async () => {
          if (lang === 'en') await page.eval(() => window.AION.store.set('lang', 'en'));
          const w = await h.open('emergency');
          const lines = await h.ov('lines');
          t.expectEqual(lines.map((l) => l.id), LINES, 'four lines, in the order of the design');
          const want = lang === 'ko'
            ? ['119 – 긴급 구조 서비스', '소방서 – 지역 소방본부', '근처 병원 – 시티의료센터', '112 - 경찰서']
            : ['119 – Emergency Services', 'Fire Department – Local', 'Nearest Hospital – City Medical Center', '112 - Police station'];
          lines.forEach((l, i) => t.expect(l.text.endsWith(want[i]) && l.text.length > want[i].length, `line ${i + 1}: an emoji and "${want[i]}" (${l.text}); 911 of the American frame is the Korean 119`));
          for (let i = 0; i < LINES.length; i++) {
            const b = await h.ov('box', `overlay.emergency.call.${LINES[i]}`);
            t.expect(near(b.x - w.x, 174, 1.5) && near(b.y - w.y, 273 + 76.3 * i, 2) && near(b.h, 76.3, 1), `line ${i + 1}: x ${(b.x - w.x).toFixed(1)}, y ${(b.y - w.y).toFixed(1)}, height ${b.h.toFixed(1)} (Figma 174, ${(273 + 76.3 * i).toFixed(1)}, 76.3)`);
          }
          const bullet = await page.eval(() => { const li = document.querySelector('.ov-call'); const cs = getComputedStyle(li, '::before'); return [cs.width, cs.height, cs.left, cs.backgroundColor]; });
          t.expectEqual(bullet.slice(0, 3), ['18px', '18px', '-57px'], 'the bullet is an 18 px square 57 px left of the text');
          const text = await h.ov('windowText');
          const shown = [...new Set(text.visible.match(/\d{3,}/g) || [])].sort();
          t.expectEqual(shown, ['112', '119'], `the numbers on screen are the two of the design (${shown.join(', ')})`);
          const every = [...new Set(text.all.match(/\d{3,}/g) || [])].sort();
          t.expectEqual(every.filter((n) => !['119', '112', '120', '110'].includes(n)), [], `nothing but the public numbers 119, 112, 120 and 110 anywhere in the window (${every.join(', ')}): no phone number of a real business`);
          t.expectEqual(await h.ov('hrefs'), { tel: 0, links: 0 }, 'no tel: link and no link at all: a line never dials');
          await t.shot(`emergency-${lang}`);
          await page.press('Escape');
          await h.closed('Escape');
        });
      }

      await step('emergency: a tap on a line only pretends to call: a toast, a ringing state, End call; a second tap folds it', async () => {
        for (const lang of ['ko', 'en']) {
          await page.eval((l) => window.AION.store.set('lang', l), { args: [lang] });
          await h.open('emergency');
          for (const id of LINES) {
            await page.eval(() => window.AION.toast.clear());
            const before = await page.url();
            await h.press(`overlay.emergency.call.${id}`);
            await h.until(`${id} rings`, (i) => window.__ov.lines().find((l) => l.id === i).state === 'ringing', [id]);
            const lines = await h.ov('lines');
            const l = lines.find((x) => x.id === id);
            t.expectEqual([l.expanded, l.detail, l.hangup], ['true', true, true], `${lang} ${id}: the detail opens with the End call button`);
            t.expectEqual(lines.filter((x) => x.state !== 'idle').length, 1, `${lang} ${id}: only this line is open`);
            const target = id === 'hospital' ? (lang === 'ko' ? '시티의료센터' : 'City Medical Center') : id === 'police' ? '112' : '119';
            const toasts = await h.ov('toasts');
            const toast = toasts[toasts.length - 1];
            t.expect(!!toast && toast.shown && toast.text.includes(target) && (lang === 'ko' ? toast.text.startsWith('데모') : toast.text.startsWith('Demo: this would call')), `${lang} ${id}: the toast says it is a demo and who it would call (${JSON.stringify(toasts.map((x) => x.text))})`);
            t.expect(l.status.includes(target), `${lang} ${id}: the status names the number (${l.status})`);
            t.expectEqual(await page.url(), before, `${lang} ${id}: the page did not go anywhere`);
            // End call
            await h.press(`overlay.emergency.hangup.${id}`);
            const ended = (await h.ov('lines')).find((x) => x.id === id);
            t.expectEqual([ended.state, ended.hangup, ended.detail], ['ended', false, true], `${lang} ${id}: End call stops the ringing, the detail stays`);
            t.expect(/Nothing was dialled|실제로 걸린 전화는 없습니다/.test(ended.status), `${lang} ${id}: it says that nothing was dialled (${ended.status})`);
            // a tap on the line folds the detail (after the call), the next tap rings again, and a tap while it rings folds it
            await h.press(`overlay.emergency.call.${id}`);
            await h.until(`${id} folded after the call`, (i) => window.__ov.lines().find((l2) => l2.id === i).state === 'idle', [id]);
            await h.press(`overlay.emergency.call.${id}`);
            await h.until(`${id} rings again`, (i) => window.__ov.lines().find((l2) => l2.id === i).state === 'ringing', [id]);
            await h.press(`overlay.emergency.call.${id}`);
            await h.until(`${id} folded while ringing`, (i) => window.__ov.lines().find((l2) => l2.id === i).state === 'idle', [id]);
          }
          await page.press('Escape');
          await h.closed('Escape');
        }
      });

      await step('emergency: the ringing ends by itself after about 3 seconds; another line takes over; closing the window ends it', async () => {
        await h.open('emergency');
        await h.press('overlay.emergency.call.fire');
        await h.until('fire rings', () => window.__ov.lines()[1].state === 'ringing');
        await page.eval(() => window.__AION.tick(1500));
        t.expectEqual((await h.ov('lines'))[1].state, 'ringing', 'after 1.5 s it still rings');
        await page.eval(() => window.__AION.tick(2000));
        await h.until('fire ended', () => window.__ov.lines()[1].state === 'ended');
        await h.press('overlay.emergency.call.rescue');
        await h.until('rescue rings', () => window.__ov.lines()[0].state === 'ringing');
        await h.press('overlay.emergency.call.police');
        await h.until('police rings', () => window.__ov.lines()[3].state === 'ringing');
        const states = (await h.ov('lines')).map((l) => l.state);
        t.expectEqual(states, ['idle', 'idle', 'idle', 'ringing'], 'another line takes over: only one line is open');
        await page.press('Escape');
        await h.closed('Escape');
        await h.open('emergency');
        t.expectEqual((await h.ov('lines')).map((l) => l.state), ['idle', 'idle', 'idle', 'idle'], 'the window opens fresh');
        // keyboard: Enter and Space on a focused line
        await page.focus('qa=overlay.emergency.call.hospital');
        await page.press('Enter');
        await h.until('hospital rings (Enter)', () => window.__ov.lines()[2].state === 'ringing');
        await page.press('Space');
        await h.until('hospital folded (Space)', () => window.__ov.lines()[2].state === 'idle');
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('emergency: opened with a line it puts the focus there (what the search window does)', async () => {
        await page.eval(() => window.AION.overlay.open('emergency', { line: 'fire' }));
        await h.until('the window', () => window.__ov.openId() === 'emergency' && !!window.__ov.win());
        await page.settle();
        t.expectEqual(await h.ov('focusQa'), 'overlay.emergency.call.fire', 'the fire line has the focus');
        await page.press('Escape');
        await h.closed('Escape');
      });
    }

    // -------------------------------------------------------------------------------------------------------------------
    // SETTINGS
    if (part('settings')) {
      await step('settings: the designed part (three options, the language select) is where Figma has it', async () => {
        const w = await h.open('settings');
        const rows = [['autoRefresh', true], ['notifications', true], ['sound', false]];
        for (let i = 0; i < rows.length; i++) {
          const b = await h.ov('boxSel', `[data-qa="overlay.settings.${rows[i][0]}"] .ov-check__box`);
          t.expect(near(b.x - w.x, 78, 1.5) && near(b.y - w.y, 235 + 64 * i, 2) && near(b.w, 34, 1), `option ${i + 1}: box x ${(b.x - w.x).toFixed(1)}, y ${(b.y - w.y).toFixed(1)} (Figma 78, ${235 + 64 * i}, 34 x 34)`);
          t.expectEqual(await h.ov('checked', `overlay.settings.${rows[i][0]}`), String(rows[i][1]), `option ${i + 1} is ${rows[i][1] ? 'on' : 'off'} as in the design`);
        }
        const s = await h.ov('box', 'overlay.settings.language');
        t.expect(near(s.x - w.x, 78, 1.5) && near(s.y - w.y, 545, 2) && near(s.w, 1003, 1.5) && near(s.h, 80, 1.5), `the select: x ${(s.x - w.x).toFixed(1)}, y ${(s.y - w.y).toFixed(1)}, ${s.w.toFixed(1)} x ${s.h.toFixed(1)} (Figma 78, 545, 1003 x 80)`);
        t.expect((await h.ov('text', 'overlay.settings.language')).includes('한국어'), 'the select shows the current language (the Figma frame shows the other one, a design slip)');
        t.expect(await h.ov('visible', 'overlay.settings.reset'), 'the Reset button of the extra block is there');
        await t.shot('settings-ko');
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('settings: Auto Refresh refreshes every data provider each 30 seconds while it is on', async () => {
        await h.ov('addProbeProvider');
        await h.open('settings');
        await h.press('overlay.settings.autoRefresh');
        t.expectEqual([await h.ov('checked', 'overlay.settings.autoRefresh'), (await h.ov('prefs')).autoRefresh, (await h.ov('stageAttrs')).autorefresh], ['false', false, 'off'], 'off: the box, the option and the stage say so');
        await page.eval(() => window.__AION.tick(31000));
        await t.sleep(50);
        t.expectEqual(await h.ov('probeCount'), 0, 'off: 31 seconds pass, nothing is refreshed');
        await h.press('overlay.settings.autoRefresh');
        t.expectEqual([await h.ov('checked', 'overlay.settings.autoRefresh'), (await h.ov('stageAttrs')).autorefresh], ['true', 'on'], 'on again');
        await page.eval(() => window.__AION.tick(10000));
        await t.sleep(50);
        t.expectEqual(await h.ov('probeCount'), 0, 'on: after 10 seconds nothing yet');
        await page.eval(() => window.__AION.tick(21000));
        await h.until('the providers were refreshed', () => window.__ov.probeCount() === 1);
        await page.eval(() => window.__AION.tick(31000));
        await h.until('and again after the next 30 seconds', () => window.__ov.probeCount() === 2);
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('settings: Show Notifications off hides the toasts, on shows them again', async () => {
        await h.open('settings');
        await h.press('overlay.settings.notifications');
        t.expectEqual([await h.ov('checked', 'overlay.settings.notifications'), (await h.ov('prefs')).notifications, (await h.ov('stageAttrs')).notify], ['false', false, 'off'], 'off');
        await h.ov('toast', 'probe toast');
        await h.until('the toast exists', () => window.__ov.toasts().length > 0);
        t.expectEqual(await h.ov('toastHostShown'), false, 'the toast area is hidden');
        t.expect((await h.ov('toasts')).every((x) => !x.shown), 'no toast is visible');
        await h.press('overlay.settings.notifications');
        t.expectEqual([await h.ov('checked', 'overlay.settings.notifications'), await h.ov('toastHostShown')], ['true', true], 'on again: the toasts are visible');
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('settings: Sound Effect on makes the little sounds (counted in QA mode), off makes none', async () => {
        await h.open('settings');
        const base = (await h.ov('sound')).count;
        await h.press('overlay.settings.sound');
        t.expectEqual([await h.ov('checked', 'overlay.settings.sound'), (await h.ov('prefs')).sound, (await h.ov('stageAttrs')).sound], ['true', true, 'on'], 'on');
        let s = await h.ov('sound');
        t.expectEqual([s.count - base, s.last], [1, 'on'], 'switching it on plays the "on" sound');
        await h.press('overlay.settings.textSize.s');
        s = await h.ov('sound');
        t.expectEqual([s.count - base, s.last], [2, 'tap'], 'a press on a button plays the "tap" sound');
        await h.press('overlay.settings.sound'); // the tap that switches it off is still heard
        s = await h.ov('sound');
        t.expectEqual((await h.ov('prefs')).sound, false, 'off');
        const quiet = s.count;
        await h.press('overlay.settings.textSize.s');
        t.expectEqual((await h.ov('sound')).count, quiet, 'off: a press is silent');
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('settings: the language select changes the language of the whole page at once (by mouse and by keyboard)', async () => {
        await h.open('settings');
        const koTab = await h.ov('text', 'tab.transit');
        await h.press('overlay.settings.language');
        await h.until('the list is open', () => window.__ov.attr('overlay.settings.language', 'aria-expanded') === 'true');
        t.expect(await h.ov('visible', 'overlay.settings.lang.en') && await h.ov('visible', 'overlay.settings.lang.ko'), 'both languages are offered');
        t.expectEqual(await h.ov('attr', 'overlay.settings.lang.ko', 'aria-selected'), 'true', 'the current language is marked');
        // Escape closes only the list
        await page.press('Escape');
        await h.until('the list closed', () => window.__ov.attr('overlay.settings.language', 'aria-expanded') === 'false');
        t.expectEqual(await h.ov('openId'), 'settings', 'the first Escape only closes the list, the window stays');
        t.expectEqual(await h.ov('focusQa'), 'overlay.settings.language', 'the focus is on the select again');
        // the mouse
        await h.press('overlay.settings.language');
        await h.press('overlay.settings.lang.en');
        let st = await h.state();
        t.expectEqual(st.lang, 'en', 'English chosen');
        const a = await h.ov('stageAttrs');
        t.expectEqual(a.lang, 'en', 'the stage says English');
        t.expectEqual((await h.ov('win')).name, 'Settings', 'the window title is English at once');
        t.expect((await h.ov('text', 'overlay.settings.language')).includes('English'), 'the select shows English');
        t.expectEqual(await h.ov('attr', 'overlay.settings.language', 'aria-expanded'), 'false', 'the list closed after the choice');
        t.expect(koTab.length > 0 && (await h.ov('text', 'tab.transit')) !== koTab, `the page behind the window changed its language too (tab "${koTab}" -> "${await h.ov('text', 'tab.transit')}")`);
        // the keyboard
        await page.focus('qa=overlay.settings.language');
        await page.press('ArrowDown');
        await h.until('the list is open (ArrowDown)', () => window.__ov.attr('overlay.settings.language', 'aria-expanded') === 'true');
        await page.press('ArrowUp');
        await page.press('Enter');
        await h.until('Korean chosen (keyboard)', () => window.__AION.state().lang === 'ko');
        t.expectEqual((await h.ov('win')).name, '설정', 'Korean again, by keyboard');
        // the Korean option by mouse / touch, coming from English
        await h.press('overlay.settings.language');
        await h.press('overlay.settings.lang.en');
        await h.press('overlay.settings.language');
        await h.press('overlay.settings.lang.ko');
        t.expectEqual([(await h.state()).lang, (await h.ov('win')).name], ['ko', '설정'], 'Korean again, by a press on its option');
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('settings: text size 1 / 1.15 / 1.3 enlarges the text of the whole page and of the window', async () => {
        await h.open('settings');
        const base = { win: await h.ov('fontSize', '.ov-check__label'), city: await h.ov('fontSize', '.sh-city__name') };
        t.expect(base.city > 0 && base.win > 0, 'there is text to measure');
        for (const [id, scale] of [['m', 1.15], ['l', 1.3], ['s', 1]]) {
          await h.press(`overlay.settings.textSize.${id}`);
          const st = await h.state();
          t.expectEqual(st.textScale, scale, `store.textScale is ${scale}`);
          t.expectEqual(await h.ov('checked', `overlay.settings.textSize.${id}`), 'true', 'the option is marked');
          const now = { win: await h.ov('fontSize', '.ov-check__label'), city: await h.ov('fontSize', '.sh-city__name') };
          t.expect(near(now.win / base.win, scale, 0.03), `the labels of the window are ${scale} times as large (${now.win.toFixed(1)} px)`);
          t.expect(near(now.city / base.city, scale, 0.03), `the page behind (city name) is ${scale} times as large (${now.city.toFixed(1)} px)`);
          if (id === 'l') {
            const w = await h.ov('win');
            const title = await page.eval(() => { const t1 = document.querySelector('.ui-window__title').getBoundingClientRect(); const c = document.querySelector('.ov-check').getBoundingClientRect(); return { titleBottom: t1.bottom, firstRow: c.top }; });
            t.expect(title.titleBottom <= title.firstRow + 2, `the title does not run into the first option at 1.3 (${title.titleBottom.toFixed(0)} <= ${title.firstRow.toFixed(0)})`);
            t.expect(w.h > FRAME.settings.h, 'the window grows');
          }
        }
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('settings: day and night: auto, day, night change the sky behind the window', async () => {
        await h.open('settings');
        for (const m of ['night', 'day', 'auto']) {
          await h.press(`overlay.settings.dayMode.${m}`);
          t.expectEqual((await h.state()).dayMode, m, `store.dayMode is ${m}`);
          const a = await h.ov('stageAttrs');
          t.expectEqual(a.dayMode, m, `the stage says data-day-mode ${m}`);
          if (m !== 'auto') t.expectEqual(a.day, m, `the sky is ${m}`);
          t.expectEqual(await h.ov('checked', `overlay.settings.dayMode.${m}`), 'true', 'the option is marked');
        }
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('settings: effects quality high / low / off', async () => {
        await h.open('settings');
        for (const m of ['low', 'off', 'high']) {
          await h.press(`overlay.settings.fx.${m}`);
          t.expectEqual((await h.state()).fx, m, `store.fx is ${m}`);
          t.expectEqual((await h.ov('stageAttrs')).fx, m, `the stage says data-fx ${m}`);
          const blur = await page.eval(() => { const cs = getComputedStyle(document.querySelector('.ui-overlay__backdrop')); return cs.backdropFilter || cs.webkitBackdropFilter || 'none'; });
          t.expect(m === 'high' ? /blur/.test(blur) : blur === 'none', `${m}: the backdrop ${m === 'high' ? 'blurs' : 'does not blur'} the screen (${blur})`);
        }
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('settings: Reduce motion switches the animations off for the whole page', async () => {
        await h.open('settings');
        await h.press('overlay.settings.reduced');
        t.expectEqual([(await h.state()).reduced, await h.ov('checked', 'overlay.settings.reduced'), (await h.ov('stageAttrs')).reduced], [true, 'true', '1'], 'on: the store, the box and the stage agree');
        t.expect(await page.eval(() => window.AION.motion.reduced()), 'AION.motion.reduced() is true');
        await h.press('overlay.settings.reduced');
        t.expectEqual([(await h.state()).reduced, (await h.ov('stageAttrs')).reduced], [false, '0'], 'off again');
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('settings: the window follows changes made elsewhere (store) while it is open', async () => {
        await h.open('settings');
        await page.eval(() => { const S = window.AION.store; S.set('dayMode', 'night'); S.set('textScale', 1.15); S.set('fx', 'low'); S.set('reduced', true); S.set('lang', 'en'); });
        t.expectEqual(
          [await h.ov('checked', 'overlay.settings.dayMode.night'), await h.ov('checked', 'overlay.settings.textSize.m'), await h.ov('checked', 'overlay.settings.fx.low'), await h.ov('checked', 'overlay.settings.reduced')],
          ['true', 'true', 'true', 'true'], 'every control shows the new value');
        t.expect((await h.ov('text', 'overlay.settings.language')).includes('English'), 'and the select shows English');
        await page.press('Escape');
        await h.closed('Escape');
      });

      await step('settings: Reset to start puts everything back, closes the window and says so', async () => {
        await h.open('settings');
        await page.eval(() => { const S = window.AION.store; S.set('lang', 'en'); S.set('dayMode', 'night'); S.set('textScale', 1.3); S.set('fx', 'off'); S.set('reduced', true); S.set('tab', 'news'); window.AION.prefs.set('notifications', false); window.AION.prefs.set('sound', true); window.AION.prefs.set('autoRefresh', false); });
        await h.press('overlay.settings.reset');
        await h.closed('Reset');
        const st = await h.state();
        t.expectEqual([st.lang, st.dayMode, st.textScale, st.fx, st.reduced, st.tab, st.overlay], ['ko', 'auto', 1, 'high', false, 'transit', null], 'the store is back at the start values');
        t.expectEqual(await h.ov('prefs'), { autoRefresh: true, notifications: true, sound: false }, 'the three options are back at the design values');
        const toasts = await h.ov('toasts');
        t.expect(toasts.some((x) => x.shown && /처음 상태로 돌아왔습니다/.test(x.text)), `a toast says so (${JSON.stringify(toasts.map((x) => x.text))})`);
        t.expectEqual(await h.ov('stageAttrs'), { lang: 'ko', day: (await h.ov('stageAttrs')).day, dayMode: 'auto', fx: 'high', reduced: '0', textScale: '1', autorefresh: 'on', notify: 'on', sound: 'off', ov: null }, 'and so is the stage');
      });

      await step('settings: all of it is kept when the page is loaded again (the persisted keys persist)', async () => {
        await page.goto(new URL('index.html?qa=1&kiosk=1&persist=1&wx=clear', t.url).href);
        await h.ready();
        await h.fresh();
        await h.open('settings');
        await h.press('overlay.settings.language');
        await h.press('overlay.settings.lang.en');
        await h.press('overlay.settings.textSize.l');
        await h.press('overlay.settings.fx.low');
        await h.press('overlay.settings.reduced');
        await h.press('overlay.settings.dayMode.night');
        await h.press('overlay.settings.sound');
        await h.press('overlay.settings.notifications');
        await page.press('Escape');
        await h.closed('Escape');
        await page.reload();
        await h.ready();
        const st = await h.state();
        t.expectEqual([st.lang, st.textScale, st.fx, st.reduced, st.dayMode], ['en', 1.3, 'low', true, 'night'], 'language, text size, effects, reduced motion and day and night are back after a reload');
        t.expectEqual(await h.ov('prefs'), { autoRefresh: true, notifications: false, sound: true }, 'so are the three options');
        // put it all back for the next steps
        await h.open('settings');
        await h.press('overlay.settings.reset');
        await h.closed('Reset');
        await page.goto(new URL(MAIN_URL, t.url).href);
        await h.ready();
      });
    }

    // -------------------------------------------------------------------------------------------------------------------
    // the three windows together
    if (part('cross')) {
      await step('all: no window is left behind, no error was reported, no text key is missing', async () => {
        const left = await page.eval(() => ({ windows: document.querySelectorAll('.ui-overlay__layer > .ui-window').length, errors: window.__AION.errors, missing: window.__AION.missingKeys }));
        t.expectEqual(left.windows, 0, 'no window in the page');
        t.expectEqual(left.errors, [], 'no isolated error was reported');
        t.expectEqual(left.missing, [], 'no i18n key was asked for and missing');
      });
    }
  },
};

export default [main];
