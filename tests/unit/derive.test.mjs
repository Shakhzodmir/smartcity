import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const FILES = ['namespace', 'store', 'i18n', 'clock', 'derive'];
const fresh = () => createSandbox({ files: FILES });

test('daypartFor: explicit modes win; auto uses the snapshot, else the hour in Seoul (06:00-17:59 is day)', () => {
  const { derive } = fresh().AION;
  assert.equal(derive.daypartFor('day', { isDay: false }, 3), 'day');
  assert.equal(derive.daypartFor('night', { isDay: true }, 12), 'night');
  assert.equal(derive.daypartFor('auto', { isDay: true }, 2), 'day');
  assert.equal(derive.daypartFor('auto', { isDay: false }, 12), 'night');
  assert.equal(derive.daypartFor('auto', null, 5), 'night');
  assert.equal(derive.daypartFor('auto', null, 6), 'day');
  assert.equal(derive.daypartFor('auto', null, 17), 'day');
  assert.equal(derive.daypartFor('auto', null, 18), 'night');
  assert.equal(derive.daypartFor('auto', {}, 12), 'day', 'a snapshot without isDay is ignored');
  assert.equal(derive.daypartFor('auto', undefined, 0), 'night');
});

test('wxForCode maps WMO codes to the five weather modes', () => {
  const { derive } = fresh().AION;
  const table = {
    clear: [0, 1, 2, 4, 10],
    overcast: [3, 45, 48],
    rain: [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82],
    snow: [71, 73, 75, 77, 85, 86],
    storm: [95, 96, 97, 98, 99], // 97 is "heavy thunderstorm" of the WMO list (REQUESTS 2026-12-14, weather): every code from 95 to 99 is a storm
  };
  for (const [mode, codes] of Object.entries(table)) for (const c of codes) assert.equal(derive.wxForCode(c), mode, `code ${c}`);
  assert.equal(derive.wxForCode(undefined), 'clear');
  assert.equal(derive.wxForCode('x'), 'clear');
  assert.equal(derive.wxForCode(null), 'clear');
  assert.equal(derive.wxForCode(100), 'clear', 'nothing above the table is a storm');
});

test('wxForKind maps icon kinds to weather modes', () => {
  const { derive } = fresh().AION;
  const table = { clear: ['clear', 'partly', 'unknown', undefined], overcast: ['cloudy', 'overcast', 'fog'], rain: ['drizzle', 'rain'], snow: ['snow'], storm: ['storm'] };
  for (const [mode, kinds] of Object.entries(table)) for (const k of kinds) assert.equal(derive.wxForKind(k), mode, String(k));
});

test('all results of the mappings are valid store values', () => {
  const { derive, store } = fresh().AION;
  for (let code = 0; code <= 99; code++) assert.ok(store.SCHEMA.wx.ok(derive.wxForCode(code)), String(code));
  for (const k of ['clear', 'cloudy', 'fog', 'drizzle', 'rain', 'snow', 'storm', 'zzz']) assert.ok(store.SCHEMA.wx.ok(derive.wxForKind(k)), k);
});

test('init without a weather provider: the daypart follows dayMode and the hour; QA time 14:30 is day', () => {
  const { AION } = fresh();
  AION.store.init({});
  AION.clock.init({ qa: true });
  AION.derive.init();
  assert.equal(AION.store.get('daypart'), 'day');
  AION.store.set('dayMode', 'night');
  assert.equal(AION.store.get('daypart'), 'night');
  AION.store.set('dayMode', 'day');
  assert.equal(AION.store.get('daypart'), 'day');
  AION.store.set('dayMode', 'auto');
  AION.clock.set('2025-12-12T22:00:00+09:00', { freeze: true });
  assert.equal(AION.store.get('daypart'), 'night', 'the clock moved, auto follows it');
  AION.clock.set('2025-12-13T07:00:00+09:00', { freeze: true });
  assert.equal(AION.store.get('daypart'), 'day');
});

test('auto day mode follows the daypart that the clock would give only while dayMode is auto', () => {
  const { AION } = fresh();
  AION.store.init({ params: { dayMode: 'night' } });
  AION.clock.init({ qa: true });
  AION.derive.init();
  assert.equal(AION.store.get('daypart'), 'night');
  AION.clock.set('2025-12-12T12:00:00+09:00', { freeze: true });
  assert.equal(AION.store.get('daypart'), 'night', 'a manual night stays night at noon');
});

function withProvider(snapshot) {
  const sb = fresh();
  const { AION } = sb;
  const subs = [];
  AION.data = {
    weather: {
      get: () => snapshot.value,
      subscribe: (fn) => { subs.push(fn); return () => {}; },
    },
  };
  AION.store.init({});
  AION.clock.init({ qa: true });
  AION.derive.init();
  return { AION, sb, push: (v) => { snapshot.value = v; subs.forEach((fn) => fn(v)); } };
}

test('wxSource auto: the weather mode and the daypart follow the data provider snapshot', () => {
  const { AION, push } = withProvider({ value: { wx: 'rain', isDay: false } });
  assert.equal(AION.store.get('wx'), 'rain');
  assert.equal(AION.store.get('daypart'), 'night');
  push({ wx: 'snow', isDay: true });
  assert.equal(AION.store.get('wx'), 'snow');
  assert.equal(AION.store.get('daypart'), 'day');
});

test('wxSource manual: the provider no longer changes the weather mode; switching back to auto catches up', () => {
  const { AION, push } = withProvider({ value: { wx: 'clear', isDay: true } });
  AION.derive.setWx('storm');
  assert.equal(AION.store.get('wx'), 'storm');
  assert.equal(AION.store.get('wxSource'), 'manual');
  push({ wx: 'snow', isDay: true });
  assert.equal(AION.store.get('wx'), 'storm');
  AION.store.set('wxSource', 'auto');
  assert.equal(AION.store.get('wx'), 'snow');
});

test('setWx sets the mode and the manual source in one patch (listeners never see one without the other)', () => {
  const { AION } = withProvider({ value: { wx: 'clear', isDay: true } });
  const seen = [];
  AION.store.on('wx', () => seen.push([AION.store.get('wx'), AION.store.get('wxSource')]));
  assert.deepEqual(plain(AION.derive.setWx('rain')), ['wx', 'wxSource']);
  assert.deepEqual(seen, [['rain', 'manual']]);
  assert.equal(AION.derive.setWx('hail').length, 0, 'an invalid mode changes nothing');
});

test('a snapshot with an invalid wx is ignored', () => {
  const { AION } = withProvider({ value: { wx: 'tornado', isDay: true } });
  assert.equal(AION.store.get('wx'), 'clear');
});
