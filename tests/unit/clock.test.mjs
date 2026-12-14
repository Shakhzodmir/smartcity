import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const fresh = () => createSandbox({ files: ['namespace', 'store', 'i18n', 'clock'] });
const FIGMA_TIME = '2025-12-12T05:30:00.000Z'; // 2025-12-12 14:30:00 in Seoul

test('QA mode freezes at 2025-12-12 14:30:00 Seoul time (the time of the Figma comps)', () => {
  const { AION } = fresh();
  AION.clock.init({ qa: true });
  assert.equal(AION.clock.isFrozen(), true);
  assert.equal(AION.clock.now().toISOString(), FIGMA_TIME);
  assert.equal(AION.clock.QA_DEFAULT, '2025-12-12T14:30:00+09:00');
  assert.deepEqual(plain(AION.clock.parts()), { year: 2025, month: 12, day: 12, hour: 14, minute: 30, second: 0, weekday: 5 });
});

test('a frozen clock does not move', () => {
  const { AION } = fresh();
  AION.clock.init({ qa: true });
  const a = AION.clock.now().getTime();
  const b = AION.clock.now().getTime();
  assert.equal(a, b);
});

test('QA mode with ?time= freezes at that time', () => {
  const { AION } = fresh();
  AION.clock.init({ qa: true, time: '2026-01-01T00:00:00+09:00' });
  assert.equal(AION.clock.isFrozen(), true);
  assert.deepEqual(plain(AION.clock.parts()), { year: 2026, month: 1, day: 1, hour: 0, minute: 0, second: 0, weekday: 4 });
});

test('outside QA mode the clock runs, starting from ?time= when it is given', () => {
  const { AION } = fresh();
  AION.clock.init({ time: '2030-06-15T09:00:00+09:00' });
  assert.equal(AION.clock.isFrozen(), false);
  const ms = AION.clock.now().getTime();
  const expected = Date.parse('2030-06-15T09:00:00+09:00');
  assert.ok(ms >= expected && ms < expected + 5000, `${ms - expected} ms after the requested time`);
  assert.equal(AION.clock.parts().hour, 9);
});

test('outside QA mode without ?time= it is the real time', () => {
  const { AION } = fresh();
  AION.clock.init({});
  assert.ok(Math.abs(AION.clock.now().getTime() - Date.now()) < 2000);
});

test('an invalid ?time= is reported and ignored', () => {
  const sb = fresh();
  sb.AION.clock.init({ time: 'tomorrow-ish' });
  assert.ok(Math.abs(sb.AION.clock.now().getTime() - Date.now()) < 2000);
  assert.equal(sb.errors.length, 1);
  assert.match(sb.errors[0].message, /ignored invalid \?time=tomorrow-ish/);
  const qa = fresh();
  qa.AION.clock.init({ qa: true, time: 'nonsense' });
  assert.equal(qa.AION.clock.now().toISOString(), FIGMA_TIME, 'QA falls back to the default time');
});

test('parts: the calendar of Seoul, hour 0 is never 24, weekdays count from Sunday = 0', () => {
  const { AION } = fresh();
  const p = (iso) => plain(AION.clock.parts(new Date(iso)));
  // 15:30 UTC on the 12th is already 00:30 on the 13th in Seoul
  assert.deepEqual(p('2025-12-12T15:30:00Z'), { year: 2025, month: 12, day: 13, hour: 0, minute: 30, second: 0, weekday: 6 });
  assert.equal(p('2025-12-14T00:00:00+09:00').weekday, 0);
  assert.equal(p('2025-12-14T00:00:00+09:00').hour, 0);
  assert.equal(p('2025-12-31T23:59:59+09:00').second, 59);
  assert.equal(p('2025-12-31T23:59:59+09:00').year, 2025);
  assert.equal(p('2026-01-01T00:00:00+09:00').year, 2026);
});

test('parts accepts a timestamp number too', () => {
  const { AION } = fresh();
  assert.equal(AION.clock.parts(Date.parse('2025-12-12T14:30:00+09:00')).hour, 14);
});

test('set(..., {freeze: true}) freezes at that time, ticks once, and returns false for a bad time', () => {
  const { AION } = fresh();
  AION.clock.init({});
  const ticks = [];
  AION.clock.on('tick', (d) => ticks.push(d.toISOString()));
  assert.equal(AION.clock.set('2025-12-12T22:00:00+09:00', { freeze: true }), true);
  assert.equal(AION.clock.isFrozen(), true);
  assert.equal(AION.clock.parts().hour, 22);
  assert.deepEqual(ticks, ['2025-12-12T13:00:00.000Z']);
  assert.equal(AION.clock.set('garbage'), false);
  assert.equal(AION.clock.set(NaN), false);
  assert.equal(AION.clock.parts().hour, 22, 'a bad time changes nothing');
  assert.equal(ticks.length, 1);
});

test('set without freeze jumps and keeps running; set accepts a Date and a number', () => {
  const { AION } = fresh();
  AION.clock.init({ qa: true });
  AION.clock.set(new Date('2025-07-01T08:15:00+09:00'));
  assert.equal(AION.clock.isFrozen(), false);
  const ms = AION.clock.now().getTime();
  const expected = Date.parse('2025-07-01T08:15:00+09:00');
  assert.ok(ms >= expected && ms < expected + 5000);
  AION.clock.set(Date.parse('2025-07-01T09:00:00+09:00'), { freeze: true });
  assert.equal(AION.clock.parts().hour, 9);
});

test('resume lets a frozen clock run on from where it stands (and ticks once); on a running clock it does nothing', () => {
  const { AION } = fresh();
  AION.clock.init({ qa: true });
  let ticks = 0;
  AION.clock.on('tick', () => ticks++);
  AION.clock.resume();
  assert.equal(AION.clock.isFrozen(), false);
  assert.equal(ticks, 1);
  const ms = AION.clock.now().getTime();
  const frozenAt = Date.parse(FIGMA_TIME);
  assert.ok(ms >= frozenAt && ms < frozenAt + 5000);
  AION.clock.resume();
  assert.equal(ticks, 1);
});

test('on: only "tick" exists; off removes the handler; a throwing handler does not stop the next one', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.clock.init({ qa: true });
  const seen = [];
  const off = AION.clock.on('tick', () => seen.push('a'));
  AION.clock.on('tick', () => { throw new Error('tick handler failed'); });
  AION.clock.on('tick', () => seen.push('c'));
  AION.clock.on('minute', () => seen.push('never'))();
  AION.clock.set('2025-12-12T14:31:00+09:00', { freeze: true });
  assert.deepEqual(seen, ['a', 'c']);
  assert.equal(sb.errors.length, 1);
  off();
  AION.clock.set('2025-12-12T14:32:00+09:00', { freeze: true });
  assert.deepEqual(seen, ['a', 'c', 'c']);
});

test('the 1 Hz ticker: aligned to the next second, silent while frozen, ticking once the clock runs, never doubled, stoppable', () => {
  const sb = fresh();
  const { AION, timers } = sb;
  AION.clock.init({ qa: true });
  const ticks = [];
  AION.clock.on('tick', (d) => ticks.push(d.getTime()));
  AION.clock.start();
  AION.clock.start();
  assert.equal(timers.pendingCount(), 1, 'start twice is one timer');
  const wait = timers.delays()[0];
  assert.ok(wait > 0 && wait <= 2000, String(wait));
  // frozen: the timer fires, nothing is emitted, a new timer is scheduled
  timers.runPending();
  assert.deepEqual(ticks, []);
  assert.equal(timers.pendingCount(), 1);
  // let the clock run: the next timer emits
  AION.clock.set('2025-12-12T14:30:00+09:00');
  const before = ticks.length;
  timers.runPending();
  assert.equal(ticks.length, before + 1);
  assert.equal(timers.pendingCount(), 1);
  AION.clock.stop();
  assert.equal(timers.pendingCount(), 0);
  AION.clock.stop();
  assert.equal(timers.runPending(), 0);
});

test('the ticker waits at least 30 ms: it never schedules a zero-length timer right before a second boundary', () => {
  const { AION, timers } = fresh();
  AION.clock.init({ qa: true, time: '2025-12-12T14:30:00.990+09:00' }); // 10 ms before the next second
  AION.clock.start();
  const wait = timers.delays()[0];
  assert.ok(wait >= 30, String(wait));
  AION.clock.stop();
});

test('the zone is Asia/Seoul and the formatters follow the clock', () => {
  const { AION } = fresh();
  assert.equal(AION.clock.zone, 'Asia/Seoul');
  AION.clock.init({ qa: true });
  assert.equal(AION.i18n.fmt.time('ko')(AION.clock.now(), { seconds: true }), '14:30:00');
});
