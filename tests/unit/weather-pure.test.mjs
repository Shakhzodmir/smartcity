// The pure weather logic of js/data/weather.js: WMO code -> kind and sky mode, moon phase, UV / air-quality levels and labels, wind directions,
// and the snapshot that is built from an Open-Meteo answer (here: the embedded real sample, moved to the date of the clock).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const FILES = ['namespace', 'dom', 'store', 'i18n', 'clock', 'registries', 'derive', 'js/i18n/weather.js', 'js/data/weather-fixture.js', 'js/data/weather.js'];
const fresh = () => createSandbox({ files: FILES });

// The 29 codes of Open-Meteo (copy of .work/notes/wmo-codes.json: kind = the research kind, mode = the sky mode the core uses).
const WMO = {
  0: ['clear', 'clear'], 1: ['mostly_clear', 'clear'], 2: ['partly_cloudy', 'clear'], 3: ['overcast', 'overcast'],
  45: ['fog', 'overcast'], 48: ['fog', 'overcast'],
  51: ['drizzle', 'rain'], 53: ['drizzle', 'rain'], 55: ['drizzle', 'rain'], 56: ['freezing_drizzle', 'rain'], 57: ['freezing_drizzle', 'rain'],
  61: ['rain', 'rain'], 63: ['rain', 'rain'], 65: ['rain', 'rain'], 66: ['freezing_rain', 'rain'], 67: ['freezing_rain', 'rain'],
  71: ['snow', 'snow'], 73: ['snow', 'snow'], 75: ['snow', 'snow'], 77: ['snow_grains', 'snow'],
  80: ['rain_showers', 'rain'], 81: ['rain_showers', 'rain'], 82: ['rain_showers', 'rain'], 85: ['snow_showers', 'snow'], 86: ['snow_showers', 'snow'],
  95: ['thunderstorm', 'storm'], 96: ['thunderstorm_hail', 'storm'], 97: ['thunderstorm', 'storm'], 99: ['thunderstorm_hail', 'storm'],
};
const KIND_OF_RESEARCH_KIND = {
  clear: 'clear', mostly_clear: 'clear', partly_cloudy: 'partly', overcast: 'overcast', fog: 'fog',
  drizzle: 'drizzle', freezing_drizzle: 'drizzle', rain: 'rain', freezing_rain: 'rain', rain_showers: 'rain',
  snow: 'snow', snow_grains: 'snow', snow_showers: 'snow', thunderstorm: 'storm', thunderstorm_hail: 'storm',
};
const ICON_KINDS = ['clear', 'partly', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'snow', 'storm'];

test('weatherKind: every WMO code gets one of the nine icon kinds, the day part does not change it', () => {
  const { data } = fresh().AION;
  assert.equal(Object.keys(WMO).length, 29);
  for (const [code, [research]] of Object.entries(WMO)) {
    const kind = data.weatherKind(Number(code), true);
    assert.equal(kind, KIND_OF_RESEARCH_KIND[research], `code ${code} (${research})`);
    assert.ok(ICON_KINDS.includes(kind), `${code}: ${kind} is an icon kind`);
    assert.equal(data.weatherKind(Number(code), false), kind, `code ${code}: the kind is the same at night`);
  }
});

test('weatherKind: unknown, missing and odd codes are an overcast sky (never throws)', () => {
  const { data } = fresh().AION;
  for (const c of [4, 10, 44, 100, -1, null, undefined, NaN, 'x', {}]) assert.equal(data.weatherKind(c, true), 'overcast', String(c));
});

test('weatherWx: the sky mode of every WMO code matches the table (97 is a storm; the core derive.wxForCode misses it)', () => {
  const { data, derive } = fresh().AION;
  for (const [code, [, mode]] of Object.entries(WMO)) assert.equal(data.weatherWx(Number(code)), mode, `code ${code}`);
  assert.equal(data.weatherWx(97), 'storm');
  // derive.wxForCode(97) is 'clear' in the core (docs/REQUESTS.md, weather, 2026-12-14); both answers are fine here, the day the core agrees with the provider nothing breaks
  assert.ok(['clear', 'storm'].includes(derive.wxForCode(97)));
  for (const code of [95, 96, 99]) assert.equal(derive.wxForCode(code), data.weatherWx(code), `core and provider agree on code ${code}`);
  assert.equal(data.weatherWx(undefined), 'overcast');
  for (const code of Object.keys(WMO)) assert.ok(['clear', 'overcast', 'rain', 'snow', 'storm'].includes(data.weatherWx(Number(code))));
});

test('moonPhase: new moon, first quarter, full moon and last quarter of December 2025 (within about a day)', () => {
  const { data } = fresh().AION;
  const near = (iso, want, label) => {
    const m = data.moonPhase(new Date(iso));
    const diff = Math.min(Math.abs(m.phase - want), 1 - Math.abs(m.phase - want));
    assert.ok(diff < 0.035, `${label}: phase ${m.phase} should be near ${want}`);
    return m;
  };
  const full = near('2025-12-04T23:14:00Z', 0.5, 'full moon 4 Dec');
  assert.ok(full.illuminationPct >= 98, `illumination ${full.illuminationPct}`);
  assert.equal(full.name, 'full');
  const neu = near('2025-12-20T01:43:00Z', 0, 'new moon 20 Dec');
  assert.ok(neu.illuminationPct <= 2, `illumination ${neu.illuminationPct}`);
  assert.equal(neu.name, 'new');
  near('2025-12-27T04:09:00Z', 0.25, 'first quarter 27 Dec');
  near('2025-12-11T20:51:00Z', 0.75, 'last quarter 11 Dec');
  near('2000-01-06T18:14:00Z', 0, 'the reference new moon');
});

test('moonPhase: phase is in [0, 1), grows with time, illumination follows it, daysToFull counts down to the full moon', () => {
  const { data } = fresh().AION;
  let previous = null;
  for (let i = 0; i < 31; i++) {
    const m = data.moonPhase(Date.UTC(2025, 11, 1) + i * 86400000);
    assert.ok(m.phase >= 0 && m.phase < 1, `phase ${m.phase}`);
    assert.ok(m.illuminationPct >= 0 && m.illuminationPct <= 100);
    assert.ok(m.daysToFull >= 0 && m.daysToFull <= 30);
    assert.ok(data.moonNames.includes(m.name), m.name);
    if (previous !== null && m.phase > previous.phase) assert.ok(m.phase - previous.phase < 0.05, 'about 0.034 per day');
    previous = m;
  }
  const a = data.moonPhase(Date.UTC(2025, 11, 20)); // waxing after the new moon
  const b = data.moonPhase(Date.UTC(2025, 11, 25));
  assert.ok(a.daysToFull - b.daysToFull >= 4 && a.daysToFull - b.daysToFull <= 6, `${a.daysToFull} -> ${b.daysToFull}`);
  assert.deepEqual(plain(data.moonNames), ['new', 'waxingCrescent', 'firstQuarter', 'waxingGibbous', 'full', 'waningGibbous', 'lastQuarter', 'waningCrescent']);
});

test('moonPhase: accepts a Date, a number and an ISO string; the QA time of the Figma frames is a waning moon', () => {
  const { data } = fresh().AION;
  const iso = '2025-12-12T14:30:00+09:00';
  const a = plain(data.moonPhase(new Date(iso)));
  assert.deepEqual(plain(data.moonPhase(Date.parse(iso))), a);
  assert.deepEqual(plain(data.moonPhase(iso)), a);
  assert.ok(a.phase > 0.7 && a.phase < 0.8, `last quarter, phase ${a.phase}`);
  assert.equal(a.name, 'lastQuarter');
  assert.ok(a.daysToFull >= 21 && a.daysToFull <= 23, `${a.daysToFull} days to the full moon`);
});

test('uvLevel: the WHO bands', () => {
  const { data } = fresh().AION;
  const table = [[0, 'low'], [2.9, 'low'], [3, 'moderate'], [5.9, 'moderate'], [6, 'high'], [7.9, 'high'], [8, 'veryHigh'], [10.9, 'veryHigh'], [11, 'extreme'], [15, 'extreme']];
  for (const [v, want] of table) assert.equal(data.uvLevel(v), want, String(v));
  for (const v of [null, undefined, NaN, 'x']) assert.equal(data.uvLevel(v), 'none', String(v));
});

test('airLevel: Korean grades, the worse of PM2.5 and PM10 counts, nulls are skipped', () => {
  const { data } = fresh().AION;
  assert.equal(data.airLevel(9.4, 9.8), 'good', 'the sample of 2026-12-11');
  assert.equal(data.airLevel(15, 30), 'good');
  assert.equal(data.airLevel(15.1, 10), 'moderate');
  assert.equal(data.airLevel(10, 30.1), 'moderate');
  assert.equal(data.airLevel(35, 80), 'moderate');
  assert.equal(data.airLevel(36, 10), 'bad');
  assert.equal(data.airLevel(10, 81), 'bad');
  assert.equal(data.airLevel(75, 150), 'bad');
  assert.equal(data.airLevel(76, 10), 'veryBad');
  assert.equal(data.airLevel(10, 151), 'veryBad');
  assert.equal(data.airLevel(null, 20), 'good');
  assert.equal(data.airLevel(40, null), 'bad');
  assert.equal(data.airLevel(null, null), 'none');
  assert.equal(data.airLevel(undefined, NaN), 'none');
});

test('windDirection: 16 points, the wind comes FROM the given degrees; 360 wraps, negatives work', () => {
  const { data } = fresh().AION;
  const d = (deg) => plain(data.windDirection(deg));
  assert.equal(d(0).abbr16, 'N');
  assert.equal(d(360).abbr16, 'N');
  assert.equal(d(11.24).abbr16, 'N');
  assert.equal(d(11.25).abbr16, 'NNE');
  assert.equal(d(90).abbr16, 'E');
  assert.equal(d(180).abbr16, 'S');
  assert.equal(d(274).abbr16, 'W');
  assert.equal(d(274).abbr8, 'W');
  assert.equal(d(292.5).abbr16, 'WNW');
  assert.equal(d(300).abbr8, 'NW');
  assert.equal(d(-90).abbr16, 'W');
  assert.equal(d(359).abbr16, 'N');
  assert.equal(data.windDirection(null), null);
  assert.equal(data.windDirection(NaN), null);
  const names = new Set();
  for (let deg = 0; deg < 360; deg += 22.5) names.add(d(deg).abbr16);
  assert.equal(names.size, 16, 'every point is reachable');
});

test('labels in both languages come from js/i18n/weather.js: UV, air quality, wind', () => {
  const sb = fresh();
  const { data, store } = sb.AION;
  assert.equal(data.uvLabel(4, 'ko'), '보통');
  assert.equal(data.uvLabel(4, 'en'), 'Medium');
  assert.equal(data.uvLabel(1, 'ko'), '낮음');
  assert.equal(data.uvLabel(12, 'en'), 'Extreme');
  assert.equal(data.airLabel(9.4, 9.8, 'ko'), '좋음');
  assert.equal(data.airLabel(9.4, 9.8, 'en'), 'Good');
  assert.equal(data.airLabel(80, 10, 'ko'), '매우 나쁨');
  assert.equal(data.windLabel(274, 'ko'), '서풍');
  assert.equal(data.windLabel(274, 'en'), 'West wind');
  assert.equal(data.windLabel(null, 'en'), '');
  store.set('lang', 'en');
  assert.equal(data.uvLabel(4), 'Medium', 'no language given: the current one');
  assert.equal(data.airLabel(null, null), 'No data');
  assert.deepEqual(sb.errors, []);
});

// ---- the snapshot -------------------------------------------------------------------------------------------------------------
const QA_NOW = '2025-12-12T14:30:00+09:00';
const snapAt = (sb, iso, opts = {}) => plain(sb.AION.data.buildWeatherSnapshot(sb.AION.fixtures.weather, sb.AION.fixtures.air, { now: iso, shift: true, ...opts }));

test('snapshot of the sample at the QA time: the values of the real answer, the dates of the clock', () => {
  const sb = fresh();
  const s = snapAt(sb, QA_NOW);
  assert.equal(s.source, 'sample');
  assert.equal(s.updatedISO, '2025-12-12T14:30:00+09:00');
  assert.deepEqual([s.tempC, s.feelsC, s.humidity, s.windDeg, s.pressureHpa, s.precipMm, s.code], [6.7, 3.9, 66, 274, 1022.6, 0, 1]);
  assert.equal(s.windMs, 1.5, '5.4 km/h = 1.5 m/s');
  assert.equal(s.windKmh, 5.4, 'the km/h value of the answer, not converted back from the rounded m/s');
  assert.deepEqual([s.kind, s.wx, s.isDay], ['clear', 'clear', true], 'code 1 is a clear sky: the shell tests expect wx clear in QA mode');
  assert.deepEqual([s.pm25, s.pm10, s.aqi], [9.4, 9.8, 73]);
  assert.equal(s.sunriseISO, '2025-12-12T07:36:00+09:00');
  assert.equal(s.sunsetISO, '2025-12-12T17:13:00+09:00');
  assert.equal(typeof s.uvIndex, 'number');
  assert.equal(typeof s.popPct, 'number');
  assert.ok(s.moon.phase >= 0 && s.moon.phase < 1 && s.moon.name === 'lastQuarter');
  assert.equal(s.hourly.length, 24, 'the next 24 hours');
  assert.equal(s.hourly[0].timeISO, '2025-12-12T15:00:00+09:00', 'the first hour after 14:30');
  assert.equal(s.hourly[23].timeISO, '2025-12-13T14:00:00+09:00');
  assert.deepEqual(Object.keys(s.hourly[0]), ['timeISO', 'tempC', 'code', 'kind', 'popPct', 'isDay']);
  assert.equal(s.daily.length, 7);
  assert.equal(s.daily[0].dateISO, '2025-12-12', 'the first day is today');
  assert.equal(s.daily[6].dateISO, '2025-12-18');
  assert.deepEqual(Object.keys(s.daily[0]), ['dateISO', 'code', 'kind', 'minC', 'maxC', 'popPct', 'uvMax']);
  assert.deepEqual([s.daily[0].minC, s.daily[0].maxC, s.daily[0].code, s.daily[0].kind], [0.7, 6.7, 2, 'partly']);
  assert.deepEqual(s.daily.map((d) => d.kind), ['partly', 'partly', 'overcast', 'overcast', 'overcast', 'drizzle', 'drizzle']);
  assert.ok(s.daily.some((d) => d.minC < 0), 'the sample has below-zero minima');
  assert.deepEqual(Object.keys(s).sort(), [
    'aqi', 'code', 'daily', 'feelsC', 'hourly', 'humidity', 'isDay', 'kind', 'moon', 'pm10', 'pm25', 'popPct', 'precipMm', 'pressureHpa',
    'source', 'sunriseISO', 'sunsetISO', 'tempC', 'updatedISO', 'uvIndex', 'windDeg', 'windKmh', 'windMs', 'wx',
  ]);
});

test('snapshot: the sample is moved by whole days to any clock date (also over a month and a year change, and into the past)', () => {
  const sb = fresh();
  for (const [now, firstHour, firstDay] of [
    ['2026-12-11T15:10:00+09:00', '2026-12-11T16:00:00+09:00', '2026-12-11'], // the date of the real answer: no shift
    ['2026-03-01T08:05:00+09:00', '2026-03-01T09:00:00+09:00', '2026-03-01'],
    ['2025-12-31T23:59:58+09:00', '2026-01-01T00:00:00+09:00', '2025-12-31'],
    ['2026-01-01T00:00:01+09:00', '2026-01-01T01:00:00+09:00', '2026-01-01'],
    ['2028-02-29T12:00:00+09:00', '2028-02-29T13:00:00+09:00', '2028-02-29'],
  ]) {
    const s = snapAt(sb, now);
    assert.equal(s.hourly[0].timeISO, firstHour, now);
    assert.equal(s.hourly.length, 24, now);
    assert.equal(s.daily[0].dateISO, firstDay, now);
    assert.equal(s.daily.length, 7, now);
    assert.equal(s.tempC, 6.7);
  }
});

test('snapshot: isDay follows the clock against sunrise (07:36) and sunset (17:13), not the stored is_day', () => {
  const sb = fresh();
  const isDay = (hhmm) => snapAt(sb, `2025-12-12T${hhmm}+09:00`).isDay;
  assert.equal(isDay('14:30:00'), true);
  assert.equal(isDay('22:00:00'), false, 'the shell test: auto at 22:00 is night');
  assert.equal(isDay('03:00:00'), false);
  assert.equal(isDay('07:35:59'), false);
  assert.equal(isDay('07:36:00'), true);
  assert.equal(isDay('17:12:59'), true);
  assert.equal(isDay('17:13:00'), false);
  const night = snapAt(sb, '2025-12-12T22:00:00+09:00');
  assert.equal(night.kind, 'clear');
  assert.equal(night.hourly[0].timeISO, '2025-12-12T23:00:00+09:00');
  const day = snapAt(sb, QA_NOW);
  assert.deepEqual(day.hourly.slice(0, 4).map((h) => h.isDay), [true, true, true, false], '15:00, 16:00 and 17:00 are before the sunset at 17:13, 18:00 is after it');
});

test('snapshot: hourly list starts after "now" and a full hour never repeats the current one', () => {
  const sb = fresh();
  assert.equal(snapAt(sb, '2025-12-12T14:00:00+09:00').hourly[0].timeISO, '2025-12-12T15:00:00+09:00');
  assert.equal(snapAt(sb, '2025-12-12T14:59:59+09:00').hourly[0].timeISO, '2025-12-12T15:00:00+09:00');
  assert.equal(snapAt(sb, '2025-12-12T15:00:00+09:00').hourly[0].timeISO, '2025-12-12T16:00:00+09:00');
  const s = snapAt(sb, '2025-12-12T00:10:00+09:00');
  assert.equal(s.hourly[0].timeISO, '2025-12-12T01:00:00+09:00');
  assert.equal(new Set(s.hourly.map((h) => h.timeISO)).size, 24, 'no duplicates');
});

test('snapshot: below-zero minima keep their sign, rounding never produces -0 data and nulls become null', () => {
  const sb = fresh();
  const s = snapAt(sb, QA_NOW);
  assert.ok(s.daily.every((d) => typeof d.minC === 'number' && typeof d.maxC === 'number'));
  assert.ok(s.daily.some((d) => d.minC === -0.3));
  assert.ok(s.daily.every((d) => Object.is(d.minC, -0) === false && Object.is(d.maxC, -0) === false));
  // a forecast with holes in the optional arrays
  const f = JSON.parse(JSON.stringify(sb.AION.fixtures.weather));
  f.hourly.uv_index = f.hourly.uv_index.map(() => null);
  f.hourly.precipitation_probability = f.hourly.precipitation_probability.map(() => null);
  f.hourly.weather_code[16] = null;
  const g = plain(sb.AION.data.buildWeatherSnapshot(f, null, { now: QA_NOW, shift: true }));
  assert.equal(g.uvIndex, null);
  assert.equal(g.popPct, sb.AION.fixtures.weather.daily.precipitation_probability_max[0], 'without an hourly value the chance of rain is the daily maximum of today');
  assert.equal(g.pm25, null, 'no air answer, no air values');
  assert.equal(g.aqi, null);
  assert.ok(g.hourly.every((h) => h.popPct === null));
  const holes = g.hourly.filter((h) => h.code === null);
  assert.ok(holes.every((h) => h.kind === 'overcast'));
});

test('snapshot: wind units are converted to m/s, a live answer is not shifted, a bad answer throws', () => {
  const sb = fresh();
  const base = JSON.parse(JSON.stringify(sb.AION.fixtures.weather));
  const ms = JSON.parse(JSON.stringify(base));
  ms.current_units.wind_speed_10m = 'm/s';
  ms.current.wind_speed_10m = 3.3;
  assert.equal(sb.AION.data.buildWeatherSnapshot(ms, null, { now: '2026-12-11T15:10:00+09:00' }).windMs, 3.3);
  const live = sb.AION.data.buildWeatherSnapshot(base, null, { now: '2026-12-11T15:10:00+09:00', source: 'live' });
  assert.equal(live.source, 'live');
  assert.equal(live.hourly[0].timeISO, '2026-12-11T16:00:00+09:00', 'the times of a live answer are taken as they are');
  assert.equal(live.daily[0].dateISO, '2026-12-11');
  assert.throws(() => sb.AION.data.buildWeatherSnapshot({}, null, { now: QA_NOW }), /no current values/);
  assert.throws(() => sb.AION.data.buildWeatherSnapshot({ current: { temperature_2m: 1, weather_code: 0 }, hourly: {}, daily: {} }, null, { now: QA_NOW }), /no hourly values/);
  assert.throws(() => sb.AION.data.buildWeatherSnapshot(null, null, { now: QA_NOW }), /no answer/);
});

test('the embedded sample is the real answer: both answers parse, 7 days, 168 hours, the two null air values at the end', () => {
  const { fixtures } = fresh().AION;
  assert.equal(fixtures.weather.hourly.time.length, 168);
  assert.equal(fixtures.weather.daily.time.length, 7);
  assert.equal(fixtures.weather.timezone, 'Asia/Seoul');
  assert.equal(fixtures.air.hourly.time.length, 120);
  assert.equal(fixtures.air.hourly.pm2_5.filter((v) => v === null).length, 2);
  assert.equal(fixtures.air.current.us_aqi, 73);
});

test('the endpoints ask for exactly the parameters of .work/notes/web-apis.md (Seoul, Asia/Seoul, 7 days)', () => {
  const { weatherEndpoints: e } = fresh().AION.data;
  assert.equal(e.forecast, 'https://api.open-meteo.com/v1/forecast');
  assert.equal(e.air, 'https://air-quality-api.open-meteo.com/v1/air-quality');
  assert.match(e.forecastParams, /^latitude=37\.5665&longitude=126\.978&timezone=Asia%2FSeoul&forecast_days=7&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,precipitation,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,weather_code,precipitation_probability,uv_index&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max$/);
  assert.equal(e.airParams, 'latitude=37.5665&longitude=126.978&timezone=Asia%2FSeoul&current=pm2_5,pm10,us_aqi&hourly=pm2_5,pm10,us_aqi');
  assert.equal(e.timeoutMs, 6000);
  assert.equal(e.refreshMs, 600000);
});
