// News area: the simulated feed (js/data/news.js, js/data/news-content.js) and its strings (js/i18n/news.js).
// Pure logic only (no document): the market walk, number formats, the article window, the history sets, the provider and its clock handling.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSandbox, plain, ROOT } from '../helpers/load.mjs';

const FILES = ['namespace', 'dom', 'store', 'i18n', 'clock', 'rng', 'registries', 'js/data/news-content.js', 'js/data/news.js', 'js/i18n/news.js'];
const COMP_TIME = '2025-12-12T14:30:00+09:00';

/** A fresh sandbox. qa: true = what ?qa=1 does (flag in the store, frozen clock at the time of the Figma comps). */
function fresh({ qa = true, at } = {}) {
  const sb = createSandbox({ files: FILES });
  const { AION } = sb;
  AION.store.init({ params: { qa }, persist: false });
  AION.clock.init({ qa });
  if (at) AION.clock.set(at, { freeze: true });
  return sb;
}

const defsOf = (D) => ['fx', 'stock'].flatMap((g) => D.QUOTES[g].map((q) => ({ id: q.id, group: g, label: q.label, value: q.value, pct: q.pct, digits: q.digits, vol: q.vol })));
const ms = (iso) => Date.parse(iso);

// ---------------------------------------------------------------------------------------------------------------------------
// content

test('content: article ids are unique, every article has its art file, the visible window fits the pool', () => {
  const { AION } = fresh();
  const D = AION.newsData;
  const ids = D.ARTICLES.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(D.ARTICLES.length > D.VISIBLE, 'more articles than cards, so that a refresh has something new to show');
  assert.equal(D.VISIBLE, 4, 'the Figma frame has four cards');
  for (const a of [...D.ARTICLES, D.NOTICE]) {
    const file = path.join(ROOT, 'assets', 'news', `nw-art-${a.art}.svg`);
    assert.ok(fs.existsSync(file), `assets/news/nw-art-${a.art}.svg exists`);
  }
});

test('content: every key the tables point at exists in both languages', () => {
  const { AION } = fresh();
  const D = AION.newsData;
  const keys = [];
  for (const a of D.ARTICLES) for (const part of ['title', 'body', 'long1', 'long2', 'byline']) keys.push(`news.${a.id}.${part}`);
  for (const s of D.SCHEDULE) keys.push(`news.schedule.${s.id}`);
  keys.push(`news.notice.${D.NOTICE.id}`);
  for (const set of D.HISTORY) for (const f of set.facts) keys.push(f.key);
  for (const lang of ['ko', 'en']) {
    for (const k of keys) assert.ok(AION.i18n.raw(lang, k), `${lang} ${k}`);
  }
  assert.ok(keys.length > 60);
});

test('content: no real person, party, company, agency or real event in the articles and the notice (the Figma texts were replaced by fiction)', () => {
  const { AION } = fresh();
  const D = AION.newsData;
  const banned = /시진핑|이재명|Xi Jinping|Jae Myung|APEC|아시아·태평양|연합뉴스|Yonhap|Korea Times|코리아타임스|이해린|알리사|박한솔|Lee Hae-rin|Alyssa|Park Han-sol|이태원|Itaewon|백남준|Nam June|코스피|KOSPI|소방관|firefighter|경주|Gyeongju|신라|Silla|트럼프|Trump|Samsung|삼성|네이버|Naver|Hyundai|현대자동차/i;
  const keys = [`news.notice.${D.NOTICE.id}`];
  for (const a of D.ARTICLES) for (const part of ['title', 'body', 'long1', 'long2', 'byline']) keys.push(`news.${a.id}.${part}`);
  for (const lang of ['ko', 'en']) for (const k of keys) assert.doesNotMatch(AION.i18n.raw(lang, k), banned, `${lang} ${k}`);
});

test('content: every story says it is invented (long text ends with the notice), and the demo label exists', () => {
  const { AION } = fresh();
  const D = AION.newsData;
  for (const a of D.ARTICLES) {
    assert.match(AION.i18n.raw('ko', `news.${a.id}.long2`), /시연|가상/, `ko ${a.id}`);
    assert.match(AION.i18n.raw('en', `news.${a.id}.long2`), /invented for demonstration/, `en ${a.id}`);
  }
  assert.equal(AION.i18n.raw('ko', 'news.demo'), '데모');
  assert.equal(AION.i18n.raw('en', 'news.demo'), 'Demo');
});

test('content: the emergency number is a public one (112) and the schedule uses 24-hour times in order', () => {
  const { AION } = fresh();
  const D = AION.newsData;
  assert.equal(D.NOTICE.number, '112');
  assert.deepEqual(plain(D.SCHEDULE.map((s) => s.time)), ['10:00', '14:00', '16:00', '19:00']);
});

test('content: history sets are valid calendar dates with years and keys; the comp set is Nov 3 with the seven facts of the design', () => {
  const { AION } = fresh();
  const D = AION.newsData;
  const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const ids = D.HISTORY.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const s of D.HISTORY) {
    assert.equal(s.id, String(s.month).padStart(2, '0') + String(s.day).padStart(2, '0'));
    assert.ok(s.month >= 1 && s.month <= 12 && s.day >= 1 && s.day <= days[s.month - 1], s.id);
    assert.ok(s.facts.length >= 3, `${s.id} has at least three facts`);
    for (const f of s.facts) {
      assert.ok(Number.isInteger(f.year) && f.year > 0 && f.year < 2100, `${s.id} ${f.year}`);
      assert.equal(f.key, `news.h.${s.id}.${f.year}`);
    }
  }
  const comp = D.HISTORY.find((s) => s.id === D.FIXTURE_HISTORY);
  assert.deepEqual(plain(comp.facts.map((f) => f.year)), [1935, 1906, 1957, 1969, 644, 1534, 1992]);
  assert.equal(D.HISTORY[0].id, D.FIXTURE_HISTORY, 'the comp set is listed first (it wins ties)');
});

// ---------------------------------------------------------------------------------------------------------------------------
// number formats

test('formatValue: one format for every number (thousands comma, dot decimals, fixed digits)', () => {
  const D = fresh().AION.newsData;
  assert.equal(D.formatValue(1438.82, 2), '1,438.82');
  assert.equal(D.formatValue(883.08, 2), '883.08');
  assert.equal(D.formatValue(4107.82, 2), '4,107.82');
  assert.equal(D.formatValue(6791.69, 2), '6,791.69');
  assert.equal(D.formatValue(0.1062, 4), '0.1062');
  assert.equal(D.formatValue(1.1635, 4), '1.1635');
  assert.equal(D.formatValue(1234567.891, 1), '1,234,567.9');
  assert.equal(D.formatValue(12, 0), '12');
  assert.equal(D.formatValue(999.999, 2), '1,000.00');
  assert.equal(D.formatValue(NaN, 2), '');
});

test('formatChange: the sign is always written, two decimals, zero counts as up, rounding to zero never gives "-0.00%"', () => {
  const D = fresh().AION.newsData;
  assert.deepEqual(plain(D.formatChange(0.21)), { text: '+0.21%', dir: 'up' });
  assert.deepEqual(plain(D.formatChange(-0.21)), { text: '-0.21%', dir: 'down' });
  assert.deepEqual(plain(D.formatChange(-0.026)), { text: '-0.03%', dir: 'down' });
  assert.deepEqual(plain(D.formatChange(1.2749)), { text: '+1.27%', dir: 'up' });
  assert.deepEqual(plain(D.formatChange(0)), { text: '+0.00%', dir: 'up' });
  assert.deepEqual(plain(D.formatChange(-0.001)), { text: '+0.00%', dir: 'up' });
  assert.deepEqual(plain(D.formatChange(undefined)), { text: '+0.00%', dir: 'up' });
});

// ---------------------------------------------------------------------------------------------------------------------------
// the market

test('market: step 0 is the Figma comp (values, signed changes, arrows), with the number formats normalised', () => {
  const D = fresh().AION.newsData;
  const q = plain(D.createMarket(defsOf(D), 'x').quotes());
  assert.deepEqual(q.map((x) => x.id), ['krwusd', 'eurusd', 'krwjpy', 'spx', 'kosdaq', 'xauusd']);
  assert.deepEqual(q.map((x) => x.valueText), ['1,438.82', '1,438.82', '0.1062', '6,791.69', '883.08', '4,107.82']);
  assert.deepEqual(q.map((x) => x.changeText), ['+0.21%', '-0.21%', '-0.03%', '-0.79%', '+1.27%', '-1.21%']);
  assert.deepEqual(q.map((x) => x.dir), ['up', 'down', 'down', 'down', 'up', 'down']);
  assert.deepEqual(q.map((x) => x.group), ['fx', 'fx', 'fx', 'stock', 'stock', 'stock']);
  assert.ok(q.every((x) => x.move === null), 'nothing has moved yet');
});

test('market: the walk is deterministic (same seed, same steps), and seeds differ', () => {
  const D = fresh().AION.newsData;
  const a = D.createMarket(defsOf(D), 'seed-1');
  const b = D.createMarket(defsOf(D), 'seed-1');
  const c = D.createMarket(defsOf(D), 'seed-2');
  a.stepTo(50);
  b.stepTo(50);
  c.stepTo(50);
  assert.deepEqual(plain(a.quotes()), plain(b.quotes()));
  assert.notDeepEqual(plain(a.quotes().map((x) => x.valueText)), plain(c.quotes().map((x) => x.valueText)));
});

test('market: stepTo(n) equals n single steps, and going back replays to the same state', () => {
  const D = fresh().AION.newsData;
  const jump = D.createMarket(defsOf(D), 'k');
  const walk = D.createMarket(defsOf(D), 'k');
  jump.stepTo(37);
  for (let i = 1; i <= 37; i++) walk.stepTo(i);
  assert.equal(jump.step, 37);
  assert.equal(walk.step, 37);
  assert.deepEqual(plain(jump.quotes()), plain(walk.quotes()));
  const back = D.createMarket(defsOf(D), 'k');
  back.stepTo(80);
  const moved = back.stepTo(37);
  assert.equal(back.step, 37);
  assert.deepEqual(plain(back.quotes().map((x) => x.valueText)), plain(jump.quotes().map((x) => x.valueText)));
  assert.equal(moved.length, 6, 'a replay reports every quote as changed');
  const same = D.createMarket(defsOf(D), 'k');
  assert.deepEqual(plain(same.stepTo(0)), [], 'stepTo(0) at step 0 changes nothing');
});

test('market: every step moves at least one quote and each reported move is a real change in the reported direction', () => {
  const D = fresh().AION.newsData;
  const m = D.createMarket(defsOf(D), 'moves');
  let two = 0;
  for (let i = 1; i <= 400; i++) {
    const before = plain(m.quotes());
    const moved = m.stepTo(i);
    assert.ok(moved.length >= 1 && moved.length <= 2, `step ${i}: ${moved.length} moved`);
    if (moved.length === 2) two++;
    const after = plain(m.quotes());
    for (const id of moved) {
      const b = before.find((x) => x.id === id);
      const a = after.find((x) => x.id === id);
      assert.notEqual(a.value, b.value, `${id} changed at step ${i}`);
      assert.equal(a.move, a.value > b.value ? 'up' : 'down');
    }
    for (const a of after) if (!moved.includes(a.id)) assert.equal(a.value, before.find((x) => x.id === a.id).value, `${a.id} stays at step ${i}`);
  }
  assert.ok(two > 60 && two < 220, `two moves in a step happen sometimes (${two} of 400)`);
});

test('market: values stay positive, near the comp, with the right number of decimals, and the arrow follows the sign of the change', () => {
  const D = fresh().AION.newsData;
  const defs = defsOf(D);
  const m = D.createMarket(defs, 'long-run');
  m.stepTo(30000);
  for (const q of plain(m.quotes())) {
    const d = defs.find((x) => x.id === q.id);
    assert.ok(q.value > 0, q.id);
    assert.ok(Math.abs(q.value / d.value - 1) < 0.03, `${q.id} stays within 3% of the comp value (${q.valueText})`);
    assert.equal((q.valueText.split('.')[1] || '').length, d.digits, `${q.id} digits`);
    assert.match(q.changeText, /^[+-]\d+\.\d\d%$/);
    assert.equal(q.dir, q.changeText.startsWith('-') ? 'down' : 'up');
  }
});

test('market: a long jump (hours of clock time) is replayed and stays deterministic', () => {
  const D = fresh().AION.newsData;
  const a = D.createMarket(defsOf(D), 'days');
  const b = D.createMarket(defsOf(D), 'days');
  a.stepTo(40000);
  b.stepTo(40000);
  assert.deepEqual(plain(a.quotes()), plain(b.quotes()));
});

// ---------------------------------------------------------------------------------------------------------------------------
// articles and history

test('windowFor: four of six articles, a refresh slides the window back by one so the previous article comes in on top', () => {
  const D = fresh().AION.newsData;
  assert.deepEqual(plain(D.windowFor(0, 4, 6)), [0, 1, 2, 3]);
  assert.deepEqual(plain(D.windowFor(1, 4, 6)), [5, 0, 1, 2]);
  assert.deepEqual(plain(D.windowFor(2, 4, 6)), [4, 5, 0, 1]);
  assert.deepEqual(plain(D.windowFor(6, 4, 6)), [0, 1, 2, 3], 'six refreshes later the window is back');
  const tops = [0, 1, 2, 3, 4, 5].map((r) => D.windowFor(r, 4, 6)[0]);
  assert.deepEqual(plain([...tops].sort()), [0, 1, 2, 3, 4, 5], 'every article is the newest one once');
});

test('history: day of year, nearest set on the calendar circle, weekday of a date', () => {
  const D = fresh().AION.newsData;
  assert.equal(D.dayOfYear(1, 1), 1);
  assert.equal(D.dayOfYear(12, 31), 365);
  assert.equal(D.dayOfYear(3, 1), D.dayOfYear(2, 29) + 0, 'Feb 29 counts as Mar 1');
  const near = (m, d) => D.nearestHistory(m, d, D.HISTORY).id;
  assert.equal(near(11, 3), '1103');
  assert.equal(near(12, 12), '1212');
  assert.equal(near(12, 14), '1212');
  assert.equal(near(12, 31), '0101', 'the calendar is a circle: Dec 31 is next to Jan 1');
  assert.equal(near(1, 20), '0101');
  assert.equal(near(2, 10), '0314');
  assert.equal(near(6, 1), '0720');
  assert.equal(near(9, 15), '1009');
  assert.equal(near(10, 12), '1009');
  assert.equal(near(10, 25), '1103', 'Oct 25 is closer to Nov 3 (9 days) than to Oct 9 (16 days)');
  assert.equal(D.weekdayOf(2025, 11, 3), 1, 'Monday, as in the Figma comp');
  assert.equal(D.weekdayOf(2025, 12, 12), 5, 'Friday, the date of the comps');
  assert.equal(D.weekdayOf(2026, 12, 14), 1);
});

// ---------------------------------------------------------------------------------------------------------------------------
// the provider

test('provider: registered as AION.data.news; QA mode returns the Figma comp', () => {
  const { AION } = fresh();
  assert.equal(AION.data.has('news'), true);
  const s = plain(AION.data.news.get());
  assert.equal(s.source, 'demo');
  assert.equal(s.rev, 0);
  assert.equal(s.reason, 'init');
  assert.deepEqual(s.changed, []);
  assert.deepEqual(s.articles.map((a) => a.id), ['a1', 'a2', 'a3', 'a4']);
  assert.ok(s.articles.every((a) => !a.isNew));
  assert.deepEqual(s.articles.map((a) => a.base), ['news.a1', 'news.a2', 'news.a3', 'news.a4']);
  assert.deepEqual(s.fx.map((q) => `${q.label} ${q.valueText} ${q.changeText}`), ['KRW to USD 1,438.82 +0.21%', 'EUR to USD 1,438.82 -0.21%', 'KRW to JPY 0.1062 -0.03%']);
  assert.deepEqual(s.stock.map((q) => `${q.label} ${q.valueText} ${q.changeText}`), ['SPX 6,791.69 -0.79%', 'KOSDAQ (KQ11) 883.08 +1.27%', 'XAUUSD 4,107.82 -1.21%']);
  assert.deepEqual(s.schedule.map((r) => `${r.time} ${r.key}`), ['10:00 news.schedule.s1', '14:00 news.schedule.s2', '16:00 news.schedule.s3', '19:00 news.schedule.s4']);
  assert.deepEqual(s.notice, { id: 'n1', art: 'notice', key: 'news.notice.n1', number: '112' });
  assert.equal(s.history.id, '1103');
  assert.equal(s.history.weekday, 1);
  assert.equal(s.history.year, 2025);
  assert.equal(s.updatedISO, '2025-12-12T05:30:00.000Z');
  assert.equal(s.history.facts.length, 7);
});

test('provider: outside QA mode the euro row has a euro rate and the history set is the one nearest to the clock date', () => {
  const { AION } = fresh({ qa: false, at: '2026-12-14T10:00:00+09:00' });
  const s = plain(AION.data.news.get());
  assert.equal(s.fx[1].valueText, '1.1635');
  assert.equal(s.fx[1].changeText, '-0.21%');
  assert.equal(s.fx[0].valueText, '1,438.82');
  assert.equal(s.history.id, '1212');
  assert.equal(s.history.year, 2026);
  assert.equal(s.history.weekday, 6, 'Dec 12 2026 is a Saturday');
});

test('provider: get() returns copies (changing one does not change the feed)', () => {
  const { AION } = fresh();
  const a = AION.data.news.get();
  a.fx[0].valueText = 'x';
  a.articles.length = 0;
  a.history.facts.length = 0;
  a.schedule[0].time = 'x';
  const b = plain(AION.data.news.get());
  assert.equal(b.fx[0].valueText, '1,438.82');
  assert.equal(b.articles.length, 4);
  assert.equal(b.history.facts.length, 7);
  assert.equal(b.schedule[0].time, '10:00');
});

test('provider: refresh slides the article window, marks the newest, moves the market, tells subscribers, resolves with the snapshot', async () => {
  const { AION } = fresh();
  const seen = [];
  const off = AION.data.news.subscribe((s) => seen.push(plain(s)));
  const before = plain(AION.data.news.get());
  const result = plain(await AION.data.news.refresh());
  assert.equal(seen.length, 1);
  assert.equal(seen[0].reason, 'refresh');
  assert.equal(seen[0].rev, 1);
  assert.deepEqual(seen[0].articles.map((a) => a.id), ['a6', 'a1', 'a2', 'a3']);
  assert.deepEqual(seen[0].articles.map((a) => a.isNew), [true, false, false, false]);
  assert.ok(seen[0].changed.length >= 1, 'quotes moved');
  assert.notDeepEqual(seen[0].fx.concat(seen[0].stock).map((q) => q.valueText), before.fx.concat(before.stock).map((q) => q.valueText));
  assert.deepEqual(result, seen[0]);
  await AION.data.news.refresh();
  assert.deepEqual(seen[1].articles.map((a) => a.id), ['a5', 'a6', 'a1', 'a2']);
  off();
  await AION.data.news.refresh();
  assert.equal(seen.length, 2, 'after off() nobody is told');
});

test('provider: the clock drives the walk; the step comes from elapsed time, one jump = several steps, a small advance = none', () => {
  const { AION } = fresh();
  const seen = [];
  AION.data.news.subscribe((s) => seen.push(plain(s)));
  AION.data.news.start();
  const t0 = ms(COMP_TIME);
  const STEP = AION.newsData.STEP_MS;

  AION.clock.set(t0 + STEP - 1, { freeze: true });
  assert.equal(seen.length, 0, 'less than one step: nothing moves');
  AION.clock.set(t0 + STEP, { freeze: true });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].reason, 'tick');
  assert.ok(seen[0].changed.length >= 1);

  AION.clock.set(t0 + 5 * STEP, { freeze: true }); // one tick event, five steps worth of time
  assert.equal(seen.length, 2);
  const m = AION.newsData.createMarket(
    ['fx', 'stock'].flatMap((g) => AION.newsData.QUOTES[g].map((q) => ({ id: q.id, group: g, label: q.label, value: q.value, pct: q.pct, digits: q.digits, vol: q.vol }))),
    'news:1'
  );
  m.stepTo(5);
  assert.deepEqual(seen[1].fx.concat(seen[1].stock).map((q) => q.valueText), plain(m.quotes().map((q) => q.valueText)), 'the state after the jump equals five single steps');

  AION.clock.set(t0 + 5 * STEP + 100, { freeze: true });
  assert.equal(seen.length, 2, 'the same step again: no notification');
});

test('provider: going back in time replays the walk to that step; stop() stops following the clock', () => {
  const { AION } = fresh();
  const seen = [];
  AION.data.news.subscribe((s) => seen.push(plain(s)));
  AION.data.news.start();
  const t0 = ms(COMP_TIME);
  const STEP = AION.newsData.STEP_MS;
  AION.clock.set(t0 + 10 * STEP, { freeze: true });
  const atTen = plain(AION.data.news.get());
  AION.clock.set(t0 + 2 * STEP, { freeze: true });
  assert.equal(seen.length, 2);
  assert.equal(seen[1].changed.length, 6, 'a replay reports all quotes');
  AION.clock.set(t0 + 10 * STEP, { freeze: true });
  assert.deepEqual(plain(AION.data.news.get()).fx, atTen.fx, 'the same time gives the same numbers again');
  AION.clock.set(t0 - 100 * STEP, { freeze: true });
  assert.deepEqual(plain(AION.data.news.get()).fx.map((q) => q.valueText), ['1,438.82', '1,438.82', '0.1062'], 'before the start: the comp');

  AION.data.news.stop();
  const n = seen.length;
  AION.clock.set(t0 + 50 * STEP, { freeze: true });
  assert.equal(seen.length, n, 'stopped');
  AION.data.news.start();
  AION.clock.set(t0 + 60 * STEP, { freeze: true });
  assert.equal(seen.length, n + 1, 'started again');
});

test('provider: the same actions give the same feed in two fresh pages (deterministic), a reset puts the feed back to the start', async () => {
  const run = async () => {
    const { AION } = fresh();
    AION.data.news.start();
    AION.clock.set(ms(COMP_TIME) + 7 * AION.newsData.STEP_MS, { freeze: true });
    await AION.data.news.refresh();
    return plain(AION.data.news.get());
  };
  const a = await run();
  const b = await run();
  assert.deepEqual(a, b);

  const { AION } = fresh();
  AION.data.news.start();
  const seen = [];
  AION.data.news.subscribe((s) => seen.push(plain(s)));
  await AION.data.news.refresh();
  AION.clock.set(ms(COMP_TIME) + 9 * AION.newsData.STEP_MS, { freeze: true });
  assert.equal(AION.data.news.get().rev, 1);
  AION.bus.emit('reset');
  const last = seen[seen.length - 1];
  assert.equal(last.reason, 'reset');
  assert.equal(last.rev, 0);
  assert.deepEqual(last.articles.map((x) => x.id), ['a1', 'a2', 'a3', 'a4']);
  assert.deepEqual(last.fx.map((q) => q.valueText), ['1,438.82', '1,438.82', '0.1062']);
});

test('provider: no errors were reported while loading and running (the sandbox has no document)', async () => {
  const sb = fresh();
  sb.AION.data.news.start();
  await sb.AION.data.news.refresh();
  sb.AION.clock.set(ms(COMP_TIME) + 30000, { freeze: true });
  sb.AION.data.news.stop();
  assert.deepEqual(sb.errors, []);
});
