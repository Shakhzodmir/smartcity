/**
 * Browser tests of the TRANSIT tab (js/tabs/transit.js, js/ui/tr-*.js, js/data/transit*.js), for tools/qa/run.mjs. Four scenarios:
 *
 *   transit         the tab as a visitor uses it (QA mode: frozen clock, __AION.tick(ms) moves it): layout against the Figma frame, texts in both
 *                   languages, every toggle (3 "More" pills + their open blocks, the notice bar, 3 metro cards) by click or tap, Enter and Space,
 *                   the loop of the strips and timelines step by step, the ETA countdown, day and night, the sky, hidden tab = paused loop,
 *                   the refresh button of the rail, the session reset
 *   transit-live    no ?qa=1 (the real clock, the Open-Meteo hosts blocked): the loop runs by itself - the marker glides over the strip (continuous
 *                   positions, not a jump), all five stops and the way back, the timelines follow, the ETA counts down, the height of a block changes
 *                   over about 0.3 s, a hidden tab does not advance the loop, reduced motion makes the moves instant
 *   transit-visual  kiosk size, compared with the Figma export (.work/refs/native/clear-transit-ko.png, when it is there) with tools/qa/diff.py
 *   transit-kit     ui-kit.html: every example and state of the kit metadata of the tr.* components builds without an error panel
 *
 * Run them in both browsers on the three screens and fail on controls nobody touched:
 *   node tools/qa/run.mjs tests/e2e/transit.mjs --viewport kiosk,laptop,phone --browser both --strict-controls
 * The shell and the presenter panel are tested by tests/e2e/shell.mjs (declareShellCovered). Only the controls of THIS tab matter here: `transit` uses
 * every one of them, the other scenarios declare them covered (t.exercise).
 *
 * Sizes are checked in design pixels (the 1920 x 3414 stage), so the same numbers hold on every screen: measured from getBoundingClientRect() and divided
 * by AION.stage.scale. The numbers come from the Figma frame "transport KOR" (.work/figma/ctx-transit-clear.txt, the toggle / notice / metro sets):
 * the first card at x 243, the others at x 239 (the content region starts at x 239, y 518).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { declareShellCovered } from '../helpers/shell-controls.mjs';
import { declareKitCovered } from './kit.mjs'; // the kit page's own controls belong to the kit scenarios (this one wipes the root and builds its own samples)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAIN_URL = 'index.html?qa=1&kiosk=1&lang=ko&day=day&wx=clear';
/** The time of the Figma comps (the QA clock): 22 C, ETA 2:30 and 0:56. */
const ANCHOR = '2025-12-12T14:30:00+09:00';
const BUS = ['42', '85', '101'];
const LINES = ['1', '2', '3'];
const KO_STOPS = {
  42: ['다운타운', '센트럴', '마켓 거리', '대학교', '공항 터미널 1'],
  85: ['대학교', '도서관', '시티센터', '경찰서', '센트럴파크'],
  101: ['스테이션', '파크애비뉴', '메인 거리', '웨스트엔드', '리버사이드몰'],
};
const EN_STOPS = {
  42: ['DOWNTOWN', 'CENTRAL', 'MARKET ST', 'UNIVERSITY', 'TERMINAL 1'],
  85: ['UNIVERSITY', 'LIBRARY', 'CITY CENTER', 'POLICE STATION', 'CENTRAL PARK'],
  101: ['STATION', 'PARK AVE', 'MAIN ST', 'WEST END', 'RIVERSIDE MALL'],
};
/** Marker plate of the strip (left, design px inside the strip box): the five steps of the Figma component. */
const MARKER_LEFT = [103, 344, 585, 826, 1067];
/** Station chip (left of the train plate, px inside the timeline box) of line 1 per step, read from the Figma component. */
const TRAIN_LEFT_1 = [36, 340, 659.1, 984, 1304];
/** Every control of this tab (data-qa). */
const OWN_IDS = [
  ...BUS.flatMap((b) => [`transit.more.${b}`, `transit.less.${b}`]),
  'transit.notice',
  ...LINES.map((n) => `metro.line.${n}`),
];
/** Every toggle: the control that opens, the control that closes, the box whose height changes, and the heights (design px). */
const TOGGLES = [
  ...BUS.map((id) => ({ name: `bus ${id}`, open: `transit.more.${id}`, close: `transit.less.${id}`, box: `transit.row.${id}`, h0: 46, h1: 216 })),
  { name: 'notice', open: 'transit.notice', close: 'transit.notice', box: 'transit.notice.root', h0: 175, h1: 429 },
  ...LINES.map((n) => ({ name: `metro ${n}`, open: `metro.line.${n}`, close: `metro.line.${n}`, box: `metro.card.${n}`, h0: 265, h1: 414 })),
];

/** Figma sizes (design px): [data-qa, x, y, width, height]; tolerance 1 px. y counts from the top of the stage with the tab scrolled to the top. */
const GEOMETRY = [
  ['transit.card.42', 243, 518, 1435, 304],
  ['transit.card.85', 239, 888, 1435, 303],
  ['transit.card.101', 239, 1257, 1435, 305],
  ['transit.row.42', 239, 832, 1443, 46],
  ['transit.row.85', 239, 1201, 1435, 46],
  ['transit.row.101', 239, 1572, 1438, 46],
  ['transit.more.42', 1490, 832, 159, 46],
  ['transit.more.85', 1482, 1201, 159, 46],
  ['transit.more.101', 1485, 1572, 159, 46],
  ['transit.strip.42', 282, 614, 1399, 187],
  ['transit.strip.85', 279, 984, 1399, 186], // Figma "Component 11" is 186 high, the other two strips 187
  ['transit.strip.101', 278, 1353, 1399, 187],
  ['transit.notice', 239, 1628, 1438, 175],
  ['metro.card.1', 239, 1813, 1438, 265],
  ['metro.card.2', 239, 2088, 1438, 265],
  ['metro.card.3', 239, 2363, 1438, 265],
  ['metro.timeline.1', 252.94, 1925, 1410.35, 133.14],
  ['metro.timeline.2', 250.9, 2199, 1410.35, 133.14],
  ['metro.timeline.3', 250.9, 2475, 1410.35, 133.14],
];

const range = (n) => Array.from({ length: n }, (_, i) => i);

// ---------------------------------------------------------------------------------------------------------------------------
// in-page helpers

/** Runs IN THE PAGE (installed as window.__tr once per page load; must not use anything from this file). */
function installProbe() {
  const A = window.AION;
  const qa = (id) => document.querySelector('[data-qa="' + id + '"]');
  const tab = () => document.getElementById('panel-transit');
  const design = (el) => {
    const s = document.getElementById('stage').getBoundingClientRect();
    const sc = A.stage.scale;
    const r = el.getBoundingClientRect();
    return { x: (r.left - s.left) / sc, y: (r.top - s.top) / sc, w: r.width / sc, h: r.height / sc };
  };
  const rendered = (el) => (el ? el.innerText.replace(/\s+/g, ' ').trim() : null); // what is seen: text-transform included, hidden text left out
  const raw = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : null);
  const tt = (k, v) => A.i18n.t(k, v);
  const visible = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.99 && el.getBoundingClientRect().width > 0;
  };
  const busSnap = (id) => A.data.transit.get().buses.find((b) => b.id === id);
  const lineSnap = (id) => A.data.metro.get().lines.find((l) => l.id === id);

  window.__tr = {
    box(id) { const el = qa(id); return el ? design(el) : null; },
    boxIn(id, sel) { const el = qa(id); const x = el && el.querySelector(sel); return x ? design(x) : null; },
    count(sel) { return tab().querySelectorAll(sel).length; },
    attr(id, name) { const el = qa(id); return el ? el.getAttribute(name) : null; },
    text(id) { return rendered(qa(id)); },
    t(key, vars) { return tt(key, vars); },
    panelShown() {
      const p = tab();
      const cs = getComputedStyle(p);
      return !p.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.99 && p.getBoundingClientRect().width > 0;
    },
    debug() { return JSON.parse(JSON.stringify(A.data.transit.raw.debug())); },
    snapBus() { return JSON.parse(JSON.stringify(A.data.transit.get())); },
    snapMetro() { return JSON.parse(JSON.stringify(A.data.metro.get())); },
    skyWant(id, wx) {
      const has = (k) => Object.prototype.hasOwnProperty.call(A.ui.weatherKinds, k);
      return A.transitModel.chipKind(busSnap(id).kind, wx, has);
    },
    phase(kind, id, loopMs) { return A.transitModel.phase((kind === 'bus' ? A.transitModel.bus(id) : A.transitModel.line(id)).move, loopMs); },

    // ---- what a bus card shows, and what it has to show ----
    bus(id) {
      const card = qa('transit.card.' + id);
      const strip = qa('transit.strip.' + id);
      const labels = [...strip.querySelectorAll('.tr-strip__label')];
      const wx = card.querySelector('.tr-chip__wx');
      return {
        title: raw(card.querySelector('.tr-card__title')),
        sub: raw(card.querySelector('.tr-card__sub')),
        badge: raw(card.querySelector('.ui-badge__text')),
        label: card.getAttribute('aria-label'),
        temp: raw(qa('transit.chip.temp.' + id).querySelector('.ui-chip__text')),
        traffic: raw(qa('transit.chip.traffic.' + id).querySelector('.ui-chip__text')),
        eta: raw(qa('transit.chip.eta.' + id).querySelector('.ui-chip__text')),
        step: strip.getAttribute('data-step'),
        cardStop: card.getAttribute('data-stop'),
        seat: strip.getAttribute('data-seat'),
        seatText: raw(strip.querySelector('.tr-strip__seatText')),
        labels: labels.map((e) => raw(e)),
        shownLabels: labels.map((e) => rendered(e)),
        labelOn: labels.findIndex((e) => e.classList.contains('is-on')),
        labelCurrent: labels.findIndex((e) => e.getAttribute('aria-current') === 'step'),
        dotOn: [...strip.querySelectorAll('.tr-strip__dot')].findIndex((e) => e.classList.contains('is-on')),
        dots: strip.querySelectorAll('.tr-strip__dot').length,
        wxKind: wx.getAttribute('data-kind'),
        wxDay: wx.getAttribute('data-day'),
        wxImages: wx.querySelectorAll('img').length,
        pill: raw(qa('transit.more.' + id)),
      };
    },
    busWant(id) {
      const s = busSnap(id);
      return {
        step: String(s.variant),
        temp: s.tempC + '°C',
        traffic: tt('transit.traffic.' + s.traffic),
        eta: tt('transit.eta', { time: s.eta }),
        seatText: s.seats + '/45',
        seat: s.seatTone,
        labels: range5().map((k) => tt('transit.stop.' + id + '.' + k)),
        stats: {
          current: tt('transit.stop.' + id + '.' + s.stop),
          next: tt('transit.stop.' + id + '.' + s.nextStop),
          pax: String(s.seats),
          speed: tt('transit.speed', { n: s.speedKmh }),
          stops: s.stopNo + '/5',
          trip: s.trip,
          carried: String(s.carried),
          avg: tt('transit.speed', { n: s.avgKmh }),
          delay: s.delayMin > 0 ? tt('transit.stats.delay.value', { n: s.delayMin }) : tt('transit.stats.delay.none'),
          load: s.loadPct + '%',
        },
      };
    },
    /** The values of the statistics block of a bus: raw (always in the DOM) or rendered (only what is visible, capitals included). */
    stats(id, mode) {
      const names = ['current', 'next', 'pax', 'speed', 'stops', 'trip', 'carried', 'avg', 'delay', 'load'];
      const out = {};
      names.forEach((n) => { const el = qa('transit.stat.' + id + '.' + n); out[n] = mode === 'rendered' ? rendered(el) : raw(el); });
      out.delayTone = qa('transit.stat.' + id + '.delay').getAttribute('data-tone');
      const root = qa('transit.stats.' + id);
      out.labels = [...root.querySelectorAll('[data-i18n]')].map((e) => (mode === 'rendered' ? rendered(e) : raw(e)));
      return out;
    },

    // ---- metro ----
    line(n) {
      const card = qa('metro.card.' + n);
      const tl = qa('metro.timeline.' + n);
      const names = [...tl.querySelectorAll('.tr-tl__name')];
      const times = [...tl.querySelectorAll('.tr-tl__time')];
      const val = (x) => raw(qa('metro.stat.' + n + '.' + x));
      return {
        chip: raw(card.querySelector('.tr-metro__linetext')),
        route: raw(card.querySelector('.tr-metro__route')),
        interval: raw(qa('metro.chip.interval.' + n)),
        temp: raw(qa('metro.chip.temp.' + n)),
        eta: raw(qa('metro.chip.eta.' + n)),
        step: tl.getAttribute('data-step'),
        cardStop: card.getAttribute('data-stop'),
        names: names.map((e) => raw(e)),
        times: times.map((e) => raw(e)),
        nameOn: names.findIndex((e) => e.classList.contains('is-on')),
        nameCurrent: names.findIndex((e) => e.getAttribute('aria-current') === 'step'),
        timeOn: times.findIndex((e) => e.classList.contains('is-on')),
        seen: [...tl.querySelectorAll('.tr-tl__disc')].filter((e) => e.classList.contains('is-seen')).length,
        discs: tl.querySelectorAll('.tr-tl__disc').length,
        stat: { current: val('current'), next: val('next'), pax: val('pax'), load: val('load') },
        aria: qa('metro.line.' + n).getAttribute('aria-label'),
      };
    },
    lineWant(n) {
      const s = lineSnap(n);
      return {
        step: String(s.variant),
        interval: tt('metro.interval', { n: s.intervalMin }),
        temp: s.tempC + '°C',
        eta: tt('metro.eta') + ' ' + s.eta,
        names: range5().map((k) => tt('metro.stop.' + n + '.' + k)),
        times: s.times,
        stat: { current: tt('metro.stop.' + n + '.' + s.stop), next: tt('metro.stop.' + n + '.' + s.nextStop), pax: String(s.pax), load: tt('metro.load.' + s.load) },
      };
    },
    notice() {
      const bullets = [...qa('transit.notice.root').querySelectorAll('.tr-notice__item')].map((e) => rendered(e));
      return {
        title: raw(qa('transit.notice.root').querySelector('.tr-notice__title')),
        bullets,
        fleetTitle: raw(qa('transit.fleet').querySelector('.tr-fleet__title')),
        active: raw(qa('transit.fleet.active')),
        distance: raw(qa('transit.fleet.distance')),
        fuel: raw(qa('transit.fleet.fuel')),
        engine: raw(qa('transit.fleet.engine')),
        tiles: [...qa('transit.fleet').querySelectorAll('.tr-fleet__label')].map((e) => raw(e)),
        aria: qa('transit.notice').getAttribute('aria-label'),
      };
    },
    fleetWant() {
      const f = A.data.transit.get().fleet;
      return { active: tt('transit.fleet.active.value', { n: f.active }), distance: tt('transit.fleet.distance.value', { n: f.km }), fuel: tt('transit.fleet.fuel.value', { n: f.fuelPct }), engine: tt('transit.fleet.engine.value', { n: f.engineC }) };
    },

    // ---- toggles ----
    toggle(openId, closeId, boxId) {
      const o = qa(openId);
      const c = qa(closeId);
      const controls = o.getAttribute('aria-controls');
      const panel = document.getElementById(controls);
      return {
        openExpanded: o.getAttribute('aria-expanded'),
        closeExpanded: c.getAttribute('aria-expanded'),
        controls,
        panelFound: !!panel,
        panelInert: panel ? panel.hasAttribute('inert') : null,
        panelVisible: panel ? visible(panel) : null,
        panelText: panel ? rendered(panel) : null,
        openVisible: visible(o),
        closeVisible: visible(c),
        h: Math.round(design(qa(boxId)).h * 10) / 10,
        focus: document.activeElement && document.activeElement.getAttribute ? document.activeElement.getAttribute('data-qa') : null,
      };
    },
    /** Boxes of the items of the tab in their order: each one starts 10 px under the end of the one before it (the demo tag 12). */
    chain() {
      const ids = ['transit.card.42', 'transit.row.42', 'transit.card.85', 'transit.row.85', 'transit.card.101', 'transit.row.101', 'transit.notice.root', 'metro.card.1', 'metro.card.2', 'metro.card.3', 'transit.demo'];
      return ids.map((id) => Object.assign({ id }, design(qa(id))));
    },
    /** Heights of an element on every animation frame for `ms` (the first sample is taken at once). */
    sample(id, ms) {
      return new Promise((resolve) => {
        const el = qa(id);
        const t0 = performance.now();
        const out = [];
        const step = () => {
          const t = performance.now() - t0;
          out.push({ t: Math.round(t), h: Math.round(design(el).h * 10) / 10 });
          if (t < ms) requestAnimationFrame(step);
          else resolve(out);
        };
        step();
      });
    },
    open() { return [...tab().querySelectorAll('[aria-expanded="true"]')].map((e) => e.getAttribute('data-qa')).sort(); },
    /** Close every open block through its closing control (the pill of a bus only opens). */
    closeAll() { [...tab().querySelectorAll('[aria-expanded="true"]')].forEach((e) => { if (e.getAttribute('data-qa').indexOf('transit.more.') !== 0) e.click(); }); return true; },

    // ---- strips and timelines: positions in design px inside their own box ----
    marker(id) {
      const strip = qa('transit.strip.' + id);
      const m = design(strip.querySelector('.tr-strip__bus'));
      const s = design(strip);
      return { left: m.x - s.x, top: m.y - s.y, w: m.w, h: m.h, x: m.x };
    },
    elapsed(id) {
      const strip = qa('transit.strip.' + id);
      return design(strip.querySelector('.tr-strip__elapsed')).w;
    },
    dotLeft(id, i) {
      const strip = qa('transit.strip.' + id);
      const d = design(strip.querySelectorAll('.tr-strip__dot')[i]);
      return d.x - design(strip).x;
    },
    train(n) {
      const tl = qa('metro.timeline.' + n);
      const m = design(tl.querySelector('.tr-tl__train'));
      return { left: m.x - design(tl).x, w: m.w, x: m.x };
    },
    done(n) {
      const tl = qa('metro.timeline.' + n);
      return design(tl.querySelector('.tr-tl__done')).w;
    },
    /** The strip and the timeline of every vehicle with its step, the loop time of the provider, in one call (no frame between). */
    steps() {
      const d = A.data.transit.raw.debug();
      return {
        loopMs: d.loopMs,
        shown: d.shown,
        epoch: d.epoch,
        bus: ['42', '85', '101'].map((id) => Number(qa('transit.strip.' + id).getAttribute('data-step'))),
        line: ['1', '2', '3'].map((n) => Number(qa('metro.timeline.' + n).getAttribute('data-step'))),
        eta: Number(qa('transit.card.42').getAttribute('data-eta')),
        lineEta: Number(qa('metro.card.1').getAttribute('data-eta')),
      };
    },

    /** Move the QA clock in steps of `stepMs` up to `total` and compare the strips and timelines with the model at every step (one call: no frame is needed in QA mode). */
    walk(total, stepMs) {
      const M = A.transitModel;
      const seen = { 42: [0], 85: [0], 101: [0] };
      const bad = [];
      const start = window.__tr.steps().loopMs;
      let n = 0;
      for (let at = stepMs; at <= total; at += stepMs) {
        window.__AION.tick(stepMs);
        n += 1;
        const st = window.__tr.steps();
        if (Math.round(st.loopMs) !== Math.round(start + at)) bad.push(['loop', at, st.loopMs]);
        ['42', '85', '101'].forEach((id, i) => {
          const want = M.phase(M.bus(id).move, start + at).variant;
          if (st.bus[i] !== want) bad.push(['bus', id, at, st.bus[i], want]);
          if (seen[id][seen[id].length - 1] !== st.bus[i]) seen[id].push(st.bus[i]);
        });
        ['1', '2', '3'].forEach((l, i) => {
          const want = M.phase(M.line(l).move, start + at).variant;
          if (st.line[i] !== want) bad.push(['line', l, at, st.line[i], want]);
        });
      }
      return { n, seen, bad: bad.slice(0, 8), badCount: bad.length };
    },
    /** `n` ticks of `ms` each; returns the ETAs after every one (seconds) and the smallest and largest seen. */
    etaWalk(n, ms) {
      const out = [];
      for (let i = 0; i < n; i++) { window.__AION.tick(ms); const st = window.__tr.steps(); out.push([st.eta, st.lineEta]); }
      return out;
    },

    // ---- general checks ----
    textMismatches() {
      const bad = [];
      tab().querySelectorAll('[data-i18n]').forEach((el) => { const want = A.i18n.t(el.getAttribute('data-i18n')); if (el.textContent !== want) bad.push({ key: el.getAttribute('data-i18n'), got: el.textContent, want }); });
      tab().querySelectorAll('[data-i18n-attr]').forEach((el) => {
        el.getAttribute('data-i18n-attr').split(';').forEach((pair) => {
          const i = pair.indexOf(':');
          const want = A.i18n.t(pair.slice(i + 1));
          if (el.getAttribute(pair.slice(0, i)) !== want) bad.push({ key: pair.slice(i + 1), attr: pair.slice(0, i), got: el.getAttribute(pair.slice(0, i)), want });
        });
      });
      return bad;
    },
    names() { // accessible name of every control of the tab
      return [...tab().querySelectorAll('button, [role="button"], a[href], [tabindex]')].map((e) => ({ qa: e.getAttribute('data-qa'), name: (e.getAttribute('aria-label') || e.textContent || '').trim() }));
    },
    links() { return tab().querySelectorAll('a, [href], form, iframe').length; },
    images() { return [...tab().querySelectorAll('img')].map((i) => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, alt: i.getAttribute('alt') })); },
    duplicateIds() { const seen = {}; const dup = []; document.querySelectorAll('[id]').forEach((el) => { if (seen[el.id]) dup.push(el.id); seen[el.id] = 1; }); return dup; },
    duplicateQa() { const seen = {}; const dup = []; tab().querySelectorAll('[data-qa]').forEach((el) => { const q = el.getAttribute('data-qa'); if (seen[q]) dup.push(q); seen[q] = 1; }); return dup; },
    pointers() { // no cursor:pointer on anything that is not a button
      return [...tab().querySelectorAll('*')].filter((e) => getComputedStyle(e).cursor === 'pointer' && !e.closest('button')).map((e) => e.className);
    },
    style(sel) {
      const el = tab().querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { transitionDuration: cs.transitionDuration, transitionProperty: cs.transitionProperty };
    },
  };
  function range5() { return [0, 1, 2, 3, 4]; }
  return true;
}

function helpers(t) {
  const { page } = t;
  const h = {
    /** Call a function of window.__tr (JSON arguments). */
    tr: (call, ...args) => page.eval(`window.__tr.${call}(${args.map((a) => JSON.stringify(a)).join(',')})`),
    state: () => page.eval(() => window.__AION.state()),
    /** Click on a desktop screen, tap on a touch screen. */
    press: (id, opts) => t.activate(`qa=${id}`, opts),
    tick: (ms) => page.eval((m) => window.__AION.tick(m), { args: [ms] }),
    until: async (what, fn, args = [], timeout = 6000) => {
      const deadline = Date.now() + timeout;
      for (;;) {
        const value = await page.eval(fn, { args });
        if (value) return value;
        if (Date.now() > deadline) throw new Error(`timed out after ${timeout} ms waiting for: ${what}`);
        await t.sleep(40);
      }
    },
    ready: async (opts = {}) => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 12000 });
      if (opts.settle !== false) await page.settle(); // the loop of the live scenario never rests: it must not wait for that
      await page.eval(installProbe);
    },
    /** A new session at the time of the Figma comps: the clock back at the anchor, everything reset (closed, loop at 0), the transit tab shown. */
    fresh: async () => {
      await page.eval((iso) => { window.__AION.setTime(iso); window.AION.reset(); return true; }, { args: [ANCHOR] });
      await page.settle();
      await h.openTab();
    },
    /** A moment for the transitions of the live scenario (the longest takes 0.4 s, hiding adds 0.3 s of delay). */
    calm: () => t.sleep(750),
    /** Open the transit tab with a click or tap on the tab bar. */
    openTab: async (opts = {}) => {
      await t.activate('qa=tab.transit');
      await h.until('the transit panel is shown', () => window.AION.store.get('tab') === 'transit' && window.__tr.panelShown());
      if (opts.settle !== false) await page.settle();
    },
  };
  return h;
}

/** Controls that belong to another area (the shell, other tabs) are tested there: mark them as covered. */
async function coverForeign(t) {
  for (const c of await t.controls()) if (c.qa && !c.qa.startsWith('transit.') && !c.qa.startsWith('metro.')) t.exercise(c.qa);
}

const bootChecks = async (t) => {
  const info = await t.page.eval(() => ({ errors: window.__AION.errors, missing: window.__AION.missingKeys }));
  t.expectEqual(info.errors, [], '__AION.errors is empty');
  t.expectEqual(info.missing, [], 'no i18n key is missing (QA mode lists them)');
};

/** Every box of the Figma frame has its size and place (tab scrolled to the top, everything closed). */
async function checkGeometry(t, h, label) {
  await t.page.eval(() => { document.querySelector('[data-qa="shell.content"]').scrollTop = 0; return true; });
  await t.page.settle();
  for (const [id, x, y, w, hh] of GEOMETRY) {
    const b = await h.tr('box', id);
    t.expect(b !== null, `${label}: ${id} exists`);
    const d = [b.x - x, b.y - y, b.w - w, b.h - hh].map((v) => Math.abs(v));
    t.expect(d.every((v) => v <= 1), `${label}: ${id} is ${w} x ${hh} at ${x},${y} (found ${b.w.toFixed(1)} x ${b.h.toFixed(1)} at ${b.x.toFixed(1)},${b.y.toFixed(1)})`);
  }
}

/** The items of the tab follow each other with a gap of 10 px, whatever is open. */
async function checkChain(t, h, label) {
  const chain = await h.tr('chain');
  for (let i = 1; i < chain.length; i++) {
    const a = chain[i - 1];
    const b = chain[i];
    const gap = b.y - (a.y + a.h);
    const want = b.id === 'transit.demo' ? 12 : 10;
    t.expect(Math.abs(gap - want) <= 1, `${label}: ${b.id} starts ${want} px under ${a.id} (gap ${gap.toFixed(1)})`);
  }
}

const mm = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 1: the tab in QA mode

const transit = {
  name: 'transit',
  url: MAIN_URL,
  viewports: ['kiosk', 'laptop', 'phone'],

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);

    await t.step('boot: the transit tab is the first tab; nothing is reported; the loop runs from 0', async () => {
      await h.ready();
      await bootChecks(t);
      await coverForeign(t);
      t.expectEqual((await h.state()).tab, 'transit', 'the app starts on the first tab');
      t.expectEqual(await page.eval(() => window.AION.store.get('lang')), 'ko', 'Korean');
      t.expect(await h.tr('panelShown'), 'the transit panel is shown');
      t.expectEqual(await h.tr('attr', 'transit.root', 'data-source'), 'simulation', 'the tab says its data is simulated');
      const d = await h.tr('debug');
      t.expectEqual([d.shown, d.loopMs, d.epoch], [true, 0, { transit: 0, metro: 0 }], 'the loop is shown and starts at 0');
      const s = await h.tr('steps');
      t.expectEqual([s.bus, s.line], [[0, 0, 0], [0, 0, 0]], 'every strip and timeline stands on its first stop');
    });

    await t.step('structure: 3 bus cards, 3 "More" rows, notice bar, 3 metro cards, Demo label; every toggle is closed; no links', async () => {
      t.expectEqual(await h.tr('count', 'article.tr-card'), 3, 'three bus cards');
      t.expectEqual(await h.tr('count', '.tr-strip'), 3, 'three progress strips');
      t.expectEqual(await h.tr('count', '.tr-strip__dot'), 15, 'five dots on each strip');
      t.expectEqual(await h.tr('count', '.tr-strip__label'), 15, 'five stop labels on each strip');
      t.expectEqual(await h.tr('count', '.tr-more'), 3, 'three "More" rows');
      t.expectEqual(await h.tr('count', '.tr-notice'), 1, 'one notice bar');
      t.expectEqual(await h.tr('count', 'article.tr-metro'), 3, 'three metro cards');
      t.expectEqual(await h.tr('count', '.tr-tl'), 3, 'three timelines');
      t.expectEqual(await h.tr('count', '.tr-tl__disc'), 15, 'five discs on each timeline');
      t.expectEqual(await h.tr('count', '.tr-tl__name'), 15, 'five station chips on each timeline');
      t.expect(await page.isVisible('qa=transit.demo'), 'the Demo label is visible (the data is simulated)');
      t.expectEqual((await h.tr('text', 'transit.demo')), '데모', 'Korean Demo label');
      t.expectEqual(await h.tr('attr', 'transit.demo', 'title'), await h.tr('t', 'transit.demo.hint'), 'the Demo label explains itself in a tooltip');
      t.expectEqual(await h.tr('links'), 0, 'no links, forms or frames: the demo never leaves the page');
      t.expectEqual(await h.tr('duplicateIds'), [], 'no duplicate ids on the page');
      t.expectEqual(await h.tr('duplicateQa'), [], 'no duplicate data-qa in the tab');
      t.expectEqual(await h.tr('textMismatches'), [], 'every data-i18n text and attribute shows its translation');
      t.expectEqual(await h.tr('pointers'), [], 'cursor:pointer only on buttons');
      const imgs = await h.tr('images');
      t.expect(imgs.length >= 3 * 2 + 3 * 3, `${imgs.length} images in the tab`);
      t.expectEqual(imgs.filter((i) => !i.ok).map((i) => i.src), [], 'every image loaded');
      t.expectEqual(imgs.filter((i) => i.alt !== '').length, 0, 'the images are decorative (empty alt): the texts carry the meaning');
      const names = await h.tr('names');
      t.expectEqual(names.filter((n) => !n.name).map((n) => n.qa), [], 'every control has an accessible name');
      for (const tg of TOGGLES) {
        const s = await h.tr('toggle', tg.open, tg.close, tg.box);
        t.expectEqual([s.openExpanded, s.closeExpanded], ['false', 'false'], `${tg.name}: closed (aria-expanded false)`);
        t.expect(s.controls && s.panelFound, `${tg.name}: aria-controls names an element that exists (${s.controls})`);
        t.expectEqual([s.panelInert, s.panelVisible, s.panelText], [true, false, ''], `${tg.name}: the closed content is inert and not visible, and stays in the DOM`);
        t.expectEqual(s.h, tg.h0, `${tg.name}: closed height ${tg.h0}`);
        t.expectEqual(s.openVisible, true, `${tg.name}: the opening control is shown`);
      }
      for (const b of BUS) {
        const s = await h.tr('toggle', `transit.more.${b}`, `transit.less.${b}`, `transit.row.${b}`);
        t.expectEqual(s.closeVisible, false, `bus ${b}: the closing control is hidden while closed`);
        t.expect(Math.abs((await h.tr('box', `transit.more.${b}`)).h - 46) <= 1, `bus ${b}: the pill is 46 px high`);
      }
      t.expectEqual(await h.tr('open'), [], 'nothing is open');
    });

    await t.step('layout: every card, row, pill, strip, notice bar and metro card has the size and place of the Figma frame', async () => {
      await checkGeometry(t, h, 'ko');
      await checkChain(t, h, 'ko');
      for (const b of BUS) {
        const temp = await h.tr('box', `transit.chip.temp.${b}`);
        const traffic = await h.tr('box', `transit.chip.traffic.${b}`);
        const eta = await h.tr('box', `transit.chip.eta.${b}`);
        t.expect([temp, traffic, eta].every((c) => Math.abs(c.h - 80) <= 1), `bus ${b}: the three chips are 80 px high`);
        t.expect(Math.abs(traffic.x - (temp.x + temp.w) - 5) <= 1 && Math.abs(eta.x - (traffic.x + traffic.w) - 5) <= 1, `bus ${b}: the chips are 5 px apart`);
        const card = await h.tr('box', `transit.card.${b}`);
        t.expect(Math.abs(card.x + card.w - 2 - (eta.x + eta.w) - 15) <= 2, `bus ${b}: the chip row ends 15 px inside the card (${(card.x + card.w - (eta.x + eta.w)).toFixed(1)})`);
      }
      for (const n of LINES) {
        const interval = await h.tr('box', `metro.chip.interval.${n}`);
        t.expect(Math.abs(interval.h - 54) <= 1, `metro ${n}: the chips are 54 px high`);
      }
      await t.shot('transit-ko', { fullPage: false });
    });

    await t.step('texts (Korean): the numbers of the Figma comps at the QA time (22 C, smooth, ETA 2:30, 15/45 ...) and what the providers say', async () => {
      const exp = { 42: ['22°C', '원활', '⏱️ 도착 예정: 2:30', '15/45'], 85: ['20°C', '보통', '⏱️ 도착 예정: 0:50', '15/45'], 101: ['22°C', '원활', '⏱️ 도착 예정: 2:30', '10/45'] };
      const titles = { 42: '고속버스 노선 42', 85: '마을버스 노선 85', 101: '일반버스 노선 101' };
      const subs = { 42: '다운타운 → 공항 터미널 1', 85: '대학교 → 센트럴파크', 101: '스테이션 → 리버사이드몰' };
      for (const b of BUS) {
        const v = await h.tr('bus', b);
        const w = await h.tr('busWant', b);
        t.expectEqual([v.temp, v.traffic, v.eta, v.seatText], exp[b], `bus ${b}: the chips and the seat badge of the Figma comp`);
        t.expectEqual([v.title, v.sub, v.badge], [titles[b], subs[b], b], `bus ${b}: title, subtitle and badge`);
        t.expectEqual(v.labels, KO_STOPS[b], `bus ${b}: the five stop names`);
        t.expectEqual([v.temp, v.traffic, v.eta, v.seatText, v.step, v.seat], [w.temp, w.traffic, w.eta, w.seatText, w.step, w.seat], `bus ${b}: the card shows the provider`);
        t.expectEqual([v.step, v.cardStop, v.labelOn, v.labelCurrent, v.dotOn], ['0', '0', 0, 0, 0], `bus ${b}: first stop (step, label, dot)`);
        t.expectEqual([v.seat, v.dots], ['green', 5], `bus ${b}: green seat badge (15 of 45)`);
        t.expect(v.label.includes(titles[b]) || v.label.includes(titles[b].replace(/ (\d+)$/, '  $1')), `bus ${b}: the card is named (${v.label})`);
        t.expect(v.wxImages >= 1 && v.wxKind === (b === '85' ? 'cloudy' : 'clear') && v.wxDay === '1', `bus ${b}: the chip shows the icon of the Figma comp, a cloud for 85 and the sun for the others (${v.wxKind}, ${v.wxDay})`);
        t.expectEqual(v.pill, '더 보기', `bus ${b}: every More pill has its label (the Figma one of the first card is blank: a slip)`);
      }
      const l = { 1: ['1 호선', '센트럴 - 이스트 루프', '5분 배차 간격', '15°C', '도착 예정 0:56'], 2: ['2 호선', '북부역 - 남부터미널', '6분 배차 간격', '16°C', '도착 예정 0:56'], 3: ['3 호선', '동쪽 종점 - 서쪽 터미널', '4분 배차 간격', '22°C', '도착 예정 0:56'] };
      for (const n of LINES) {
        const v = await h.tr('line', n);
        const w = await h.tr('lineWant', n);
        t.expectEqual([v.chip, v.route, v.interval, v.temp, v.eta], l[n], `metro ${n}: line chip, route, headway, temperature, ETA of the Figma comp`);
        t.expectEqual(v.names, w.names, `metro ${n}: the station names`);
        t.expectEqual(v.times, ['00:00', '01:05', '03:05', '04:56', '07:12'], `metro ${n}: the station times (the Figma slip 02:56 / 5:12 of line 2 is fixed)`);
        t.expectEqual([v.step, v.cardStop, v.nameOn, v.nameCurrent, v.timeOn, v.seen, v.discs], ['0', '0', 0, 0, 0, 1, 5], `metro ${n}: first station`);
        t.expectEqual([v.interval, v.temp, v.eta, v.step], [w.interval, w.temp, w.eta, w.step], `metro ${n}: the card shows the provider`);
      }
      const nt = await h.tr('notice');
      t.expectEqual(nt.title, '공지사항', 'notice title');
      t.expectEqual(nt.bullets, ['출퇴근 시간대 42번 고속버스 운행', '공사로 인해 파크애비뉴 구간 17번 노선 우회', '주말 85번 노선 연장 운행'], 'the three bullet lines');
      t.expectEqual([nt.fleetTitle, nt.active, nt.distance, nt.fuel, nt.engine], ['통합 버스 관리 시스템', '3 버스', '50 km', '72%', '92°C'], 'fleet panel: the Figma figures');
      t.expectEqual([nt.tiles], [['운행 중 버스', '총 운행 거리', '평균 연료 상태', '평균 엔진 온도']], 'fleet panel: the four labels');
      const f = await h.tr('fleetWant');
      t.expectEqual([nt.active, nt.distance, nt.fuel, nt.engine], [f.active, f.distance, f.fuel, f.engine], 'fleet panel shows the provider');
    });

    await t.step('statistics block (Korean): every figure of the Figma block for route 42, "슬객" is "승객"', async () => {
      const s = await h.tr('stats', '42', 'raw');
      t.expectEqual([s.current, s.next, s.pax, s.speed], ['다운타운', '센트럴', '15', '54 km/h'], 'tiles: current stop, next stop, passengers, speed');
      t.expectEqual([s.stops, s.trip, s.carried, s.avg, s.delay, s.load], ['1/5', '5:00', '32', '40 km/h', '+2 분', '33%'], 'panel: stops, trip time, total carried, avg speed, delay, load');
      t.expectEqual(s.delayTone, 'amber', 'a delay of 2 min is amber');
      t.expectEqual(s.labels, ['현재 정류장', '다음 정류장', '승객', '속도', '노선 통계', '정류장 수', '소요 시간', '총 탑승 인원', '평균 속도', '지연', '혼잡도'], 'the labels (the Figma typo is fixed)');
      for (const b of BUS) {
        const w = await h.tr('busWant', b);
        const v = await h.tr('stats', b, 'raw');
        t.expectEqual([v.current, v.next, v.pax, v.speed, v.stops, v.trip, v.carried, v.avg, v.delay, v.load], Object.values(w.stats).slice(0, 10), `bus ${b}: the block shows the provider`);
      }
    });

    await t.step('toggles by click or tap: the three More pills open their block, the block closes itself; heights 46 / 216, notice 175 / 429, metro 265 / 414', async () => {
      for (const tg of TOGGLES) {
        await h.press(tg.open);
        let s = await h.tr('toggle', tg.open, tg.close, tg.box);
        t.expectEqual([s.openExpanded, s.closeExpanded], ['true', 'true'], `${tg.name}: open (aria-expanded true)`);
        t.expectEqual([s.panelInert, s.panelVisible], [false, true], `${tg.name}: the content is visible and not inert`);
        t.expect(s.panelText.length > 8, `${tg.name}: the content has text (${s.panelText.slice(0, 60)})`);
        t.expectEqual(s.h, tg.h1, `${tg.name}: open height ${tg.h1}`);
        t.expectEqual(await h.tr('open'), tg.open === tg.close ? [tg.open] : [tg.close, tg.open].sort(), `${tg.name}: it is the only one open`);
        if (tg.open !== tg.close) t.expectEqual([s.openVisible, s.closeVisible], [false, true], `${tg.name}: the pill gives way to the closing block`);
        await checkChain(t, h, `${tg.name} open`);
        await h.press(tg.close);
        s = await h.tr('toggle', tg.open, tg.close, tg.box);
        t.expectEqual([s.openExpanded, s.closeExpanded, s.h, s.panelInert, s.panelVisible], ['false', 'false', tg.h0, true, false], `${tg.name}: closed again (height ${tg.h0}, inert, hidden)`);
        t.expectEqual(await h.tr('open'), [], `${tg.name}: nothing is open`);
      }
      await bootChecks(t);
    });

    await t.step('toggles by keyboard: Enter opens, Space closes (and the other way), focus follows to the control that shows', async () => {
      for (const tg of TOGGLES) {
        await page.focus(`qa=${tg.open}`);
        await page.press('Enter');
        let s = await h.tr('toggle', tg.open, tg.close, tg.box);
        t.expectEqual([s.openExpanded, s.h], ['true', tg.h1], `${tg.name}: Enter opens`);
        t.expectEqual(s.focus, tg.close, `${tg.name}: the focus is on the closing control (${s.focus})`);
        await page.press('Space');
        s = await h.tr('toggle', tg.open, tg.close, tg.box);
        t.expectEqual([s.openExpanded, s.h], ['false', tg.h0], `${tg.name}: Space closes`);
        t.expectEqual(s.focus, tg.open, `${tg.name}: the focus is back on the opening control (${s.focus})`);
        await page.press('Space');
        s = await h.tr('toggle', tg.open, tg.close, tg.box);
        t.expectEqual([s.openExpanded, s.h], ['true', tg.h1], `${tg.name}: Space opens`);
        await page.press('Enter');
        s = await h.tr('toggle', tg.open, tg.close, tg.box);
        t.expectEqual([s.openExpanded, s.h], ['false', tg.h0], `${tg.name}: Enter closes`);
      }
      t.expectEqual(await h.tr('open'), [], 'nothing is open');
    });

    await t.step('everything open at once: the items still follow each other 10 px apart; the open blocks keep their size; closing restores the layout', async () => {
      for (const tg of TOGGLES) await h.press(tg.open);
      t.expectEqual((await h.tr('open')).length, 7 + 3, 'seven toggles: three of them show two controls');
      await page.eval(() => { document.querySelector('[data-qa="shell.content"]').scrollTop = 0; return true; });
      await checkChain(t, h, 'all open');
      for (const tg of TOGGLES) t.expect(Math.abs((await h.tr('box', tg.box)).h - tg.h1) <= 0.5, `${tg.name}: ${tg.h1} px high`); // the scaled stage returns fractions
      const rows = [];
      for (const b of BUS) rows.push(await h.tr('box', `transit.row.${b}`));
      const tiles = await h.tr('boxIn', 'transit.stats.42', '.tr-stats__tiles');
      const panel = await h.tr('boxIn', 'transit.stats.42', '.tr-stats__panel');
      t.expect(Math.abs(tiles.w - 532) <= 1 && Math.abs(tiles.h - 216) <= 1 && Math.abs(tiles.x - rows[0].x) <= 1, `the four tiles are 532 x 216 at the left edge of the row (${tiles.w} x ${tiles.h})`);
      t.expect(Math.abs(panel.w - 900) <= 1 && Math.abs(panel.h - 214) <= 1 && Math.abs(panel.x + panel.w - (rows[0].x + rows[0].w)) <= 1, `the statistics panel is 900 x 214 at the right edge of the row (${panel.w} x ${panel.h})`);
      const fleet = await h.tr('boxIn', 'transit.notice.root', '.tr-fleet');
      const bar = await h.tr('boxIn', 'transit.notice.root', '.tr-notice__bar');
      t.expect(Math.abs(fleet.h - 235) <= 1 && Math.abs(fleet.y - bar.y - 194) <= 1 && Math.abs(bar.h - 175) <= 1, `the fleet panel is 235 high, 194 under the top of the notice bar (${fleet.h}, ${fleet.y - bar.y})`);
      const metro = await h.tr('boxIn', 'metro.card.1', '.tr-metro__tiles');
      const card = await h.tr('box', 'metro.card.1');
      t.expect(Math.abs(metro.h - 118) <= 1.01 && Math.abs(metro.y - card.y - 280) <= 1.01, `the four metro tiles are 118 high at y 280 of the card (${metro.h}, ${metro.y - card.y})`);
      await t.shot('transit-open', { fullPage: false });
      await page.eval(() => window.__tr.closeAll());
      await page.settle();
      t.expectEqual(await h.tr('open'), [], 'closed again');
      await checkGeometry(t, h, 'closed again');
    });

    await t.step('loop: every strip and timeline follows __AION.tick(ms) - the variant changes when the move starts, the simulated stop agrees with the marker', async () => {
      await h.fresh();
      await h.press('transit.more.42');
      t.expectEqual((await h.tr('debug')).loopMs, 0, 'a new session starts the loop at 0');
      // 100 ms at a time for one lap of bus 42 (10.8 s) and 2.4 s more: the DOM follows the model (phase of the loop time) at every step
      const w = await h.tr('walk', 10800 + 2400, 100);
      t.expectEqual([w.n, w.badCount, w.bad], [132, 0, []], 'at every one of 132 steps every strip and every timeline shows the variant of the loop time');
      for (const b of BUS) t.expectEqual(w.seen[b].slice(0, 6), [0, 1, 2, 3, 4, 0], `bus ${b}: the strip goes through the five stops and back to the first`);
      t.expect(w.seen['42'].length >= 7, 'the second lap starts again with the second stop');
      await page.eval(() => window.__tr.closeAll());
    });

    await t.step('loop, one stop at a time: strip dots and labels, seat badge, marker and elapsed line, timeline discs and chips, tiles of the open block', async () => {
      await h.fresh();
      await h.press('transit.more.42');
      await h.press('metro.line.1');
      const markers = [];
      const elapsed = [];
      const trains = [];
      const plan = await page.eval(() => window.AION.transitModel.plan(window.AION.rng.shared.seed === undefined ? 1 : window.AION.rng.shared.seed).buses['42']);
      for (let k = 0; k < 5; k++) {
        // the time at which the strip of bus 42 rests on stop k: end of its move
        const target = k * (800 + 1500);
        const now = (await h.tr('debug')).loopMs;
        if (target > now) await h.tick(target - now);
        await page.settle();
        const v = await h.tr('bus', '42');
        const w = await h.tr('busWant', '42');
        t.expectEqual([v.step, v.cardStop, v.labelOn, v.labelCurrent, v.dotOn], [String(k), String(k), k, k, k], `stop ${k}: step, label and dot`);
        t.expectEqual([v.seatText, v.seat], [`${plan.seats[k]}/45`, w.seat], `stop ${k}: seat badge ${plan.seats[k]}/45`);
        const stats = await h.tr('stats', '42', 'raw');
        t.expectEqual([stats.current, stats.stops], [KO_STOPS[42][k], `${k + 1}/5`], `stop ${k}: the block names the stop the marker is at`);
        t.expectEqual(stats.next, KO_STOPS[42][(k + 1) % 5], `stop ${k}: next stop`);
        const m = await h.tr('marker', '42');
        markers.push(m.left);
        elapsed.push(await h.tr('elapsed', '42'));
        t.expect(Math.abs(m.left - MARKER_LEFT[k]) <= 1, `stop ${k}: the marker plate is at ${MARKER_LEFT[k]} px of the strip (${m.left.toFixed(1)})`);
        t.expect(Math.abs((await h.tr('dotLeft', '42', k)) - [125, 366, 607, 848, 1089][k]) <= 1, `stop ${k}: the active dot is where the Figma has it`);
        const l = await h.tr('line', '1');
        t.expectEqual([l.step, l.nameOn, l.nameCurrent, l.timeOn, l.seen], [String(k), k, k, k, k + 1], `line 1, stop ${k}: current chip and travelled discs`);
        const tr = await h.tr('train', '1');
        trains.push(tr.left);
        t.expect(Math.abs(tr.left - TRAIN_LEFT_1[k]) <= 1.5, `line 1, stop ${k}: the train plate is at ${TRAIN_LEFT_1[k]} px of the timeline (${tr.left.toFixed(1)})`);
        t.expectEqual((await h.tr('line', '1')).stat, { current: (await h.tr('lineWant', '1')).stat.current, next: (await h.tr('lineWant', '1')).stat.next, pax: (await h.tr('lineWant', '1')).stat.pax, load: (await h.tr('lineWant', '1')).stat.load }, `line 1, stop ${k}: the four tiles show the provider`);
      }
      t.expect(markers.every((x, i) => i === 0 || x > markers[i - 1] + 200), `the marker moves right with every stop (${markers.map((x) => x.toFixed(0)).join(', ')})`);
      t.expect(elapsed.every((x, i) => i === 0 || x > elapsed[i - 1] + 200), `the elapsed line grows with every stop (${elapsed.map((x) => x.toFixed(0)).join(', ')})`);
      t.expect(trains.every((x, i) => i === 0 || x > trains[i - 1] + 200), `the train moves right with every station (${trains.map((x) => x.toFixed(0)).join(', ')})`);
      // after the last dwell the way back is one more step: 0.8 s later every strip is on its first stop again
      const now = (await h.tr('debug')).loopMs;
      await h.tick(5 * 800 + 4 * 1500 + 800 - now + 100);
      t.expectEqual((await h.tr('steps')).bus[0], 0, 'after a lap the strip of bus 42 is on its first stop again');
      t.expect(Math.abs((await h.tr('marker', '42')).left - MARKER_LEFT[0]) <= 1, 'and the marker is back at its first place');
      await page.eval(() => window.__tr.closeAll());
    });

    await t.step('ETA: the countdown runs with the clock, never below 0:00 (it starts again with the headway); seat colours, load and delay follow the numbers', async () => {
      await h.fresh();
      const e0 = await h.tr('steps');
      t.expectEqual([e0.eta, e0.lineEta], [150, 56], 'the Figma comps: 2:30 and 0:56 at the QA time');
      for (let i = 1; i <= 5; i++) {
        await h.tick(1000);
        const s = await h.tr('steps');
        t.expectEqual([s.eta, s.lineEta], [150 - i, 56 - i], `${i} s later the countdown shows ${mm(150 - i)} and ${mm(56 - i)}`);
        const v = await h.tr('bus', '42');
        t.expectEqual(v.eta, `⏱️ 도착 예정: ${mm(150 - i)}`, `${i} s later the chip of bus 42 says ${mm(150 - i)}`);
        t.expectEqual((await h.tr('line', '1')).eta, `도착 예정 ${mm(56 - i)}`, `${i} s later the chip of line 1 says ${mm(56 - i)}`);
      }
      // many minutes later: still a valid mm:ss, never negative, never above the headway (bus 42: 5 min, line 1: 5 min)
      const walk = await h.tr('etaWalk', 120, 7000);
      const flat = walk.flat();
      t.expect(flat.every((x) => Number.isInteger(x) && x >= 0 && x <= 600), `after 14 minutes of ticks of 7 s every ETA is between 0 and 10 min (smallest ${Math.min(...flat)}, largest ${Math.max(...flat)})`);
      t.expect(walk.some((x, i) => i > 0 && x[0] > walk[i - 1][0]), 'the countdown of bus 42 starts again with the headway once it reached zero');
      t.expect(walk.some((x, i) => i > 0 && x[1] > walk[i - 1][1]), 'the countdown of line 1 starts again once it reached zero');
      const v = await h.tr('bus', '42');
      t.expect(/^⏱️ 도착 예정: \d+:\d\d$/.test(v.eta), `the chip keeps its form (${v.eta})`);
      const f1 = await h.tr('notice');
      const f2 = await h.tr('fleetWant');
      t.expectEqual([f1.active, f1.distance, f1.fuel, f1.engine], [f2.active, f2.distance, f2.fuel, f2.engine], 'the fleet figures follow the clock too');
      t.expect(f1.distance !== '50 km' || f1.fuel !== '72%', `the fleet figures moved on from the comps (${f1.distance}, ${f1.fuel})`);
    });

    await t.step('English: every text switches, the Figma capitals come from CSS, the layout does not move', async () => {
      await h.fresh();
      await h.press('transit.more.42');
      await h.press('transit.notice');
      await h.press('metro.line.1');
      await t.activate('qa=header.lang');
      await h.until('English', () => window.AION.store.get('lang') === 'en');
      await page.settle();
      const exp = { 42: ['22°C', 'Smooth', '⏱️ ETA: 2:30'], 85: ['20°C', 'Normal', '⏱️ ETA: 0:50'], 101: ['22°C', 'Smooth', '⏱️ ETA: 2:30'] };
      const titles = { 42: 'Express Route 42', 85: 'Village Bus Route 85', 101: 'Regular Bus Route 101' };
      const subs = { 42: 'Downtown → Airport Terminal 1', 85: 'University → Central Park', 101: 'Station → Riverside Mall' };
      for (const b of BUS) {
        const v = await h.tr('bus', b);
        t.expectEqual([v.temp, v.traffic, v.eta], exp[b], `bus ${b}: the chips`);
        t.expectEqual([v.title, v.sub], [titles[b], subs[b]], `bus ${b}: title and subtitle (the Figma slips MAEKET / UNIVERCITY / "Route 42" under 85 and 101 are fixed)`);
        t.expectEqual(v.shownLabels, EN_STOPS[b], `bus ${b}: the stop names are set in capitals`);
        t.expectEqual(v.pill, 'More', `bus ${b}: pill`);
        t.expect(v.label.includes(titles[b]), `bus ${b}: the card is named in English (${v.label})`);
      }
      const s = await h.tr('stats', '42', 'rendered');
      t.expectEqual([s.current, s.next, s.pax, s.speed], ['DOWNTOWN', 'CENTRAL', '15', '54 km/h'], 'tiles: the stop names in capitals, the speed stays "54 km/h" (the Figma "5 4 km/h" is a slip)');
      t.expectEqual([s.stops, s.trip, s.carried, s.avg, s.delay, s.load], ['1/5', '5:00', '32', '40 km/h', '+2 MIN', '33%'], 'panel values; the delay is set in capitals like the Figma "+2 MIN"');
      t.expectEqual(s.labels, ['Current Stop', 'Next Stop', 'Passengers', 'Speed', 'Route Statistics', 'Stops', 'Trip Time', 'Total Carried', 'Avg Speed', 'Delay', 'Load'], 'the English labels of the EASIER page');
      for (const n of LINES) {
        const v = await h.tr('line', n);
        t.expectEqual([v.chip, v.interval, v.eta], [`LINE ${n}`, `${[5, 6, 4][n - 1]} min interval`, 'Arriving in 0:56'], `metro ${n}: chip, headway (the Figma "5 Min" is a slip), ETA`);
      }
      t.expectEqual((await h.tr('line', '1')).route, 'Central - East Loop', 'metro 1: route');
      t.expectEqual((await h.tr('line', '2')).route, 'North Station - South Terminal', 'metro 2: its own route (the EASIER page repeats "Central - East Loop")');
      t.expectEqual((await h.tr('line', '1')).names, ['Central', 'City Hall', 'Park Ave', 'Museum', 'Stadium'], 'metro 1: station names');
      t.expectEqual((await h.tr('line', '1')).stat, { current: 'Central', next: 'City Hall', pax: '750', load: 'Normal' }, 'metro 1: the four tiles of the EASIER page');
      const nt = await h.tr('notice');
      t.expectEqual(nt.title, 'Announcements', 'notice title');
      t.expectEqual(nt.bullets, ['ROUTE 42 EXPRESS SERVICE DURING PEAK HOURS', 'ROUTE 17 DETOUR ON PARK AVE DUE TO CONSTRUCTION', 'ROUTE 85 EXTENDED HOURS ON WEEKENDS'], 'the bullets are set in capitals');
      t.expectEqual([nt.fleetTitle, nt.active, nt.distance, nt.fuel, nt.engine], ['Integrated Bus Management System', '3 buses', '50 km', '72%', '92°C'], 'fleet panel');
      t.expectEqual(await h.tr('textMismatches'), [], 'every data-i18n text and attribute shows its translation');
      t.expectEqual(await h.tr('attr', 'transit.more.42', 'aria-label'), 'More: Express Route 42', 'the pill is named in English');
      t.expectEqual(await h.tr('attr', 'transit.less.42', 'aria-label'), 'Close details: Express Route 42', 'the closing block is named in English');
      t.expectEqual((await h.tr('text', 'transit.demo')), 'Demo', 'English Demo label');
      await page.eval(() => window.__tr.closeAll());
      await page.settle();
      await checkGeometry(t, h, 'en');
      await checkChain(t, h, 'en');
      await bootChecks(t);
      // a step further: the texts follow the loop in English too
      await h.tick(3100);
      const v = await h.tr('bus', '42');
      t.expectEqual([v.step, v.shownLabels[v.labelOn]], ['2', 'MARKET ST'], 'English: the third stop of bus 42 is highlighted');
      await t.shot('transit-en', { fullPage: false });
      await t.activate('qa=header.lang');
      await h.until('Korean again', () => window.AION.store.get('lang') === 'ko');
      await page.settle();
      t.expectEqual((await h.tr('bus', '42')).labels, KO_STOPS[42], 'the Korean stop names are back');
      t.expectEqual((await h.tr('bus', '42')).pill, '더 보기', 'and the Korean pill label');
    });

    await t.step('day and night, and the sky: the weather icon of the temperature chips follows the day / night button and the weather mode', async () => {
      await h.fresh();
      t.expectEqual([(await h.tr('bus', '42')).wxKind, (await h.tr('bus', '42')).wxDay], ['clear', '1'], 'clear day');
      await t.activate('qa=header.daynight');
      await h.until('night', () => window.AION.store.get('daypart') === 'night');
      await page.settle();
      for (const b of BUS) {
        const v = await h.tr('bus', b);
        t.expectEqual(v.wxDay, '0', `bus ${b}: the chip shows the night icon at night`);
        t.expect(v.wxImages >= 1, `bus ${b}: the night icon is drawn`);
      }
      const dark = await page.eval(() => document.querySelector('[data-qa="transit.chip.temp.42"] .ui-wxicon').className);
      t.expect(/night/.test(dark), `the icon carries the night class (${dark})`);
      await t.activate('qa=header.daynight');
      await h.until('day', () => window.AION.store.get('daypart') === 'day');
      await page.settle();
      t.expectEqual((await h.tr('bus', '42')).wxDay, '1', 'day again');
      const seen = {};
      for (const wx of ['snow', 'rain', 'overcast', 'storm', 'clear']) {
        await page.eval((k) => window.__AION.setWeather(k), { args: [wx] });
        await h.until(`the sky is ${wx}`, (k) => window.AION.store.get('wx') === k, [wx]);
        await page.settle();
        const v = await h.tr('bus', '42');
        const want = await h.tr('skyWant', '42', wx);
        seen[wx] = v.wxKind;
        t.expectEqual(v.wxKind, want, `${wx}: the temperature chip draws the icon the model asks for (${want})`);
        t.expect(v.wxImages >= 1, `${wx}: an icon is drawn`);
      }
      t.expectEqual([seen.clear, seen.overcast], ['clear', 'cloudy'], 'clear shows the sun, an overcast sky the clouds');
      t.expect(seen.snow !== 'clear' && seen.rain !== 'clear' && seen.storm !== 'clear', `bad weather never shows the sun (${JSON.stringify(seen)})`);
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });

    await t.step('hidden tab: the loop stands still while another tab is shown and goes on when the tab comes back', async () => {
      await h.fresh();
      await h.tick(3100);
      const before = await h.tr('steps');
      t.expectEqual([before.loopMs, before.bus[0], before.eta], [3100, 2, 147], 'the loop is at 3100 ms, bus 42 on its third stop, 2:27 to go');
      await t.activate('qa=tab.weather');
      await h.until('the weather tab', () => window.AION.store.get('tab') === 'weather');
      await page.settle();
      await coverForeign(t);
      const away = await h.tr('debug');
      t.expectEqual(away.shown, false, 'the transit loop knows that its tab is hidden');
      await h.tick(60000);
      t.expectEqual((await h.tr('debug')).loopMs, 3100, 'one minute later the loop time has not moved');
      await h.openTab();
      const back = await h.tr('debug');
      t.expectEqual([back.shown, back.loopMs], [true, 3100], 'the loop resumes where it stopped');
      t.expectEqual((await h.tr('steps')).bus, before.bus, 'the strips stand where they were');
      t.expectEqual((await h.tr('steps')).eta, before.eta - 60, 'the ETA counts real time, also while the tab is hidden (a minute less)');
      await h.tick(700);
      t.expectEqual((await h.tr('debug')).loopMs, 3800, 'and it runs again');
    });

    await t.step('refresh: the rail button starts a new round - the loop restarts at 0, the open blocks stay open, nothing is reported', async () => {
      await h.fresh();
      await h.tick(4000);
      await h.press('transit.more.85');
      const before = await h.tr('steps');
      t.expect(before.loopMs >= 4000 && before.bus.some((s) => s > 0), `the loop has moved on (${before.loopMs} ms)`);
      const epoch0 = await h.tr('attr', 'transit.root', 'data-epoch');
      await t.activate('qa=rail.refresh');
      await h.until('refreshed', () => window.AION.data.transit.raw.debug().epoch.transit === 1);
      await page.settle();
      const after = await h.tr('steps');
      t.expectEqual([after.loopMs, after.bus, after.line], [0, [0, 0, 0], [0, 0, 0]], 'the loop is back at 0, every strip and timeline on its first stop');
      t.expectEqual(after.epoch, { transit: 1, metro: 1 }, 'a new epoch of both providers');
      t.expectEqual(await h.tr('attr', 'transit.root', 'data-epoch'), '1', 'the tab shows the new epoch');
      t.expect(epoch0 === '0' || epoch0 === null, `it was epoch ${epoch0} before`);
      t.expectEqual(await h.tr('open'), ['transit.less.85', 'transit.more.85'], 'the open block stays open (a refresh is not a reset)');
      t.expectEqual((await h.tr('toggle', 'transit.more.85', 'transit.less.85', 'transit.row.85')).h, 216, 'and keeps its height');
      for (const b of BUS) {
        const v = await h.tr('bus', b);
        const w = await h.tr('busWant', b);
        t.expectEqual([v.temp, v.traffic, v.eta, v.seatText], [w.temp, w.traffic, w.eta, w.seatText], `bus ${b}: the card shows the new numbers`);
        t.expect(/^\d{2}°C$/.test(v.temp) && ['원활', '보통', '혼잡'].includes(v.traffic), `bus ${b}: valid temperature and traffic (${v.temp}, ${v.traffic})`);
      }
      await h.tick(1000);
      t.expectEqual((await h.tr('debug')).loopMs, 1000, 'the new loop runs');
      await page.eval(() => window.__tr.closeAll());
      await h.openTab(); // the refresh scrolls the content to the top; the tab is still the transit tab
      t.expectEqual((await h.state()).tab, 'transit', 'still the transit tab');
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });

    await t.step('auto refresh (every 30 s): new numbers (a new epoch), but the strips keep going - only the rail button restarts the lap', async () => {
      await h.fresh();
      // QA mode: the 30 s refresh stays inert until the setting is touched in the session (switch it off and on again)
      await page.eval(() => { window.AION.prefs.set('autoRefresh', false); window.AION.prefs.set('autoRefresh', true); return true; });
      await h.tick(4000);
      const a = await h.tr('steps');
      t.expectEqual([a.loopMs, a.epoch.transit], [4000, 0], 'the loop is at 4 s, epoch 0');
      await h.tick(25000);
      t.expectEqual([(await h.tr('steps')).epoch.transit, (await h.tr('debug')).loopMs], [0, 29000], '29 s after the setting: no refresh yet');
      await h.tick(1000);
      const b = await h.tr('steps');
      t.expectEqual([b.epoch, b.loopMs], [{ transit: 1, metro: 1 }, 30000], '30 s: a new epoch of both providers, the loop is not thrown back');
      const v = await h.tr('bus', '42');
      const w = await h.tr('busWant', '42');
      t.expectEqual([v.temp, v.traffic, v.step, v.seatText], [w.temp, w.traffic, w.step, w.seatText], 'the cards show the new epoch');
      t.expectEqual(await h.tr('attr', 'transit.root', 'data-epoch'), '1', 'the tab shows the new epoch');
      await t.activate('qa=rail.refresh');
      await h.until('the rail button restarted the lap', () => window.AION.data.transit.raw.debug().loopMs < 50);
      t.expectEqual((await h.tr('steps')).epoch, { transit: 2, metro: 2 }, 'the rail button refreshes (epoch 2) and restarts the lap');
      await h.openTab();
    });

    await t.step('session reset: everything is closed, the loop starts again', async () => {
      await h.press('transit.more.101');
      await h.press('transit.notice');
      await h.press('metro.line.3');
      await h.tick(2000);
      t.expectEqual((await h.tr('open')).length, 2 + 1 + 1, 'four open controls (a pill block counts two)');
      await page.eval(() => window.AION.reset());
      await page.settle();
      t.expectEqual(await h.tr('open'), [], 'after the reset nothing is open');
      await h.openTab();
      t.expectEqual((await h.tr('debug')).loopMs, 0, 'the loop starts at 0 when the tab is shown again');
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });

    await t.step('end: nothing was reported, the tab is intact', async () => {
      await bootChecks(t);
      t.expectEqual(await h.tr('links'), 0, 'still no links');
      await checkGeometry(t, h, 'end');
      await checkChain(t, h, 'end');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 2: the real clock - the loop runs by itself

const live = {
  name: 'transit-live',
  // no ?qa=1: the clock runs, attract mode is off; the weather APIs are blocked on purpose (the temperature then comes from the sample)
  url: 'index.html?kiosk=1&lang=ko&tab=transit&idle=0',
  viewports: ['laptop'],

  async setup(t) {
    t.net = await t.page.route(/^https:\/\/(air-quality-)?api\.open-meteo\.com\//, 'block');
  },

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);
    t.exercise(...OWN_IDS);

    /** Samples in one page call: [{t, steps...}] every `every` ms for `ms`. */
    const watch = (ms, every) => page.eval(({ ms: m, every: e }) => new Promise((resolve) => {
      const out = [];
      const t0 = performance.now();
      const tick = () => {
        const st = window.__tr.steps();
        const m42 = window.__tr.marker('42');
        const tr1 = window.__tr.train('1');
        out.push({ t: Math.round(performance.now() - t0), loop: Math.round(st.loopMs), bus: st.bus, line: st.line, marker: Math.round(m42.left * 10) / 10, train: Math.round(tr1.left * 10) / 10, elapsed: Math.round(window.__tr.elapsed('42')), done: Math.round(window.__tr.done('1')) });
        if (performance.now() - t0 < m) setTimeout(tick, e);
        else resolve(out);
      };
      tick();
    }), { args: [{ ms, every }], timeout: ms + 8000 });

    await t.step('the loop runs by itself: the marker rests 0.8 s at a stop, then glides to the next one (1.5 s ease-out), through all five stops and back', async () => {
      await h.ready({ settle: false });
      await page.waitFor(() => window.AION.data.transit.raw.debug().shown === true, { timeout: 8000 });
      await bootChecks(t);
      await coverForeign(t);
      const first = await h.tr('steps');
      t.expect(first.shown && first.loopMs > 0, `the loop is shown and running (${Math.round(first.loopMs)} ms)`);
      t.expectEqual(await h.tr('attr', 'transit.root', 'data-source'), 'simulation', 'labelled as simulation');
      // the first seconds after loading are spent decoding the sky pictures: without a GPU a transition may start late then, so let the page warm up
      await t.sleep(2500);
      // one lap of bus 42 is 10.8 s, a lap and one move 12.3 s: watch 12.8 s, wherever the loop is when this starts
      const samples = await watch(12800, 50);
      const marks = samples.map((s) => s.marker);
      const seq = [];
      for (const s of samples) if (seq[seq.length - 1] !== s.bus[0]) seq.push(s.bus[0]);
      t.expect(seq.length >= 6 && seq.every((v, i) => i === 0 || v === (seq[i - 1] + 1) % 5) && seq.some((v, i) => v === 0 && seq[i - 1] === 4), `the strip of bus 42 went through the stops one after the other and back to the first (${seq.join(',')})`);
      // a glide, not a jump: between two stops the marker is seen at several places
      for (let k = 1; k < 5; k++) {
        const lo = MARKER_LEFT[k - 1] + 20;
        const hi = MARKER_LEFT[k] - 20;
        const mid = marks.filter((m) => m > lo && m < hi);
        t.expect(mid.length >= 3, `stop ${k - 1} -> ${k}: the marker was seen at ${mid.length} places between the two stops (a glide of 1.5 s)`);
      }
      for (let i = 1; i < samples.length; i++) {
        const a = samples[i - 1];
        const b = samples[i];
        if (a.bus[0] === b.bus[0] && b.bus[0] > 0) t.expect(b.marker >= a.marker - 1, `the marker never runs backwards on the way out (${a.marker} -> ${b.marker} at ${b.t} ms)`);
      }
      // the dwell: at every stop the marker rests (0.8 s; the end of the ease-out counts as rest, so at least half a second is asked for)
      for (let k = 0; k < 5; k++) {
        let from = null;
        let best = 0;
        for (const s of samples) {
          if (Math.abs(s.marker - MARKER_LEFT[k]) <= 1.5) {
            if (from === null) from = s.t;
            best = Math.max(best, s.t - from);
          } else from = null;
        }
        t.expect(best >= 450, `stop ${k}: the marker rests at ${MARKER_LEFT[k]} for ${best} ms (the dwell is 800 ms)`);
      }
      // the way back is one move of 0.8 s from the last stop to the first: seen between the two
      const backIdx = samples.findIndex((s, i) => i > 0 && samples[i - 1].bus[0] === 4 && s.bus[0] === 0);
      t.expect(backIdx > 0, 'the way back to the first stop is in the sample');
      const back = samples.slice(backIdx).filter((s) => s.t - samples[backIdx].t < 900 && s.marker > MARKER_LEFT[0] + 30 && s.marker < MARKER_LEFT[4] - 30);
      t.expect(back.length >= 2, `the marker glides back to the first stop (${back.length} places on the way: ${back.map((s) => s.marker).join(', ')})`);
      // the metro timelines follow with their own timing (lap 10.4 s) and the elapsed / travelled lines grow with the marker
      const lineSeq = [];
      for (const s of samples) if (lineSeq[lineSeq.length - 1] !== s.line[0]) lineSeq.push(s.line[0]);
      t.expect(lineSeq.length >= 6 && lineSeq.every((v, i) => i === 0 || v === (lineSeq[i - 1] + 1) % 5), `the timeline of line 1 went through the five stations and back (${lineSeq.join(',')})`);
      t.expect(new Set(samples.map((s) => s.train)).size > 20, 'the train glides: many distinct places');
      t.expect(new Set(samples.map((s) => s.elapsed)).size > 20, 'the elapsed line grows smoothly: many distinct lengths');
      t.expect(Math.max(...samples.map((s) => s.done)) > 1000, 'the travelled line of the timeline reaches the end');
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });

    await t.step('the marker and the simulated stop agree all the time (strip, card, tiles of the open block)', async () => {
      await h.press('transit.more.42');
      const bad = [];
      const t0 = Date.now();
      let n = 0;
      while (Date.now() - t0 < 6500) {
        const r = await page.eval(() => {
          const v = window.__tr.bus('42');
          const s = window.__tr.stats('42', 'raw');
          return { step: v.step, cardStop: v.cardStop, labelOn: v.labelOn, dotOn: v.dotOn, current: s.current, label: v.labels[v.labelOn], stops: s.stops };
        });
        n += 1;
        if (!(r.step === r.cardStop && Number(r.step) === r.labelOn && r.labelOn === r.dotOn && r.current === r.label && r.stops === `${Number(r.step) + 1}/5`)) bad.push(r);
        await t.sleep(70);
      }
      t.expect(n > 20, `${n} samples`);
      t.expectEqual(bad, [], 'every sample: strip step = card stop = highlighted label = dot = the "current stop" tile = "n/5"');
      await h.press('transit.less.42');
    });

    await t.step('ETA: the real countdown ticks once a second', async () => {
      const a = await h.tr('steps');
      await t.sleep(2300);
      const b = await h.tr('steps');
      const diff = (a.eta - b.eta + 600) % 600; // the countdown starts again with the headway: allow the wrap
      t.expect(diff >= 2 && diff <= 3, `the ETA of bus 42 fell by 2 or 3 s in 2.3 s (${a.eta} -> ${b.eta})`);
      const d2 = (a.lineEta - b.lineEta + 600) % 600;
      t.expect(d2 >= 2 && d2 <= 3, `the ETA of line 1 fell by 2 or 3 s (${a.lineEta} -> ${b.lineEta})`);
      const v = await h.tr('bus', '42');
      t.expect(/^⏱️ 도착 예정: \d+:\d\d$/.test(v.eta), `the chip keeps its form (${v.eta})`);
    });

    await t.step('a block opens and closes in about 0.3 s (ease-out), not at once; the content stays in the DOM', async () => {
      await h.calm(); // the samples start before the press: a slow tap on the phone size must still fit into the window
      const run = async (openId, box, h0, h1) => {
        const p = page.eval(({ id, ms }) => window.__tr.sample(id, ms), { args: [{ id: box, ms: 1800 }] });
        await h.press(openId);
        const s = await p;
        const hs = s.map((x) => x.h);
        t.expect(Math.max(...hs) >= h1 - 1, `${box}: reaches ${h1} px (max ${Math.max(...hs)})`);
        const mid = hs.filter((x) => x > h0 + 4 && x < h1 - 4);
        t.expect(mid.length >= 2, `${box}: grows through ${mid.length} places between ${h0} and ${h1} (${hs.map((x) => Math.round(x)).join(', ')})`);
        t.expect(hs.every((x, i) => i === 0 || x >= hs[i - 1] - 0.5), `${box}: grows steadily`);
        const t90 = s.find((x) => x.h >= h0 + 0.9 * (h1 - h0));
        t.expect(!t90 || t90.t >= 60, `${box}: not done within 60 ms`);
      };
      await run('transit.more.42', 'transit.row.42', 46, 216);
      await h.calm();
      const closing = page.eval(({ id, ms }) => window.__tr.sample(id, ms), { args: [{ id: 'transit.row.42', ms: 1800 }] });
      await h.press('transit.less.42');
      const hs = (await closing).map((x) => x.h);
      t.expect(hs.filter((x) => x > 50 && x < 212).length >= 2 && Math.min(...hs) <= 47, `closing: shrinks through intermediate heights (${hs.map((x) => Math.round(x)).join(', ')})`);
      await h.calm();
      await run('transit.notice', 'transit.notice.root', 175, 429);
      await h.press('transit.notice');
      await h.calm();
      await run('metro.line.2', 'metro.card.2', 265, 414);
      await h.press('metro.line.2');
      await h.calm();
      t.expectEqual(await h.tr('open'), [], 'all closed again');
      const s = await h.tr('toggle', 'transit.more.42', 'transit.less.42', 'transit.row.42');
      t.expectEqual([s.h, s.panelInert, s.panelVisible, s.panelFound], [46, true, false, true], 'the closed block is still in the DOM, hidden and inert');
    });

    await t.step('hidden tab: the loop does not advance while another tab is shown; it goes on when the tab is back', async () => {
      const before = await h.tr('debug');
      await t.activate('qa=tab.weather');
      await h.until('the weather tab', () => window.AION.store.get('tab') === 'weather');
      await h.calm();
      await coverForeign(t);
      const away1 = await h.tr('debug');
      t.expectEqual(away1.shown, false, 'the loop is hidden');
      await t.sleep(1600);
      const away2 = await h.tr('debug');
      t.expect(Math.abs(away2.loopMs - away1.loopMs) <= 5, `1.6 s later the loop time has not moved (${Math.round(away1.loopMs)} -> ${Math.round(away2.loopMs)})`);
      t.expect(away1.loopMs >= before.loopMs - 5, `it did not jump back (${Math.round(before.loopMs)} -> ${Math.round(away1.loopMs)})`);
      await h.openTab({ settle: false });
      const back = await h.tr('debug');
      t.expect(back.shown && Math.abs(back.loopMs - away2.loopMs) < 400, `back: the loop resumes (${Math.round(away2.loopMs)} -> ${Math.round(back.loopMs)})`);
      await t.sleep(1000);
      const run = await h.tr('debug');
      t.expect(run.loopMs - back.loopMs > 900, `and runs (+${Math.round(run.loopMs - back.loopMs)} ms in 1 s)`);
      // the strips show what the loop time says (the DOM is at most a frame behind: allow the neighbour at a boundary)
      const ok = await page.eval(() => {
        const st = window.__tr.steps();
        return ['42', '85', '101'].map((id, i) => {
          const a = window.__tr.phase('bus', id, Math.max(0, st.loopMs - 120)).variant;
          const b = window.__tr.phase('bus', id, st.loopMs).variant;
          return st.bus[i] === a || st.bus[i] === b;
        });
      });
      t.expectEqual(ok, [true, true, true], 'the strips show the variant of the loop time');
    });

    await t.step('reduced motion: the moves are instant (the loop still steps)', async () => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await t.sleep(200);
      const st = await h.tr('style', '.tr-strip__bus');
      t.expect(st && parseFloat(st.transitionDuration) < 0.001, `the marker has no transition any more (${st && st.transitionDuration})`);
      const st2 = await h.tr('style', '.tr-more');
      t.expect(st2 && parseFloat(st2.transitionDuration) < 0.001, `the heights change at once (${st2 && st2.transitionDuration})`);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await t.sleep(200);
      const st3 = await h.tr('style', '.tr-strip__bus');
      t.expect(st3 && parseFloat(st3.transitionDuration) > 0.1, `and back: the marker moves with a transition (${st3 && st3.transitionDuration})`);
    });

    await t.step('the weather feeds the chips: the temperature of the buses follows the weather of the header (no network: the sample)', async () => {
      const w = await page.eval(() => Math.round(window.AION.data.weather.get().tempC));
      const cars = [];
      for (const b of BUS) cars.push(parseInt((await h.tr('bus', b)).temp, 10));
      t.expect(cars.every((c) => Math.abs(c - w) <= 3), `bus temperatures ${cars.join(', ')} are within 3 degrees of the weather (${w})`);
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
      await t.shot('transit-live', { fullPage: false });
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 3: look against the Figma export

const REF_PNG = path.join(ROOT, '.work', 'refs', 'native', 'clear-transit-ko.png');

const visual = {
  name: 'transit-visual',
  url: 'index.html?qa=1&kiosk=1&lang=ko&day=day&wx=clear',
  viewports: ['kiosk'],

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);
    t.exercise(...OWN_IDS);

    await t.step('the tab is drawn at the native size of the kiosk screen (22 C, smooth, 2:30, 15/45 ... as in the Figma comps)', async () => {
      await h.ready();
      const shot = await t.shot('transit-comps', { fullPage: false });
      t.shotPath = shot.path;
      t.scale = await page.eval(() => window.AION.stage.scale);
    });

    await t.step('the cards, strips, notice bar and metro cards sit where the Figma export has them (tools/qa/diff.py, when the export is there)', async () => {
      if (t.scale !== 1) { t.note(`visual compare skipped: the stage is scaled (${t.scale}); the Figma export is compared at the native size of the kiosk screen`); return; }
      if (!fs.existsSync(REF_PNG)) { t.note(`visual compare skipped: ${path.relative(ROOT, REF_PNG)} is not on this computer`); return; }
      const out = path.join(t.runDir, 'diff');
      const r = spawnSync('python', ['-I', path.join(ROOT, 'tools', 'qa', 'diff.py'), 'compare', REF_PNG, t.shotPath, '--out', out, '--name', 'transit', '--crop', '239,518,1443,2852', '--grid', '3x6'], { encoding: 'utf8' });
      if (r.error || r.status !== 0) { t.note(`visual compare skipped: python/diff.py did not run (${r.error ? r.error.message : r.stderr.slice(0, 200)})`); return; }
      const j = JSON.parse(fs.readFileSync(path.join(out, 'transit.json'), 'utf8'));
      const mae = j.mae !== undefined ? j.mae : j.MAE;
      const ssim = j.ssim !== undefined ? j.ssim : j.SSIM;
      t.note(`against ${path.basename(REF_PNG)} (crop 239,518,1443,2852): MAE ${mae}, SSIM ${ssim}; worst cells ${JSON.stringify((j.worst_cells || []).slice(0, 4))}`);
      // the text of the export is set in the design font; this computer draws it with another one (about 8 % wider Hangul): the numbers are a guard, not a match
      t.expect(typeof ssim === 'number' && ssim >= 0.8, `structural similarity with the Figma export is at least 0.80 (found ${ssim})`);
      t.expect(typeof mae === 'number' && mae <= 10, `mean absolute error is at most 10 levels (found ${mae})`);
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 4: the UI Kit page

const kit = {
  name: 'transit-kit',
  url: 'ui-kit.html?qa=1&lang=ko&day=day&wx=clear',
  viewports: ['laptop'],

  async run(t) {
    const { page } = t;
    t.exercise(...OWN_IDS);

    await t.step('every tr.* component builds all its examples and states without an error panel', async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true && !!document.querySelector('#stage[data-kit-ready="1"]'), { timeout: 30000 });
      await page.settle();
      await declareKitCovered(t); // before the root is wiped: the kit page has hundreds of controls of its own
      const result = await page.eval(() => {
        const root = document.querySelector('[data-qa="kit.root"]');
        root.textContent = '';
        const out = { components: [], built: [] };
        const wrapFor = () => {
          const wrap = document.createElement('div');
          wrap.style.cssText = 'display:block;margin:12px;padding:12px;background:#27508a;position:relative';
          wrap.setAttribute('inert', ''); // samples, not live controls: the runner does not count inert elements
          root.appendChild(wrap);
          return wrap;
        };
        for (const c of window.AION.ui.list().filter((x) => x.name.indexOf('tr.') === 0)) {
          out.components.push(c.name);
          const meta = c.kit;
          const items = [].concat((meta.examples || []).map((e) => ({ label: e.label, props: e.props })), (meta.states || []).map((s) => ({ label: 'state ' + s.name, props: s.props })));
          for (const it of items) {
            const wrap = wrapFor();
            const el = window.AION.ui.build(c.name, it.props);
            wrap.appendChild(el);
            const r = el.getBoundingClientRect();
            out.built.push({ name: c.name, label: it.label, error: el.classList.contains('ui-error'), w: Math.round(r.width), h: Math.round(r.height), group: meta.group, title: meta.title, open: el.classList.contains('is-open') });
          }
        }
        out.errors = window.__AION.errors;
        out.missing = window.__AION.missingKeys;
        return out;
      });
      t.expectEqual(result.components.sort(), ['tr.demoTag', 'tr.expandedStats', 'tr.fleetPanel', 'tr.metroCard', 'tr.metroTimeline', 'tr.morePill', 'tr.noticeBar', 'tr.progressStrip', 'tr.routeCard'], 'nine components of the transit tab are registered');
      t.expect(result.built.length >= 20, `${result.built.length} variants were built`);
      t.expectEqual(result.built.filter((b) => b.error).map((b) => `${b.name} ${b.label}`), [], 'no example turned into an error panel');
      t.expectEqual(result.built.filter((b) => !(b.w > 0 && b.h > 0)).map((b) => `${b.name} ${b.label}`), [], 'every example has a size');
      t.expectEqual(result.built.filter((b) => b.group !== 'Transit' || !b.title).length, 0, 'kit group "Transit" and a title for every component');
      const size = (name, label) => result.built.find((b) => b.name === name && b.label.indexOf(label) === 0);
      t.expectEqual([size('tr.routeCard', 'Route 42 (red)').w, size('tr.routeCard', 'Route 42 (red)').h], [1435, 304], 'route card 42 is 1435 x 304');
      t.expectEqual([size('tr.metroCard', 'Line 1, closed').w, size('tr.metroCard', 'Line 1, closed').h], [1438, 265], 'metro card is 1438 x 265');
      t.expectEqual([size('tr.metroCard', 'Line 1, open').w, size('tr.metroCard', 'Line 1, open').h], [1438, 414], 'the open metro card is 1438 x 414');
      t.expectEqual([size('tr.noticeBar', 'Closed').h, size('tr.noticeBar', 'Open').h], [175, 429], 'notice bar 175 / 429');
      t.expectEqual([size('tr.morePill', 'Closed').h, size('tr.morePill', 'Open').h], [46, 216], 'more row 46 / 216');
      t.expectEqual(result.errors, [], 'no errors while building');
      t.expectEqual(result.missing, [], 'no missing i18n keys');
      t.note(`${result.built.length} variants: ${result.built.map((b) => `${b.name} ${b.label}`).join('; ')}`);
      await t.shot('components');
    });
  },
};

export default [transit, live, visual, kit];
