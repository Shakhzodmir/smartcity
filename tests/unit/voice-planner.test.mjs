// The pure journey planner of the AI voice screen (js/features/voice-planner.js): the three options, the numbers of the Figma example, the timeline,
// the clock (fixed UTC+9), the schedule of the trains, bus ETAs from outside, and the invariants over EVERY pair of stations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const P = createSandbox({ files: ['namespace', 'js/features/voice-planner.js'] }).AION.voicePlanner;
const ANCHOR = Date.parse('2025-12-12T14:30:00+09:00'); // the QA clock: the time of the Figma comps
const at = (hhmm, day = '2025-12-12') => Date.parse(`${day}T${hhmm}:00+09:00`);
const ids = P.stationIds();

test('the Figma example at 14:30: three options, fastest (recommended) first, with the numbers of the design', () => {
  const r = plain(P.plan('seoul', 'hongdae', ANCHOR));
  assert.equal(r.ok, true);
  assert.equal(r.here, false);
  assert.deepEqual(r.options.map((o) => o.id), ['metro', 'busmetro', 'bus']);
  assert.deepEqual(r.options.map((o) => o.recommended), [true, false, false]);
  // [minutes, km, fare, stops]
  assert.deepEqual(r.options.map((o) => [o.minutes, o.km, o.fare, o.stops]), [[16, 8.2, 1400, 3], [28, 9.1, 1500, 8], [35, 11.5, 1300, 12]]);
  assert.deepEqual(r.options.map((o) => [o.depart, o.arrive]), [['14:30', '14:46'], ['14:30', '14:58'], ['14:30', '15:05']]);
});

test('option 1 is walk 2, wait 2, ride 11, walk 1 (the Figma bar says 12 and the total 15: corrected so that the numbers add up) and its four times are the Figma ones', () => {
  const o = plain(P.plan('seoul', 'hongdae', ANCHOR).options[0]);
  assert.deepEqual(o.segments.map((s) => [s.kind, s.min]), [['walk', 2], ['wait', 2], ['ride', 11], ['walk', 1]]);
  assert.deepEqual(o.marks.map((m) => [m.key, m.at]), [['start', '14:30'], ['stop', '14:32'], ['board', '14:34'], ['arrive', '14:46']]);
  assert.equal(o.marks[1].platform, 3);
  assert.deepEqual(o.steps.map((s) => s.kind), ['metro-board', 'metro-ride', 'exit']);
  assert.deepEqual(o.steps[0], { kind: 'metro-board', line: '2', towards: 'hongdae', platform: 3, nextMin: 2 });
  assert.deepEqual(o.steps[1].path, ['seoul', 'cityhall', 'sinchon', 'hongdae']);
  assert.equal(o.steps[1].stops, 3);
  assert.equal(o.steps[1].min, 11);
  assert.equal(o.title.kind, 'metro');
});

test('option 2 (bus 101 + transfer at City Hall) and option 3 (direct bus 271) are the Figma cards', () => {
  const [, b, c] = plain(P.plan('seoul', 'hongdae', ANCHOR).options);
  assert.deepEqual(b.segments.map((s) => s.min), [1, 4, 22, 1]);
  assert.deepEqual(b.steps.map((s) => s.kind), ['bus-board', 'transfer', 'metro-to']);
  assert.deepEqual([b.steps[0].route, b.steps[0].bay, b.steps[0].arriveMin, b.steps[0].bus], ['101', 4, 5, 'regular']);
  assert.deepEqual([b.steps[1].at, b.steps[1].toLine, b.steps[1].walkM, b.steps[1].min], ['cityhall', '2', 200, 3]);
  assert.deepEqual([b.steps[2].stops, b.steps[2].min, b.steps[2].to], [2, 8, 'hongdae']);
  assert.deepEqual(b.marks.map((m) => m.at), ['14:30', '14:31', '14:35', '14:58']);
  assert.deepEqual(c.segments.map((s) => s.min), [1, 4, 30, 0]);
  assert.deepEqual(c.steps.map((s) => s.kind), ['bus-board', 'bus-ride', 'bus-exit']);
  assert.deepEqual([c.steps[0].route, c.steps[0].bus, c.steps[1].stops, c.steps[1].min], ['271', 'direct', 12, 30]);
  assert.deepEqual(c.marks.map((m) => m.at), ['14:30', '14:31', '14:35', '15:05']);
});

test('clock times are Seoul time (UTC+9) whatever the machine zone is: 05:30 UTC is 14:30, midnight wraps', () => {
  assert.equal(P.plan('seoul', 'hongdae', Date.parse('2025-12-12T05:30:00Z')).depart, '14:30');
  assert.equal(P.plan('seoul', 'hongdae', new Date('2025-12-12T05:30:00Z')).depart, '14:30');
  const late = plain(P.plan('seoul', 'hongdae', at('23:50')));
  assert.equal(late.depart, '23:50');
  assert.match(late.options[0].arrive, /^00:\d\d$/, 'the arrival after midnight is shown as 00:xx');
  assert.equal(P.clockStr(24 * 60 + 5), '00:05');
  assert.equal(P.clockStr(-1), '23:59');
});

test('the metro runs on a schedule: the wait depends on the minute, the train (and so the arrival) stays the same inside one headway', () => {
  const arrive = (hhmm) => plain(P.plan('seoul', 'hongdae', at(hhmm)).options[0]);
  // line 2: a train every 6 minutes at :04, :10, :16, ... ; the platform is reached 2 minutes after the start
  assert.equal(arrive('14:30').segments[1].min, 2);
  assert.equal(arrive('14:31').segments[1].min, 1);
  assert.equal(arrive('14:32').segments[1].min, 0, 'the train leaves exactly as we arrive: no wait');
  assert.equal(arrive('14:33').segments[1].min, 5, 'just missed it');
  assert.equal(arrive('14:31').arrive, arrive('14:30').arrive, 'the same train');
  assert.equal(arrive('14:32').arrive, '14:46');
  assert.equal(arrive('14:33').arrive, '14:52');
  assert.equal(P.nextTrain(P.localMinute(at('14:32')), '2') - P.localMinute(at('14:32')), 2);
  assert.equal(P.nextTrain(P.localMinute(at('14:34')), '2') - P.localMinute(at('14:34')), 0);
});

test('seconds inside the minute do not matter (the answer is stable while the clock ticks)', () => {
  const a = plain(P.plan('seoul', 'hongdae', ANCHOR));
  const b = plain(P.plan('seoul', 'hongdae', ANCHOR + 59000));
  assert.deepEqual(a, b);
});

test('bus ETAs from outside (live data) change the wait of the bus options only, and are clamped', () => {
  const base = plain(P.plan('seoul', 'hongdae', ANCHOR));
  const late = plain(P.plan('seoul', 'hongdae', ANCHOR, { busEta: { 101: 8, express: 7 } }));
  assert.equal(late.options[0].minutes, base.options[0].minutes, 'the metro option does not use bus data');
  assert.equal(late.options[1].id, 'busmetro');
  assert.equal(late.options[1].minutes, 28 + 3);
  assert.equal(late.options[1].steps[0].arriveMin, 8);
  assert.equal(late.options[2].id, 'bus');
  assert.equal(late.options[2].minutes, 35 + 2);
  assert.equal(late.options[2].marks[2].at, '14:37');
  const byId = (r, id) => r.options.find((o) => o.id === id);
  const wild = plain(P.plan('seoul', 'hongdae', ANCHOR, { busEta: { 101: 99, express: 'x' } }));
  assert.equal(byId(wild, 'busmetro').steps[0].arriveMin, 15, 'at most 15 minutes');
  assert.equal(byId(wild, 'bus').steps[0].arriveMin, 5, 'not a number: the default');
  assert.deepEqual(wild.options.map((o) => o.id), ['metro', 'bus', 'busmetro'], 'a late feeder bus makes the direct bus the second option: the list stays sorted');
  assert.equal(byId(plain(P.plan('seoul', 'hongdae', ANCHOR, { busEta: { 101: 0 } })), 'busmetro').steps[0].arriveMin, 2, 'at least 2 minutes (1 minute walk to the stop)');
});

test('here and unknown places', () => {
  assert.deepEqual(plain(P.plan('seoul', 'seoul', ANCHOR)).options, []);
  assert.equal(P.plan('seoul', 'seoul', ANCHOR).here, true);
  assert.deepEqual(plain(P.plan('seoul', 'atlantis', ANCHOR)), { ok: false, reason: 'unknown-destination', from: 'seoul', to: 'atlantis' });
  assert.equal(P.plan('atlantis', 'seoul', ANCHOR).reason, 'unknown-origin');
  assert.equal(P.plan(undefined, 'hongdae', ANCHOR).from, P.HOME, 'no origin: the kiosk stands at Seoul Station');
  assert.equal(P.plan('seoul', null, ANCHOR).ok, false);
  assert.equal(P.plan('seoul', '__proto__', ANCHOR).ok, false, 'prototype names are not stations');
});

test('the network: 13 stations, three lines, every station on a line, no metro segment shorter than the straight line', () => {
  assert.equal(ids.length, 13);
  assert.deepEqual(plain(P.lineIds()), ['1', '2', '3']);
  for (const id of ids) assert.ok(P.station(id).lines.length >= 1, `${id} is on no line`);
  for (const lid of P.lineIds()) {
    const line = P.line(lid);
    assert.ok(line.headway > 0 && 1440 % line.headway === 0, `line ${lid}: the headway divides the day (the schedule repeats)`);
    for (let i = 1; i < line.stops.length; i++) {
      const a = line.stops[i - 1];
      const b = line.stops[i];
      assert.ok(b.km > a.km && b.min > a.min, `line ${lid}: km and minutes grow along the line`);
      assert.ok(b.km - a.km >= P.distanceKm(a.station, b.station) - 1e-9, `line ${lid}: ${a.station} -> ${b.station} is shorter than the straight line`);
    }
  }
  assert.deepEqual(plain(P.station('cityhall').lines), ['1', '2']);
  assert.equal(P.station('nowhere'), null);
});

test('EVERY pair of stations gives three consistent options: sorted, one recommended, the timeline adds up, the clock chain holds', () => {
  const clock = /^\d\d:\d\d$/;
  let checked = 0;
  for (const from of ids) {
    for (const to of ids) {
      if (from === to) continue;
      for (const now of [ANCHOR, at('07:03'), at('23:58')]) {
        const r = plain(P.plan(from, to, now));
        const where = `${from} -> ${to} at ${new Date(now).toISOString()}`;
        assert.equal(r.ok, true, where);
        assert.equal(r.options.length, 3, where);
        assert.deepEqual(r.options.map((o) => o.recommended), [true, false, false], where);
        assert.deepEqual(r.options.map((o) => o.minutes), [...r.options.map((o) => o.minutes)].sort((a, b) => a - b), `${where}: sorted by minutes`);
        assert.equal(new Set(r.options.map((o) => o.id)).size, 3, `${where}: three different kinds`);
        for (const o of r.options) {
          const w = `${where} ${o.id}`;
          assert.deepEqual(o.segments.map((s) => s.kind), ['walk', 'wait', 'ride', 'walk'], w);
          assert.equal(o.segments.reduce((s, x) => s + x.min, 0), o.minutes, `${w}: segments add up`);
          assert.ok(o.segments.every((s) => Number.isInteger(s.min) && s.min >= 0), `${w}: whole minutes`);
          assert.ok(o.segments[2].min > 0, `${w}: a ride`);
          assert.equal(o.arriveMin - o.departMin, o.minutes, w);
          assert.match(o.depart, clock, w);
          assert.match(o.arrive, clock, w);
          assert.equal(o.marks.length, 4, w);
          assert.deepEqual(o.marks.map((m) => m.key), ['start', 'stop', 'board', 'arrive'], w);
          assert.equal(o.marks[0].at, o.depart, w);
          assert.equal(o.marks[3].at, o.arrive, w);
          assert.equal(P.clockStr(o.departMin + o.segments[0].min), o.marks[1].at, `${w}: the stop is reached after the first walk`);
          assert.equal(P.clockStr(o.departMin + o.segments[0].min + o.segments[1].min), o.marks[2].at, `${w}: boarding after the wait`);
          assert.equal(o.steps.length, 3, w);
          assert.ok(o.km > 0 && o.stops >= 1 && o.fare >= 1250 && o.fare <= 2500, `${w}: km ${o.km} stops ${o.stops} fare ${o.fare}`);
          assert.equal(o.km, Math.round(o.km * 10) / 10, `${w}: km has one decimal`);
        }
        checked++;
      }
    }
  }
  assert.equal(checked, 13 * 12 * 3);
});

test('a metro itinerary has at most one transfer and a transfer plan names where', () => {
  for (const from of ids) {
    for (const to of ids) {
      if (from === to) continue;
      const m = plain(P.plan(from, to, ANCHOR).options.find((o) => o.id === 'metro'));
      if (!m) continue; // the metro option can be beaten, but then it is still listed (it always exists)
      assert.ok(['metro', 'metro2'].includes(m.title.kind));
      if (m.title.kind === 'metro2') assert.deepEqual(m.steps.map((s) => s.kind), ['metro-board', 'transfer', 'metro-to']);
    }
  }
  const twoLines = plain(P.plan('seoul', 'gangnam', ANCHOR).options.find((o) => o.id === 'metro'));
  assert.equal(twoLines.title.kind, 'metro2');
  assert.equal(twoLines.steps[1].mode, 'metro');
  assert.equal(twoLines.steps[1].min, 4);
});

test('the plan is a pure function of its input: same call, same answer, and the tables are not changed by it', () => {
  const a = plain(P.plan('seoul', 'gangnam', at('09:17')));
  P.plan('seoul', 'hongdae', ANCHOR, { busEta: { 101: 9 } });
  const b = plain(P.plan('seoul', 'gangnam', at('09:17')));
  assert.deepEqual(a, b);
  assert.deepEqual(plain(P.line('2')).stops.length, 7);
});

test('buses to every destination have a number (the answers and cards need one)', () => {
  for (const id of ids) {
    assert.match(P.directBus(id), /^\d{3,4}$/, id);
    assert.match(P.localBus(id), /^\d{3,4}$/, id);
  }
});
