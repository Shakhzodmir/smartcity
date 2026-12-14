// CULTURE tab: the data provider (AION.data.culture), its pure logic (AION.cuLogic) and the content rules
// (both languages complete, nothing real left in the businesses, photos are small resized derivatives).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSandbox, plain, ROOT } from '../helpers/load.mjs';

const FILES = ['namespace', 'dom', 'store', 'i18n', 'registries', 'js/i18n/culture.js', 'js/data/culture-logic.js', 'js/data/culture.js'];
const fresh = () => createSandbox({ files: FILES });

/** every i18n key a snapshot refers to (fields called ...Key and ...Keys) */
function keysOf(snap) {
  const out = [];
  (function walk(o) {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') {
      for (const [k, v] of Object.entries(o)) {
        if (/Keys$/.test(k) && Array.isArray(v)) out.push(...v);
        else if (/Key$/.test(k) && typeof v === 'string') out.push(v);
        else walk(v);
      }
    }
  })(snap);
  return out;
}

const allPlaces = (snap) => [...snap.restaurants, ...snap.cafes];

test('the provider is registered, works before start() and is labelled demo', () => {
  const { AION } = fresh();
  assert.equal(AION.data.has('culture'), true);
  const snap = AION.data.culture.get(); // no start() yet: tabs mount before the providers are started
  assert.equal(snap.source, 'demo');
  assert.equal(snap.featuredSightId, 'palace');
  assert.equal(snap.sights.length, 1);
  assert.equal(snap.sights[0].id, 'palace');
  assert.equal(snap.tips.itemKeys.length, 6);
  assert.equal(snap.tips.moreKeys.length, 3);
  assert.ok(snap.quotes.length >= 5, 'enough quotes to cycle through');
  assert.equal(snap.restaurants.length, 2);
  assert.equal(snap.cafes.length, 2);
});

test('the content is deterministic: the same snapshot on every call and in every fresh load', () => {
  const a = fresh().AION.data.culture;
  const b = fresh().AION.data.culture;
  assert.deepEqual(plain(a.get()), plain(b.get()));
  assert.equal(a.get(), a.get(), 'the same object (no work per call)');
  a.start();
  a.stop();
  assert.deepEqual(plain(a.get()), plain(b.get()), 'start/stop change nothing');
});

test('the snapshot is frozen (nobody can change the content by accident)', () => {
  const snap = fresh().AION.data.culture.get();
  assert.throws(() => { snap.source = 'live'; }, { name: 'TypeError' });
  assert.throws(() => { snap.restaurants.push({}); }, { name: 'TypeError' });
  assert.throws(() => { snap.quotes[0].textKey = 'x'; }, { name: 'TypeError' });
});

test('ids are unique and stable (they become data-qa ids)', () => {
  const snap = fresh().AION.data.culture.get();
  assert.deepEqual(plain(allPlaces(snap).map((p) => p.id)), ['eats1', 'eats2', 'cafe1', 'cafe2']);
  assert.deepEqual(plain(snap.quotes.map((q) => q.id)), ['q1', 'q2', 'q3', 'q4', 'q5', 'q6']);
  assert.deepEqual(plain(snap.restaurants.map((p) => p.kind)), ['eats', 'eats']);
  assert.deepEqual(plain(snap.cafes.map((p) => p.kind)), ['cafe', 'cafe']);
});

test('every key the provider hands out exists in BOTH languages and is not empty', () => {
  const { AION } = fresh();
  const keys = keysOf(AION.data.culture.get());
  assert.ok(keys.length > 60, `${keys.length} keys`);
  const missing = [];
  for (const lang of ['ko', 'en']) {
    for (const k of keys) {
      const text = AION.i18n.raw(lang, k);
      if (text === undefined || String(text).trim() === '') missing.push(`${lang}:${k}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('no key of the culture bundle is unused by the provider or the UI strings list (typos in keys show up here)', () => {
  const { AION } = fresh();
  const used = new Set(keysOf(AION.data.culture.get()));
  const ui = new Set([
    'culture.demo', 'culture.demo.title', 'culture.more', 'culture.route', 'culture.hours', 'culture.dishes',
    'culture.status.open', 'culture.status.closed', 'culture.status.closedToday', 'culture.status.until', 'culture.status.opensAt',
    'culture.sight.title', 'culture.tips.title', 'culture.quote.title', 'culture.quote.next', 'culture.eats.title', 'culture.cafes.title',
  ]);
  const orphans = AION.i18n.keys('ko').filter((k) => k.startsWith('culture.') && !used.has(k) && !ui.has(k));
  assert.deepEqual(plain(orphans), []);
});

test('content safety: the businesses are fictional (no real name, no real number, no link, no e-mail address)', () => {
  const { AION } = fresh();
  const snap = AION.data.culture.get();
  for (const p of allPlaces(snap)) assert.match(p.phone, /^\+82 2-0000-\d{4}$/, `${p.id}: a number from the invalid 02-0000 range`);
  const texts = [];
  for (const lang of ['ko', 'en']) for (const k of AION.i18n.keys(lang)) if (k.startsWith('culture.')) texts.push(`${lang}:${k}=${AION.i18n.raw(lang, k)}`);
  const banned = [
    /tripadvisor/i, /https?:/i, /www\./i, /@/, /\.com\b/i,
    /853/, /tosokchon/i, /토속촌/, /tous\s*les\s*jours/i, /뚜레쥬르/, /themselves/i, /뎀셀브스/, /hana\s*tour/i, /하나투어/,
    /733-0853|737-7444|3210-4885|2266-5947|1644-3881/,
    /인사동|자하문로|삼일대로/,
  ];
  const hits = [];
  for (const t of texts) for (const re of banned) if (re.test(t)) hits.push(`${re} in ${t.slice(0, 60)}`);
  assert.deepEqual(hits, []);
  const source = fs.readFileSync(path.join(ROOT, 'js/data/culture.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'js/data/culture-logic.js'), 'utf8');
  assert.doesNotMatch(source, /tripadvisor|https?:\/\/|@\w+\.\w+/i);
});

test('every text is present in both languages and the quotes are short', () => {
  const { AION } = fresh();
  const snap = AION.data.culture.get();
  for (const q of snap.quotes) {
    for (const lang of ['ko', 'en']) {
      const text = AION.i18n.raw(lang, q.textKey);
      assert.ok(text.length <= 90, `${q.id} ${lang}: ${text.length} characters`);
      assert.match(text, /^“.+”$/, `${q.id} ${lang}: quotation marks as in the design`);
      assert.match(AION.i18n.raw(lang, q.byKey), /^- \S/, `${q.id} ${lang}: "- author" as in the design`);
    }
  }
  assert.equal(AION.i18n.raw('ko', snap.quotes[0].textKey), '“천 리 길도 한 걸음부터 시작된다.”', 'the first quote is the one of the Figma frame');
  assert.equal(AION.i18n.raw('ko', snap.quotes[0].byKey), '- Lao Tzu');
});

test('the English strings carry none of the typos of the Figma text', () => {
  const { AION } = fresh();
  const en = AION.i18n.keys('en').filter((k) => k.startsWith('culture.')).map((k) => AION.i18n.raw('en', k)).join('\n');
  for (const typo of [/pronounced is/i, /Wednesday- /, /Best If /, /TIPS for/, /\bQUOTE\b/, /Opens at/, /Jongro-Ku/i, /Near By/]) assert.doesNotMatch(en, typo);
});

test('the Figma strings that are kept stay as they are (Korean master layout)', () => {
  const { AION } = fresh();
  const ko = (k) => AION.i18n.raw('ko', k);
  assert.equal(ko('culture.sight.title'), '주변 문화 명소');
  assert.equal(ko('culture.tips.title'), '방문객을 위한 안내');
  assert.equal(ko('culture.quote.title'), '명언');
  assert.equal(ko('culture.eats.title'), '주변 맛집');
  assert.equal(ko('culture.cafes.title'), '주변 커피숍');
  assert.equal(ko('culture.sight.palace.head'), '경복궁 (Gyeongbokgung Palace) 한자: 景福宮');
  assert.equal(ko('culture.tips.2'), '입장료: 어른 3,000원 / 어린이 1,500원');
  assert.equal(ko('culture.tips.4'), '화요일 휴관');
});

test('hours: the printed text equals the text made from the numbers, in both languages', () => {
  const { AION } = fresh();
  const L = AION.cuLogic;
  for (const p of allPlaces(AION.data.culture.get())) {
    for (const lang of ['ko', 'en']) assert.equal(L.formatHours(p.hours, lang), AION.i18n.raw(lang, p.hoursKey), `${p.id} ${lang}`);
  }
  assert.equal(L.formatHours({ open: '11:30', close: '22:00' }, 'ko'), '11:30 오전 – 10:00 오후', 'the style of the Figma frame');
  assert.equal(L.formatHours({ open: '07:00', close: '22:30' }, 'en'), '07:00 AM – 10:30 PM');
  assert.equal(L.formatHours({ open: '00:00', close: '12:00' }, 'en'), '12:00 AM – 12:00 PM');
  assert.equal(L.formatHours({ open: 'x', close: '12:00' }, 'en'), null);
});

test('parseTime and clockText', () => {
  const { AION } = fresh();
  const L = AION.cuLogic;
  assert.equal(L.parseTime('11:30'), 690);
  assert.equal(L.parseTime('9:05'), 545);
  assert.equal(L.parseTime('24:00'), 1440);
  for (const bad of ['', '24:01', '12:60', '1230', 'ab:cd', null, undefined]) assert.equal(L.parseTime(bad), null, String(bad));
  assert.equal(L.clockText(1320), '22:00');
  assert.equal(L.clockText(1350), '22:30');
  assert.equal(L.clockText(1440), '00:00');
  assert.equal(L.clockText(-30), '23:30');
});

test('openStatus: open, before opening, after closing, closed day, midnight', () => {
  const { AION } = fresh();
  const L = AION.cuLogic;
  const palace = plain(AION.data.culture.get().sights[0].hours); // 09:00-18:00, closed on Tuesdays (weekday 2)
  const at = (hour, minute, weekday) => plain(L.openStatus(palace, { hour, minute, weekday }));
  assert.deepEqual(at(14, 30, 5), { state: 'open', untilMin: 1080 }, 'Friday 14:30 (the QA time of the Figma frames)');
  assert.deepEqual(at(9, 0, 5), { state: 'open', untilMin: 1080 }, 'the opening minute counts as open');
  assert.deepEqual(at(8, 59, 5), { state: 'closed', opensMin: 540 });
  assert.deepEqual(at(17, 59, 1), { state: 'open', untilMin: 1080 });
  assert.deepEqual(at(18, 0, 1), { state: 'closed' }, 'the closing minute is closed, nothing more today');
  assert.deepEqual(at(14, 30, 2), { state: 'closedToday' }, 'Tuesday');
  const night = { open: '18:00', close: '02:00' }; // open past midnight
  assert.equal(L.openStatus(night, { hour: 23, minute: 0, weekday: 5 }).state, 'open');
  assert.equal(L.openStatus(night, { hour: 1, minute: 30, weekday: 6 }).state, 'open');
  assert.deepEqual(plain(L.openStatus(night, { hour: 12, minute: 0, weekday: 6 })), { state: 'closed', opensMin: 1080 });
  assert.equal(L.openStatus({ open: 'bad', close: '10:00' }, { hour: 1, minute: 0, weekday: 1 }).state, 'closed');
  assert.equal(L.openStatus(palace, null).state, 'closed');
});

test('at the QA time every place and the palace are open, and at 23:30 the cafes decide differently', () => {
  const { AION } = fresh();
  const L = AION.cuLogic;
  const snap = AION.data.culture.get();
  const friday1430 = { hour: 14, minute: 30, weekday: 5 };
  for (const p of allPlaces(snap)) assert.equal(L.openStatus(p.hours, friday1430).state, 'open', p.id);
  assert.equal(L.openStatus(snap.sights[0].hours, friday1430).state, 'open');
  const late = { hour: 23, minute: 30, weekday: 5 };
  assert.deepEqual(plain(allPlaces(snap).map((p) => L.openStatus(p.hours, late).state)), ['closed', 'closed', 'closed', 'closed']);
  const evening = { hour: 22, minute: 15, weekday: 5 };
  assert.deepEqual(plain(allPlaces(snap).map((p) => L.openStatus(p.hours, evening).state)), ['closed', 'closed', 'open', 'open']);
});

test('quote timer step: nothing before 20 s, one step at 20 s, one step only after a long pause, backwards time only restarts the window', () => {
  const { AION } = fresh();
  const L = AION.cuLogic;
  const T0 = Date.parse('2025-12-12T14:30:00+09:00');
  const step = (s, ms) => plain(L.stepQuote(s, T0 + ms, 6, 20000));
  assert.equal(L.QUOTE_EVERY_MS, 20000);
  let s = { index: 0, lastMs: T0 };
  assert.deepEqual(step(s, 0), { index: 0, lastMs: T0, changed: false });
  assert.deepEqual(step(s, 19999), { index: 0, lastMs: T0, changed: false });
  assert.deepEqual(step(s, 20000), { index: 1, lastMs: T0 + 20000, changed: true });
  assert.deepEqual(step(s, 65000), { index: 1, lastMs: T0 + 65000, changed: true }, 'a jump of 65 s moves ONE quote, not three');
  assert.deepEqual(step({ index: 5, lastMs: T0 }, 20000), { index: 0, lastMs: T0 + 20000, changed: true }, 'wraps around');
  assert.deepEqual(step({ index: 3, lastMs: T0 + 50000 }, 0), { index: 3, lastMs: T0, changed: false }, 'the clock went back');
  assert.deepEqual(plain(L.stepQuote({ index: 2, lastMs: T0 }, T0 + 1, 0, 20000)), { index: 0, lastMs: T0 + 1, changed: false }, 'no quotes');
  assert.equal(L.nextIndex(5, 6), 0);
  assert.equal(L.nextIndex(0, 6), 1);
  assert.equal(L.nextIndex(0, 0), 0);
});

test('refresh tells the subscribers once and resolves; an unsubscribed listener hears nothing', async () => {
  const { AION } = fresh();
  const seen = [];
  const off = AION.data.culture.subscribe((snap) => seen.push(snap.source));
  await AION.data.culture.refresh();
  assert.deepEqual(seen, ['demo']);
  off();
  await AION.data.culture.refresh();
  assert.deepEqual(seen, ['demo']);
  assert.equal(AION.data.culture.subscribe(null)(), undefined, 'a bad listener gives a harmless off function');
});

test('photos are small resized derivatives (jpg or svg), never the originals, and every one the provider names exists', () => {
  const dir = path.join(ROOT, 'assets', 'culture');
  const files = fs.readdirSync(dir).filter((f) => !f.startsWith('.'));
  assert.ok(files.length >= 7, files.join(', '));
  for (const f of files) {
    assert.match(f, /^cu-[a-z0-9-]+\.(jpg|svg)$/, `${f}: cu- prefix, jpg or svg`);
    const size = fs.statSync(path.join(dir, f)).size;
    assert.ok(size < 250 * 1024, `${f} is ${Math.round(size / 1024)} KB`);
    if (f.endsWith('.jpg')) {
      const head = fs.readFileSync(path.join(dir, f)).subarray(0, 3);
      assert.deepEqual([...head], [0xff, 0xd8, 0xff], `${f} is a real JPEG`);
    }
  }
  const { AION } = fresh();
  const snap = AION.data.culture.get();
  for (const photo of [...snap.sights.map((s) => s.photo), ...allPlaces(snap).map((p) => p.photo)]) {
    assert.ok(fs.existsSync(path.join(ROOT, photo)), photo);
  }
});
