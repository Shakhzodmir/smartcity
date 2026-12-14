// js/tabs/weather-format.js: the pure helpers of the weather tab (temperatures, times, weekdays, levels, moon lines, tile detail sentences).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const FILES = [
  'namespace', 'dom', 'store', 'i18n', 'clock', 'registries',
  'js/i18n/shell.js', 'js/i18n/weather.js', 'js/data/weather-fixture.js', 'js/data/weather.js', 'js/ui/wx-base.js', 'js/tabs/weather-format.js',
];
const QA_NOW = '2025-12-12T14:30:00+09:00';

function fresh(lang = 'ko', now = QA_NOW) {
  const sb = createSandbox({ files: FILES });
  sb.AION.store.set('lang', lang);
  sb.AION.clock.set(now, { freeze: true });
  return sb;
}

test('temp: rounded, with the unit as in Figma ("22°C", no space), never "-0", "--" without a number', () => {
  const F = fresh().AION.wxFormat;
  assert.equal(F.temp(22), '22°C');
  assert.equal(F.temp(6.7), '7°C');
  assert.equal(F.temp(6.4), '6°C');
  assert.equal(F.temp(-0.4), '0°C');
  assert.equal(F.temp(-0.5), '0°C');
  assert.equal(F.temp(-0), '0°C');
  assert.equal(F.temp(-1.5), '-1°C');
  assert.equal(F.temp(-2.8), '-3°C');
  for (const v of [null, undefined, NaN, Infinity, 'x']) assert.equal(F.temp(v), '--');
  assert.ok(!F.temp(-0.1).includes('-'));
});

test('num and percent', () => {
  const F = fresh().AION.wxFormat;
  assert.equal(F.num(1.4, 1), '1.4');
  assert.equal(F.num(1, 1), '1.0');
  assert.equal(F.num(1022.6), '1023');
  assert.equal(F.num(-0.04, 1), '0.0', 'no minus sign in front of a zero');
  assert.equal(F.num(null), '--');
  assert.equal(F.percent(65), '65%');
  assert.equal(F.percent(65.4), '65%');
  assert.equal(F.percent(null), '--');
});

test('timeText takes the clock part of a Seoul ISO string', () => {
  const F = fresh().AION.wxFormat;
  assert.equal(F.timeText('2025-12-12T15:00:00+09:00'), '15:00');
  assert.equal(F.timeText('2025-12-13T00:00:00+09:00'), '00:00');
  assert.equal(F.timeText('garbage'), '--:--');
  assert.equal(F.timeText(null), '--:--');
  assert.equal(F.dateOf('2025-12-12T15:00:00+09:00'), '2025-12-12');
});

test('weekday names come from Intl in the current language', () => {
  const ko = fresh('ko').AION.wxFormat;
  const en = fresh('en').AION.wxFormat;
  assert.equal(ko.weekday('2025-12-12'), '금요일');
  assert.equal(ko.weekday('2025-12-13'), '토요일');
  assert.equal(ko.weekday('2025-12-14'), '일요일');
  assert.equal(ko.weekday('2025-12-15'), '월요일');
  assert.equal(en.weekday('2025-12-12'), 'Friday');
  assert.equal(en.weekday('2025-12-17'), 'Wednesday', 'the Figma English says WENDSDAY, a typo');
  assert.equal(ko.weekday('2025-12-12', 'en'), 'Friday', 'a language can be asked for');
  assert.equal(ko.weekday('nope'), '');
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((i) => en.weekday(`2025-12-${String(15 + i).padStart(2, '0')}`)),
    ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
});

test('today, tomorrow and the day words follow the clock (also over the end of a year)', () => {
  const sb = fresh('ko');
  const F = sb.AION.wxFormat;
  assert.equal(F.ymd(0), '2025-12-12');
  assert.equal(F.ymd(1), '2025-12-13');
  assert.equal(F.relativeDay('2025-12-12T15:00:00+09:00'), 'today');
  assert.equal(F.relativeDay('2025-12-13T00:00:00+09:00'), 'tomorrow');
  assert.equal(F.relativeDay('2025-12-14T00:00:00+09:00'), null);
  assert.equal(F.dayWord('2025-12-12T15:00:00+09:00'), '오늘');
  assert.equal(F.dayWord('2025-12-13T01:00:00+09:00'), '내일');
  assert.equal(F.dayWord('2025-12-14T01:00:00+09:00'), '일요일');
  sb.AION.clock.set('2025-12-31T23:30:00+09:00', { freeze: true });
  assert.equal(F.ymd(1), '2026-01-01');
  assert.equal(F.relativeDay('2026-01-01T02:00:00+09:00'), 'tomorrow');
  sb.AION.store.set('lang', 'en');
  assert.equal(F.dayWord('2026-01-01T02:00:00+09:00'), 'Tomorrow');
});

test('condition texts for every WMO code, the unknown text for anything else; icon kind words', () => {
  const sb = fresh('ko');
  const F = sb.AION.wxFormat;
  assert.equal(F.condition(0), '맑음');
  assert.equal(F.condition(3), '흐림');
  assert.equal(F.condition(61), '약한 비');
  assert.equal(F.condition(61.0000001), '약한 비');
  assert.equal(F.condition(4), '날씨 정보 없음');
  assert.equal(F.condition(null), '날씨 정보 없음');
  assert.equal(F.condition(undefined), '날씨 정보 없음');
  assert.equal(F.kindWord('rain'), '비');
  assert.equal(F.kindWord('storm'), '천둥');
  assert.equal(F.kindWord('clear'), '맑음');
  assert.equal(F.kindWord('tornado'), '흐림', 'an unknown kind reads like overcast');
  sb.AION.store.set('lang', 'en');
  assert.equal(F.condition(95), 'Thunderstorm');
  assert.equal(F.kindWord('overcast'), 'Cloudy');
});

test('levels: humidity, pressure, umbrella; daylight length', () => {
  const F = fresh().AION.wxFormat;
  assert.deepEqual([10, 29.9, 30, 59, 60, 79, 80, 100].map(F.humidityLevel), ['dry', 'dry', 'comfortable', 'comfortable', 'humid', 'humid', 'veryHumid', 'veryHumid']);
  assert.equal(F.humidityLevel(null), 'comfortable');
  assert.deepEqual([990, 1004.9, 1005, 1013, 1020, 1020.1, 1030].map(F.pressureLevel), ['low', 'low', 'normal', 'normal', 'normal', 'high', 'high']);
  assert.deepEqual([0, 29, 30, 59, 60, 100, null].map(F.umbrellaLevel), ['low', 'low', 'mid', 'mid', 'high', 'high', 'low']);
  assert.deepEqual(plain(F.daylight('2025-12-12T07:36:00+09:00', '2025-12-12T17:13:00+09:00')), { h: 9, m: 37 });
  assert.deepEqual(plain(F.daylight('2025-06-21T05:11:00+09:00', '2025-06-21T19:56:00+09:00')), { h: 14, m: 45 });
  assert.equal(F.daylight(null, null), null);
  assert.equal(F.daylight('2025-12-12T17:00:00+09:00', '2025-12-12T07:00:00+09:00'), null);
});

test('precipitation segments: one per millimetre, the Figma example 1.4 fills the first and 40 % of the second', () => {
  const F = fresh().AION.wxFormat;
  assert.deepEqual(plain(F.precipSegments(1.4)), [1, 0.4, 0, 0, 0]);
  assert.deepEqual(plain(F.precipSegments(0)), [0, 0, 0, 0, 0]);
  assert.deepEqual(plain(F.precipSegments(5)), [1, 1, 1, 1, 1]);
  assert.deepEqual(plain(F.precipSegments(12)), [1, 1, 1, 1, 1]);
  assert.deepEqual(plain(F.precipSegments(null)), [0, 0, 0, 0, 0]);
  assert.deepEqual(plain(F.precipSegments(-3)), [0, 0, 0, 0, 0]);
  assert.deepEqual(plain(F.precipSegments(2.5)), [1, 1, 0.5, 0, 0]);
});

test('moon lines: the three lines of the Figma tile in both languages (12 days, 1 day, today)', () => {
  const sb = fresh('ko');
  const F = sb.AION.wxFormat;
  const crescent = { name: 'waxingCrescent', daysToFull: 12 };
  assert.deepEqual(plain(F.moonText(crescent)), { name: '초승달', toFull: '보름달까지', days: '12 일' });
  assert.equal(F.moonText({ name: 'waxingGibbous', daysToFull: 1 }).days, '1 일');
  assert.equal(F.moonText({ name: 'full', daysToFull: 0 }).days, '오늘');
  sb.AION.store.set('lang', 'en');
  assert.deepEqual(plain(F.moonText(crescent)), { name: 'Waxing crescent', toFull: 'Next full Moon', days: '12 days' });
  assert.equal(F.moonText({ name: 'waxingGibbous', daysToFull: 1 }).days, '1 day');
  assert.equal(F.moonText({ name: 'full', daysToFull: 0 }).days, 'Today');
});

test('textSize picks the font size class from the visual length of the text', () => {
  const F = fresh().AION.wxFormat;
  assert.equal(F.textSize('흐림'), 's');
  assert.equal(F.textSize('구름 조금'), 's');
  assert.equal(F.textSize('약한 어는 이슬비'), 'm');
  assert.equal(F.textSize('강한 우박을 동반한 뇌우'), 'l');
  assert.equal(F.textSize('Cloudy'), 's');
  assert.equal(F.textSize('Moderate drizzle'), 'm');
  assert.equal(F.textSize('Light freezing drizzle'), 'l');
  assert.equal(F.textSize('Thunderstorm with heavy hail'), 'l');
  assert.equal(F.textSize(''), 's');
  assert.ok(F.visualLength('abc') < F.visualLength('가나다'));
});

test('tile details: the sentences of the QA sample in Korean and English', () => {
  const sb = fresh('ko');
  const { AION } = sb;
  const snap = AION.data.weather.get();
  const F = AION.wxFormat;
  const ko = Object.fromEntries(['humidity', 'wind', 'uv', 'air', 'precip', 'umbrella', 'sunrise', 'sunset', 'moon', 'pressure'].map((id) => [id, F.detail(id, snap)]));
  assert.equal(ko.humidity, '습도 66% · 습함');
  assert.equal(ko.wind, '서풍 · 1.5 m/s');
  assert.match(ko.uv, /^자외선 지수 \d(\.\d)? · (낮음|보통|높음|매우 높음|위험)$/);
  assert.equal(ko.air, '초미세먼지 9 · 미세먼지 10 µg/m³');
  assert.equal(ko.precip, '최근 1시간 강수량 0.0 mm');
  assert.match(ko.umbrella, /^강수 확률 \d+% · (우산은 필요 없어요|우산을 챙기면 좋아요|우산을 꼭 챙기세요)$/);
  assert.equal(ko.sunrise, '일출 07:36 · 낮 길이 9시간 37분');
  assert.equal(ko.sunset, '일몰 17:13 · 낮 길이 9시간 37분');
  assert.equal(ko.moon, '하현달 · 밝기 53%');
  assert.equal(ko.pressure, '기압 1023 hPa · 높음');
  AION.store.set('lang', 'en');
  assert.equal(F.detail('humidity', snap), 'Humidity 66% · Humid');
  assert.equal(F.detail('wind', snap), 'West wind · 1.5 m/s');
  assert.equal(F.detail('air', snap), 'PM2.5 9 · PM10 10 µg/m³');
  assert.equal(F.detail('sunset', snap), 'Sunset 17:13 · Daylight 9 h 37 min');
  assert.equal(F.detail('moon', snap), 'Last quarter · 53% lit');
  assert.equal(F.detail('pressure', snap), 'Pressure 1023 hPa · High');
  assert.equal(F.detail('nothing', snap), '');
  for (const id of Object.keys(ko)) assert.ok(!/undefined|NaN|\{/.test(F.detail(id, snap)), id);
});

test('tile details cope with missing values (no air answer, no UV, no wind direction)', () => {
  const sb = fresh('en');
  const { AION } = sb;
  const snap = plain(AION.data.weather.get());
  Object.assign(snap, { uvIndex: null, pm25: null, pm10: null, windDeg: null, popPct: null, humidity: null, pressureHpa: null, precipMm: null, sunriseISO: null, sunsetISO: null });
  const F = AION.wxFormat;
  for (const id of ['humidity', 'wind', 'uv', 'air', 'precip', 'umbrella', 'sunrise', 'sunset', 'moon', 'pressure']) {
    const s = F.detail(id, snap);
    assert.ok(s.length > 0 && !/undefined|NaN|null|\{/.test(s), `${id}: ${s}`);
  }
  assert.equal(F.detail('air', snap), 'PM2.5 -- · PM10 -- µg/m³');
  assert.equal(F.detail('uv', snap), 'UV index -- · No data');
});
