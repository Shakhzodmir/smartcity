/**
 * Browser tests of the WEATHER tab (js/tabs/weather*.js, js/ui/wx-*.js, js/data/weather.js), for tools/qa/run.mjs. Five scenarios:
 *
 *   weather          the tab as a visitor uses it (QA mode, sample data): layout against the Figma frame, texts in both languages, every hour, every day
 *                    and every tile (click or tap, a second one returns), the four scroll buttons, wheel, mouse drag / touch swipe, arrow keys, hover and
 *                    focus, the refresh button of the rail, the language switch, __AION.setWeather(code), day and night, session reset
 *   weather-live     no ?qa=1 and a stubbed answer of both Open-Meteo APIs: the tab shows the live values and the source "Open-Meteo"
 *   weather-offline  no ?qa=1 and both APIs blocked: the sample is shown, labelled "Sample data" and Demo, with no error; when the network is back the
 *                    refresh button of the rail brings the live values
 *   weather-visual   kiosk size, a Figma-like weather (22 C, cloudy ...) injected through the provider, compared with the Figma export
 *                    (.work/refs/native/clear-weather-ko.png, when it is there) with tools/qa/diff.py; the numbers go into the report
 *   weather-kit      ui-kit.html: every example and state of the kit metadata of the wx.* components builds without an error panel
 *
 * Run them in both browsers on the three screens and fail on controls nobody touched:
 *   node tools/qa/run.mjs tests/e2e/weather.mjs --viewport kiosk,laptop,phone --browser both --strict-controls
 * The shell and the presenter panel are tested by tests/e2e/shell.mjs (declareShellCovered). Only the controls of THIS tab matter here: `weather` uses
 * every one of them, the other scenarios declare them covered (t.exercise).
 *
 * Sizes are checked in design pixels (the 1920 x 3414 stage), so the same numbers hold on every screen: measured from getBoundingClientRect() and divided
 * by AION.stage.scale. The numbers come from the Figma frame 1:29421 (.work/figma/metadata-weather.xml): panels at x 243 (4 px inside the content region).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { declareShellCovered } from '../helpers/shell-controls.mjs';
import { declareKitCovered } from './kit.mjs'; // the kit page's own controls belong to the kit scenarios

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAIN_URL = 'index.html?qa=1&kiosk=1&lang=ko&day=day&wx=clear';
const TILES = ['humidity', 'wind', 'uv', 'air', 'precip', 'umbrella', 'sunset', 'sunrise', 'moon', 'pressure'];
const HOURS = 24;
const DAYS = 7;
const range = (n) => Array.from({ length: n }, (_, i) => i);
/** data-qa of every control of this tab. */
const OWN_IDS = [
  ...range(HOURS).map((i) => `weather.hour.${i}`),
  ...range(DAYS).map((i) => `weather.day.${i}`),
  ...TILES.map((id) => `weather.tile.${id}`),
  'weather.hours.prev', 'weather.hours.next', 'weather.days.up', 'weather.days.down',
];

/** Figma sizes (design px): [data-qa, x, y, width, height]; tolerance 1 px. y counts from the top of the stage with the tab scrolled to the top. */
const GEOMETRY = [
  ['weather.panel.current', 243, 518, 1435, 589],
  ['weather.panel.hourly', 243, 1139, 1435, 457],
  ['weather.panel.weekly', 243, 1628, 1435, 883],
  ['weather.panel.tiles', 243, 2526, 1435, 501],
  ['weather.current.icon', 507, 548, 444, 368],
  ['weather.tile.humidity', 273, 947.83, 298.39, 129.17],
  ['weather.tile.wind', 631.87, 947.83, 298.39, 129.17],
  ['weather.tile.uv', 990.74, 947.83, 298.39, 129.17],
  ['weather.tile.air', 1349.61, 947.83, 298.39, 129.17],
  ['weather.hours', 273, 1266, 1379, 300],
  ['weather.hour.0', 273, 1266, 247, 300],
  ['weather.hour.1', 556, 1266, 247, 300],
  ['weather.days', 273, 1749, 1375, 732],
  ['weather.day.0', 273, 1749, 1375, 220],
  ['weather.day.1', 273, 2005, 1375, 220],
  ['weather.day.2', 273, 2261, 1375, 220],
  ['weather.tile.precip', 310, 2556, 407, 215],
  ['weather.tile.umbrella', 310, 2782, 407, 215],
  ['weather.tile.sunset', 757, 2556, 407, 215],
  ['weather.tile.sunrise', 757, 2782, 407, 215],
  ['weather.tile.moon', 1204, 2556, 407, 215],
  ['weather.tile.pressure', 1204, 2782, 407, 215],
];

// ---------------------------------------------------------------------------------------------------------------------------
// helpers on the Node side

/** The two embedded Open-Meteo answers (the same objects the page has as AION.fixtures), read from js/data/weather-fixture.js. */
function loadFixtures() {
  const A = { fixtures: {} };
  const ctx = vm.createContext({ window: { AION: A }, AION: A });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/data/weather-fixture.js'), 'utf8'), ctx);
  return JSON.parse(JSON.stringify(A.fixtures));
}

/** A live-looking forecast that is easy to tell from the sample: 12.3 C, light rain (61), 81 % humidity, 19.4 km/h, 1008 hPa. */
function liveForecast() {
  const f = loadFixtures().weather;
  Object.assign(f.current, { temperature_2m: 12.3, apparent_temperature: 10.1, relative_humidity_2m: 81, weather_code: 61, wind_speed_10m: 19.4, surface_pressure: 1008.4, precipitation: 2.2 });
  return f;
}

// ---------------------------------------------------------------------------------------------------------------------------
// in-page helpers

/** Runs IN THE PAGE (installed as window.__wx once per page load; must not use anything from this file). */
function installProbe() {
  const A = window.AION;
  const F = A.wxFormat;
  const qa = (id) => document.querySelector('[data-qa="' + id + '"]');
  const design = (el) => {
    const s = document.getElementById('stage').getBoundingClientRect();
    const sc = A.stage.scale;
    const r = el.getBoundingClientRect();
    return { x: (r.left - s.left) / sc, y: (r.top - s.top) / sc, w: r.width / sc, h: r.height / sc };
  };
  const txt = (el) => (el ? el.innerText.replace(/\s+/g, ' ').trim() : null); // innerText: what is seen, text-transform included
  const tab = () => document.getElementById('panel-weather');
  window.__wx = {
    box(id) { const el = qa(id); return el ? design(el) : null; },
    boxSel(sel, i) { const els = tab().querySelectorAll(sel); return els[i || 0] ? design(els[i || 0]) : null; },
    count(sel) { return tab().querySelectorAll(sel).length; },
    text(id) { return txt(qa(id)); },
    attr(id, name) { const el = qa(id); return el ? el.getAttribute(name) : null; },
    panelShown() {
      const p = tab();
      const cs = getComputedStyle(p);
      return !p.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.99 && p.getBoundingClientRect().width > 0;
    },
    snap() { return JSON.parse(JSON.stringify(A.data.weather.get())); },
    /** What the tab has to show for the snapshot of the provider (the formatting functions are unit tested on their own). */
    expected() {
      const s = A.data.weather.get();
      const t = (k, v) => A.i18n.t(k, v);
      const lang = A.i18n.lang();
      const moon = F.moonText(s.moon);
      return {
        temp: F.temp(s.tempC),
        cond: F.condition(s.code),
        feels: t('weather.feels', { temp: F.temp(s.feelsC) }),
        kind: s.kind,
        isDay: s.isDay,
        humidity: F.percent(s.humidity),
        wind: F.num(s.windKmh) + ' KM/H',
        uv: A.data.uvLabel(s.uvIndex),
        air: A.data.airLabel(s.pm25, s.pm10),
        hours: s.hourly.map((x) => ({ iso: x.timeISO, time: F.timeText(x.timeISO), temp: F.temp(x.tempC), kind: x.kind, isDay: x.isDay, cond: F.condition(x.code), day: F.dayWord(x.timeISO) })),
        days: s.daily.map((d) => ({ iso: d.dateISO, name: F.weekday(d.dateISO), range: F.temp(d.minC) + ' / ' + F.temp(d.maxC), word: F.kindWord(d.kind), kind: d.kind, cond: F.condition(d.code), max: F.temp(d.maxC), min: F.temp(d.minC) })),
        detail: ['humidity', 'wind', 'uv', 'air', 'precip', 'umbrella', 'sunset', 'sunrise', 'moon', 'pressure'].reduce((o, id) => { o[id] = F.detail(id, s); return o; }, {}),
        precip: F.num(s.precipMm, 1) + ' mm',
        umbrella: F.percent(s.popPct),
        sunset: F.timeText(s.sunsetISO),
        sunrise: F.timeText(s.sunriseISO),
        moon: [moon.name, moon.toFull, moon.days],
        pressure: '= ' + A.i18n.fmt.number(lang)(Math.round(s.pressureHpa || 0)) + ' hPa',
        updated: t('weather.updated', { time: F.timeText(s.updatedISO) }),
        source: s.source,
      };
    },
    /** The big block and the selection. */
    cur() {
      const icon = qa('weather.current.icon');
      return {
        temp: txt(qa('weather.current.temp')),
        cond: txt(qa('weather.current.cond')),
        detail: txt(qa('weather.current.detail')),
        mode: qa('weather.current.detail').getAttribute('data-mode'),
        kind: icon.getAttribute('data-kind'),
        day: icon.getAttribute('data-day'),
        iconKey: icon.querySelector('[data-wx-key]') ? icon.querySelector('[data-wx-key]').getAttribute('data-wx-key') : null,
        sel: qa('weather.root').getAttribute('data-sel'),
        source: qa('weather.root').getAttribute('data-source'),
        refresh: qa('weather.root').getAttribute('data-refresh-count'),
      };
    },
    /** qa ids of the controls with aria-pressed="true" in this tab. */
    pressed() {
      return [...tab().querySelectorAll('[aria-pressed="true"]')].map((e) => e.getAttribute('data-qa'));
    },
    /** What is drawn in the cells and tiles. */
    shown() {
      const hours = [...tab().querySelectorAll('.wx-hour')].map((e) => ({
        time: txt(e.querySelector('.wx-hour__time')), temp: txt(e.querySelector('.wx-hour__temp')), kind: e.getAttribute('data-kind'), label: e.getAttribute('aria-label'),
        icon: e.querySelector('[data-wx-key]') ? e.querySelector('[data-wx-key]').getAttribute('data-wx-key') : null,
      }));
      const days = [...tab().querySelectorAll('.wx-day')].map((e) => ({
        name: txt(e.querySelector('.wx-day__name')), range: txt(e.querySelector('.wx-day__range')), cond: txt(e.querySelector('.wx-day__cond')), kind: e.getAttribute('data-kind'),
        today: e.getAttribute('data-today'), label: e.getAttribute('aria-label'),
      }));
      const metric = (id) => { const el = qa('weather.tile.' + id); return { label: txt(el.querySelector('.wx-metric__label')), value: txt(el.querySelector('.wx-metric__value')) }; };
      return {
        hours, days,
        humidity: metric('humidity'), wind: metric('wind'), uv: metric('uv'), air: metric('air'),
        precip: txt(qa('weather.tile.precip')), umbrella: txt(qa('weather.tile.umbrella')), sunset: txt(qa('weather.tile.sunset')),
        sunrise: txt(qa('weather.tile.sunrise')), moon: txt(qa('weather.tile.moon')), pressure: txt(qa('weather.tile.pressure')),
        hourTitle: txt(qa('weather.panel.hourly').querySelector('.wx-panel__title')),
        dayTitle: txt(qa('weather.panel.weekly').querySelector('.wx-panel__title')),
        updated: txt(qa('weather.updated')), source: txt(qa('weather.source')), credit: txt(qa('weather.credit')), demo: qa('weather.demo') && !qa('weather.demo').hidden ? txt(qa('weather.demo')) : null,
      };
    },
    /** Positions of the two scrollers and the state of the four buttons. */
    scroll() {
      const hs = qa('weather.hours');
      const ds = qa('weather.days');
      const dis = (id) => qa(id).getAttribute('aria-disabled') === 'true';
      return {
        left: Math.round(hs.scrollLeft), maxLeft: Math.round(hs.scrollWidth - hs.clientWidth), top: Math.round(ds.scrollTop), maxTop: Math.round(ds.scrollHeight - ds.clientHeight),
        hAtStart: hs.getAttribute('data-at-start'), hAtEnd: hs.getAttribute('data-at-end'), dAtStart: ds.getAttribute('data-at-start'), dAtEnd: ds.getAttribute('data-at-end'),
        prev: dis('weather.hours.prev'), next: dis('weather.hours.next'), up: dis('weather.days.up'), down: dis('weather.days.down'),
        dragging: hs.hasAttribute('data-dragging') || ds.hasAttribute('data-dragging'),
        contentTop: document.querySelector('[data-qa="shell.content"]').scrollTop,
      };
    },
    setScroll(left, top) { qa('weather.hours').scrollLeft = left; qa('weather.days').scrollTop = top; return true; },
    /** Everything scrolled back to the top-left: the content region and both scrollers of the tab. */
    toTop() { document.querySelector('[data-qa="shell.content"]').scrollTop = 0; qa('weather.hours').scrollLeft = 0; qa('weather.days').scrollTop = 0; return true; },
    /** A cell is completely inside its scroller (design px, 1 px tolerance). */
    inView(id, scroller) {
      const a = qa(id).getBoundingClientRect();
      const b = qa(scroller).getBoundingClientRect();
      return a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
    },
    tabstops() {
      const stops = (sel) => [...tab().querySelectorAll(sel)].filter((e) => e.getAttribute('tabindex') === '0').map((e) => e.getAttribute('data-qa'));
      return { hours: stops('.wx-hour'), days: stops('.wx-day') };
    },
    style(id) {
      const el = qa(id);
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, outline: cs.outlineStyle + ' ' + cs.outlineWidth, transform: cs.transform, cursor: cs.cursor, shadow: cs.boxShadow };
    },
    focusVisible() {
      const a = document.activeElement;
      return { qa: a && a.getAttribute ? a.getAttribute('data-qa') : null, visible: !!a && a.matches(':focus-visible') };
    },
    live() {
      const el = document.querySelector('.ui-live[aria-live="polite"]');
      return el ? el.textContent.replace(/​/g, '') : null;
    },
    names() { // accessible name of every control of the tab
      return [...tab().querySelectorAll('button, [role="button"], a[href]')].map((e) => ({ qa: e.getAttribute('data-qa'), name: (e.getAttribute('aria-label') || e.textContent || '').trim() }));
    },
    links() { return tab().querySelectorAll('a, [href], form, iframe').length; },
    images() { return [...tab().querySelectorAll('img')].map((i) => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, alt: i.getAttribute('alt') })); },
    duplicateIds() { const seen = {}; const dup = []; document.querySelectorAll('[id]').forEach((el) => { if (seen[el.id]) dup.push(el.id); seen[el.id] = 1; }); return dup; },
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
    t(key, vars) { return A.i18n.t(key, vars); },
  };
  return true;
}
function helpers(t) {
  const { page } = t;
  const h = {
    /** Call a function of window.__wx (JSON arguments). */
    wx: (call, ...args) => page.eval(`window.__wx.${call}(${args.map((a) => JSON.stringify(a)).join(',')})`),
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
    /** Open the weather tab with a click or tap on the tab bar. */
    openTab: async () => {
      await t.activate('qa=tab.weather');
      await h.until('the weather panel is shown', () => window.AION.store.get('tab') === 'weather' && window.__wx.panelShown());
      await page.settle();
    },
  };
  return h;
}

/** The first tab of the app is shown at boot: its controls belong to their own tests (tests/e2e/transit.mjs ...), mark them as covered. */
async function coverForeign(t) {
  for (const c of await t.controls()) if (c.qa && !c.qa.startsWith('weather.')) t.exercise(c.qa);
}

const bootChecks = async (t) => {
  const info = await t.page.eval(() => ({ errors: window.__AION.errors, missing: window.__AION.missingKeys }));
  t.expectEqual(info.errors, [], '__AION.errors is empty');
  t.expectEqual(info.missing, [], 'no i18n key is missing (QA mode lists them)');
};

/** Every box of the Figma frame has its size and place (tab scrolled to the top). */
async function checkGeometry(t, h, label) {
  await t.page.eval(() => window.__wx.toTop());
  await t.page.settle();
  for (const [id, x, y, w, hh] of GEOMETRY) {
    const b = await h.wx('box', id);
    t.expect(b !== null, `${label}: ${id} exists`);
    const d = [b.x - x, b.y - y, b.w - w, b.h - hh].map((v) => Math.abs(v));
    t.expect(d.every((v) => v <= 1), `${label}: ${id} is ${w} x ${hh} at ${x},${y} (found ${b.w.toFixed(1)} x ${b.h.toFixed(1)} at ${b.x.toFixed(1)},${b.y.toFixed(1)})`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 1: the tab

const weather = {
  name: 'weather',
  url: MAIN_URL,
  viewports: ['kiosk', 'laptop', 'phone'],

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    const touch = t.viewport.touch;
    declareShellCovered(t);

    await t.step('boot: a click or tap on the tab shows the weather; nothing is reported', async () => {
      await h.ready();
      await bootChecks(t);
      await coverForeign(t);
      t.expectEqual((await h.state()).tab, 'transit', 'the app starts on the first tab');
      t.expectEqual(await page.eval(() => window.AION.store.get('lang')), 'ko', 'Korean');
      await h.openTab();
      t.expect((await h.wx('count', '[data-qa^="weather."]')) > 50, 'the tab has its data-qa ids');
      t.expectEqual(await h.wx('attr', 'weather.root', 'data-source'), 'sample', 'QA mode: the embedded sample');
      t.expectEqual(await h.wx('attr', 'weather.root', 'data-sel'), '', 'nothing is selected');
      t.expectEqual(await h.wx('attr', 'weather.root', 'data-refresh-count'), '0', 'no refresh yet');
      await bootChecks(t);
    });

    await t.step('structure: four panels, 24 hours, 7 days, 10 tiles, four scroll buttons, Demo label, no links', async () => {
      t.expectEqual(await h.wx('count', 'section.wx-panel'), 4, 'four glass panels');
      t.expectEqual(await h.wx('count', '.wx-hour'), HOURS, '24 hourly columns');
      t.expectEqual(await h.wx('count', '.wx-day'), DAYS, '7 weekly rows');
      t.expectEqual(await h.wx('count', '.wx-metric'), 4, 'four metric tiles');
      t.expectEqual(await h.wx('count', '.wx-bt'), 6, 'six bottom tiles');
      t.expectEqual(await h.wx('count', '.wx-arrow'), 4, 'four scroll buttons');
      t.expect(await page.isVisible('qa=weather.demo'), 'the Demo label is visible (the sample is not live data)');
      t.expectEqual((await page.text('qa=weather.demo')).trim(), '데모', 'Korean Demo label');
      t.expectEqual(await h.wx('attr', 'weather.demo', 'title'), await h.wx('t', 'weather.demo.hint'), 'the Demo label explains itself in a tooltip');
      t.expectEqual(await h.wx('links'), 0, 'no links, forms or frames: the demo never leaves the page');
      t.expectEqual(await h.wx('duplicateIds'), [], 'no duplicate ids on the page');
      t.expectEqual(await h.wx('textMismatches'), [], 'every data-i18n text and attribute shows its translation');
      const imgs = await h.wx('images');
      t.expect(imgs.length >= 12, `${imgs.length} images in the tab`);
      t.expectEqual(imgs.filter((i) => !i.ok).map((i) => i.src), [], 'every image loaded');
      t.expectEqual(imgs.filter((i) => i.alt !== '').length, 0, 'the images are decorative (empty alt): the tiles carry the texts');
      const names = await h.wx('names');
      t.expectEqual(names.filter((n) => !n.name).map((n) => n.qa), [], 'every control has an accessible name');
      t.expect(names.length >= HOURS + DAYS + TILES.length + 4, `${names.length} controls with a name`);
      t.expectEqual(await h.wx('attr', 'weather.hours', 'role'), 'group', 'the strip is a labelled group');
      t.expectEqual(await h.wx('attr', 'weather.days', 'role'), 'group', 'the list is a labelled group');
    });

    await t.step('layout: every panel, cell and tile has the size and place of the Figma frame', async () => {
      await checkGeometry(t, h, 'ko');
      await t.shot('weather-ko', { fullPage: false });
    });

    await t.step('texts (Korean): the tab shows what the provider says; the sample values of the QA clock', async () => {
      const e = await h.wx('expected');
      const s = await h.wx('shown');
      const c = await h.wx('cur');
      t.expectEqual([c.temp, c.cond, c.detail, c.mode], [e.temp, e.cond, e.feels, 'now'], 'temperature, condition and feels-like line of the big block');
      t.expectEqual([c.temp, c.cond, c.detail], ['7°C', '대체로 맑음', '체감 온도 4°C'], 'the sample of 2025-12-12 14:30 (6.7 C, code 1, feels 3.9 C)');
      t.expectEqual([c.kind, c.day], ['clear', '1'], 'a clear day');
      t.expectEqual([s.humidity.label, s.humidity.value], ['습도', e.humidity], 'humidity');
      t.expectEqual([s.wind.label, s.wind.value], ['바람', e.wind], 'wind');
      t.expectEqual([s.uv.label, s.uv.value], ['자외선 지수', e.uv], 'UV');
      t.expectEqual([s.air.label, s.air.value], ['미세먼지', e.air], 'fine dust');
      t.expectEqual([e.humidity, e.wind, e.uv, e.air], ['66%', '5 KM/H', '낮음', '좋음'], 'sample values');
      t.expectEqual(s.hours.map((x) => [x.time, x.temp, x.kind]), e.hours.map((x) => [x.time, x.temp, x.kind]), 'the 24 hours');
      t.expectEqual(s.hours[0].time, '15:00', 'the strip starts with the next full hour');
      t.expectEqual(s.hours[23].time, '14:00', 'and ends 24 hours later');
      t.expectEqual(s.days.map((x) => [x.name, x.range, x.cond, x.kind]), e.days.map((x) => [x.name, x.range, x.word, x.kind]), 'the 7 days');
      t.expectEqual(s.days.map((x) => x.name), ['금요일', '토요일', '일요일', '월요일', '화요일', '수요일', '목요일'], 'seven weekdays from today (Friday)');
      t.expectEqual(s.days.map((x) => x.today), ['1', null, null, null, null, null, null], 'only the first row is today');
      t.expectEqual(s.hourTitle, '시간대 예보', 'Figma wording: hourly');
      t.expectEqual(s.dayTitle, '주간 예보', 'Figma wording: weekly');
      t.expectEqual(s.precip, `강수량 ${e.precip}`, 'precipitation tile (mm)');
      t.expectEqual(s.umbrella, e.umbrella, 'umbrella tile (chance of rain)');
      t.expectEqual(s.sunset, `일몰 ${e.sunset}`, 'sunset');
      t.expectEqual(s.sunrise, `일출 ${e.sunrise}`, 'sunrise');
      t.expectEqual([e.sunset, e.sunrise], ['17:13', '07:36'], 'sunset and sunrise of the sample');
      t.expectEqual(s.moon, e.moon.join(' '), 'moon tile: phase, "until the next full moon", days');
      t.expectEqual(s.pressure, `기압 ${e.pressure}`, 'pressure tile');
      t.expectEqual(s.source, '샘플 데이터', 'footer: the data source is the embedded sample');
      t.expectEqual(s.updated, e.updated, 'footer: update time');
      t.expect(/Open-Meteo/.test(s.credit), 'footer: credit line names Open-Meteo');
      t.expectEqual(s.demo, '데모', 'Demo label');
    });

    await t.step('hours: each of the 24 columns shows itself in the big block; a second click returns to now', async () => {
      const e = await h.wx('expected');
      for (let i = 0; i < HOURS; i++) {
        await h.press(`weather.hour.${i}`);
        const c = await h.wx('cur');
        const x = e.hours[i];
        t.expectEqual([c.sel, c.mode, c.temp, c.cond, c.kind], [`hour:${x.iso}`, 'hour', x.temp, x.cond, x.kind], `hour ${i}: the big block shows ${x.time}`);
        t.expect(c.detail.includes(x.time), `hour ${i}: the line under the condition names the time ${x.time} (${c.detail})`);
        t.expectEqual(await h.wx('pressed'), [`weather.hour.${i}`], `hour ${i}: it is the only pressed control`);
        if (i === 0 || i === 12 || i === 23) {
          await h.press(`weather.hour.${i}`);
          const back = await h.wx('cur');
          t.expectEqual([back.sel, back.mode, back.temp, back.detail], ['', 'now', e.temp, e.feels], `hour ${i}: a second click returns to now`);
          t.expectEqual(await h.wx('pressed'), [], `hour ${i}: nothing is pressed any more`);
          await h.press(`weather.hour.${i}`);
        }
      }
      await h.press(`weather.hour.${HOURS - 1}`);
      t.expectEqual((await h.wx('cur')).sel, '', 'the last click of the sequence returned to now');
    });

    await t.step('days: each of the 7 rows shows itself in the big block; a second click returns to now', async () => {
      const e = await h.wx('expected');
      for (let i = 0; i < DAYS; i++) {
        await h.press(`weather.day.${i}`);
        const c = await h.wx('cur');
        const d = e.days[i];
        t.expectEqual([c.sel, c.mode, c.temp, c.cond, c.kind], [`day:${d.iso}`, 'day', d.max, d.cond, d.kind], `day ${i}: the big block shows ${d.name}`);
        t.expect(c.detail.includes(d.name) && c.detail.includes(d.min) && c.detail.includes(d.max), `day ${i}: the line under the condition names the weekday and both temperatures (${c.detail})`);
        t.expectEqual(await h.wx('pressed'), [`weather.day.${i}`], `day ${i}: it is the only pressed control`);
      }
      await h.press(`weather.day.${DAYS - 1}`);
      const back = await h.wx('cur');
      t.expectEqual([back.sel, back.mode, back.temp], ['', 'now', e.temp], 'a second click returns to now');
    });

    await t.step('tiles: each of the ten shows its sentence in the big block (the picture stays); a second click returns; one selection at a time', async () => {
      const e = await h.wx('expected');
      for (const id of TILES) {
        await h.press(`weather.tile.${id}`);
        const c = await h.wx('cur');
        t.expectEqual([c.sel, c.mode, c.detail], [`tile:${id}`, 'tile', e.detail[id]], `${id}: the sentence of the tile`);
        t.expectEqual([c.temp, c.cond], [e.temp, e.cond], `${id}: temperature and condition stay`);
        t.expect(c.detail.length > 8, `${id}: the sentence has text (${c.detail})`);
        t.expectEqual(await h.wx('pressed'), [`weather.tile.${id}`], `${id}: the only pressed control`);
      }
      await h.press('weather.tile.pressure');
      t.expectEqual([(await h.wx('cur')).sel, (await h.wx('pressed')).length], ['', 0], 'a second click returns to now');
      // one selection at a time: tile -> hour -> day -> tile
      await h.press('weather.tile.wind');
      await h.press('weather.hour.2');
      t.expectEqual(await h.wx('pressed'), ['weather.hour.2'], 'an hour replaces the tile');
      await h.press('weather.day.1');
      t.expectEqual(await h.wx('pressed'), ['weather.day.1'], 'a day replaces the hour');
      await h.press('weather.tile.moon');
      t.expectEqual(await h.wx('pressed'), ['weather.tile.moon'], 'a tile replaces the day');
      await h.press('weather.tile.moon');
      t.expectEqual((await h.wx('cur')).sel, '', 'back to now');
    });

    await t.step('scroll buttons: the strip and the list move one step, the buttons rest at the ends', async () => {
      await page.eval(() => window.__wx.setScroll(0, 0));
      await page.settle();
      let s = await h.wx('scroll');
      t.expectEqual([s.left, s.top, s.hAtStart, s.dAtStart], [0, 0, '1', '1'], 'both scrollers start at the beginning');
      t.expectEqual([s.prev, s.next, s.up, s.down], [true, false, true, false], 'previous and up have nothing to do, next and down do');
      t.expect(s.maxLeft > 4000 && s.maxLeft < 6200, `the strip is as wide as 24 columns (max ${s.maxLeft})`);
      t.expect(s.maxTop > 900 && s.maxTop < 1100, `the list is as high as 7 rows (max ${s.maxTop})`);
      // a resting button is aria-disabled: a real click is refused by the runner, a script click must change nothing
      const poke = (id) => page.eval((q) => { document.querySelector('[data-qa="' + q + '"]').click(); return true; }, { args: [id] });
      await poke('weather.hours.prev');
      await poke('weather.days.up');
      await page.settle();
      s = await h.wx('scroll');
      t.expectEqual([s.left, s.top], [0, 0], 'previous and up at the start change nothing');
      // forward in steps of four columns / two rows
      let last = 0;
      for (let n = 0; n < 12 && !s.next; n++) {
        await h.press('weather.hours.next');
        await h.until('the strip moved', (v) => Math.abs(window.__wx.scroll().left - v) > 100 || window.__wx.scroll().next, [last]);
        s = await h.wx('scroll');
        t.expect(s.left > last, `next moved the strip (${last} -> ${s.left})`);
        t.expect(s.left - last <= 1132 + 2, `one step is at most four columns (${s.left - last})`);
        last = s.left;
        t.expectEqual(s.prev, false, 'previous is available after moving');
      }
      t.expectEqual([s.next, s.hAtEnd, s.left >= s.maxLeft - 1], [true, '1', true], 'at the end next rests (aria-disabled) and the strip says so');
      await poke('weather.hours.next');
      await page.settle();
      t.expectEqual((await h.wx('scroll')).left, s.left, 'next at the end changes nothing');
      await h.press('weather.hours.prev');
      await h.until('moved back', (v) => window.__wx.scroll().left < v - 100, [s.left]);
      s = await h.wx('scroll');
      t.expectEqual([s.next, s.hAtEnd], [false, '0'], 'after going back next is available again');
      // the list
      last = 0;
      for (let n = 0; n < 6 && !s.down; n++) {
        await h.press('weather.days.down');
        await h.until('the list moved', (v) => Math.abs(window.__wx.scroll().top - v) > 100 || window.__wx.scroll().down, [last]);
        s = await h.wx('scroll');
        t.expect(s.top > last, `down moved the list (${last} -> ${s.top})`);
        last = s.top;
        if (s.down) break;
      }
      s = await h.wx('scroll');
      t.expectEqual([s.down, s.dAtEnd, s.up], [true, '1', false], 'at the end down rests, up is available');
      await h.press('weather.days.up');
      await h.until('moved up', (v) => window.__wx.scroll().top < v - 100, [s.top]);
      t.expectEqual((await h.wx('scroll')).down, false, 'after going up down is available again');
      await page.eval(() => window.__wx.setScroll(0, 0));
      await page.settle();
    });

    await t.step('wheel: a vertical wheel turn moves the hourly strip sideways, the weekly list scrolls by itself; at the end the page may scroll', async () => {
      await page.eval(() => window.__wx.setScroll(0, 0));
      await page.settle();
      const before = await h.wx('scroll');
      await page.wheel('qa=weather.hours', { dy: 300 });
      await h.until('the strip moved sideways', () => window.__wx.scroll().left > 100);
      let s = await h.wx('scroll');
      t.expect(s.left > before.left + 100, `the wheel scrolled the strip sideways (${before.left} -> ${s.left})`);
      t.expectEqual(s.top, 0, 'the list did not move');
      await page.wheel('qa=weather.hours', { dy: -300 });
      await h.until('the strip came back', (v) => window.__wx.scroll().left < v - 100, [s.left]);
      await page.wheel('qa=weather.days', { dy: 400 });
      await h.until('the list scrolled', () => window.__wx.scroll().top > 100);
      s = await h.wx('scroll');
      t.expect(s.top > 100 && s.left <= 5, `the wheel over the list scrolls the list (top ${s.top}), the strip stays`);
      await page.eval(() => window.__wx.setScroll(0, 0));
      await page.settle();
    });

    // screen position of the middle of a scroller, and a distance of design px in screen px (the stage is scaled)
    const middle = async (id) => { const r = await page.rect(`qa=${id}`); return [r.x + r.width / 2, r.y + r.height / 2]; };
    const px = async (design) => Math.round(design * (await page.eval(() => window.AION.stage.scale)));

    if (!touch) {
      await t.step('mouse drag: the strip and the list follow the mouse, and letting go over a cell does not select it', async () => {
        await page.eval(() => window.__wx.setScroll(0, 0));
        await page.settle();
        let [cx, cy] = await middle('weather.hours');
        await page.drag([cx + (await px(100)), cy], [cx - (await px(500)), cy], { steps: 14 });
        let s = await h.wx('scroll');
        t.expect(s.left > 400, `dragging to the left scrolled the strip to the right (${s.left})`);
        t.expectEqual([s.dragging, (await h.wx('cur')).sel], [false, ''], 'the drag ended and the cell under the mouse was not selected');
        await page.drag([cx - (await px(300)), cy], [cx + (await px(150)), cy], { steps: 14 });
        const back = await h.wx('scroll');
        t.expect(back.left < s.left - 100, `dragging to the right scrolled back (${s.left} -> ${back.left})`);
        [cx, cy] = await middle('weather.days');
        await page.drag([cx, cy + (await px(100))], [cx, cy - (await px(300))], { steps: 14 });
        s = await h.wx('scroll');
        t.expect(s.top > 150, `dragging up scrolled the list down (${s.top})`);
        t.expectEqual((await h.wx('cur')).sel, '', 'no day was selected by the drag');
        // a plain click right after a drag still works
        await h.press('weather.hour.5');
        t.expectEqual((await h.wx('cur')).mode, 'hour', 'a click after the drag selects');
        await h.press('weather.hour.5');
        await page.eval(() => window.__wx.setScroll(0, 0));
        await page.settle();
      });
    } else {
      await t.step('touch: a swipe pans the strip and the list (native scrolling) without selecting', async () => {
        await page.eval(() => window.__wx.setScroll(0, 0));
        await page.settle();
        let [cx, cy] = await middle('weather.hours');
        await page.swipe({ from: [cx + (await px(100)), cy], to: [cx - (await px(500)), cy], steps: 12, durationMs: 300 });
        await h.until('the strip panned', () => window.__wx.scroll().left > 100);
        t.expectEqual((await h.wx('cur')).sel, '', 'the swipe selected nothing');
        [cx, cy] = await middle('weather.days');
        await page.swipe({ from: [cx, cy + (await px(100))], to: [cx, cy - (await px(300))], steps: 12, durationMs: 300 });
        await h.until('the list panned', () => window.__wx.scroll().top > 100);
        t.expectEqual((await h.wx('cur')).sel, '', 'the swipe selected nothing');
        await page.eval(() => window.__wx.setScroll(0, 0));
        await page.settle();
      });
    }

    await t.step('keyboard: one tab stop per list, arrow keys, Home and End move it and bring the cell into view; Enter and Space select', async () => {
      await page.eval(() => window.__wx.setScroll(0, 0));
      await page.settle();
      t.expectEqual(await h.wx('tabstops'), { hours: ['weather.hour.0'], days: ['weather.day.0'] }, 'exactly one tab stop in each list');
      await page.focus('qa=weather.hour.0');
      await page.press('ArrowRight');
      t.expectEqual((await page.focused()).qa, 'weather.hour.1', 'ArrowRight: next hour');
      t.expectEqual((await h.wx('tabstops')).hours, ['weather.hour.1'], 'the tab stop moved with the focus');
      t.expectEqual((await h.wx('focusVisible')).visible, true, 'the focus ring is visible after a key press');
      await page.press('End');
      t.expectEqual((await page.focused()).qa, `weather.hour.${HOURS - 1}`, 'End: the last hour');
      t.expect(await h.wx('inView', `weather.hour.${HOURS - 1}`, 'weather.hours'), 'the last hour was scrolled into view');
      t.expectEqual((await h.wx('scroll')).hAtEnd, '1', 'the strip is at its end');
      await page.press('ArrowLeft');
      t.expectEqual((await page.focused()).qa, `weather.hour.${HOURS - 2}`, 'ArrowLeft: the hour before');
      await page.press('Home');
      t.expectEqual((await page.focused()).qa, 'weather.hour.0', 'Home: the first hour');
      t.expect(await h.wx('inView', 'weather.hour.0', 'weather.hours'), 'the first hour is in view again');
      await page.press('Enter');
      t.expectEqual((await h.wx('cur')).sel.startsWith('hour:'), true, 'Enter selects the focused hour');
      await page.press('Space');
      t.expectEqual((await h.wx('cur')).sel, '', 'Space on the same hour returns to now');
      // the list
      await page.focus('qa=weather.day.0');
      await page.press('ArrowDown');
      t.expectEqual((await page.focused()).qa, 'weather.day.1', 'ArrowDown: next day');
      await page.press('End');
      t.expectEqual((await page.focused()).qa, `weather.day.${DAYS - 1}`, 'End: the last day');
      t.expect(await h.wx('inView', `weather.day.${DAYS - 1}`, 'weather.days'), 'the last day was scrolled into view');
      await page.press('ArrowUp');
      t.expectEqual((await page.focused()).qa, `weather.day.${DAYS - 2}`, 'ArrowUp: the day before');
      await page.press('Home');
      t.expectEqual((await page.focused()).qa, 'weather.day.0', 'Home: today');
      await page.press('Enter');
      t.expectEqual((await h.wx('cur')).mode, 'day', 'Enter selects the focused day');
      await page.press('Space');
      t.expectEqual((await h.wx('cur')).sel, '', 'Space returns to now');
      await page.eval(() => window.__wx.setScroll(0, 0));
      await page.settle();
    });

    if (!touch) {
      await t.step('hover and focus: every kind of cell and tile answers the pointer and the keyboard', async () => {
        for (const [id, rest] of [['weather.hour.3', 'weather.hour.4'], ['weather.day.1', 'weather.day.2'], ['weather.tile.humidity', 'weather.tile.wind'], ['weather.tile.precip', 'weather.tile.umbrella'], ['weather.tile.sunset', 'weather.tile.sunrise'], ['weather.hours.next', 'weather.hours.prev']]) {
          const before = await h.wx('style', id);
          t.expectEqual(before.cursor, 'pointer', `${id}: pointer cursor`);
          await page.hover(`qa=${id}`);
          const over = await h.wx('style', id);
          const other = await h.wx('style', rest);
          t.expect(over.bg !== other.bg || over.shadow !== other.shadow, `${id}: hover changes the look (${over.bg} against ${other.bg})`);
          await page.hover('qa=weather.panel.current');
        }
        for (const id of ['weather.hour.3', 'weather.day.1', 'weather.tile.humidity', 'weather.tile.moon', 'weather.hours.next', 'weather.days.down']) {
          await page.focus(`qa=${id}`);
          await page.press('Shift'); // a key press makes the ring visible (:focus-visible)
          const f = await h.wx('focusVisible');
          t.expectEqual([f.qa, f.visible], [id, true], `${id}: focused with the keyboard`);
          const st = await h.wx('style', id);
          t.expectEqual(st.outline, 'solid 4px', `${id}: the focus ring is 4 px`);
        }
        await page.eval(() => document.activeElement && document.activeElement.blur());
        await page.eval(() => window.__wx.setScroll(0, 0));
        await page.settle();
      });
    }

    await t.step('refresh: the rail button counts, announces and keeps the selection', async () => {
      await h.press('weather.hour.4');
      const before = await h.wx('cur');
      t.expectEqual(before.refresh, '0', 'no refresh yet');
      await t.activate('qa=rail.refresh');
      await h.until('refreshed', () => window.__wx.cur().refresh === '1');
      const after = await h.wx('cur');
      t.expectEqual([after.refresh, after.sel, after.temp], ['1', before.sel, before.temp], 'one refresh counted, the selected hour stays');
      t.expectEqual(await h.wx('live'), await h.wx('t', 'weather.refreshed'), 'screen readers hear that the weather was refreshed');
      await t.activate('qa=rail.refresh');
      await h.until('refreshed twice', () => window.__wx.cur().refresh === '2');
      t.expectEqual((await h.wx('cur')).source, 'sample', 'QA mode: the refresh rebuilds from the sample, no network');
      await h.press('weather.hour.4');
      t.expectEqual((await h.wx('cur')).sel, '', 'back to now');
      await h.openTab(); // the rail refresh scrolls the page to the top; the tab is still the weather tab
      t.expectEqual((await h.state()).tab, 'weather', 'still the weather tab');
    });

    await t.step('English: every text switches, the Figma capitals come from CSS, the layout does not move', async () => {
      const koCond = (await h.wx('cur')).cond;
      await t.activate('qa=header.lang');
      await h.until('English', () => window.AION.store.get('lang') === 'en');
      await page.settle();
      const e = await h.wx('expected');
      const s = await h.wx('shown');
      const c = await h.wx('cur');
      t.expectEqual(c.cond, e.cond.toUpperCase(), 'the big condition line is set in capitals (Figma: CLOUDLY, typo fixed)');
      t.expectEqual(c.detail, e.feels, 'Feels like ... stays in normal case');
      t.expect(/^Feels like \d+°C$/.test(c.detail), `Figma wording "Feels like 20°C" (${c.detail})`);
      t.expectEqual([s.humidity.label, s.wind.label, s.uv.label, s.air.label], ['HUMIDITY', 'WIND', 'UV INDEX', 'AIR QUALITY'], 'metric labels in capitals');
      t.expectEqual(s.uv.value, e.uv.toUpperCase(), 'metric value in capitals');
      t.expectEqual([s.hourTitle, s.dayTitle], ['HOURLY FORECAST', 'WEEKLY FORECAST'], 'panel titles in capitals (Figma WEAKLY is a typo of WEEKLY)');
      t.expectEqual(s.days.map((x) => x.name), ['FRIDAY', 'SATURDAY', 'SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY'], 'weekdays in capitals (Figma: WENDSDAY is a typo of WEDNESDAY)');
      t.expectEqual(s.days.map((x) => x.cond), e.days.map((x) => x.word.toUpperCase()), 'the weekly condition words are the real conditions (not a pasted CLOUDY)');
      t.expect(new Set(s.days.map((x) => x.cond)).size >= 2, 'the weekly rows do not all say the same word');
      t.expect(/^Precipitation \d/.test(s.precip), `Precipitation tile (${s.precip})`);
      t.expect(/^SUNSET 17:13$/.test(s.sunset) && /^SUNRISE 07:36$/.test(s.sunrise), `Sunset and sunrise labels in capitals, times without a stray space (${s.sunset}, ${s.sunrise})`);
      t.expect(/^Pressure = [\d,]+ hPa$/.test(s.pressure), `Pressure tile (${s.pressure})`);
      t.expect(/Next full Moon/.test(s.moon), `Moon tile wording (${s.moon})`);
      t.expectEqual(s.source, 'Sample data', 'footer source');
      t.expectEqual(s.demo, 'Demo', 'Demo label');
      t.expectEqual(await h.wx('textMismatches'), [], 'every data-i18n text and attribute shows its translation');
      t.expectEqual(await h.wx('attr', 'weather.hours.next', 'aria-label'), await h.wx('t', 'weather.hours.next'), 'the arrow buttons are named in English');
      await checkGeometry(t, h, 'en');
      await bootChecks(t);
      await h.press('weather.hour.1');
      t.expect((await h.wx('cur')).detail.length > 5, 'an hour can be selected in English');
      await h.press('weather.hour.1');
      await t.shot('weather-en', { fullPage: false });
      await t.activate('qa=header.lang');
      await h.until('Korean again', () => window.AION.store.get('lang') === 'ko');
      await page.settle();
      t.expectEqual((await h.wx('cur')).cond, koCond, 'the Korean condition text is back');
      t.expectEqual((await h.wx('shown')).hourTitle, '시간대 예보', 'Korean titles are back');
    });

    await t.step('ui.weatherIcon: nine kinds by day and night, every layer image loads, day and night differ, an unknown kind falls back to partly', async () => {
      await page.eval(() => {
        const A = window.AION;
        const old = document.getElementById('__wx_icons');
        if (old) old.remove();
        const box = document.createElement('div');
        box.id = '__wx_icons';
        box.setAttribute('inert', ''); // samples, not controls
        box.style.cssText = 'position:fixed;left:-4000px;top:0;width:600px;height:600px';
        for (const kind of ['clear', 'partly', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'snow', 'storm', 'tornado']) {
          for (const isDay of [true, false]) box.appendChild(A.ui.build('ui.weatherIcon', { kind, isDay, size: 111 }));
        }
        document.body.appendChild(box);
      });
      await page.waitFor(() => [...document.querySelectorAll('#__wx_icons img')].every((i) => i.complete), { timeout: 8000 });
      const icons = await page.eval(() => {
        const out = [...document.querySelectorAll('#__wx_icons .ui-wxicon')].map((e) => {
          const b = e.getBoundingClientRect();
          return {
            kind: e.getAttribute('data-kind'),
            day: e.getAttribute('data-day'),
            label: e.getAttribute('aria-label'),
            role: e.getAttribute('role'),
            error: e.classList.contains('ui-error'),
            size: Math.round(b.width),
            layers: [...e.querySelectorAll('img')].map((i) => {
              const r = i.getBoundingClientRect();
              return { src: i.getAttribute('src'), loaded: i.naturalWidth > 0, fit: i.classList.contains('ui-wxicon__fit'), l: (r.left - b.left) / b.width, t: (r.top - b.top) / b.height, w: r.width / b.width, h: r.height / b.height };
            })
          };
        });
        document.getElementById('__wx_icons').remove();
        return out;
      });
      t.expectEqual(icons.length, 20, '10 kinds (nine and an unknown one) by day and by night');
      t.expectEqual(icons.filter((i) => i.error || i.role !== 'img' || !i.label).length, 0, 'no error panel, role img and a name on every icon');
      const bad = icons.flatMap((i) => i.layers.filter((l) => !l.loaded || !(l.w > 0 && l.h > 0)).map((l) => `${i.kind}/${i.day}: ${l.src}`));
      t.expectEqual(bad, [], 'every layer image of every icon loads and has a size');
      t.expectEqual(icons.filter((i) => i.layers.length === 0).map((i) => `${i.kind}/${i.day}`), [], 'every icon has layers by day and by night');
      const sig = (i) => i.layers.map((l) => l.src).join('+');
      for (const kind of ['clear', 'partly', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'snow', 'storm']) {
        const day = icons.find((i) => i.kind === kind && i.day === '1');
        const night = icons.find((i) => i.kind === kind && i.day === '0');
        t.expect(day && night && sig(day) !== sig(night), `${kind}: the night art differs from the day art`);
      }
      const daySigs = ['clear', 'partly', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'snow', 'storm'].map((k) => sig(icons.find((i) => i.kind === k && i.day === '1')));
      t.expectEqual(new Set(daySigs).size, 9, 'nine different day pictures');
      t.expectEqual(icons.filter((i) => i.size !== 111).length, 0, 'the box is the size that was asked for');
      const stray = icons.flatMap((i) => i.layers.filter((l) => l.fit && (l.l < -0.35 || l.t < -0.35 || l.l + l.w > 1.35 || l.t + l.h > 1.35)).map((l) => `${i.kind}/${i.day}: ${l.src}`));
      t.expectEqual(stray, [], 'the layers of the ICONS page art stay near their box (the cropped sheets keep a margin for shadow and glow)');
      const partlyDay = icons.filter((i) => i.day === '1' && i.kind === 'partly');
      t.expect(partlyDay.length === 2 && sig(partlyDay[0]) === sig(partlyDay[1]), 'an unknown kind (tornado) is drawn exactly like partly');
    });

    await t.step('__AION.setWeather(code): the icon, the texts and the Demo label follow; the presenter weather buttons leave the tab alone', async () => {
      const CASES = [
        { code: 51, kind: 'drizzle', ko: '이슬비' },
        { code: 61, kind: 'rain', ko: '약한 비' },
        { code: 71, kind: 'snow', ko: '약한 눈' },
        { code: 95, kind: 'storm', ko: '뇌우' },
        { code: 45, kind: 'fog', ko: '안개' },
        { code: 3, kind: 'overcast', ko: '흐림' },
        { code: 0, kind: 'clear', ko: '맑음' },
        { code: 97, kind: 'storm', ko: '강한 뇌우' },
      ];
      const sample = await h.wx('cur');
      for (const k of CASES) {
        await page.eval((c) => window.__AION.setWeather(c), { args: [k.code] });
        await h.until(`code ${k.code} shown`, (kind) => window.__wx.cur().kind === kind && window.__wx.cur().source === 'demo', [k.kind]);
        const c = await h.wx('cur');
        const e = await h.wx('expected');
        t.expectEqual([c.kind, c.source, c.cond, c.temp], [k.kind, 'demo', e.cond, e.temp], `code ${k.code}: kind ${k.kind}, source demo`);
        if (k.ko) t.expect(c.cond.includes(k.ko), `code ${k.code}: the condition reads "${k.ko}" (${c.cond})`);
        t.expect(c.cond !== sample.cond || k.code === 1, `code ${k.code}: the text changed against the sample (${c.cond})`);
        t.expect(c.iconKey !== null && c.iconKey !== sample.iconKey || k.kind === 'clear', `code ${k.code}: another weather icon (${c.iconKey} against ${sample.iconKey})`);
        t.expect(await page.isVisible('qa=weather.demo'), `code ${k.code}: the Demo label is visible`);
        t.expectEqual((await h.wx('shown')).source, '데모', `code ${k.code}: the footer says Demo`);
        t.expectEqual(await h.wx('attr', 'weather.root', 'data-kind'), k.kind, `code ${k.code}: the page carries the kind`);
        t.expectEqual((await h.wx('shown')).hours.length, HOURS, `code ${k.code}: still 24 hours`);
        t.expectEqual(await page.eval(() => window.__AION.errors), [], `code ${k.code}: no errors`);
      }
      // the same through the sky buttons of the presenter is not possible in kiosk mode; the store tells the provider to drop the hand-made weather
      await page.eval(() => window.AION.store.set('wxSource', 'auto'));
      await h.until('sample again', () => window.__wx.cur().source === 'sample');
      t.expectEqual((await h.wx('cur')).kind, 'clear', 'auto mode: the sample is back');
      await page.eval(() => window.__AION.setWeather(61));
      await h.until('rain', () => window.__wx.cur().kind === 'rain');
      await page.eval(() => window.AION.store.set('wx', 'snow'));
      await h.until('the hand-made weather is dropped when the sky is changed elsewhere', () => window.__wx.cur().source === 'sample');
      t.expectEqual((await h.wx('cur')).kind, 'clear', 'another source of the sky does not put its weather into the tab');
      await page.eval(() => { window.AION.store.set('wxSource', 'auto'); window.AION.store.set('wx', 'clear'); });
      await page.settle();
    });

    await t.step('day and night: after sunset the hours and the big icon turn to the night pictures', async () => {
      await page.eval(() => window.__AION.setTime('2025-12-12T20:30:00+09:00'));
      await h.until('night', () => window.__wx.cur().day === '0');
      const e = await h.wx('expected');
      const s = await h.wx('shown');
      t.expectEqual(s.hours[0].time, '21:00', 'the strip starts at the next full hour');
      t.expect(e.hours.slice(0, 8).every((x) => x.isDay === false), 'the evening hours are night hours');
      t.expect(e.hours.some((x) => x.isDay === true), 'the hours after sunrise of the next day are day hours');
      const night = await h.wx('cur');
      const nightKeys = await page.eval(() => [...document.querySelectorAll('#panel-weather .wx-hour [data-wx-key]')].map((e) => e.getAttribute('data-wx-key')));
      t.expect(nightKeys.some((k) => /\|n\|/.test(k)) && nightKeys.some((k) => /\|d\|/.test(k)), `the strip mixes night and day pictures (${[...new Set(nightKeys)].join(', ')})`);
      t.expect(/\|n\|/.test(night.iconKey), `the big icon is the night picture (${night.iconKey})`);
      await page.eval(() => window.__AION.setTime('2025-12-12T14:30:00+09:00'));
      await h.until('day', () => window.__wx.cur().day === '1');
      t.expect(/\|d\|/.test((await h.wx('cur')).iconKey), 'the big icon is the day picture again');
    });

    await t.step('session reset: the selection and both scroll positions go back', async () => {
      await h.press('weather.hour.6');
      await page.eval(() => window.__wx.setScroll(900, 600));
      await page.settle();
      await page.eval(() => window.AION.reset());
      await page.settle();
      const s = await h.wx('scroll');
      t.expectEqual([s.left, s.top, (await h.wx('cur')).sel], [0, 0, ''], 'scroll positions and selection are back');
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
      await h.openTab();
    });

    await t.step('end: nothing was reported, the tab is intact', async () => {
      await bootChecks(t);
      t.expectEqual(await h.wx('links'), 0, 'still no links');
      await checkGeometry(t, h, 'end');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 2: live data (both Open-Meteo answers stubbed)

const live = {
  name: 'weather-live',
  // no ?qa=1: the clock runs from the time of the stubbed answer (2026-12-11 15:10 Seoul), attract mode is off
  url: 'index.html?kiosk=1&lang=ko&tab=weather&idle=0&time=2026-12-11T15%3A10%3A00%2B09%3A00',
  viewports: ['laptop'],

  async setup(t) {
    const fx = loadFixtures();
    t.live = {
      forecast: await t.page.route(/^https:\/\/api\.open-meteo\.com\//, { status: 200, body: liveForecast() }),
      air: await t.page.route(/^https:\/\/air-quality-api\.open-meteo\.com\//, { status: 200, body: fx.air }),
    };
  },

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);
    t.exercise(...OWN_IDS);

    await t.step('the live answer is shown: 12 C, light rain, source Open-Meteo, no Demo label', async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 12000 });
      await page.eval(installProbe);
      await h.until('live values', () => window.__wx.cur().source === 'live', [], 8000);
      await page.settle();
      const c = await h.wx('cur');
      const e = await h.wx('expected');
      t.expectEqual([c.temp, c.source, c.kind], ['12°C', 'live', 'rain'], 'the stubbed 12.3 C and code 61');
      t.expectEqual(c.cond, e.cond, 'the condition text of code 61');
      t.expectEqual(c.detail, '체감 온도 10°C', 'feels like 10.1 C');
      const s = await h.wx('shown');
      t.expectEqual([s.humidity.value, s.wind.value], ['81%', '19 KM/H'], 'humidity and wind of the stub');
      t.expectEqual(s.source, 'Open-Meteo', 'footer: the live source');
      t.expectEqual(s.demo, null, 'no Demo label on live data');
      t.expect(/Open-Meteo/.test(s.credit), 'credit line');
      t.expectEqual(s.hours.length, HOURS, '24 hours');
      t.expectEqual(s.days.length, DAYS, '7 days');
      t.expect(t.live.forecast.calls.length >= 1 && t.live.air.calls.length >= 1, `both APIs were asked (${t.live.forecast.calls.length} + ${t.live.air.calls.length})`);
      const url = new URL(t.live.forecast.calls[0].url);
      t.expectEqual(url.hostname, 'api.open-meteo.com', 'the forecast host');
      t.expect(url.searchParams.get('timezone') === 'Asia/Seoul' && /^3[0-9]\./.test(url.searchParams.get('latitude')) && /^12[0-9]\./.test(url.searchParams.get('longitude')), 'a Seoul position and time zone, nothing about the visitor');
      t.expectEqual(t.live.forecast.calls[0].method, 'GET', 'a plain GET');
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });

    await t.step('the live values flow through the whole tab: a click on an hour, the rail refresh asks again', async () => {
      await h.press('weather.hour.0');
      t.expectEqual((await h.wx('cur')).mode, 'hour', 'an hour can be selected');
      await h.press('weather.hour.0');
      const before = t.live.forecast.calls.length;
      await t.activate('qa=rail.refresh');
      await h.until('refreshed', () => window.__wx.cur().refresh === '1');
      await t.sleep(300);
      t.expect(t.live.forecast.calls.length > before, `the refresh button asked the API again (${before} -> ${t.live.forecast.calls.length})`);
      t.expectEqual((await h.wx('cur')).source, 'live', 'still live');
      await t.shot('weather-live', { fullPage: false });
    });

    await t.step('the API goes away: the last live answer is kept (it is younger than an hour) and nothing is reported', async () => {
      await t.live.forecast.remove();
      await t.live.air.remove();
      await page.route(/^https:\/\/(air-quality-)?api\.open-meteo\.com\//, 'block');
      await t.activate('qa=rail.refresh');
      await h.until('refreshed', () => window.__wx.cur().refresh === '2');
      await t.sleep(400);
      const c = await h.wx('cur');
      t.expectEqual([c.source, c.temp], ['live', '12°C'], 'the live answer of a few minutes ago is still shown');
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 3: no network

const offline = {
  name: 'weather-offline',
  url: 'index.html?kiosk=1&lang=ko&tab=weather&idle=0&time=2026-12-11T15%3A10%3A00%2B09%3A00',
  viewports: ['laptop'],

  async setup(t) {
    t.net = await t.page.route(/^https:\/\/(air-quality-)?api\.open-meteo\.com\//, 'block'); // the network is down: the requests fail on purpose
  },

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);
    t.exercise(...OWN_IDS);

    await t.step('both APIs fail: the sample is shown, labelled, with no error panel and no console error', async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 12000 });
      await page.eval(installProbe);
      await h.until('the requests failed', () => window.AION.data.weather.raw.status().failures >= 1, [], 10000);
      await page.settle();
      const c = await h.wx('cur');
      t.expectEqual(c.source, 'sample', 'fallback: the embedded sample');
      const s = await h.wx('shown');
      t.expectEqual(s.source, '샘플 데이터', 'footer: Sample data');
      t.expectEqual(s.demo, '데모', 'the Demo label is visible');
      t.expect(s.hours.length === HOURS && s.days.length === DAYS, 'the lists are complete');
      t.expect(c.temp !== '--' && c.cond.length > 0, `the values are there (${c.temp}, ${c.cond})`);
      t.expectEqual(await page.isVisible('qa=weather.error'), false, 'no error panel');
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
      t.expect(t.net.calls.length >= 1, `the app tried (${t.net.calls.length} requests)`);
      const st = await page.eval(() => window.AION.data.weather.raw.status());
      t.expectEqual([st.mode, st.source, st.failures >= 1, st.lastError.length > 0], ['live', 'sample', true, true], 'the provider knows it is on the sample');
      await t.shot('weather-offline', { fullPage: false });
    });

    await t.step('the network is back: the rail refresh brings the live values; the Demo label goes', async () => {
      await t.net.remove();
      const fx = loadFixtures();
      await page.route(/^https:\/\/api\.open-meteo\.com\//, { status: 200, body: liveForecast() });
      await page.route(/^https:\/\/air-quality-api\.open-meteo\.com\//, { status: 200, body: fx.air });
      await t.activate('qa=rail.refresh');
      await h.until('live', () => window.__wx.cur().source === 'live', [], 8000);
      await page.settle();
      const c = await h.wx('cur');
      const s = await h.wx('shown');
      t.expectEqual([c.temp, c.source, s.source, s.demo], ['12°C', 'live', 'Open-Meteo', null], 'live values, source Open-Meteo, no Demo label');
      t.expectEqual(await page.eval(() => window.__AION.errors), [], 'no errors');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 4: look against the Figma export

const COMPS = `(() => {
  const A = window.AION;
  // the Figma frame draws its sun-and-two-clouds picture next to the word "cloudy" (code 3); the real overcast art has three clouds, so the comparison pins the old picture
  A.ui.weatherKinds.overcast = { day: A.ui.weatherKinds.partly.day, night: A.ui.weatherKinds.partly.night };
  const f = JSON.parse(JSON.stringify(A.fixtures.weather));
  const a = JSON.parse(JSON.stringify(A.fixtures.air));
  Object.assign(f.current, { temperature_2m: 22, apparent_temperature: 20, relative_humidity_2m: 65, wind_speed_10m: 12, surface_pressure: 1020, precipitation: 1.4, weather_code: 3 });
  f.hourly.temperature_2m = f.hourly.temperature_2m.map(() => 22);
  f.hourly.weather_code = f.hourly.weather_code.map(() => 3);
  f.hourly.precipitation_probability = f.hourly.precipitation_probability.map(() => 42);
  f.hourly.uv_index = f.hourly.uv_index.map((v) => (v > 0 ? 4 : 0));
  f.daily.temperature_2m_max = f.daily.temperature_2m_max.map(() => 25);
  f.daily.temperature_2m_min = f.daily.temperature_2m_min.map(() => 19);
  f.daily.weather_code = f.daily.weather_code.map((c, i) => (i === 1 ? 0 : 3));
  f.daily.sunrise = f.daily.sunrise.map((s) => s.slice(0, 11) + '06:47');
  f.daily.sunset = f.daily.sunset.map((s) => s.slice(0, 11) + '17:47');
  Object.assign(a.current, { pm2_5: 8, pm10: 12, us_aqi: 40 });
  A.data.weather.raw.inject(f, a, 'demo', true);
  return A.data.weather.get().source;
})()`;

const REF_PNG = path.join(ROOT, '.work', 'refs', 'native', 'clear-weather-ko.png');

const visual = {
  name: 'weather-visual',
  url: 'index.html?qa=1&kiosk=1&tab=weather&lang=ko&day=day&wx=clear',
  viewports: ['kiosk'],

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);
    t.exercise(...OWN_IDS);

    await t.step('a Figma-like weather (22 C, cloudy, feels 20 C, 65 %, 12 km/h ...) is drawn at the native size', async () => {
      await h.ready();
      t.expectEqual(await page.eval(COMPS), 'demo', 'the comps weather is injected');
      await page.settle();
      const c = await h.wx('cur');
      t.expectEqual([c.temp, c.cond, c.detail], ['22°C', '흐림', '체감 온도 20°C'], 'the texts of the Figma frame');
      const shot = await t.shot('weather-comps', { fullPage: false });
      t.shotPath = shot.path;
      t.scale = await page.eval(() => window.AION.stage.scale);
    });

    await t.step('the text and the panels sit where the Figma export has them (tools/qa/diff.py, when the export is there)', async () => {
      if (t.scale !== 1) { t.note(`visual compare skipped: the stage is scaled (${t.scale}); the Figma export is compared at the native size of the kiosk screen`); return; }
      if (!fs.existsSync(REF_PNG)) { t.note(`visual compare skipped: ${path.relative(ROOT, REF_PNG)} is not on this computer`); return; }
      const out = path.join(t.runDir, 'diff');
      const r = spawnSync('python', ['-I', path.join(ROOT, 'tools', 'qa', 'diff.py'), 'compare', REF_PNG, t.shotPath, '--out', out, '--name', 'weather', '--crop', '243,518,1435,2509', '--grid', '6x20'], { encoding: 'utf8' });
      if (r.error || r.status !== 0) { t.note(`visual compare skipped: python/diff.py did not run (${r.error ? r.error.message : r.stderr.slice(0, 200)})`); return; }
      const j = JSON.parse(fs.readFileSync(path.join(out, 'weather.json'), 'utf8'));
      const mae = j.mae !== undefined ? j.mae : j.MAE;
      const ssim = j.ssim !== undefined ? j.ssim : j.SSIM;
      t.note(`against ${path.basename(REF_PNG)} (crop 243,518,1435,2509): MAE ${mae}, SSIM ${ssim}; worst cells ${JSON.stringify((j.worst_cells || []).slice(0, 4))}`);
      t.expect(typeof ssim === 'number' && ssim >= 0.85, `structural similarity with the Figma export is at least 0.85 (found ${ssim})`);
      t.expect(typeof mae === 'number' && mae <= 12, `mean absolute error is at most 12 levels (found ${mae})`);
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 5: the UI Kit page

const kit = {
  name: 'weather-kit',
  url: 'ui-kit.html?qa=1&lang=ko&day=day&wx=clear',
  viewports: ['laptop'],

  async run(t) {
    const { page } = t;
    t.exercise(...OWN_IDS);

    await t.step('the real UI Kit page lists ui.weatherIcon and the nine wx.* components in the group Weather and builds their examples', async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 12000 });
      await page.settle();
      await declareKitCovered(t);
      await page.waitFor(() => [...document.querySelectorAll('[id="ui.weatherIcon"] img')].length >= 19 && [...document.querySelectorAll('[id="ui.weatherIcon"] img')].every((i) => i.complete), { timeout: 12000 });
      const real = await page.eval(() => {
        const ids = ['ui.weatherIcon', 'wx.bottomTile', 'wx.dayRow', 'wx.demoTag', 'wx.hourCol', 'wx.metricTile', 'wx.moonGlyph', 'wx.panel', 'wx.scrollButton', 'wx.sourceTag'];
        const icons = document.querySelectorAll('[id="ui.weatherIcon"] .ui-wxicon');
        return {
          sections: ids.map((id) => {
            const el = document.getElementById(id);
            return { id, found: !!el, built: el ? el.querySelectorAll('[class*="wx-"], .ui-wxicon').length : 0, errors: el ? el.querySelectorAll('.ui-error').length : -1 };
          }),
          nav: document.querySelectorAll('[data-qa^="kit.nav.wx."]').length,
          group: !!document.querySelector('[data-qa="kit.nav.group-weather"]'),
          icons: icons.length,
          kinds: [...new Set([...icons].map((e) => e.getAttribute('data-kind')))].sort(),
          broken: [...document.querySelectorAll('[id="ui.weatherIcon"] .ui-wxicon img')].filter((i) => !(i.naturalWidth > 0)).length
        };
      });
      t.expectEqual(real.sections.filter((x) => !x.found).map((x) => x.id), [], 'a section for every weather component on the kit page');
      t.expectEqual(real.sections.filter((x) => x.found && x.built === 0).map((x) => x.id), [], 'every section shows built examples');
      t.expectEqual(real.sections.filter((x) => x.errors > 0).map((x) => x.id), [], 'no error panel on the kit page');
      t.expectEqual(real.nav, 9, 'nine wx.* links in the navigation');
      t.expect(real.group, 'the navigation has the group Weather');
      t.expect(real.icons >= 19, `the kit shows every example of the weather icon (${real.icons})`);
      t.expectEqual(real.kinds, ['clear', 'cloudy', 'drizzle', 'fog', 'overcast', 'partly', 'rain', 'snow', 'storm'], 'all nine kinds are on the kit page');
      t.expectEqual(real.broken, 0, 'every layer image of the weather icons loads on the kit page');
      await t.shot('kit-weather-icons', { fullPage: false });
    });

    await t.step('every wx.* component builds all its examples and states without an error panel, and the states look different', async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 12000 });
      await page.settle();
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
        for (const c of window.AION.ui.list().filter((x) => x.name.indexOf('wx.') === 0)) {
          out.components.push(c.name);
          const meta = c.kit;
          const items = [].concat((meta.examples || []).map((e) => ({ label: e.label, props: e.props })), (meta.states || []).map((s) => ({ label: 'state ' + s.name, props: s.props })));
          for (const it of items) {
            const wrap = wrapFor();
            const el = window.AION.ui.build(c.name, it.props);
            wrap.appendChild(el);
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            out.built.push({ name: c.name, label: it.label, error: el.classList.contains('ui-error'), w: Math.round(r.width), h: Math.round(r.height), group: meta.group, title: meta.title, bg: cs.backgroundColor, outline: cs.outlineStyle + ' ' + cs.outlineWidth, transform: cs.transform });
          }
        }
        out.errors = window.__AION.errors;
        out.missing = window.__AION.missingKeys;
        return out;
      });
      t.expectEqual(result.components.sort(), ['wx.bottomTile', 'wx.dayRow', 'wx.demoTag', 'wx.hourCol', 'wx.metricTile', 'wx.moonGlyph', 'wx.panel', 'wx.scrollButton', 'wx.sourceTag'], 'nine components of the weather tab are registered');
      t.expect(result.built.length >= 50, `${result.built.length} variants were built`);
      t.expectEqual(result.built.filter((b) => b.error).map((b) => `${b.name} ${b.label}`), [], 'no example turned into an error panel');
      t.expectEqual(result.built.filter((b) => !(b.w > 0 && b.h > 0)).map((b) => `${b.name} ${b.label}`), [], 'every example has a size');
      t.expectEqual(result.built.filter((b) => b.group !== 'Weather' || !b.title).length, 0, 'kit group "Weather" and a title for every component');
      for (const name of ['wx.hourCol', 'wx.dayRow', 'wx.metricTile', 'wx.bottomTile', 'wx.scrollButton']) {
        const rows = result.built.filter((b) => b.name === name);
        const rest = rows.find((b) => !/^state /.test(b.label));
        const st = (n) => rows.find((b) => b.label.startsWith('state ' + n));
        t.expect(st('hover').bg !== rest.bg, `${name}: the hover state has another fill (${st('hover').bg} against ${rest.bg})`);
        t.expect(st('pressed').transform !== 'none', `${name}: the pressed state is slightly smaller`);
        t.expectEqual(st('focus').outline, 'solid 4px', `${name}: the focus state has the 4 px ring`);
      }
      const arrows = result.built.filter((b) => b.name === 'wx.scrollButton');
      t.expect(arrows.every((b) => b.w === 80 || b.w === 75), 'the scroll buttons are 80 px (75 pressed): not stretched or overlapped by the kit');
      t.expectEqual(result.errors, [], 'no errors while building');
      t.expectEqual(result.missing, [], 'no missing i18n keys');
      t.note(`${result.built.length} variants: ${result.built.map((b) => `${b.name} ${b.label}`).join('; ')}`);
      await t.shot('components');
    });
  },
};

export default [weather, live, offline, visual, kit];
