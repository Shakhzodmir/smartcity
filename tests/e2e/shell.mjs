/**
 * Browser tests of the shell (index.html) and the presenter panel, for tools/qa/run.mjs. Five scenarios:
 *
 *   shell          every control of the shell and of the presenter, with observable results (a click that changes nothing fails)
 *   shell-fit      stage scaling and letterbox, ?kiosk=1 (no presenter), ?fit=, resizing, pointer to stage coordinates
 *   shell-states   URL parameters and QA hooks (weather, day/night, language, tab, time, tick), idle attract mode (also with a window
 *                  open), the real (non-QA) dissolve between tabs, reduced motion (the in-app and the OS setting)
 *   shell-errors   error isolation: a tab, a window, a provider that throw must not blank the app (a generated copy of index.html
 *                  with deliberately broken registrations, written to tests/e2e/_generated/ for the time of the run; the folder is not
 *                  under .work/ because the --http server of the runner never serves dot folders)
 *   shell-kit      ui-kit.html boots the core and the components without the shell; every registered component builds all the
 *                  examples and states of its kit metadata without an error panel
 *
 * Run all of them in both browsers (every scenario brings its own screens: `shell` and `shell-fit` run on kiosk, laptop and phone) and fail
 * on controls nobody touched:
 *   node tools/qa/run.mjs tests/e2e/shell.mjs --browser both --strict-controls
 * Only the controls of the page matter for --strict-controls; the scenarios other than `shell` declare the controls covered (t.exercise)
 * because `shell` is the one that uses every one of them. The controls of the OTHER areas (the content of the tabs and of the windows) are
 * used by the scenarios of those areas; here they only must not count as "never exercised", so every scenario visits each tab and each window
 * once and declares what it finds there and does not own (isOwn, declareForeignCovered).
 *
 * The shell review (.work/status/core-review-shell-visual.json) is kept honest by the checks of the "look" steps: the ring of the active tab
 * (SV-01), the English tab label (SV-03), the centring of the tab emoji and of the header texts (SV-04, SV-05), the night overlay (SV-06), the
 * flag, the moon glyph, the rail border and the header icon shadow (SV-07 to SV-10), the Korean city name (SV-11) and the chip boxes (SV-12).
 * Their numbers are in stage px (the page may be scaled, so every probe divides by AION.stage.scale).
 *
 * Tabs whose real content was added by other areas (js/tabs/*.js) are fine: the checks look at the tab bar, the panel switch and the
 * scroll region, and only look for the "not built yet" note on tabs that are not registered.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAIN_URL = 'index.html?qa=1&lang=ko&day=day&wx=clear';
const TABS = ['transit', 'weather', 'news', 'culture'];
const OVERLAYS = ['search', 'emergency', 'settings'];
const WX = ['clear', 'snow', 'overcast', 'rain', 'storm'];
/**
 * data-qa ids that belong to the shell and the presenter: every control with one of them must have been used. The window frame is ours
 * (overlay.backdrop and the close button overlay.<id>.close); everything else under "overlay." is the content of a window and belongs to
 * the area that built it (overlay.search.result.1 ...), like the content of the tabs (transit.*, weather.*, news.*, culture.*).
 */
const OWN_ID = /^(?:tab|rail|header|presenter|shell)\.|^overlay\.backdrop$|^overlay\.[\w-]+\.close$/;
const isOwn = (qa) => OWN_ID.test(qa);
const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol;

// ---------------------------------------------------------------------------------------------------------------------------
// helpers

/** Functions that run IN THE PAGE (installed once per page load as window.__e2e; they must not use anything from this file). */
function installProbe() {
  window.__e2e = {
    panels() {
      const out = {};
      document.querySelectorAll('[role="tabpanel"]').forEach((p) => {
        const cs = getComputedStyle(p);
        const r = p.getBoundingClientRect();
        out[p.getAttribute('data-tab')] = !p.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && Number(cs.opacity) > 0.99;
      });
      return out;
    },
    onlyPanel(id) {
      const p = this.panels();
      return id in p && Object.keys(p).every((k) => p[k] === (k === id));
    },
    scrollTop() {
      return document.querySelector('[data-qa="shell.content"]').scrollTop;
    },
    setScrollTop(v) {
      const c = document.querySelector('[data-qa="shell.content"]');
      c.scrollTop = v;
      return c.scrollTop;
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
    removeSpacer() {
      const s = document.getElementById('qa-spacer');
      if (s) s.remove();
      return true;
    },
    overlay() {
      const host = document.querySelector('.ui-overlay');
      if (!host || host.hidden) return { open: null };
      const w = host.querySelector('[data-overlay-id]');
      const r = w ? w.getBoundingClientRect() : null;
      return {
        open: host.getAttribute('data-open'),
        id: w ? w.getAttribute('data-overlay-id') : null,
        visible: !!r && r.width > 0 && r.height > 0,
        role: w ? w.getAttribute('role') : null,
        modal: w ? w.getAttribute('aria-modal') : null,
        name: w ? (w.getAttribute('aria-label') || (w.getAttribute('aria-labelledby') ? (document.getElementById(w.getAttribute('aria-labelledby')) || {}).textContent : '') || '') : '',
        focusInside: !!w && w.contains(document.activeElement),
      };
    },
    focusedQa() {
      const a = document.activeElement;
      return a && a.getAttribute ? a.getAttribute('data-qa') : null;
    },
    stage() {
      const r = document.getElementById('stage').getBoundingClientRect();
      const d = document.documentElement;
      return {
        x: r.left, y: r.top, w: r.width, h: r.height,
        vw: window.innerWidth, vh: window.innerHeight,
        scrollW: d.scrollWidth, scrollH: d.scrollHeight,
        scale: window.AION.stage.scale,
      };
    },
    toastTexts() {
      return [...document.querySelectorAll('[data-qa="toast.item"]')].map((e) => e.textContent.trim());
    },

    // ---- the look probes: numbers in STAGE px (the window may scale the stage), rounded to 0.01 ----
    /** Box of an element, or with ink = true the box of its text (a Range: it is as wide as the glyphs, not as the element). */
    box(el, ink) {
      const sr = document.getElementById('stage').getBoundingClientRect();
      const k = window.AION.stage.scale;
      let r;
      if (ink) {
        const rg = document.createRange();
        rg.selectNodeContents(el);
        r = rg.getBoundingClientRect();
      } else {
        r = el.getBoundingClientRect();
      }
      const n = (v) => Math.round(v * 100) / 100;
      return { x: n((r.left - sr.left) / k), y: n((r.top - sr.top) / k), w: n(r.width / k), h: n(r.height / k), cx: n((r.left + r.width / 2 - sr.left) / k), cy: n((r.top + r.height / 2 - sr.top) / k) };
    },
    /** The four tabs: box, state, the shadows of the ring, the emoji centring; and every ancestor up to the stage that could clip the ring. */
    tabs() {
      const stage = document.getElementById('stage');
      const re = /(rgba?\([^)]*\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px(\s+inset)?/g;
      const shadows = (el) => {
        const out = [];
        const s = getComputedStyle(el).boxShadow;
        re.lastIndex = 0;
        for (let m = re.exec(s); m; m = re.exec(s)) out.push({ color: m[1], x: +m[2], y: +m[3], blur: +m[4], spread: +m[5], inset: !!m[6] });
        return out;
      };
      const tabs = [...document.querySelectorAll('[role="tab"]')].slice(0, 4);
      const clippers = [];
      for (let e = tabs[0].parentElement; e && e !== stage; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible' || cs.clipPath !== 'none' || /paint|strict|content/.test(cs.contain)) clippers.push(e.className || e.tagName);
      }
      return {
        clippers,
        header: this.box(document.querySelector('.sh-header')),
        content: this.box(document.querySelector('[data-qa="shell.content"]')),
        tabs: tabs.map((b) => {
          const emoji = b.querySelector('.ui-tab-btn__emoji');
          return { id: b.getAttribute('data-tab'), selected: b.getAttribute('aria-selected') === 'true', box: this.box(b), shadows: shadows(b), emojiCx: emoji ? this.box(emoji, true).cx : null };
        }),
      };
    },
    /** The header: where the texts are against their boxes. */
    header() {
      const qa = (id) => document.querySelector('[data-qa="' + id + '"]');
      const city = qa('header.city');
      return {
        clock: this.box(document.querySelector('.sh-clock')),
        title: this.box(qa('header.title')),
        titleInk: this.box(qa('header.title'), true),
        timeInk: this.box(qa('header.clock'), true),
        dateInk: this.box(qa('header.date'), true),
        city: this.box(city),
        cityInk: this.box(city, true),
        cityIndent: getComputedStyle(city).textIndent,
        iconFilter: getComputedStyle(document.querySelector('.sh-city__icon')).filter,
      };
    },
    /** The round buttons: flag, moon glyph, and the rail. */
    topbar() {
      const qa = (id) => document.querySelector('[data-qa="' + id + '"]');
      const flag = getComputedStyle(document.querySelector('.sh-topbtn__flag'));
      const glyph = document.querySelector('.sh-topbtn--night .sh-topbtn__glyph');
      return {
        flag: { border: flag.borderTopWidth, outline: [flag.outlineStyle, flag.outlineWidth, flag.outlineColor, flag.outlineOffset].join(' ') },
        moon: glyph ? this.box(glyph) : null,
        rail: ['search', 'emergency', 'settings'].map((id) => getComputedStyle(qa('rail.' + id)).borderTopWidth),
      };
    },
    /** The night overlay, where it lies among the sky layers, and what the glass looks like (it must not depend on day or night). */
    night() {
      const el = document.querySelector('.sh-bg__night');
      const cs = getComputedStyle(el);
      const sibs = [...el.parentElement.children];
      const me = sibs.indexOf(el);
      const tints = sibs.filter((s) => s.classList.contains('sh-bg__tint'));
      const glass = [...document.querySelectorAll('.sh-header .ui-glass, .ui-tab-btn, .ui-rail-btn')].map((e) => {
        const c = getComputedStyle(e);
        return [c.backgroundColor, c.borderTopColor, c.boxShadow, c.backdropFilter].join(' | ');
      });
      return { color: cs.backgroundColor, image: cs.backgroundImage, opacity: Number(cs.opacity), last: me === sibs.length - 1, tints: tints.length, tintsBelow: tints.every((s) => sibs.indexOf(s) < me), glass };
    },
  };
  return true;
}

function helpers(t) {
  const { page } = t;
  const touched = new Set(); // data-qa ids that a real click / tap / key press used
  const seen = new Set(); // data-qa ids seen as visible controls in any snapshot
  const api = {
    touched,
    seen,
    probe: async () => { await page.eval(installProbe); },
    state: () => page.eval(() => window.__AION.state()),
    e2e: (call, ...args) => page.eval(`window.__e2e.${call}(${args.map((a) => JSON.stringify(a)).join(',')})`),
    snapshot: async () => {
      for (const c of await t.controls()) {
        if (!c.qa) continue;
        seen.add(c.qa);
        if (!isOwn(c.qa)) t.exercise(c.qa); // another area's control: its own scenario uses it
      }
    },
    /** Click on desktop, tap on touch screens; remembers the id. */
    press: async (id, opts) => {
      touched.add(id);
      await t.activate(`qa=${id}`, opts);
    },
    /** Poll a function in the page until it returns something truthy. */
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
      await api.probe();
    },
  };
  return api;
}

const bootChecks = async (t) => {
  const info = await t.page.eval(() => ({ errors: window.__AION.errors, missing: window.__AION.missingKeys }));
  t.expectEqual(info.errors, [], '__AION.errors is empty');
  t.expectEqual(info.missing, [], 'no i18n key is missing (QA mode lists them)');
};

/**
 * The auxiliary scenarios are not about controls (the `shell` scenario uses every one of them): declare ours covered for --strict-controls,
 * and then the controls of the other areas that are on the screen (see declareForeignCovered).
 */
const declareCovered = async (t, foreign = {}) => {
  t.exercise(
    ...TABS.map((id) => `tab.${id}`), ...OVERLAYS.map((id) => `rail.${id}`), 'rail.refresh', 'header.daynight', 'header.lang', 'shell.content',
    ...OVERLAYS.map((id) => `overlay.${id}.close`),
    ...WX.map((id) => `presenter.wx.${id}`), ...['auto', 'day', 'night'].map((id) => `presenter.day.${id}`), 'presenter.lang.ko', 'presenter.lang.en',
    'presenter.fullscreen', 'presenter.reset', 'presenter.figma');
  if (foreign !== false) await declareForeignCovered(t, foreign); // false: the scenario did it itself, on a page where that is safe
};

/**
 * The content of the tabs and of the windows is built and tested by the areas that own it, and a scenario of this file sees those
 * controls too (the runner looks at the screen after every action). They must not count as "never exercised" here, so: show every tab
 * and every window once (setting the store keys directly, no clicks) and declare each control that is visible and not ours as covered.
 * { tabs: ['transit', ...] } limits the visit (the error scenario has tabs that are broken on purpose), { overlays: false } skips the windows.
 * The page is left on the first tab with no window open.
 */
async function declareForeignCovered(t, { tabs, overlays = true } = {}) {
  const { page } = t;
  const ids = tabs || await page.eval(() => [...document.querySelectorAll('[role="tab"]')].map((b) => b.getAttribute('data-tab')));
  for (const id of ids) {
    await page.eval((x) => window.AION.store.set('tab', x), { args: [id] });
    await page.settle();
    await takeForeign(t);
  }
  if (overlays) {
    for (const id of OVERLAYS) {
      await page.eval((x) => window.AION.overlay.open(x), { args: [id] });
      await page.settle();
      await takeForeign(t);
      await page.eval(() => window.AION.overlay.close());
      await page.settle();
    }
  }
  await page.eval((x) => window.AION.store.set('tab', x), { args: [ids[0] || 'transit'] });
  await page.settle();
}

/** Look at the screen now and declare every visible control that is not ours as covered (t.controls() also records it for the report). */
async function takeForeign(t) {
  for (const c of await t.controls()) if (c.qa && !isOwn(c.qa)) t.exercise(c.qa);
}

/**
 * Declares the controls of the other areas as covered at the moment they are on the screen: after every action of the runner (the hook
 * page.afterAction, which the runner itself uses to look at the screen) and at the end of every step, i.e. whenever the runner looks. A
 * control that is only there in some state (a card that appears after a refresh, a window that is open for a moment) would be missed by
 * the sweep of declareForeignCovered, which only sees the end of the scenario. Call it first in run(t).
 */
function guardForeign(t) {
  const { page } = t;
  const take = async () => {
    try {
      await takeForeign(t);
    } catch { /* the page is gone or busy; the runner could not look either */ }
  };
  const afterAction = page.afterAction;
  page.afterAction = async (...args) => {
    if (typeof afterAction === 'function') await afterAction.apply(page, args);
    await take();
  };
  const step = t.step;
  t.step = (name, fn, opts) => step.call(t, name, async () => {
    try {
      return await fn();
    } finally {
      await take();
    }
  }, opts);
}

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 1: every control

const shell = {
  name: 'shell',
  url: MAIN_URL,
  viewports: ['kiosk', 'laptop', 'phone'],

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    guardForeign(t);
    const wide = t.viewport.width >= 900; // the presenter panel is shown from 900 px on

    await t.step('boot: no errors, deterministic page, fonts, header', async () => {
      await h.ready();
      await bootChecks(t);
      const info = await page.eval(async () => {
        await document.fonts.ready;
        const clock = document.querySelector('[data-qa="header.clock"]');
        return {
          lang: document.documentElement.lang,
          ready: document.documentElement.getAttribute('data-aion-ready'),
          qa: document.documentElement.getAttribute('data-aion-qa'),
          title: document.title,
          // check() alone is true for a family that does not exist at all, so ask for the loaded faces themselves
          faces: [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === 'Barlow Condensed').map((f) => `${f.weight}:${f.status}`).sort(),
          family: getComputedStyle(clock).fontFamily,
          stage: ['wx', 'day', 'lang', 'day-mode'].map((k) => document.getElementById('stage').getAttribute('data-' + k)),
        };
      });
      t.expectEqual(info.lang, 'ko', 'html lang');
      t.expectEqual(info.ready, '1', 'data-aion-ready');
      t.expectEqual(info.qa, '1', 'data-aion-qa');
      t.expect(info.faces.includes('400:loaded') && info.faces.includes('700:loaded'), `the bundled Barlow Condensed 400 and 700 are loaded from assets/fonts (${info.faces.join(', ')})`);
      t.expectMatch(info.family, /Barlow Condensed/, 'the header uses Barlow Condensed');
      t.expect(!/Agency|Segoe/i.test(info.family), 'no Agency FB / Segoe UI in the font stack');
      t.expectEqual(info.stage, ['clear', 'day', 'ko', 'day'], 'stage attributes from the URL');
      t.expectEqual((await page.text('qa=header.title')).trim(), '스마트시티 정보', 'title');
      t.expectEqual((await page.text('qa=header.clock')).trim(), '14:30:00', 'the frozen QA clock, Seoul time');
      t.expectEqual((await page.text('qa=header.date')).trim(), '금요일, 12월 12일 2025년', 'date in the order of the Figma header');
      t.expectEqual((await page.text('qa=header.city')).trim(), '서울', 'city');
      t.expectMatch((await page.text('qa=header.temp')).trim(), /^-?\d+°C$/, 'temperature');
      await h.snapshot();
      await t.shot('boot');
    });

    await t.step('layout: the stage fits the window and the page does not scroll', async () => {
      const s = await h.e2e('stage');
      t.expect(Math.abs(s.w / s.h - 1920 / 3414) < 0.004, `the stage keeps its aspect ratio (${s.w} x ${s.h})`);
      t.expect(s.x >= -1 && s.y >= -1 && s.x + s.w <= s.vw + 1 && s.y + s.h <= s.vh + 1, `the stage is inside the window (${JSON.stringify(s)})`);
      t.expect(Math.abs(s.w - 1920 * s.scale) < 1.5, 'AION.stage.scale matches the drawn size');
      t.expect(s.scrollW <= s.vw + 1 && s.scrollH <= s.vh + 1, `no page scroll bars (${s.scrollW} x ${s.scrollH} in ${s.vw} x ${s.vh})`);
      t.expectEqual(await page.isVisible('qa=presenter'), wide, 'the presenter panel is shown on wide windows only');
    });

    await t.step('tab bar: four tabs with roles, names, one selected, panels linked', async () => {
      const tabs = await page.eval(() => [...document.querySelectorAll('[role="tab"]')].map((b) => ({
        id: b.getAttribute('data-tab'), qa: b.getAttribute('data-qa'), selected: b.getAttribute('aria-selected'), tabindex: b.tabIndex,
        controls: b.getAttribute('aria-controls'), name: b.querySelector('.ui-tab-btn__label').innerText.trim(),
        panelOk: !!document.getElementById(b.getAttribute('aria-controls')) && document.getElementById(b.getAttribute('aria-controls')).getAttribute('role') === 'tabpanel',
      })));
      t.expect(tabs.length >= 4, `at least four tabs, found ${tabs.length}`);
      t.expectEqual(tabs.slice(0, 4).map((x) => x.id), TABS, 'the first four tabs in the order of the design');
      t.expectEqual(tabs.slice(0, 4).map((x) => x.name), ['대중 교통', '날씨', '뉴스', '문화'], 'Korean labels of the Figma tabs');
      t.expectEqual(tabs.filter((x) => x.selected === 'true').map((x) => x.id), ['transit'], 'only the first tab is selected');
      t.expectEqual(tabs.map((x) => x.tabindex), tabs.map((x) => (x.id === 'transit' ? 0 : -1)), 'roving tabindex');
      t.expect(tabs.every((x) => x.panelOk && x.qa === `tab.${x.id}`), 'every tab controls a role=tabpanel and has data-qa tab.<id>');
      t.expect(await h.e2e('onlyPanel', 'transit'), 'only the transit panel is visible');
    });

    await t.step('tab ring: the active tab has a white 4 px ring OUTSIDE its 326 x 216 frame, nothing clips it, nothing moves; the tab emoji is centred (SV-01, SV-04)', async () => {
      await page.settle();
      const ringOf = (tab) => tab.shadows.filter((s) => !s.inset && s.spread > 0);
      const look = async (what) => {
        const x = await h.e2e('tabs');
        t.expectEqual(x.clippers, [], `${what}: no ancestor of the tab bar clips (overflow, clip-path, contain) up to the stage`);
        t.expectEqual(x.tabs.map((y) => [y.box.w, y.box.h]), [[326, 216], [326, 216], [326, 216], [326, 216]], `${what}: every tab frame is 326 x 216 px`);
        for (const tab of x.tabs) {
          if (tab.selected) {
            t.expectEqual(ringOf(tab).map((s) => [s.color, s.x, s.y, s.blur, s.spread]), [['rgb(255, 255, 255)', 0, 0, 0, 4]], `${what}: ${tab.id} is selected: one outer ring, white, 4 px`);
            t.expect(tab.box.x - 4 >= 0 && tab.box.x + tab.box.w + 4 <= 1920, `${what}: the ring is inside the stage`);
            t.expect(tab.box.y - 4 >= x.header.y + x.header.h, `${what}: the ring stays below the header (ring top ${tab.box.y - 4}, header bottom ${x.header.y + x.header.h})`);
            t.expect(tab.box.y + tab.box.h + 4 <= x.content.y, `${what}: the ring stays above the content (ring bottom ${tab.box.y + tab.box.h + 4}, content top ${x.content.y})`);
          } else {
            t.expectEqual(ringOf(tab), [], `${what}: ${tab.id} is not selected: no outer ring`);
          }
          t.expect(tab.shadows.filter((s) => s.inset).every((s) => s.spread <= 1), `${what}: ${tab.id} has no inner band wider than the 1 px hairline`);
        }
        const withEmoji = x.tabs.filter((y) => y.emojiCx !== null);
        t.expect(withEmoji.length >= 1, `${what}: a tab with an emoji icon is there to measure (${withEmoji.map((y) => y.id).join(', ')})`);
        for (const y of withEmoji) t.expect(near(y.emojiCx, y.box.cx, 1), `${what}: the emoji of ${y.id} is centred in its frame (glyph centre ${y.emojiCx}, frame centre ${y.box.cx})`);
        return x;
      };
      const before = await look('transit active');
      await h.press('tab.culture');
      await h.until('culture shown', () => window.__e2e.onlyPanel('culture'));
      await page.settle();
      const after = await look('culture active');
      t.expectEqual(after.tabs.map((y) => y.box), before.tabs.map((y) => y.box), 'switching the tab moves no tab frame');
      await h.press('tab.transit');
      await h.until('transit shown', () => window.__e2e.onlyPanel('transit'));
    });

    await t.step('header: the date is centred under the clock and the title in its box, however long the text; the Korean city name keeps the leading space of the Figma text (SV-05, SV-11)', async () => {
      const check = async (what) => {
        await page.settle();
        const x = await h.e2e('header');
        t.expect(near(x.timeInk.cx, x.clock.cx, 1), `${what}: the time is centred in the clock box (text centre ${x.timeInk.cx}, box centre ${x.clock.cx})`);
        t.expect(near(x.dateInk.cx, x.clock.cx, 1), `${what}: the date is centred under the time (text centre ${x.dateInk.cx}, clock centre ${x.clock.cx})`);
        t.expect(near(x.titleInk.cx, x.title.cx, 1), `${what}: the title is centred in its box (text centre ${x.titleInk.cx}, box centre ${x.title.cx})`);
        return x;
      };
      const ko = await check('Korean');
      t.expectEqual(ko.cityIndent, '9px', 'Korean: the city name is indented by the leading space of the Figma text');
      t.expect(near(ko.cityInk.x - ko.city.x, 9, 1), `Korean: the city text starts 9 px inside its box (${ko.cityInk.x - ko.city.x})`);
      // an English date is wider than the 337 px clock box: it has to overflow evenly on both sides (a plain block would overflow to the right only)
      await page.eval(() => { window.AION.store.set('lang', 'en'); window.__AION.setTime('2026-09-30T08:05:09+09:00'); });
      t.expectEqual((await page.text('qa=header.date')).trim(), 'Wednesday, September 30, 2026', 'the long date');
      const en = await check('English, long date');
      t.expect(en.dateInk.w > en.clock.w, `the long date is wider than the clock box (${en.dateInk.w} against ${en.clock.w}), so the centring is tested on an overflowing text`);
      t.expectEqual(en.cityIndent, '0px', 'English: no indent on the city name');
      await page.eval(() => { window.AION.store.set('lang', 'ko'); window.__AION.setTime('2025-12-12T14:30:00+09:00'); });
      await page.settle();
    });

    await t.step('round buttons, rail and header icon: flag outline, moon glyph position, 2 px rail border, icon shadow (SV-07 to SV-10)', async () => {
      const b = await h.e2e('topbar');
      t.expectEqual(b.flag.border, '0px', 'the flag has no border');
      t.expectEqual(b.flag.outline, 'solid 1px rgba(0, 0, 0, 0.25) -1px', 'the flag has the 1 px inner outline of 25 % black (Figma: a 0.2 px black stroke that renders as 25 % grey)');
      t.expect(b.moon && near(b.moon.cx, 1802.4, 0.6) && near(b.moon.cy, 121.2, 0.6), `the moon glyph box is centred at (1802.4, 121.2) like the Figma text (${b.moon && b.moon.cx}, ${b.moon && b.moon.cy})`);
      t.expectEqual(b.rail, ['2px', '2px', '2px'], 'the rail buttons have a 2 px border');
      t.expectMatch((await h.e2e('header')).iconFilter, /drop-shadow\(/, 'the header weather icon has a drop shadow');
    });

    await t.step('tabs: a click or tap switches the panel (and only that panel)', async () => {
      for (const id of [...TABS.slice(1), 'transit', 'culture', 'news', 'weather', 'transit']) {
        await h.press(`tab.${id}`);
        await h.until(`panel ${id} shown alone`, (x) => window.__e2e.onlyPanel(x) && window.AION.store.get('tab') === x, [id]);
        t.expectEqual(await page.attr(`qa=tab.${id}`, 'aria-selected'), 'true', `${id} is selected`);
        t.expectEqual(await page.attr(`qa=tab.${id}`, 'tabindex'), '0', `${id} is the tab stop`);
        const selected = await page.eval(() => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].length);
        t.expectEqual(selected, 1, 'exactly one tab is selected');
        const registered = await page.eval((x) => !!window.AION.tabs.get(x), { args: [id] });
        if (!registered) {
          t.expect(await page.isVisible(`qa=tabpanel.${id}.missing`), `${id}: an unregistered tab shows the "not built yet" note`);
          const note = await page.eval(() => document.querySelector('.sh-missing__title').textContent);
          t.expectEqual(note, await page.eval(() => window.AION.i18n.t('shell.tab.missing.title')), 'the note is translated');
        }
      }
      await h.snapshot();
    });

    await t.step('tabs by keyboard: arrows, Home, End and wrap-around select and focus the tab', async () => {
      await page.focus('qa=tab.transit');
      const last = await page.eval(() => [...document.querySelectorAll('[role="tab"]')].pop().getAttribute('data-tab'));
      const order = [['ArrowRight', 'weather'], ['ArrowRight', 'news'], ['End', last], ['ArrowRight', 'transit'], ['ArrowLeft', last], ['Home', 'transit']];
      for (const [key, id] of order) {
        await page.press(key);
        await h.until(`${key} selects ${id}`, (x) => window.AION.store.get('tab') === x && window.__e2e.onlyPanel(x), [id]);
        t.expectEqual((await page.focused()).qa, `tab.${id}`, `${key}: the focus follows`);
        t.expectEqual(await page.attr(`qa=tab.${id}`, 'aria-selected'), 'true', `${key}: aria-selected`);
      }
      TABS.forEach((id) => h.touched.add(`tab.${id}`));
      await h.press('tab.transit');
      await h.until('transit shown', () => window.__e2e.onlyPanel('transit'));
    });

    await t.step('content region: scrolls by wheel and keyboard; tabs and the active tab reset it to the top', async () => {
      await h.e2e('addSpacer', 7000);
      await page.settle();
      t.expect((await h.e2e('setScrollTop', 600)) > 0, 'the region can scroll once the content is taller');
      await h.press('tab.transit'); // already active: scrolls to the top (Figma interaction)
      await h.until('scrolled to the top', () => window.__e2e.scrollTop() === 0);
      await h.e2e('setScrollTop', 600);
      await h.press('tab.weather');
      await h.until('another tab starts at the top', () => window.__e2e.scrollTop() === 0 && window.AION.store.get('tab') === 'weather');
      await h.press('tab.transit');
      await h.until('transit shown', () => window.__e2e.onlyPanel('transit'));
      await page.wheel('qa=shell.content', { dy: 500 });
      await h.until('the wheel scrolled the region', () => window.__e2e.scrollTop() > 0);
      await h.e2e('setScrollTop', 0);
      await page.focus('qa=shell.content');
      await page.press('PageDown');
      await h.until('PageDown scrolled the focused region', () => window.__e2e.scrollTop() > 0);
      if (t.viewport.touch) {
        await h.e2e('setScrollTop', 0);
        await page.swipe({ from: { selector: 'qa=shell.content', dy: 120 }, to: { selector: 'qa=shell.content', dy: -120 } });
        await h.until('a swipe scrolled the region', () => window.__e2e.scrollTop() > 0);
      }
      t.exercise('shell.content');
      h.touched.add('shell.content');
      await h.e2e('setScrollTop', 0);
      await h.e2e('removeSpacer');
    });

    await t.step('rail: search, emergency and settings open a window; Escape, the backdrop and the close button close it', async () => {
      for (const id of OVERLAYS) {
        t.expectEqual((await h.e2e('overlay')).open, null, `${id}: no window is open before`);
        // 1) open, check the window, close with Escape, focus goes back to the rail button
        await h.press(`rail.${id}`);
        await h.until(`${id} window visible`, (x) => window.__e2e.overlay().visible && window.__e2e.overlay().id === x, [id]);
        let o = await h.e2e('overlay');
        t.expectEqual([o.role, o.modal], ['dialog', 'true'], `${id}: role=dialog aria-modal=true`);
        t.expect(o.name.trim().length > 0, `${id}: the window has an accessible name`);
        t.expect(o.focusInside, `${id}: the focus moved into the window`);
        t.expectEqual((await h.state()).overlay, id, `${id}: store.overlay`);
        await h.snapshot();
        if (id === 'search') await t.shot('window-search');
        for (let i = 0; i < 4; i++) {
          await page.press(i % 2 ? 'Tab' : 'Shift+Tab');
          t.expect((await h.e2e('overlay')).focusInside, `${id}: Tab and Shift+Tab keep the focus inside the window`);
        }
        await page.press('Escape');
        await h.until(`${id} window closed`, () => window.__e2e.overlay().open === null);
        t.expectEqual((await h.state()).overlay, null, `${id}: store.overlay is null again`);
        t.expectEqual(await h.e2e('focusedQa'), `rail.${id}`, `${id}: Escape returns the focus to the rail button`);

        // 2) open, click the dim backdrop (a point far from the window), closed
        await h.press(`rail.${id}`);
        await h.until(`${id} window visible`, (x) => window.__e2e.overlay().visible && window.__e2e.overlay().id === x, [id]);
        const b = await page.rect('qa=overlay.backdrop');
        await page.activate('qa=overlay.backdrop', { dx: -(b.width / 2 - 6), dy: -(b.height / 2 - 6) });
        await h.until(`${id} closed by the backdrop`, () => window.__e2e.overlay().open === null);

        // 3) open, the close button of the window
        await h.press(`rail.${id}`);
        await h.until(`${id} window visible`, (x) => window.__e2e.overlay().visible && window.__e2e.overlay().id === x, [id]);
        if (await page.exists(`qa=overlay.${id}.close`)) {
          await h.press(`overlay.${id}.close`);
        } else {
          t.note(`${id}: this window has no overlay.${id}.close button (closed with Escape instead)`);
          await page.press('Escape');
        }
        await h.until(`${id} closed by its button`, () => window.__e2e.overlay().open === null);
        t.expectEqual(await h.e2e('focusedQa'), `rail.${id}`, `${id}: the close button returns the focus to the rail button`);
      }
    });

    await t.step('rail: refresh shows a toast, scrolls to the top and refreshes the data providers', async () => {
      await page.eval(() => {
        window.__probe = 0;
        window.AION.data.register('qa-probe', { refresh() { window.__probe += 1; } });
      });
      await h.e2e('addSpacer', 7000);
      await h.e2e('setScrollTop', 700);
      t.expect((await h.e2e('scrollTop')) > 0, 'scrolled down before the refresh');
      await h.press('rail.refresh');
      await h.until('scrolled to the top', () => window.__e2e.scrollTop() === 0);
      await h.until('the provider was refreshed once', () => window.__probe === 1);
      await page.waitFor('qa=toast.item', { visible: true, timeout: 4000 });
      const toast = (await h.e2e('toastTexts'))[0];
      t.expectEqual(toast, await page.eval(() => window.AION.i18n.t('toast.refresh')), 'the toast says that the data is refreshing');
      await h.e2e('removeSpacer');
      await page.waitFor('qa=toast.item', { visible: false, timeout: 6000 }); // it closes by itself (2.6 s)
    });

    await t.step('moon button: toggles day and night, from "day", "night" and from "auto" (the first click is never a no-op)', async () => {
      const moon = async (expectMode, expectDay) => {
        await h.press('header.daynight');
        await h.until(`dayMode ${expectMode}`, (m) => window.AION.store.get('dayMode') === m, [expectMode]);
        t.expectEqual(await page.attr('#stage', 'data-day'), expectDay, `#stage data-day after the click (${expectMode})`);
        t.expectEqual(await page.attr('qa=header.daynight', 'aria-pressed'), expectDay === 'night' ? 'true' : 'false', 'aria-pressed shows the state');
      };
      t.expectEqual(await page.attr('qa=header.daynight', 'aria-pressed'), 'false', 'starts as day');
      if (!t.viewport.touch) await page.hover('qa=shell.content'); // the pointer is still on the refresh button of the step before: a hovered button has another fill
      await page.settle();
      const dayLook = await h.e2e('night');
      t.expectEqual(dayLook.opacity, 0, 'by day the night overlay is not shown');
      await moon('night', 'night');
      // RT-08: a toggle button keeps one name and says its state with aria-pressed (the label no longer flips to "switch to day mode")
      t.expectEqual(await page.attr('qa=header.daynight', 'aria-label'), await page.eval(() => window.AION.i18n.t('announce.night')), 'the label stays "night mode" while aria-pressed says it is on');
      await page.settle();
      await t.shot('night');
      // SV-06: night = the day sky under one flat 50 % black layer; the glass is the same as by day
      const nightLook = await h.e2e('night');
      t.expectEqual([nightLook.color, nightLook.image, nightLook.opacity], ['rgba(0, 0, 0, 0.5)', 'none', 1], 'SV-06: at night the overlay is one flat black at 50 %');
      t.expect(nightLook.last && nightLook.tintsBelow, 'SV-06: the night overlay is the last layer of the sky, the weather tints lie under it');
      t.expect(nightLook.glass.length >= 8, `the glass elements were compared (${nightLook.glass.length})`);
      t.expectEqual(nightLook.glass, dayLook.glass, 'SV-06: the glass (fill, line, shadow, blur) looks the same by night as by day');
      await moon('day', 'day');
      // from 'auto' at 14:30 (day) the click must give night, and at 22:00 (night) it must give day
      await page.eval(() => window.AION.store.set('dayMode', 'auto'));
      t.expectEqual(await page.attr('#stage', 'data-day'), 'day', 'auto at 14:30 is day');
      await moon('night', 'night');
      await page.eval(() => { window.AION.store.set('dayMode', 'auto'); window.__AION.setTime('2025-12-12T22:00:00+09:00'); });
      t.expectEqual(await page.attr('#stage', 'data-day'), 'night', 'auto at 22:00 is night');
      await moon('day', 'day');
      await page.eval(() => { window.__AION.setTime('2025-12-12T14:30:00+09:00'); window.AION.store.set('dayMode', 'day'); });
      await h.snapshot();
    });

    await t.step('flag button: switches Korean and English everywhere', async () => {
      await h.press('header.lang');
      await h.until('English', () => window.AION.store.get('lang') === 'en');
      await page.settle();
      t.expectEqual(await page.attr('html', 'lang'), 'en', 'html lang');
      t.expectEqual(await page.attr('#stage', 'data-lang'), 'en', '#stage data-lang');
      t.expectEqual((await page.text('qa=header.title')).trim(), 'Smart City Info', 'title');
      t.expectEqual((await page.text('qa=header.date')).trim(), 'Friday, December 12, 2025', 'date');
      t.expectEqual((await page.text('qa=header.city')).trim(), 'Seoul', 'city');
      const labels = await page.eval(() => [...document.querySelectorAll('[role="tab"]')].slice(0, 4).map((b) => b.querySelector('.ui-tab-btn__label').innerText.trim()));
      t.expectEqual(labels, ['Transport', 'Weather', 'News', 'Culture'], 'tab labels (the first one is "Transport" as in the Figma EASIER page, not "Transit")');
      t.expectMatch(await page.attr('qa=header.lang', 'aria-label'), /Korean|한국어/i, 'the flag button offers the other language');
      t.expectMatch(await page.eval(() => document.querySelector('[data-qa="header.lang"] img').getAttribute('src')), /sh-flag-en/, 'the flag shows the active language');
      t.expectEqual(await page.eval(() => window.__AION.missingKeys), [], 'no key is missing in English');
      await t.shot('english');
      await h.press('header.lang');
      await h.until('Korean', () => window.AION.store.get('lang') === 'ko');
      t.expectEqual((await page.text('qa=header.title')).trim(), '스마트시티 정보', 'back to Korean');
      t.expectEqual(await page.attr('html', 'lang'), 'ko', 'html lang');
      await h.snapshot();
    });

    if (wide) {
      await t.step('presenter: weather buttons set the weather by hand (wxSource manual)', async () => {
        t.expect(await page.isVisible('qa=presenter'), 'the presenter panel is visible');
        for (const wx of ['rain', 'snow', 'overcast', 'storm', 'clear']) {
          await h.press(`presenter.wx.${wx}`);
          await h.until(`wx ${wx}`, (x) => window.AION.store.get('wx') === x, [wx]);
          const st = await h.state();
          t.expectEqual([st.wx, st.wxSource], [wx, 'manual'], `${wx}: wx and wxSource together`);
          t.expectEqual(await page.attr('#stage', 'data-wx'), wx, `${wx}: #stage data-wx`);
          t.expectEqual(await page.attr(`qa=presenter.wx.${wx}`, 'aria-pressed'), 'true', `${wx}: pressed`);
          const pressed = await page.eval(() => [...document.querySelectorAll('[data-qa^="presenter.wx."][aria-pressed="true"]')].length);
          t.expectEqual(pressed, 1, 'one weather button is pressed');
          if (wx === 'rain' || wx === 'storm') {
            await page.settle();
            await t.shot(`wx-${wx}`);
          }
        }
      });

      await t.step('presenter: day, night, auto', async () => {
        for (const [mode, day] of [['night', 'night'], ['day', 'day'], ['auto', 'day']]) {
          await h.press(`presenter.day.${mode}`);
          await h.until(`dayMode ${mode}`, (m) => window.AION.store.get('dayMode') === m, [mode]);
          t.expectEqual(await page.attr('#stage', 'data-day'), day, `${mode}: #stage data-day`);
          t.expectEqual(await page.attr(`qa=presenter.day.${mode}`, 'aria-pressed'), 'true', `${mode}: pressed`);
        }
      });

      await t.step('presenter: language buttons', async () => {
        await h.press('presenter.lang.en');
        await h.until('English', () => window.AION.store.get('lang') === 'en');
        t.expectEqual((await page.text('qa=header.title')).trim(), 'Smart City Info', 'English title');
        t.expectEqual(await page.attr('qa=presenter.lang.en', 'aria-pressed'), 'true', 'en pressed');
        await page.settle();
        await t.shot('presenter-en');
        await h.press('presenter.lang.ko');
        await h.until('Korean', () => window.AION.store.get('lang') === 'ko');
        t.expectEqual((await page.text('qa=header.title')).trim(), '스마트시티 정보', 'Korean title');
        t.expectEqual(await page.attr('qa=presenter.lang.ko', 'aria-pressed'), 'true', 'ko pressed');
      });

      await t.step('presenter: the Figma link opens the design file in a new tab', async () => {
        t.expectEqual(await page.attr('[data-qa="presenter.figma"]', 'href'), 'https://www.figma.com/design/peiZQa6PwfqnA52K5l0ojY/SMART-CITY', 'href');
        t.expectEqual(await page.attr('[data-qa="presenter.figma"]', 'target'), '_blank', 'target');
        t.exercise('presenter.figma'); // not clicked: tests never leave the page or touch the network
        h.touched.add('presenter.figma');
      });
      await t.step('presenter: fullscreen toggles (or says that it is not possible) and never throws', async () => {
        await h.press('presenter.fullscreen');
        const outcome = await h.until('fullscreen or the "unavailable" toast', () => {
          if (document.fullscreenElement) return 'fullscreen';
          const toast = [...document.querySelectorAll('[data-qa="toast.item"]')].map((e) => e.textContent).join('|');
          return toast ? 'toast: ' + toast : null;
        }, [], 4000);
        t.note(`fullscreen button: ${outcome}`);
        if (outcome === 'fullscreen') {
          t.expectEqual(await page.attr('qa=presenter.fullscreen', 'aria-pressed'), 'true', 'pressed while fullscreen');
          await h.press('presenter.fullscreen');
          await h.until('left fullscreen', () => !document.fullscreenElement);
          t.expectEqual(await page.attr('qa=presenter.fullscreen', 'aria-pressed'), 'false', 'not pressed after leaving');
        }
        await page.eval(() => window.AION.toast.clear());
      });

      await t.step('presenter: reset puts language, tab, weather, day mode and window back and says so', async () => {
        await h.press('header.lang');
        await h.press('tab.news');
        await h.press('presenter.wx.snow');
        await h.press('presenter.day.night');
        await h.until('state changed', () => { const s = window.AION.store; return s.get('lang') === 'en' && s.get('tab') === 'news' && s.get('wx') === 'snow' && s.get('dayMode') === 'night'; });
        await h.press('presenter.reset');
        await h.until('state reset', () => { const s = window.AION.store; return s.get('lang') === 'ko' && s.get('tab') === 'transit' && s.get('wx') === 'clear' && s.get('dayMode') === 'auto'; });
        const st = await h.state();
        t.expectEqual([st.wxSource, st.overlay, st.idle, st.textScale], ['auto', null, false, 1], 'the other keys are at their defaults');
        t.expect(await h.e2e('onlyPanel', 'transit'), 'the transit panel is shown');
        t.expectEqual(await page.attr('#stage', 'data-day'), 'day', 'back to the day look (auto at 14:30)');
        await page.waitFor('qa=toast.item', { visible: true, timeout: 3000 });
        t.expectEqual((await h.e2e('toastTexts'))[0], await page.eval(() => window.AION.i18n.t('pr.reset.done')), 'the reset toast');
        await page.eval(() => window.AION.toast.clear());
      });
    } else {
      await t.step('presenter: hidden on a phone, the page still fits', async () => {
        t.expectEqual(await page.isVisible('qa=presenter'), false, 'no presenter panel on a narrow window');
        const s = await h.e2e('stage');
        t.expect(s.scrollW <= s.vw + 1, `no horizontal scroll bar (${s.scrollW} in ${s.vw})`);
      });
    }

    await t.step('coverage: every control of the shell was used, has a name and a unique data-qa', async () => {
      await declareForeignCovered(t); // the other areas' controls: every tab and every window once (their own scenarios use them)
      await h.snapshot();
      const all = await t.controls();
      const own = all.filter((c) => c.qa && isOwn(c.qa));
      t.expect(own.length >= 9, `the shell controls are visible in the final snapshot (${own.length})`);
      const unused = [...h.seen].filter((id) => isOwn(id) && !h.touched.has(id));
      t.expectEqual(unused, [], 'controls that were visible but never used by this test');
      t.expectEqual(all.filter((c) => !c.qa).map((c) => `${c.tag}:${c.name}`), [], 'every visible control has a data-qa');
      t.expectEqual(all.filter((c) => !c.name).map((c) => c.qa), [], 'every visible control has an accessible name');
      const dups = all.map((c) => c.qa).filter((q, i, a) => q && a.indexOf(q) !== i);
      t.expectEqual(dups, [], 'data-qa ids are unique');
      if (t.viewport.width >= 1900) {
        const small = all.filter((c) => c.qa && c.qa.match(/^(tab|rail|header)\./) && !c.ok44).map((c) => c.qa);
        t.expectEqual(small, [], 'the stage buttons are at least 44 x 44 px on the kiosk screen');
      }
      await bootChecks(t);
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 2: stage fit

const fit = {
  name: 'shell-fit',
  url: 'index.html?qa=1&kiosk=1&lang=ko&day=day&wx=clear',
  viewports: ['kiosk', 'laptop', 'phone'],

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    guardForeign(t);
    const base = () => page.url().split('?')[0];
    const open = async (query) => {
      await page.goto(`${base()}?${query}`);
      await h.ready();
    };

    await t.step('?kiosk=1: no presenter, contain mode, centred letterbox', async () => {
      await h.ready();
      t.expectEqual(await page.exists('qa=presenter'), false, 'there is no presenter panel in kiosk mode');
      t.expect(await page.eval(() => document.body.classList.contains('is-kiosk')), 'body.is-kiosk');
      const s = await h.e2e('stage');
      const expected = Math.min(s.vw / 1920, s.vh / 3414);
      t.expect(Math.abs(s.scale - expected) < 1e-3, `scale ${s.scale} is min(width / 1920, height / 3414) = ${expected}`);
      t.expect(Math.abs(s.w - 1920 * s.scale) < 1.5 && Math.abs(s.h - 3414 * s.scale) < 1.5, 'drawn size = 1920 x 3414 times the scale');
      t.expect(Math.abs(s.x - (s.vw - s.w) / 2) < 1.5 && Math.abs(s.y - (s.vh - s.h) / 2) < 1.5, `centred (${s.x}, ${s.y}) in ${s.vw} x ${s.vh}`);
      t.expect(s.scrollW <= s.vw + 1 && s.scrollH <= s.vh + 1, 'no page scroll');
      if (t.viewport.width === 1920 && t.viewport.height === 3414) {
        t.expectEqual([s.scale, s.x, s.y, s.w, s.h], [1, 0, 0, 1920, 3414], 'the kiosk screen shows the stage 1:1');
      }
      await t.shot('contain');
    });

    await t.step('pointer position to stage coordinates', async () => {
      const s = await h.e2e('stage');
      const p = await page.eval((cx, cy) => window.AION.stage.toStage(cx, cy), { args: [s.x + s.w / 2, s.y + s.h / 4] });
      t.expect(Math.abs(p.x - 960) < 1 && Math.abs(p.y - 853.5) < 1, `the middle of the top quarter is stage (960, 853.5), got ${JSON.stringify(p)}`);
      const corner = await page.eval((cx, cy) => window.AION.stage.toStage(cx, cy), { args: [s.x, s.y] });
      t.expect(Math.abs(corner.x) < 1 && Math.abs(corner.y) < 1, 'the top left corner is stage (0, 0)');
    });

    await t.step('?fit=width fills the width and scrolls vertically; ?fit=height fills the height', async () => {
      await open('qa=1&kiosk=1&fit=width');
      let s = await h.e2e('stage');
      t.expect(Math.abs(s.w - s.vw) < 1.5, `width mode: stage ${s.w} wide in a ${s.vw} px window`);
      t.expect(Math.abs(s.scale - s.vw / 1920) < 1e-3, 'width mode scale');
      await open('qa=1&kiosk=1&fit=height');
      s = await h.e2e('stage');
      t.expect(Math.abs(s.h - s.vh) < 1.5, `height mode: stage ${s.h} high in a ${s.vh} px window`);
      t.expect(Math.abs(s.scale - s.vh / 3414) < 1e-3, 'height mode scale');
    });

    await t.step('the stage is fitted again when the window is resized', async () => {
      await open('qa=1&kiosk=1');
      await page.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
      await h.until('refit after the resize', () => Math.abs(window.AION.stage.scale - Math.min(1000 / 1920, 800 / 3414)) < 1e-3);
      const s = await h.e2e('stage');
      t.expect(Math.abs(s.x - (s.vw - s.w) / 2) < 1.5 && s.x > 1, `still centred after the resize: x ${s.x}, vw ${s.vw}`);
      await t.shot('resized');
    });
    await declareCovered(t);
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 3: URL parameters, hooks, idle mode, the real dissolve

const states = {
  name: 'shell-states',
  url: 'index.html?qa=1&kiosk=1',
  viewports: ['laptop'],

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    guardForeign(t);
    const base = () => page.url().split('?')[0];
    const open = async (query) => {
      await page.goto(`${base()}?${query}`);
      await h.ready();
    };
    const stageAttrs = () => page.eval(() => {
      const s = document.getElementById('stage');
      return { wx: s.dataset.wx, day: s.dataset.day, lang: s.dataset.lang, dayMode: s.dataset.dayMode, fx: s.dataset.fx };
    });
    const skyLayer = (cls) => page.eval((c) => Number(getComputedStyle(document.querySelector('.sh-bg__layer--' + c)).opacity), { args: [cls] });

    await t.step('URL parameters set the start state', async () => {
      await h.ready();
      for (const wx of WX) {
        await open(`qa=1&kiosk=1&wx=${wx}`);
        const a = await stageAttrs();
        t.expectEqual([a.wx, (await h.state()).wxSource], [wx, 'manual'], `?wx=${wx}`);
      }
      await open('qa=1&kiosk=1&day=night&lang=en&tab=culture&fx=low');
      const a = await stageAttrs();
      t.expectEqual([a.day, a.dayMode, a.lang, a.fx], ['night', 'night', 'en', 'low'], '?day=night&lang=en&fx=low');
      t.expectEqual((await h.state()).tab, 'culture', '?tab=culture');
      t.expect(await h.e2e('onlyPanel', 'culture'), 'the culture panel is shown at the start');
      t.expectEqual(await page.attr('qa=tab.culture', 'aria-selected'), 'true', 'the culture tab is selected');
      // CT-11: one rule for every start parameter: an invalid value is ignored AND reported once (the app starts with its default)
      await open('qa=1&kiosk=1&wx=hail&tab=nowhere&lang=fr&day=dusk&fx=ultra&fit=zzz&idle=maybe');
      const bad = await page.eval(() => ({ s: window.__AION.state(), errors: window.__AION.errors.map((e) => e.area + ':' + e.id) }));
      t.expectEqual([bad.s.wx, bad.s.wxSource, bad.s.tab, bad.s.lang, bad.s.dayMode, bad.s.fx], ['clear', 'auto', 'transit', 'ko', 'auto', 'high'], 'invalid values are ignored, the app starts with its defaults');
      const reported = ['store:wx', 'store:tab', 'store:lang', 'boot:day', 'store:fx', 'stage:fit', 'boot:idle'];
      t.expect(reported.every((id) => bad.errors.filter((e) => e === id).length === 1), `every invalid value is reported once (${bad.errors.join(', ')})`);
      t.expect(await page.exists('qa=tab.transit'), 'the app still runs');
      // the page reported console.error on purpose
      for (const name of ['wx', 'tab', 'lang', 'day', 'fx', 'fit', 'idle']) t.expectProblem(new RegExp(`ignored invalid start value for "${name}"`));
      // an empty value is "not given": nothing is reported
      await open('qa=1&kiosk=1&wx=&tab=&lang=&day=&fx=&fit=&seed=');
      t.expectEqual(await page.eval(() => window.__AION.errors.length), 0, 'empty values count as not given');
    });

    await t.step('the sky follows the weather mode (clear, snow, overcast photos; rain and storm tint the overcast one) and the night overlay', async () => {
      await open('qa=1&kiosk=1&day=day&wx=clear');
      t.expectEqual([await skyLayer('clear'), await skyLayer('snow'), await skyLayer('overcast')], [1, 0, 0], 'clear sky');
      await page.eval(() => window.__AION.setWeather('snow'));
      await h.until('snow sky', () => Number(getComputedStyle(document.querySelector('.sh-bg__layer--snow')).opacity) > 0.99);
      await page.eval(() => window.__AION.setWeather(95)); // WMO code 95 = thunderstorm
      t.expectEqual((await h.state()).wx, 'storm', 'setWeather(95) is a storm');
      await h.until('overcast layer + storm tint', () => Number(getComputedStyle(document.querySelector('.sh-bg__layer--overcast')).opacity) > 0.99 && Number(getComputedStyle(document.querySelector('.sh-bg__tint--storm')).opacity) > 0.99);
      await page.eval(() => window.__AION.setWeather(61)); // rain
      t.expectEqual((await h.state()).wx, 'rain', 'setWeather(61) is rain');
      t.expectEqual(await page.eval(() => window.__AION.setWeather('hail')), null, 'setWeather with a bad value returns null');
      t.expectProblem(/setWeather needs a WMO code/);
      await page.eval(() => window.AION.store.set('dayMode', 'night'));
      await h.until('night overlay', () => Number(getComputedStyle(document.querySelector('.sh-bg__night')).opacity) > 0.99);
      const n = await h.e2e('night');
      t.expectEqual([n.color, n.image], ['rgba(0, 0, 0, 0.5)', 'none'], 'SV-06: the night overlay is one flat black at 50 %, no gradient');
      t.expect(n.last && n.tints >= 2 && n.tintsBelow, `SV-06: the night overlay is the last sky layer and the rain and storm tints lie under it (${JSON.stringify({ last: n.last, tints: n.tints, tintsBelow: n.tintsBelow })})`);
    });

    await t.step("the other areas' content: every tab and every window is visited once and its controls count as covered", async () => {
      await open('qa=1&kiosk=1&lang=ko&day=day&wx=clear');
      await declareForeignCovered(t);
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors while the tabs and windows were shown');
    });

    await t.step('hooks: setTime moves the frozen clock, tick(ms) moves it forward, reset() goes back to the start state', async () => {
      await open('qa=1&kiosk=1&lang=en&tab=news');
      t.expectEqual((await page.text('qa=header.clock')).trim(), '14:30:00', 'start time');
      await page.eval(() => window.__AION.setTime('2025-12-31T23:59:58+09:00'));
      t.expectEqual((await page.text('qa=header.clock')).trim(), '23:59:58', 'setTime updates the clock at once');
      t.expectEqual((await page.text('qa=header.date')).trim(), 'Wednesday, December 31, 2025', 'and the date');
      const iso = await page.eval(() => window.__AION.tick(3000));
      t.expectEqual(iso, '2025-12-31T15:00:01.000Z', 'tick(3000) returns the new time');
      t.expectEqual((await page.text('qa=header.clock')).trim(), '00:00:01', 'the clock passed midnight');
      t.expectEqual((await page.text('qa=header.date')).trim(), 'Thursday, January 1, 2026', 'the date changed with it');
      t.expect(await page.eval(() => window.AION.clock.isFrozen()), 'a frozen clock stays frozen after tick');
      t.expectEqual(await page.eval(() => window.__AION.tick(-5)), null, 'tick needs a positive number');
      t.expectProblem(/tick\(ms\) needs a positive number/);
      await page.eval(() => window.__AION.reset());
      const st = await h.state();
      t.expectEqual([st.lang, st.tab], ['ko', 'transit'], 'reset() restores the language and the tab');
    });

    await t.step('idle mode (?idle=1): attract rotation after 60 s, session reset after 180 s, any input wakes it up', async () => {
      await open('qa=1&kiosk=1&idle=1&lang=en&tab=culture');
      t.expect(await page.eval(() => window.AION.idle.isRunning()), 'idle mode runs with ?idle=1');
      t.expectEqual((await h.state()).idle, false, 'not idle at the start');
      await page.eval(() => window.__AION.tick(20000));
      t.expectEqual((await h.state()).idle, false, 'not idle after about 20 s');
      await page.eval(() => window.__AION.tick(45000));
      await h.until('idle after more than 60 s', () => window.AION.store.get('idle') === true);
      const before = (await h.state()).tab;
      await page.eval(() => window.__AION.tick(13000));
      await h.until('the tabs rotate while idle', (b) => window.AION.store.get('tab') !== b && window.__e2e.onlyPanel(window.AION.store.get('tab')), [before]);
      await page.hover('qa=header.lang'); // a pointer move wakes the screen up
      await h.until('awake again', () => window.AION.store.get('idle') === false);
      await page.eval(() => { window.AION.store.set('lang', 'en'); window.AION.store.set('tab', 'culture'); });
      await page.eval(() => window.__AION.tick(190000));
      await h.until('the session was reset after 180 s without input', () => window.AION.store.get('lang') === 'ko' && window.AION.store.get('tab') === 'transit');
      await h.until('transit shown', () => window.__e2e.onlyPanel('transit'));
      await page.press('Tab'); // a key press (pointer moves are throttled to one per 500 ms by the idle mode)
      await h.until('awake again after the reset', () => window.AION.store.get('idle') === false);
    });

    await t.step('idle mode with a window open: the tabs do not rotate behind it, the reset after 180 s closes it', async () => {
      await open('qa=1&kiosk=1&idle=1&lang=en&tab=news');
      await page.eval(() => window.AION.overlay.open('settings'));
      t.expectEqual((await h.e2e('overlay')).open, 'settings', 'the settings window is open');
      await page.eval(() => window.__AION.tick(100000)); // more than the 60 s of attract mode, less than the 180 s of the reset
      const quiet = await h.state();
      t.expectEqual([quiet.idle, quiet.tab, quiet.overlay], [false, 'news', 'settings'], 'no attract mode and no rotation while a window is open');
      await page.eval(() => window.__AION.tick(90000)); // 190 s without input in total
      await h.until('the reset closed the window and restored the start state', () => window.AION.overlay.current() === null && window.AION.store.get('lang') === 'ko' && window.AION.store.get('tab') === 'transit');
      t.expectEqual((await h.e2e('overlay')).open, null, 'the window is gone from the screen');
      await h.until('attract mode starts once the window is gone', () => window.AION.store.get('idle') === true, [], 4000);
      await page.press('Tab');
      await h.until('awake again', () => window.AION.store.get('idle') === false);
    });

    await t.step('a bare index.html (what a double click opens) starts clean: presenter on wide screens, live clock, no errors', async () => {
      await page.goto(base()); // no query string at all: not QA mode, persistence and idle mode on, the clock runs
      await h.ready();
      const s = await page.eval(() => {
        const pr = document.querySelector('[data-qa="presenter"]');
        return {
          search: location.search,
          qa: document.documentElement.getAttribute('data-aion-qa'),
          frozen: window.AION.clock.isFrozen(),
          idle: window.AION.idle.isRunning(),
          errors: window.__AION.errors.map((e) => e.area + ':' + e.id),
          missing: window.__AION.missingKeys,
          clock: (document.querySelector('[data-qa="header.clock"]').textContent || '').trim(),
          presenterVisible: !!pr && pr.getBoundingClientRect().width > 0,
          wide: window.innerWidth >= 900,
          tabs: document.querySelectorAll('[role="tab"]').length,
          shown: [...document.querySelectorAll('[role="tabpanel"]')].filter((p) => !p.hidden).length,
        };
      });
      t.expectEqual([s.search, s.qa, s.frozen, s.idle], ['', null, false, true], 'no query string, not QA mode, the clock runs, idle mode is on');
      t.expect(/^\d\d:\d\d:\d\d$/.test(s.clock), `the clock shows a time: "${s.clock}"`);
      t.expectEqual([s.errors, s.missing], [[], []], 'no reported errors, no missing translation keys');
      t.expectEqual([s.tabs, s.shown], [4, 1], 'four tabs, one panel shown');
      t.expectEqual(s.presenterVisible, s.wide, 'the presenter panel is visible on wide screens (and only there)');
    });

    await t.step('without ?qa=1 the dissolve between tabs really runs and leaves a clean state after fast switching', async () => {
      await open('kiosk=1&lang=ko');
      t.expectEqual(await page.eval(() => document.documentElement.getAttribute('data-aion-qa')), null, 'this page is not in QA mode');
      for (const id of ['weather', 'news', 'culture', 'transit', 'culture']) await page.activate(`qa=tab.${id}`); // faster than the 190 ms dissolve
      await h.until('only the last panel is shown, fully opaque', () => window.__e2e.onlyPanel('culture') && window.AION.store.get('tab') === 'culture', [], 4000);
      await page.settle();
      const leftovers = await page.eval(() => [...document.querySelectorAll('[role="tabpanel"]')].map((p) => ({ id: p.getAttribute('data-tab'), hidden: p.hidden, style: p.getAttribute('style') || '', anim: p.getAnimations().length })));
      for (const p of leftovers) t.expect(p.anim === 0, `${p.id}: no animation is left running`);
      t.expectEqual(leftovers.filter((p) => !p.hidden).map((p) => p.id), ['culture'], 'only the culture panel is not hidden');
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });

    await t.step('reduced motion (the in-app setting, or the OS setting): tabs and windows change without any animation', async () => {
      await open('kiosk=1&lang=ko');
      t.expectEqual(await page.eval(() => document.documentElement.getAttribute('data-aion-qa')), null, 'this page is not in QA mode');
      await page.emulateMedia({ reducedMotion: 'no-preference' }); // the OS of this computer may ask for reduced motion itself
      // One synchronous task: switch the tab, open the search window, count the animations that these two clicks started on the tab panels,
      // the backdrop and the window layer, then close the window. Nothing can have finished before it is counted.
      const probe = () => page.eval(() => {
        // The reduced-motion style makes every CSS transition 0.01 ms long: such a transition (the backdrop of a window changes its colour and
        // blur when the window opens) still shows up in getAnimations() for a frame, but nothing moves. Count the animations that take time.
        const count = (els) => els.reduce((n, el) => n + el.getAnimations().filter((a) => a.effect.getComputedTiming().duration > 1).length, 0);
        const panels = () => [...document.querySelectorAll('[role="tabpanel"]')];
        const to = window.AION.store.get('tab') === 'weather' ? 'news' : 'weather';
        document.querySelector('[data-qa="tab.' + to + '"]').click();
        const tabs = { to, anims: count(panels()), shown: panels().filter((p) => !p.hidden).map((p) => p.getAttribute('data-tab')) };
        document.querySelector('[data-qa="rail.search"]').click();
        const win = { open: window.AION.overlay.current(), anims: count([...document.querySelectorAll('.ui-overlay__backdrop, .ui-overlay__layer')]) };
        window.AION.overlay.close();
        return { tabs, win, reduced: window.AION.motion.reduced(), attr: document.getElementById('stage').getAttribute('data-reduced') };
      });
      const quiet = () => h.until('the animations of the probe are over', () => (
        [...document.querySelectorAll('[role="tabpanel"], .ui-overlay__backdrop, .ui-overlay__layer')].every((el) => el.getAnimations().length === 0)
      ), [], 4000);

      const normal = await probe();
      t.expectEqual([normal.reduced, normal.attr], [false, '0'], 'normal motion: reduced() is false');
      t.expect(normal.tabs.anims >= 2 && normal.win.anims >= 2, `normal motion: the dissolve and the window animations run (${normal.tabs.anims} on the panels, ${normal.win.anims} on the window)`);
      t.expectEqual(normal.win.open, 'search', 'normal motion: the search window opened');
      await quiet();

      await page.eval(() => window.AION.store.set('reduced', true)); // the in-app setting
      const app = await probe();
      t.expectEqual([app.reduced, app.attr], [true, '1'], 'in-app setting: reduced() is true and the stage says so');
      t.expectEqual([app.tabs.anims, app.win.anims], [0, 0], 'in-app setting: no animation on the panels, the backdrop or the window');
      t.expectEqual(app.tabs.shown, [app.tabs.to], 'in-app setting: only the new panel is shown, at once');
      t.expectEqual(app.win.open, 'search', 'in-app setting: the window still opens');
      await quiet();

      await page.eval(() => window.AION.store.set('reduced', false));
      await page.emulateMedia({ reducedMotion: 'reduce' }); // the OS setting
      const os = await probe();
      t.expectEqual([os.reduced, os.attr], [true, '0'], 'OS setting: reduced() is true although the in-app setting is off');
      t.expectEqual([os.tabs.anims, os.win.anims], [0, 0], 'OS setting: no animation on the panels, the backdrop or the window');
      t.expectEqual(os.tabs.shown, [os.tabs.to], 'OS setting: only the new panel is shown, at once');
      t.expectEqual(os.win.open, 'search', 'OS setting: the window still opens');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });
    await declareCovered(t, false); // the controls of the other areas were declared in the step "the other areas' content ..." on a QA page
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 4: error isolation (a generated copy of index.html with broken registrations)

const BROKEN_NAME = `e2e-shell-broken-${process.pid}-${randomBytes(3).toString('hex')}.html`;
const GENERATED_DIR = path.join(ROOT, 'tests', 'e2e', '_generated');
const BROKEN_REL = `tests/e2e/_generated/${BROKEN_NAME}`;

const BROKEN_SCRIPT = `
<script>
(function (A) {
  A.tabs.register({ id: 'weather', order: 2, mount: function () { throw new Error('qa: weather mount failed'); } });
  A.tabs.register({ id: 'news', order: 3, mount: function (root) {
    root.appendChild(document.createTextNode('news content'));
    return { show: function () { throw new Error('qa: news show failed'); } };
  } });
  A.overlay.register('search', { create: function () { throw new Error('qa: search create failed'); } });
  A.overlay.register('emergency', { create: function (ctx) {
    return {
      el: ctx.ui.build('ui.window', { id: 'emergency', title: 'Emergency', children: 'emergency content' }),
      onOpen: function () { throw new Error('qa: emergency onOpen failed'); },
      onClose: function () { throw new Error('qa: emergency onClose failed'); }
    };
  } });
  A.data.register('qa-broken', {
    start: function () { throw new Error('qa: provider start failed'); },
    get: function () { throw new Error('qa: provider get failed'); },
    refresh: function () { return Promise.reject(new Error('qa: provider refresh rejected')); }
  });
})(window.AION);
</script>
`;

function writeBrokenPage() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  if (!html.includes('<script src="js/boot.js"></script>')) throw new Error('index.html has no js/boot.js script tag to put the broken registrations before');
  // the copy lives three folders down: <base> keeps every relative url of index.html working
  const page = html.replace('<head>', '<head>\n  <base href="../../../">').replace('<script src="js/boot.js"></script>', `${BROKEN_SCRIPT}\n  <script src="js/boot.js"></script>`);
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
  // leftovers of runs that were killed hard (older than an hour)
  for (const f of fs.readdirSync(GENERATED_DIR)) {
    const file = path.join(GENERATED_DIR, f);
    if (f.startsWith('e2e-shell-broken-') && Date.now() - fs.statSync(file).mtimeMs > 3600 * 1000) fs.rmSync(file, { force: true });
  }
  fs.writeFileSync(path.join(GENERATED_DIR, BROKEN_NAME), page);
}

function removeBrokenPage() {
  try {
    fs.rmSync(path.join(GENERATED_DIR, BROKEN_NAME), { force: true });
    if (fs.readdirSync(GENERATED_DIR).length === 0) fs.rmdirSync(GENERATED_DIR);
  } catch { /* a leftover file in tests/e2e/_generated does no harm; the next run removes old ones */ }
}

const errors = {
  name: 'shell-errors',
  url: `${BROKEN_REL}?qa=1&kiosk=1&lang=ko&day=day&wx=clear`,
  viewports: ['laptop'],

  async setup() {
    writeBrokenPage();
  },

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    guardForeign(t);
    try {
      await t.step('the app starts although a tab, two windows and a provider are broken', async () => {
        await h.ready();
        t.expectEqual(await page.count('[role="tab"]'), 4, 'four tabs');
        t.expect(await h.e2e('onlyPanel', 'transit'), 'the first tab works');
        t.expectMatch((await page.text('qa=header.clock')).trim(), /^14:30:00$/, 'the header runs');
        const errs = await page.eval(() => window.__AION.errors.map((e) => `${e.area}:${e.id}`));
        for (const expected of ['tab:weather:mount', 'data:qa-broken:start']) t.expect(errs.includes(expected), `${expected} was reported (${errs.join(', ')})`);
        t.expectProblem(/qa: weather mount failed/);
        t.expectProblem(/qa: provider start failed/);
        t.expectEqual(await page.eval(() => window.AION.data['qa-broken'].get()), undefined, 'a throwing provider answers undefined');
        t.expectProblem(/qa: provider get failed/);
      });

      await t.step('a tab whose mount threw shows a small error panel; the other tabs still switch', async () => {
        await h.press('tab.weather');
        await h.until('weather panel shown', () => window.__e2e.onlyPanel('weather'));
        t.expect(await page.isVisible('qa=error.tab.weather'), 'the error panel is in the weather panel');
        t.expectEqual(await page.attr('qa=error.tab.weather', 'role'), 'alert', 'role=alert');
        await t.shot('error-tab');
        await h.press('tab.culture');
        await h.until('culture shown', () => window.__e2e.onlyPanel('culture'));
        await h.press('tab.transit');
        await h.until('transit shown', () => window.__e2e.onlyPanel('transit'));
      });

      await t.step('a tab whose show() throws is replaced by an error panel and the switch still completes', async () => {
        await h.press('tab.news');
        await h.until('news panel shown', () => window.__e2e.onlyPanel('news'));
        t.expect(await page.isVisible('qa=error.tab.news'), 'the error panel replaced the news content');
        t.expectProblem(/qa: news show failed/);
        await h.press('header.lang'); // the failed tab is skipped from now on (its onLang is not called), the language still changes
        await h.until('English', () => window.AION.store.get('lang') === 'en');
        t.expectEqual((await page.text('qa=header.title')).trim(), 'Smart City Info', 'the language changed everywhere else');
        await h.press('header.lang');
        await h.until('Korean', () => window.AION.store.get('lang') === 'ko');
        await h.press('tab.transit');
        await h.until('transit shown', () => window.__e2e.onlyPanel('transit'));
      });

      await t.step('a window whose create() throws opens an error window that can be closed', async () => {
        await h.press('rail.search');
        await h.until('error window', () => window.__e2e.overlay().visible && window.__e2e.overlay().id === 'search');
        t.expect(await page.isVisible('qa=error.overlay.search'), 'the error panel is the window');
        t.expectProblem(/qa: search create failed/);
        await t.shot('error-window');
        await h.press('overlay.search.close');
        await h.until('closed', () => window.__e2e.overlay().open === null);
        t.expectEqual(await h.e2e('focusedQa'), 'rail.search', 'the focus came back');
      });

      await t.step('a window whose onOpen and onClose throw still opens and closes', async () => {
        await h.press('rail.emergency');
        await h.until('emergency window', () => window.__e2e.overlay().visible && window.__e2e.overlay().id === 'emergency');
        t.expectProblem(/qa: emergency onOpen failed/);
        await h.press('overlay.emergency.close');
        await h.until('closed', () => window.__e2e.overlay().open === null);
        t.expectProblem(/qa: emergency onClose failed/);
      });

      await t.step('refresh with a provider that rejects: the toast and the scroll reset still happen', async () => {
        await h.press('rail.refresh');
        await page.waitFor('qa=toast.item', { visible: true, timeout: 3000 });
        await h.until('the rejection was reported', () => window.__AION.errors.some((e) => /refresh rejected/.test(e.message)));
        t.expectProblem(/qa: provider refresh rejected/);
        await page.eval(() => window.AION.toast.clear());
      });

      await t.step('after all that the shell still works', async () => {
        for (const id of ['culture', 'transit']) {
          await h.press(`tab.${id}`);
          await h.until(`${id} shown`, (x) => window.__e2e.onlyPanel(x), [id]);
        }
        await h.press('rail.settings');
        await h.until('settings window', () => window.__e2e.overlay().visible && window.__e2e.overlay().id === 'settings');
        await h.snapshot(); // the settings window is the working one: its controls are another area's
        await h.press('overlay.settings.close');
        await h.until('closed', () => window.__e2e.overlay().open === null);
      });
      // the weather and news tabs and the search and emergency windows are broken on purpose here (every visit is one more reported error)
      await declareCovered(t, { tabs: ['transit', 'culture'], overlays: false });
    } finally {
      removeBrokenPage();
    }
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 5: ui-kit.html and the component registry

const kit = {
  name: 'shell-kit',
  url: 'ui-kit.html?qa=1&lang=ko&day=day&wx=clear',
  viewports: ['laptop'],

  async run(t) {
    const { page } = t;
    guardForeign(t); // the kit page has controls of its own (the top bar, the navigation, the specimens): the kit area's scenario uses them
    await t.step('ui-kit.html starts the core and the components, not the shell', async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 12000 });
      await page.settle();
      // The kit page has an element with the id "stage" (the scope that the css of the areas is keyed to, js/kit/kit-app.js) but it is not the demo
      // stage: no .stage box of 1920 x 3414 and AION.stage.el stays null, so the shell, the windows and the toasts keep out.
      const info = await page.eval(() => ({
        page: window.AION.page,
        stage: !!document.querySelector('.stage') || !!(window.AION.stage && window.AION.stage.el),
        shell: !!document.querySelector('.sh-header, .sh-tabbar, .sh-rail'),
        presenter: !!document.getElementById('presenter'),
        root: !!document.querySelector('[data-qa="kit.root"]'),
        names: window.AION.ui.list().map((c) => c.name),
        errors: window.__AION.errors,
        missing: window.__AION.missingKeys,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }));
      t.expectEqual([info.page, info.stage, info.shell, info.presenter, info.root], ['kit', false, false, false, true], 'page kit, no demo stage, no shell, no presenter, kit root present');
      for (const name of ['ui.glass', 'ui.chip', 'ui.pill', 'ui.badge', 'ui.railButton', 'ui.tabButton', 'ui.weatherIcon']) {
        t.expect(info.names.includes(name), `${name} is registered (${info.names.join(', ')})`);
      }
      t.expectEqual(info.errors, [], 'no errors');
      t.expectEqual(info.missing, [], 'no missing i18n keys');
    });

    await t.step('every registered component builds every example and state of its kit metadata', async () => {
      const built = await page.eval(() => {
        // a host of its own (the kit page renders into kit.root itself and may do it again): inert, because these are samples and not live controls
        const root = document.createElement('div');
        root.id = 'e2e-shell-kit-host';
        root.setAttribute('inert', '');
        root.style.cssText = 'position:absolute;left:0;top:0;z-index:99999;width:1400px;background:#27508a';
        document.body.appendChild(root);
        const out = [];
        for (const c of window.AION.ui.list()) {
          const meta = c.kit;
          if (!meta) { out.push({ name: c.name, label: '(no kit metadata)', missing: true }); continue; }
          const items = [].concat(
            (meta.examples || []).map((e) => ({ label: e.label, props: e.props })),
            (meta.states || []).map((s) => ({ label: 'state ' + s.name, props: s.props })));
          if (!items.length) out.push({ name: c.name, label: '(no examples)', missing: true });
          for (const it of items) {
            const wrap = document.createElement('div');
            wrap.style.cssText = 'display:inline-block;margin:12px;padding:12px;background:#27508a;position:relative';
            wrap.setAttribute('inert', ''); // samples, not live controls: the runner does not count inert elements
            const el = window.AION.ui.build(c.name, it.props);
            wrap.appendChild(el);
            root.appendChild(wrap);
            const r = el.getBoundingClientRect();
            out.push({ name: c.name, label: it.label, error: el.classList.contains('ui-error'), w: Math.round(r.width), h: Math.round(r.height) });
          }
        }
        return out;
      });
      t.expect(built.length >= 8, `${built.length} component variants were built`);
      t.expectEqual(built.filter((b) => b.missing).map((b) => `${b.name} ${b.label}`), [], 'every component has kit metadata with examples');
      t.expectEqual(built.filter((b) => b.error).map((b) => `${b.name} ${b.label}`), [], 'no example turned into an error panel');
      t.expectEqual(built.filter((b) => !b.missing && !(b.w > 0 && b.h > 0)).map((b) => `${b.name} ${b.label}`), [], 'every built example has a size');
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors while building');
      t.note(`${built.length} variants: ${built.map((b) => `${b.name} ${b.label}`).join('; ')}`);
      await t.shot('components');
    });

    await t.step('ui.chip: a chip built as before looks as before; exact and the arrival variant give the Figma box (SV-12)', async () => {
      const m = await page.eval(() => {
        const A = window.AION;
        const old = document.getElementById('e2e-shell-kit-host');
        if (old) old.remove();
        const wrap = document.createElement('div');
        wrap.id = 'e2e-shell-kit-host';
        wrap.style.cssText = 'position:absolute;left:0;top:0;z-index:99999;width:1400px;padding:20px;background:#27508a;display:flex;flex-direction:column;gap:14px;align-items:flex-start';
        wrap.setAttribute('inert', '');
        document.body.appendChild(wrap);
        const n = (v) => Math.round(v * 100) / 100;
        const measure = (props) => {
          const el = A.ui.build('ui.chip', props);
          wrap.appendChild(el);
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          const kid = (sel) => {
            const k = el.querySelector(sel);
            if (!k) return null;
            const q = k.getBoundingClientRect();
            return { x: n(q.left - r.left), w: n(q.width) };
          };
          return { w: n(r.width), h: n(r.height), padding: cs.padding, gap: cs.columnGap, icon: kid('.ui-chip__icon'), text: kid('.ui-chip__text'), exact: el.classList.contains('ui-chip--exact') };
        };
        return {
          defTemp: measure({ variant: 'temp', icon: '☀️', text: '22°C', width: 175 }),
          defLabel: measure({ variant: 'label', icon: '🚦', text: 'Smooth', width: 166 }),
          defArrival: measure({ variant: 'label', text: '⏱️ ETA: 2:30' }),
          defMetro: measure({ variant: 'metro', text: '5 min' }),
          exTemp: measure({ variant: 'temp', icon: '☀️', text: '22°C', width: 175, exact: true }),
          exEn: measure({ variant: 'label', icon: '🚦', text: 'Smooth', width: 175, exact: true }),
          exKo: measure({ variant: 'label', icon: '🚦', text: '원활', width: 166, exact: true }),
          arrival: measure({ variant: 'arrival', text: '⏱️ ETA: 2:30', width: 175 }),
          metroExact: measure({ variant: 'metro', text: '5 min', exact: true }),
          looseExact: measure({ variant: 'label', icon: '🚦', text: 'Smooth', width: 166, exact: 'yes' }),
        };
      });
      t.note(JSON.stringify(m));
      // 1) the call sites that exist (the transit cards) pass no `exact`: their chips are what they were
      t.expectEqual([m.defTemp.padding, m.defTemp.gap, m.defTemp.h, m.defTemp.exact], ['9px 25px', '12px', 80, false], 'default temp chip: padding 9px 25px, gap 12px, 80 px high');
      t.expectEqual([m.defLabel.padding, m.defLabel.gap, m.defLabel.h, m.defLabel.exact], ['9px 20px', '12px', 80, false], 'default label chip: padding 9px 20px, gap 12px, 80 px high');
      t.expectEqual([m.defArrival.padding, m.defArrival.h], ['9px 20px', 80], 'a label chip without an icon keeps the 20 px padding');
      t.expectEqual([m.defMetro.padding, m.defMetro.h], ['3px 11px', 54], 'default metro chip: padding 3px 11px, 54 px high');
      t.expectEqual([m.looseExact.padding, m.looseExact.w, m.looseExact.exact], [m.defLabel.padding, m.defLabel.w, false], 'only exact: true switches the Figma box on (the string "yes" does not)');
      t.expectEqual([m.metroExact.padding, m.metroExact.w, m.metroExact.h], [m.defMetro.padding, m.defMetro.w, m.defMetro.h], 'exact has no effect on a metro chip');
      // 2) the Figma box: offsets are measured from the OUTER edge of the chip (the 1 px border is part of the padding)
      t.expectEqual([m.exEn.h, m.exEn.icon.x, m.exEn.icon.w, m.exEn.text.x], [80, 20, 40, 59], 'exact traffic chip (EN): 80 px high, emoji box at x 20 (40 px wide), text box at x 59');
      t.expectEqual([m.exKo.h, m.exKo.icon.x, m.exKo.icon.w, m.exKo.text.x], [80, 20, 40, 59], 'exact traffic chip (KO): the same offsets');
      t.expect(near(m.exEn.w, Math.max(175, 59 + m.exEn.text.w + 20), 0.6), `exact traffic chip (EN): 175 px wide, or as wide as the text needs (${m.exEn.w}, text ${m.exEn.text.w})`);
      t.expect(near(m.exKo.w, Math.max(166, 59 + m.exKo.text.w + 20), 0.6), `exact traffic chip (KO): 166 px wide, or as wide as the text needs (${m.exKo.w}, text ${m.exKo.text.w})`);
      t.expectEqual([m.exTemp.h, m.exTemp.icon.x, m.exTemp.icon.w, m.exTemp.text.x], [80, 25, 39, 83], 'exact temp chip: 80 px high, icon box at x 25 (39 px wide), text box at x 83');
      t.expect(near(m.exTemp.w, Math.max(175, m.exTemp.text.w + 83 + 25), 0.6), `exact temp chip: 175 px wide, or icon + text + 25 px on the right (${m.exTemp.w}, text ${m.exTemp.text.w})`);
      t.expect(m.exTemp.w >= 175 && m.exTemp.w <= 175 + Math.max(0, m.exTemp.text.w - 67) + 0.6, `exact temp chip: wider than 175 only by what the stand-in font adds to the 67 px text (${m.exTemp.w})`);
      t.expectEqual([m.arrival.padding, m.arrival.h, m.arrival.icon], ['9px 6px', 80, null], 'arrival chip: 6 px padding + 1 px border = 7 px, 80 px high, no icon');
      t.expect(near(m.arrival.w, Math.max(175, m.arrival.text.w + 14), 0.6), `arrival chip: 175 px wide, or text + 2 x 7 px (${m.arrival.w}, text ${m.arrival.text.w})`);
      t.expect(near(m.arrival.text.x, (m.arrival.w - m.arrival.text.w) / 2, 0.6) && m.arrival.text.x >= 7 - 0.6, `arrival chip: the text box is centred and starts at x 7 or later (${m.arrival.text.x})`);
    });
  },
};

export default [shell, fit, states, errors, kit];
