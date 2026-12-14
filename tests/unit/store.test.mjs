import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, memoryStorage, plain } from '../helpers/load.mjs';

const fresh = (storage) => createSandbox({ files: ['namespace', 'store'], storage });

test('defaults', () => {
  const { AION } = fresh();
  assert.deepEqual(plain(AION.store.snapshot()), {
    lang: 'ko', tab: 'transit', wx: 'clear', wxSource: 'auto', daypart: 'day', dayMode: 'auto', overlay: null, idle: false,
    reduced: false, textScale: 1, fx: 'high', voice: 'off', gesture: 'off', qa: false,
  });
  assert.deepEqual(plain(AION.store.defaults()), plain(AION.store.snapshot()));
});

test('set: a valid value changes the state and notifies (value, previous, key)', () => {
  const { AION } = fresh();
  const calls = [];
  AION.store.on('lang', (v, p, k) => calls.push([v, p, k]));
  assert.equal(AION.store.set('lang', 'en'), true);
  assert.equal(AION.store.get('lang'), 'en');
  assert.deepEqual(calls, [['en', 'ko', 'lang']]);
});

test('set: the same value is not a change and does not notify', () => {
  const { AION } = fresh();
  let n = 0;
  AION.store.on('lang', () => n++);
  assert.equal(AION.store.set('lang', 'ko'), false);
  assert.equal(n, 0);
});

test('set: an invalid value is refused, reported and never stored', () => {
  const sb = fresh();
  const { AION } = sb;
  assert.equal(AION.store.set('lang', 'fr'), false);
  assert.equal(AION.store.get('lang'), 'ko');
  assert.equal(AION.store.set('textScale', 2), false);
  assert.equal(AION.store.set('tab', 'settings'), false);
  assert.equal(AION.store.set('overlay', ''), false);
  assert.equal(AION.store.set('idle', 'yes'), false);
  assert.equal(sb.errors.length, 5);
  assert.equal(sb.errors[0].area, 'store');
  assert.match(sb.errors[0].message, /invalid value for "lang"/);
});

test('set: an unknown key is refused and reported', () => {
  const sb = fresh();
  assert.equal(sb.AION.store.set('nope', 1), false);
  assert.equal(sb.AION.store.get('nope'), undefined);
  assert.match(sb.errors[0].message, /unknown store key "nope"/);
});

test('every schema key accepts its own default', () => {
  const { AION } = fresh();
  const S = AION.store.SCHEMA;
  for (const k of Object.keys(S)) assert.equal(S[k].ok(S[k].def), true, k);
});

test('patch: listeners run after all writes, so they see the complete new state', () => {
  const { AION } = fresh();
  const seen = [];
  AION.store.on('wx', () => seen.push([AION.store.get('wx'), AION.store.get('wxSource')]));
  const changed = AION.store.patch({ wx: 'rain', wxSource: 'manual' });
  assert.deepEqual(plain(changed), ['wx', 'wxSource']);
  assert.deepEqual(seen, [['rain', 'manual']]);
});

test('patch: an invalid entry is skipped, the valid ones still apply; unchanged values are not reported', () => {
  const sb = fresh();
  const { AION } = sb;
  const changed = AION.store.patch({ lang: 'en', tab: 'bogus', fx: 'high' });
  assert.deepEqual(plain(changed), ['lang']);
  assert.equal(AION.store.get('tab'), 'transit');
  assert.equal(sb.errors.length, 1);
});

test("on('*') hears every key; off stops it; a non-function is ignored; a throwing listener does not stop the others", () => {
  const sb = fresh();
  const { AION } = sb;
  const keys = [];
  const off = AION.store.on('*', (v, p, k) => keys.push(k));
  AION.store.on('lang', () => { throw new Error('listener failed'); });
  let later = 0;
  AION.store.on('lang', () => later++);
  AION.store.on('lang', 'not a function')();
  AION.store.set('lang', 'en');
  AION.store.set('dayMode', 'night');
  assert.deepEqual(keys, ['lang', 'dayMode']);
  assert.equal(later, 1);
  assert.equal(sb.errors.length, 1);
  off();
  AION.store.set('dayMode', 'day');
  assert.deepEqual(keys, ['lang', 'dayMode']);
});

test('snapshot is a copy', () => {
  const { AION } = fresh();
  const s = AION.store.snapshot();
  s.lang = 'en';
  assert.equal(AION.store.get('lang'), 'ko');
});

test('persistence: only lang, dayMode, textScale, reduced and fx are written, as JSON under aion.<key>', () => {
  const storage = memoryStorage();
  const { AION } = fresh();
  AION.store.init({ storage, persist: true });
  AION.store.set('lang', 'en');
  AION.store.set('dayMode', 'night');
  AION.store.set('textScale', 1.3);
  AION.store.set('reduced', true);
  AION.store.set('fx', 'low');
  AION.store.set('tab', 'news');
  AION.store.set('wx', 'snow');
  AION.store.set('overlay', 'settings');
  assert.deepEqual(storage.dump(), {
    'aion.lang': '"en"', 'aion.dayMode': '"night"', 'aion.textScale': '1.3', 'aion.reduced': 'true', 'aion.fx': '"low"',
  });
  assert.deepEqual(plain(AION.store.PERSISTED), ['lang', 'dayMode', 'textScale', 'reduced', 'fx']);
});

test('persistence is off with persist:false (QA mode): nothing is read and nothing is written', () => {
  const storage = memoryStorage({ 'aion.lang': '"en"' });
  const { AION } = fresh();
  const snap = AION.store.init({ storage, persist: false });
  assert.equal(snap.lang, 'ko');
  AION.store.set('lang', 'en');
  AION.store.set('fx', 'off');
  assert.deepEqual(storage.dump(), { 'aion.lang': '"en"' }, 'the old content is untouched');
});

test('init reads valid stored values, ignores invalid or unreadable ones, and lets URL params win', () => {
  const storage = memoryStorage({
    'aion.lang': '"en"', 'aion.fx': '"ultra"', 'aion.textScale': '{not json', 'aion.dayMode': '"night"', 'aion.reduced': 'true',
  });
  const sb = fresh();
  const snap = sb.AION.store.init({ storage, params: { dayMode: 'day', tab: 'news' } });
  assert.equal(snap.lang, 'en');
  assert.equal(snap.fx, 'high', 'invalid stored value falls back to the default');
  assert.equal(snap.textScale, 1, 'unparsable stored value falls back to the default');
  assert.equal(snap.dayMode, 'day', 'the URL wins over the stored value');
  assert.equal(snap.reduced, true);
  assert.equal(snap.tab, 'news');
  assert.equal(sb.errors.length, 0);
});

test('init: invalid or unknown URL params are ignored (invalid ones are reported); init resets earlier changes', () => {
  const sb = fresh();
  sb.AION.store.set('lang', 'en');
  const snap = sb.AION.store.init({ params: { wx: 'hail', unknownKey: 1, fx: 'low' } });
  assert.equal(snap.lang, 'ko');
  assert.equal(snap.wx, 'clear');
  assert.equal(snap.fx, 'low');
  assert.equal(sb.errors.length, 1);
  assert.match(sb.errors[0].message, /ignored invalid start value for "wx"/);
});

test('init without storage works (a blocked localStorage)', () => {
  const { AION } = fresh();
  assert.doesNotThrow(() => AION.store.init({}));
  assert.doesNotThrow(() => AION.store.set('lang', 'en'));
});

test('a storage that throws on write does not break set', () => {
  const storage = memoryStorage({}, { failWrites: true });
  const { AION } = fresh();
  AION.store.init({ storage });
  assert.equal(AION.store.set('lang', 'en'), true);
  assert.equal(AION.store.get('lang'), 'en');
});

test('reset: all keys back to the defaults (persisted ones are written), or only the named keys', () => {
  const storage = memoryStorage();
  const { AION } = fresh();
  AION.store.init({ storage });
  AION.store.patch({ lang: 'en', tab: 'news', wx: 'storm', fx: 'low' });
  const seen = [];
  AION.store.on('*', (v, p, k) => seen.push(k));
  assert.deepEqual(plain(AION.store.reset(['tab'])), ['tab']);
  assert.equal(AION.store.get('lang'), 'en');
  AION.store.reset();
  assert.deepEqual(plain(AION.store.snapshot()), plain(AION.store.defaults()));
  assert.equal(storage.dump()['aion.lang'], '"ko"');
  assert.deepEqual(seen, ['tab', 'lang', 'wx', 'fx']);
});
