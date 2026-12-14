import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const fresh = () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n'] });
  sb.AION.i18n.add({
    ko: { 'x.hello': '안녕 {name}', 'x.only.ko': '한국어만', 'x.plain': '그대로' },
    en: { 'x.hello': 'Hello {name}', 'x.plain': 'Plain' },
  });
  return sb;
};

const SEOUL_NOON = new Date('2025-12-12T14:30:00+09:00'); // the time of the Figma comps (a Friday)

test('t returns the text of the current language and follows store.lang', () => {
  const { AION } = fresh();
  assert.equal(AION.i18n.t('x.plain'), '그대로');
  AION.store.set('lang', 'en');
  assert.equal(AION.i18n.t('x.plain'), 'Plain');
  assert.equal(AION.i18n.lang(), 'en');
});

test('t fills {name} from vars, keeps unknown placeholders, and converts numbers', () => {
  const { AION } = fresh();
  assert.equal(AION.i18n.t('x.hello', { name: '서울' }), '안녕 서울');
  assert.equal(AION.i18n.t('x.hello', {}), '안녕 {name}');
  assert.equal(AION.i18n.t('x.hello', { name: null }), '안녕 {name}');
  assert.equal(AION.i18n.t('x.hello', { name: 0 }), '안녕 0');
});

test('a missing key returns the key; only in QA mode it is listed (once) in __AION.missingKeys', () => {
  const sb = fresh();
  const { AION } = sb;
  assert.equal(AION.i18n.t('no.such.key'), 'no.such.key');
  assert.deepEqual(plain(sb.qa.missingKeys), [], 'outside QA mode nothing is collected');
  AION.store.set('qa', true);
  AION.i18n.t('no.such.key');
  AION.i18n.t('no.such.key');
  AION.i18n.t('another.missing');
  assert.deepEqual(plain(sb.qa.missingKeys), ['no.such.key', 'another.missing']);
});

test('a key that exists only in one language is missing in the other', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.store.set('qa', true);
  AION.store.set('lang', 'en');
  assert.equal(AION.i18n.t('x.only.ko'), 'x.only.ko');
  assert.deepEqual(plain(sb.qa.missingKeys), ['x.only.ko']);
  assert.equal(AION.i18n.has('x.only.ko'), false);
  AION.store.set('lang', 'ko');
  assert.equal(AION.i18n.has('x.only.ko'), true);
});

test('add: later bundles override and extend; an unknown language is reported and skipped', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.i18n.add({ ko: { 'x.plain': '바뀜' }, en: {}, fr: { 'x.plain': 'Brut' } });
  assert.equal(AION.i18n.t('x.plain'), '바뀜');
  assert.equal(sb.errors.length, 1);
  assert.match(sb.errors[0].message, /unknown language "fr"/);
  assert.doesNotThrow(() => AION.i18n.add(null));
  assert.doesNotThrow(() => AION.i18n.add('text'));
});

test('keys and raw expose the dictionaries for tests', () => {
  const { AION } = fresh();
  assert.deepEqual(plain(AION.i18n.keys('en')).sort(), ['x.hello', 'x.plain']);
  assert.deepEqual(plain(AION.i18n.keys('ko')).sort(), ['x.hello', 'x.only.ko', 'x.plain']);
  assert.deepEqual(plain(AION.i18n.keys('de')), []);
  assert.equal(AION.i18n.raw('en', 'x.hello'), 'Hello {name}');
  assert.equal(AION.i18n.raw('en', 'x.only.ko'), undefined);
});

test('fmt.time uses the zone Asia/Seoul, 24 hour clock, optional seconds', () => {
  const { AION } = fresh();
  const f = AION.i18n.fmt;
  assert.equal(f.time('ko')(SEOUL_NOON, { seconds: true }), '14:30:00');
  assert.equal(f.time('en')(SEOUL_NOON), '14:30');
  assert.equal(f.time('ko', SEOUL_NOON), '14:30', 'the one-call form');
  // 20:30 UTC is already 05:30 of the next day in Seoul
  assert.equal(f.time('en')(new Date('2025-12-12T20:30:00Z')), '05:30');
  // midnight must not turn into "24:00"
  assert.equal(f.time('en')(new Date('2025-12-12T15:00:00Z')), '00:00');
});

test('fmt.time hour12 gives a 12 hour clock', () => {
  const { AION } = fresh();
  assert.match(AION.i18n.fmt.time('en')(SEOUL_NOON, { hour12: true }), /^2:30\s?PM$/);
});

test('fmt.date full has the order of the Figma header (weekday, month day, year) in both languages', () => {
  const { AION } = fresh();
  const f = AION.i18n.fmt;
  assert.equal(f.date('ko')(SEOUL_NOON), '금요일, 12월 12일 2025년');
  assert.equal(f.date('ko')(SEOUL_NOON, 'full'), '금요일, 12월 12일 2025년');
  assert.equal(f.date('en')(SEOUL_NOON), 'Friday, December 12, 2025');
  assert.equal(f.date('en', SEOUL_NOON, 'full'), 'Friday, December 12, 2025');
});

test('fmt.date takes the day from the Seoul calendar, not from the machine zone', () => {
  const { AION } = fresh();
  const lateUtc = new Date('2025-12-12T20:00:00Z'); // 05:00 on Saturday the 13th in Seoul
  assert.equal(AION.i18n.fmt.date('ko')(lateUtc), '토요일, 12월 13일 2025년');
  assert.equal(AION.i18n.fmt.date('en')(lateUtc), 'Saturday, December 13, 2025');
});

test('fmt.date short styles', () => {
  const { AION } = fresh();
  const en = AION.i18n.fmt.date('en');
  assert.equal(en(SEOUL_NOON, 'short'), 'Dec 12');
  assert.equal(en(SEOUL_NOON, 'weekday'), 'Friday');
  assert.equal(en(SEOUL_NOON, 'monthDay'), 'December 12');
  assert.equal(AION.i18n.fmt.date('ko')(SEOUL_NOON, 'weekday'), '금요일');
  assert.equal(en(SEOUL_NOON, { month: 'numeric', day: 'numeric' }), '12/12');
});

test('fmt.number and fmt.relative', () => {
  const { AION } = fresh();
  assert.equal(AION.i18n.fmt.number('en')(1234.5), '1,234.5');
  assert.equal(AION.i18n.fmt.number('ko', 0.256, { style: 'percent' }), '26%');
  assert.equal(AION.i18n.fmt.relative('en')(-5, 'minute'), '5 minutes ago');
  assert.equal(AION.i18n.fmt.relative('en')(1, 'day'), 'tomorrow');
  assert.equal(AION.i18n.fmt.relative('en')(0, 'second'), 'now');
});

test('apply is a no-op on a root without querySelectorAll (no DOM in Node) and does not throw', () => {
  const { AION } = fresh();
  assert.doesNotThrow(() => AION.i18n.apply({}));
});

test('apply sets text and attributes from data-i18n / data-i18n-attr', () => {
  const { AION } = fresh();
  const attrs = {};
  const el = {
    textContent: '',
    getAttribute: (n) => ({ 'data-i18n': 'x.plain', 'data-i18n-attr': 'aria-label:x.hello; title:x.plain' }[n] ?? null),
    setAttribute: (n, v) => { attrs[n] = v; },
  };
  AION.i18n.apply({ querySelectorAll: () => [el] });
  assert.equal(el.textContent, '그대로');
  assert.deepEqual(attrs, { 'aria-label': '안녕 {name}', title: '그대로' });
  AION.store.set('lang', 'en');
  AION.i18n.apply({ querySelectorAll: () => [el] });
  assert.equal(el.textContent, 'Plain');
  assert.equal(attrs.title, 'Plain');
});
