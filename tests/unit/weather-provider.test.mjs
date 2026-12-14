// AION.data.weather (js/data/weather.js): the provider behind the weather tab and the header icon.
// Live answers, the 6 s timeout, every kind of failure falling back to the embedded sample without a console error, retry and refresh timing,
// QA mode never touching the network, the hand-made weather of __AION.setWeather and when it ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const FILES = ['namespace', 'dom', 'store', 'i18n', 'clock', 'registries', 'derive', 'js/i18n/weather.js', 'js/data/weather-fixture.js', 'js/data/weather.js'];
const fresh = () => createSandbox({ files: FILES, extra: { AbortController } });

// The embedded sample is the real answer of 2026-12-11: at this moment a live answer needs no shifting.
const LIVE_NOW = Date.parse('2026-12-11T15:10:00+09:00');
const QA_NOW = '2025-12-12T14:30:00+09:00';

const flush = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const clone = (o) => JSON.parse(JSON.stringify(o));
const okJson = (o) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(clone(o)) });
const never = () => new Promise(() => {});

/** A fetch whose answer is chosen per call: handler(url, call number starting at 1, init). */
function fakeFetch(handler) {
  const calls = [];
  const fn = (url, init) => { calls.push({ url, init, signal: init && init.signal }); return handler(url, calls.length, init); };
  fn.calls = calls;
  return fn;
}

function setup({ fetch, now = LIVE_NOW, qa = false } = {}) {
  const sb = fresh();
  const clock = { ms: now };
  const provider = sb.AION.data.createWeatherProvider({ now: () => new Date(clock.ms), qa: () => qa, fetch });
  const answers = { forecast: sb.AION.fixtures.weather, air: sb.AION.fixtures.air };
  return { sb, clock, provider, answers };
}

const isForecast = (url) => String(url).startsWith('https://api.open-meteo.com/');
const isAir = (url) => String(url).startsWith('https://air-quality-api.open-meteo.com/');

test('a live refresh asks both hosts once, with the documented parameters, an abort signal and no cookies/headers', async () => {
  let ctx;
  const fetch = fakeFetch((url) => (isForecast(url) ? okJson(ctx.answers.forecast) : okJson(ctx.answers.air)));
  ctx = setup({ fetch });
  const snap = plain(await ctx.provider.refresh());
  assert.equal(fetch.calls.length, 2);
  const urls = fetch.calls.map((c) => c.url);
  const f = urls.find(isForecast);
  const a = urls.find(isAir);
  assert.ok(f && a);
  assert.equal(f, `${ctx.sb.AION.data.weatherEndpoints.forecast}?${ctx.sb.AION.data.weatherEndpoints.forecastParams}`);
  assert.equal(a, `${ctx.sb.AION.data.weatherEndpoints.air}?${ctx.sb.AION.data.weatherEndpoints.airParams}`);
  for (const u of urls) {
    assert.ok(u.includes('latitude=37.5665') && u.includes('longitude=126.978') && u.includes('timezone=Asia%2FSeoul'), u);
    assert.ok(!/key|token|user|name|mail/i.test(u.split('?')[1]), 'no personal data in the url: ' + u);
  }
  for (const c of fetch.calls) {
    assert.ok(c.signal && typeof c.signal.aborted === 'boolean', 'an AbortController signal is passed');
    assert.deepEqual(Object.keys(c.init), ['signal'], 'nothing but the signal (no headers, no credentials)');
  }
  assert.equal(snap.source, 'live');
  assert.equal(snap.updatedISO, '2026-12-11T15:10:00+09:00');
  assert.equal(snap.tempC, 6.7);
  assert.equal(snap.pm25, 9.4, 'the air answer is part of the snapshot');
  assert.equal(snap.hourly[0].timeISO, '2026-12-11T16:00:00+09:00', 'a live answer is not shifted');
  assert.equal(ctx.provider.status().failures, 0);
  assert.deepEqual(ctx.sb.errors, []);
  assert.equal(ctx.sb.timers.pendingCount(), 0, 'the request timeouts are cleared when the answers arrive');
});

test('subscribers are told once per refresh; unsubscribing works; a throwing subscriber does not stop the others', async () => {
  let ctx;
  const fetch = fakeFetch((url) => okJson(isForecast(url) ? ctx.answers.forecast : ctx.answers.air));
  ctx = setup({ fetch });
  const seen = [];
  ctx.provider.subscribe(() => { throw new Error('a bad subscriber'); });
  const off = ctx.provider.subscribe((s) => seen.push(s.source));
  await ctx.provider.refresh();
  assert.deepEqual(seen, ['live']);
  off();
  await ctx.provider.refresh();
  assert.deepEqual(seen, ['live']);
  assert.equal(ctx.sb.errors.filter((e) => e.id === 'weather:listener').length, 2, 'the bad subscriber is reported (it is a bug of the subscriber), twice');
});

test('without an air answer the weather is still live (air values are null)', async () => {
  let ctx;
  const fetch = fakeFetch((url) => (isForecast(url) ? okJson(ctx.answers.forecast) : Promise.reject(new TypeError('Failed to fetch'))));
  ctx = setup({ fetch });
  const snap = plain(await ctx.provider.refresh());
  assert.equal(snap.source, 'live');
  assert.deepEqual([snap.pm25, snap.pm10, snap.aqi], [null, null, null]);
  assert.equal(ctx.provider.status().failures, 0, 'a missing air answer is not a failed refresh');
  assert.deepEqual(ctx.sb.errors, []);
});

test('failures fall back to the sample without a console error: HTTP error, network error, bad JSON, unusable answer', async () => {
  const cases = {
    'HTTP 500': () => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) }),
    'network error': () => Promise.reject(new TypeError('Failed to fetch')),
    'bad JSON': () => Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('Unexpected token <')) }),
    'an answer without values': () => okJson({ error: true, reason: 'nope' }),
    'a thrown fetch': () => { throw new TypeError('fetch is not available'); },
    'null answer': () => okJson(null),
  };
  for (const [name, answer] of Object.entries(cases)) {
    const fetch = fakeFetch(answer);
    const { sb, provider } = setup({ fetch, now: Date.parse(QA_NOW) });
    const snap = plain(await provider.refresh());
    assert.equal(snap.source, 'sample', name);
    assert.equal(snap.tempC, 6.7, name);
    assert.equal(snap.hourly[0].timeISO, '2025-12-12T15:00:00+09:00', `${name}: the sample is moved to the date of the clock`);
    assert.equal(provider.status().failures, 1, name);
    assert.ok(provider.status().lastError.length > 0, name);
    assert.deepEqual(sb.errors, [], `${name}: no reported error`);
    assert.deepEqual(sb.logs.error, [], `${name}: nothing on the console`);
    assert.deepEqual(sb.timers.delays(), [30000], `${name}: the next try in 30 s`);
  }
});

test('timeout: a request that never answers is aborted after 6 s and the sample is shown', async () => {
  const fetch = fakeFetch(() => never());
  const { sb, provider } = setup({ fetch, now: Date.parse(QA_NOW) });
  const done = provider.refresh();
  assert.deepEqual(sb.timers.delays(), [6000, 6000], 'one timeout per request');
  assert.equal(fetch.calls.every((c) => c.signal.aborted === false), true);
  sb.timers.runPending();
  const snap = plain(await done);
  assert.equal(snap.source, 'sample');
  assert.equal(fetch.calls.every((c) => c.signal.aborted === true), true, 'both requests were aborted');
  assert.match(provider.status().lastError, /timeout after 6000 ms/);
  assert.deepEqual(sb.errors, []);
});

test('retry: 30 s, 1 min, 2 min, then every 5 min; a success ends it and the next refresh is back to live', async () => {
  let fail = true;
  let ctx;
  const fetch = fakeFetch((url) => (fail ? Promise.reject(new TypeError('Failed to fetch')) : okJson(isForecast(url) ? ctx.answers.forecast : ctx.answers.air)));
  ctx = setup({ fetch });
  const waits = [];
  for (let i = 0; i < 6; i++) {
    await (i === 0 ? ctx.provider.refresh() : flush());
    waits.push(ctx.sb.timers.delays().filter((d) => d !== 6000)[0]);
    ctx.sb.timers.runPending(); // the retry timer fires: refresh() runs again
    await flush();
  }
  assert.deepEqual(waits, [30000, 60000, 120000, 300000, 300000, 300000]);
  assert.equal(ctx.provider.status().failures, 7, 'the first refresh and six retries failed');
  fail = false;
  ctx.sb.timers.runPending();
  await flush();
  assert.equal(ctx.provider.get().source, 'live');
  assert.equal(ctx.provider.status().failures, 0);
  assert.deepEqual(ctx.sb.timers.delays(), [], 'no retry timer is left');
  assert.deepEqual(ctx.sb.errors, []);
});

test('a live answer is kept for an hour when a refresh fails, then the sample takes over', async () => {
  let fail = false;
  let ctx;
  const fetch = fakeFetch((url) => (fail ? Promise.reject(new TypeError('Failed to fetch')) : okJson(isForecast(url) ? ctx.answers.forecast : ctx.answers.air)));
  ctx = setup({ fetch });
  assert.equal((await ctx.provider.refresh()).source, 'live');
  fail = true;
  ctx.clock.ms += 10 * 60 * 1000;
  assert.equal((await ctx.provider.refresh()).source, 'live', 'ten minutes later: still the last live answer');
  ctx.clock.ms += 49 * 60 * 1000; // 59 min after the answer
  assert.equal((await ctx.provider.refresh()).source, 'live', '59 minutes: still live');
  ctx.clock.ms += 2 * 60 * 1000; // 61 min
  assert.equal((await ctx.provider.refresh()).source, 'sample', 'older than an hour: the sample');
});

test('refresh calls that overlap share one request pair (the rail button pressed again and again)', async () => {
  let ctx;
  const fetch = fakeFetch((url) => okJson(isForecast(url) ? ctx.answers.forecast : ctx.answers.air));
  ctx = setup({ fetch });
  const a = ctx.provider.refresh();
  const b = ctx.provider.refresh();
  const c = ctx.provider.refresh();
  await Promise.all([a, b, c]);
  assert.equal(fetch.calls.length, 2);
  assert.equal(ctx.provider.status().requests, 2);
  await ctx.provider.refresh();
  assert.equal(fetch.calls.length, 4, 'after the first one is done the next refresh asks again');
});

test('refresh never rejects, even when everything is broken', async () => {
  const fetch = fakeFetch(() => { throw new Error('boom'); });
  const { provider, sb } = setup({ fetch });
  const snap = await provider.refresh();
  assert.ok(snap && snap.source === 'sample');
  assert.deepEqual(sb.errors, []);
});

test('QA mode never touches the network: refresh, start and the interval use the sample', async () => {
  const fetch = fakeFetch(() => { throw new Error('the network must not be used in QA mode'); });
  const { sb, provider } = setup({ fetch, now: Date.parse(QA_NOW), qa: true });
  provider.start();
  assert.equal((await provider.refresh()).source, 'sample');
  assert.equal(fetch.calls.length, 0);
  assert.deepEqual(sb.timers.delays(), [], 'no interval and no retry timer in QA mode');
  assert.equal(provider.status().mode, 'qa');
  assert.equal(provider.status().requests, 0);
  provider.stop();
});

test('start (live mode): a first refresh at once, then every 10 minutes; stop() ends the timers; start twice does nothing twice', async () => {
  let ctx;
  const fetch = fakeFetch((url) => okJson(isForecast(url) ? ctx.answers.forecast : ctx.answers.air));
  ctx = setup({ fetch });
  ctx.provider.start();
  ctx.provider.start();
  await flush();
  assert.equal(fetch.calls.length, 2, 'one pair of requests');
  assert.deepEqual(ctx.sb.timers.delays(), [600000], 'the 10 minute interval');
  ctx.sb.timers.runPending(); // the interval fires
  await flush();
  assert.equal(fetch.calls.length, 4);
  ctx.provider.stop();
  assert.deepEqual(ctx.sb.timers.delays(), []);
  assert.equal(ctx.provider.status().started, false);
});

test('start on the UI kit page asks for no weather at all', async () => {
  const fetch = fakeFetch(() => { throw new Error('no network on the kit page'); });
  const { sb, provider } = setup({ fetch });
  sb.AION.page = 'kit';
  provider.start();
  await flush();
  assert.equal(fetch.calls.length, 0);
  assert.deepEqual(sb.timers.delays(), []);
  assert.equal(provider.get().source, 'sample');
});

test('get() follows the clock: isDay and the first hour move on, the same minute returns the same object', () => {
  const { provider, clock } = setup({ fetch: fakeFetch(never), now: Date.parse(QA_NOW), qa: true });
  const a = provider.get();
  assert.equal(provider.get(), a, 'cached within the minute');
  assert.equal(a.isDay, true);
  clock.ms += 20 * 1000;
  assert.equal(provider.get(), a, 'still the same minute');
  clock.ms = Date.parse('2025-12-12T22:00:00+09:00');
  const b = provider.get();
  assert.notEqual(b, a);
  assert.equal(b.isDay, false);
  assert.equal(b.hourly[0].timeISO, '2025-12-12T23:00:00+09:00');
  clock.ms = Date.parse('2026-01-01T00:00:30+09:00');
  assert.equal(provider.get().daily[0].dateISO, '2026-01-01', 'over the change of the year');
});

test('the clock tick tells the subscribers when the hour or the sun changes, not on every second', () => {
  const sb = fresh();
  const { AION } = sb;
  const provider = AION.data.createWeatherProvider({ qa: () => true });
  AION.clock.set(QA_NOW, { freeze: true });
  const seen = [];
  provider.subscribe((s) => seen.push(`${s.isDay ? 'day' : 'night'} ${s.hourly[0].timeISO.slice(11, 16)}`));
  provider.start();
  AION.clock.set('2025-12-12T14:31:00+09:00', { freeze: true }); // a tick, the same hour
  AION.clock.set('2025-12-12T14:59:59+09:00', { freeze: true });
  assert.deepEqual(seen, []);
  AION.clock.set('2025-12-12T15:00:00+09:00', { freeze: true }); // the next hour
  AION.clock.set('2025-12-12T17:13:00+09:00', { freeze: true }); // sunset
  AION.clock.set('2025-12-12T22:00:00+09:00', { freeze: true });
  assert.deepEqual(seen, ['day 16:00', 'night 18:00', 'night 23:00']);
  provider.stop();
  AION.clock.set('2025-12-12T23:30:00+09:00', { freeze: true });
  assert.equal(seen.length, 3, 'stop() detaches the clock handler');
});

test('setOverride (the QA hook): a hand-made weather with fitting values, marked "demo"; null ends it', () => {
  const { provider, sb } = setup({ fetch: fakeFetch(never), now: Date.parse(QA_NOW), qa: true });
  const seen = [];
  provider.subscribe((s) => seen.push(s.source + ':' + s.code));
  const base = plain(provider.get());
  assert.equal(base.source, 'sample');
  provider.setOverride(61);
  let s = plain(provider.get());
  assert.deepEqual([s.source, s.code, s.kind, s.wx], ['demo', 61, 'rain', 'rain']);
  assert.ok(s.precipMm >= 1.4 && s.popPct >= 80 && s.humidity >= 85, JSON.stringify([s.precipMm, s.popPct, s.humidity]));
  assert.equal(s.tempC, base.tempC, 'the other numbers stay');
  assert.deepEqual(s.hourly, base.hourly, 'the forecast lists stay');
  provider.setOverride(71);
  s = plain(provider.get());
  assert.deepEqual([s.kind, s.wx], ['snow', 'snow']);
  assert.ok(s.tempC <= -1 && s.feelsC <= s.tempC, 'snow needs frost');
  provider.setOverride(97);
  s = plain(provider.get());
  assert.deepEqual([s.kind, s.wx], ['storm', 'storm']);
  assert.ok(s.windMs >= 8);
  provider.setOverride(45);
  assert.ok(plain(provider.get()).humidity >= 95);
  provider.setOverride(0);
  assert.ok(plain(provider.get()).popPct <= 10);
  provider.setOverride(0); // the same again: nothing to tell
  provider.setOverride(null);
  assert.equal(provider.get().source, 'sample');
  assert.deepEqual(seen, ['demo:61', 'demo:71', 'demo:97', 'demo:45', 'demo:0', 'sample:1']);
  provider.setOverride('x');
  provider.setOverride(NaN);
  assert.equal(provider.get().source, 'sample', 'junk is ignored');
  assert.deepEqual(sb.errors, []);
});

test('the hand-made weather ends when the weather mode goes back to auto or another mode is chosen', () => {
  const sb = fresh();
  const { AION } = sb;
  const provider = AION.data.createWeatherProvider({ qa: () => true });
  AION.clock.set(QA_NOW, { freeze: true });
  provider.start();
  const mode = () => `${provider.get().source}:${provider.get().code}`;

  AION.derive.setWx('rain'); // what __AION.setWeather(61) does first
  provider.setOverride(61);
  assert.equal(mode(), 'demo:61');
  AION.store.set('wx', 'rain');
  assert.equal(mode(), 'demo:61', 'the same mode again does not end it');

  AION.store.set('wx', 'snow'); // the presenter chose another mode
  assert.equal(mode(), 'sample:1');

  AION.derive.setWx('storm');
  provider.setOverride(95);
  assert.equal(mode(), 'demo:95');
  AION.store.set('wxSource', 'auto'); // reset / the presenter's "auto"
  assert.equal(mode(), 'sample:1');

  provider.setOverride(96);
  assert.equal(AION.store.get('wxSource'), 'auto');
  AION.store.set('wxSource', 'manual');
  assert.equal(mode(), 'demo:96', 'manual does not end it');
  provider.stop();
  AION.store.set('wxSource', 'auto');
  assert.equal(mode(), 'demo:96', 'a stopped provider no longer watches the store');
});

test('the derive module follows the provider in auto mode (sample code 1: clear) and the hand-made weather in manual mode', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.clock.set(QA_NOW, { freeze: true });
  const raw = AION.data.weather.raw;
  raw.start();
  AION.derive.init();
  assert.equal(AION.store.get('wx'), 'clear');
  assert.equal(AION.store.get('daypart'), 'day');
  AION.derive.setWx('snow');
  raw.setOverride(71);
  assert.equal(AION.store.get('wx'), 'snow');
  AION.clock.set('2025-12-12T22:00:00+09:00', { freeze: true });
  assert.equal(AION.store.get('daypart'), 'night', 'auto day mode: night after sunset');
  AION.store.set('wxSource', 'auto');
  assert.equal(AION.store.get('wx'), 'clear', 'back to the weather of the sample');
  assert.equal(raw.get().source, 'sample');
  raw.stop();
});

test('the registered provider: wrapped by the registry, raw is the real one, get() is a snapshot', () => {
  const { AION } = fresh();
  assert.ok(AION.data.has('weather'));
  assert.equal(AION.data.weather.name, 'weather');
  const raw = AION.data.weather.raw;
  assert.equal(typeof raw.setOverride, 'function');
  assert.equal(typeof raw.inject, 'function');
  const s = plain(AION.data.weather.get());
  assert.equal(s.source, 'sample');
  assert.equal(s.hourly.length, 24);
  assert.equal(s.daily.length, 7);
  assert.equal(AION.data.weather.get(), AION.data.weather.get());
});

test('get() never throws: a missing sample is reported once and refresh still resolves', async () => {
  const sb = fresh();
  const { AION } = sb;
  delete AION.fixtures.weather;
  const provider = AION.data.createWeatherProvider({ qa: () => true });
  assert.equal(provider.get(), undefined);
  assert.equal(provider.get(), undefined);
  assert.equal(await provider.refresh(), undefined);
  const reported = sb.errors.filter((e) => e.id === 'weather:build');
  assert.equal(reported.length, 1, 'reported once, not on every tick');
  assert.equal(AION.data.weather.get(), undefined, 'the registered provider answers nothing, too (the tab shows its error text)');
});

test('inject: an answer given by hand is used as it is (visual checks), with the source that was named', () => {
  const { provider, sb } = setup({ fetch: fakeFetch(never), now: LIVE_NOW, qa: true });
  const forecast = clone(sb.AION.fixtures.weather);
  forecast.current.temperature_2m = 22;
  forecast.current.apparent_temperature = 20;
  forecast.current.weather_code = 3;
  provider.inject(forecast, null, 'demo', false);
  const s = plain(provider.get());
  assert.deepEqual([s.source, s.tempC, s.feelsC, s.code, s.kind], ['demo', 22, 20, 3, 'overcast']);
  assert.equal(s.hourly[0].timeISO, '2026-12-11T16:00:00+09:00', 'no shifting when shift is false');
  assert.throws(() => provider.inject({ nope: 1 }), /no current values/);
  assert.equal(plain(provider.get()).tempC, 22, 'a bad injection changes nothing');
});

test('negative zero never reaches the data: -0.04 is 0, not -0', () => {
  const sb = fresh();
  const f = clone(sb.AION.fixtures.weather);
  f.current.temperature_2m = -0.04;
  f.current.apparent_temperature = -0.01;
  f.daily.temperature_2m_min[0] = -0.02;
  f.hourly.temperature_2m = f.hourly.temperature_2m.map((v) => (v === null ? v : -0.03));
  const s = sb.AION.data.buildWeatherSnapshot(f, null, { now: LIVE_NOW });
  for (const v of [s.tempC, s.feelsC, s.daily[0].minC, s.hourly[0].tempC]) assert.ok(Object.is(v, 0), String(v));
});
