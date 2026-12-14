// The pure transit model (js/data/transit-model.js): the loop (lap, variant, move), the numbers of every stop, ETA, load levels and fleet figures.
// Step 0 at epoch 0 must equal the Figma comps whatever the seed is; the same seed gives the same numbers; after one lap everything repeats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const fresh = () => createSandbox({ files: ['namespace', 'store', 'i18n', 'rng', 'js/data/transit-model.js'] }).AION.transitModel;
const M = fresh();
const ANCHOR = M.ANCHOR_MS;
const ctx = (over = {}) => ({ loopMs: 0, nowMs: ANCHOR, seed: 1, epoch: 0, ambient: 22, ...over });

test('anchor time is the time of the Figma comps (2025-12-12 14:30:00 Seoul)', () => {
  assert.equal(new Date(M.ANCHOR_MS).toISOString(), '2025-12-12T05:30:00.000Z');
  assert.equal(M.deltaSec(M.ANCHOR_MS), 0);
  assert.equal(M.deltaSec(M.ANCHOR_MS + 61500), 61);
  assert.equal(M.deltaSec(M.ANCHOR_MS - 1000), -1);
});

test('laps: 5 x 0.8 s dwell + 4 moves + 0.8 s reset (42: 10.8 s, metro line 1: 10.4 s as in Figma)', () => {
  assert.equal(M.lap(1500), 10800);
  assert.equal(M.lap(1400), 10400);
  assert.equal(M.lap(1700), 11600);
  assert.equal(M.lap(1600), 11200);
  assert.equal(M.lap(1800), 12000);
  assert.equal(M.bus('42').move, 1500);
  assert.equal(M.bus('85').move, 1400);
  assert.equal(M.bus('101').move, 1700);
  assert.deepEqual(plain(M.LINE_IDS.map((id) => M.line(id).move)), [1400, 1600, 1800]);
});

test('phase: the variant changes when a move STARTS, dwell 800 ms, reset 800 ms back to variant 0', () => {
  const m = 1500;
  // [loop time, variant, moving, resetting]
  const table = [
    [0, 0, false, false], [799, 0, false, false],
    [800, 1, true, false], [800 + m - 1, 1, true, false], [800 + m, 1, false, false], [1599 + m, 1, false, false],
    [1600 + m, 2, true, false], [1600 + 2 * m, 2, false, false],
    [2400 + 2 * m, 3, true, false], [2400 + 3 * m, 3, false, false],
    [3200 + 3 * m, 4, true, false], [3200 + 4 * m, 4, false, false], [3999 + 4 * m, 4, false, false],
    [4000 + 4 * m, 0, true, true], [4799 + 4 * m, 0, true, true],
    [4800 + 4 * m, 0, false, false], // the next lap
  ];
  for (const [t, variant, moving, resetting] of table) {
    const p = M.phase(m, t);
    assert.equal(p.variant, variant, `variant at ${t}`);
    assert.equal(p.moving, moving, `moving at ${t}`);
    assert.equal(p.resetting, resetting, `resetting at ${t}`);
  }
  assert.equal(M.phase(m, 4800 + 4 * m).lap, 1);
  assert.equal(M.phase(m, 4799 + 4 * m).lap, 0);
  const mid = M.phase(m, 800 + m / 2);
  assert.ok(Math.abs(mid.progress - 0.5) < 1e-9);
  assert.equal(M.phase(m, 0).progress, 0);
});

test('phase: every variant 0..4 is visited once per lap, in order, for every vehicle', () => {
  for (const move of [1400, 1500, 1600, 1700, 1800]) {
    const seen = [];
    for (let t = 0; t < M.lap(move); t += 50) {
      const v = M.phase(move, t).variant;
      if (seen[seen.length - 1] !== v) seen.push(v);
    }
    assert.deepEqual(seen, [0, 1, 2, 3, 4, 0], `move ${move}`);
  }
});

test('phase: bad input is a loop time of 0', () => {
  for (const t of [-5, NaN, undefined, null, 'x']) assert.equal(M.phase(1500, t).variant, 0, String(t));
  assert.equal(M.phase(1500, -5).lap, 0);
});

test('step 0 of every bus equals the Figma comps (whatever the seed is)', () => {
  const want = {
    '42': { seats: 15, seatTone: 'green', loadPct: 33, traffic: 'smooth', tempC: 22, eta: '2:30', speedKmh: 54, avgKmh: 40, delayMin: 2, delayTone: 'amber', trip: '5:00', carried: 32, kind: 'clear' },
    '85': { seats: 15, seatTone: 'green', loadPct: 33, traffic: 'normal', tempC: 20, eta: '0:50', kind: 'cloudy' },
    '101': { seats: 10, seatTone: 'green', loadPct: 22, traffic: 'smooth', tempC: 22, eta: '2:30', kind: 'clear' },
  };
  for (const seed of [1, 2, 99, 'abc', 123456]) {
    for (const [id, exp] of Object.entries(want)) {
      const s = M.busAt(id, ctx({ seed }));
      for (const [k, v] of Object.entries(exp)) assert.equal(s[k], v, `bus ${id} seed ${seed}: ${k}`);
      assert.equal(s.variant, 0);
      assert.equal(s.stop, 0);
      assert.equal(s.nextStop, 1);
      assert.equal(s.stopNo, 1);
      assert.equal(s.capacity, 45);
    }
  }
});

test('step 0 of every metro line equals the Figma comps', () => {
  const want = {
    '1': { pax: 750, load: 'normal', loadPct: 50, intervalMin: 5, tempC: 15, eta: '0:56', glyph: 'snow' },
    '2': { pax: 750, load: 'free', intervalMin: 6, tempC: 16, eta: '0:56', glyph: 'snow' },
    '3': { pax: 750, load: 'normal', intervalMin: 4, tempC: 22, eta: '0:56', glyph: 'sun' },
  };
  for (const seed of [1, 7, 'x']) {
    for (const [id, exp] of Object.entries(want)) {
      const s = M.lineAt(id, ctx({ seed }));
      for (const [k, v] of Object.entries(exp)) assert.equal(s[k], v, `line ${id} seed ${seed}: ${k}`);
      assert.deepEqual(plain(s.times), ['00:00', '01:05', '03:05', '04:56', '07:12']);
      assert.equal(s.stop, 0);
      assert.equal(s.nextStop, 1);
    }
  }
});

test('bus 42: the five seat numbers of the Figma strip, their colours and the loads', () => {
  const m = M.bus('42').move;
  const at = (variant) => M.busAt('42', ctx({ loopMs: variant === 0 ? 0 : 800 * variant + m * (variant - 1) }));
  assert.deepEqual([0, 1, 2, 3, 4].map((v) => at(v).seats), [15, 14, 24, 20, 0]);
  assert.deepEqual([0, 1, 2, 3, 4].map((v) => at(v).seatTone), ['green', 'green', 'yellow', 'green', 'green']);
  assert.deepEqual([0, 1, 2, 3, 4].map((v) => at(v).loadPct), [33, 31, 53, 44, 0]);
  assert.deepEqual([0, 1, 2, 3, 4].map((v) => at(v).variant), [0, 1, 2, 3, 4]);
  assert.deepEqual([0, 1, 2, 3, 4].map((v) => at(v).nextStop), [1, 2, 3, 4, 0], 'at the terminal the "next stop" is the first stop (the loop starts again)');
});

test('the second stop that the EASIER page shows: bus 85 at stop 3 and bus 101 at stop 4', () => {
  const at = (id, variant) => {
    const m = M.bus(id).move;
    return M.busAt(id, ctx({ loopMs: 800 * variant + m * (variant - 1) }));
  };
  const a = at('85', 2);
  assert.deepEqual([a.seats, a.trip, a.stopNo, a.speedKmh, a.avgKmh, a.delayMin, a.delayTone], [25, '12:00', 3, 54, 31, 2, 'amber']);
  const b = at('101', 3);
  assert.deepEqual([b.seats, b.trip, b.stopNo, b.speedKmh, b.avgKmh, b.delayMin, b.delayTone, b.seatTone], [40, '17:00', 4, 54, 51, 7, 'red', 'red']);
});

test('seat colour: green up to 50 %, yellow above, red above 80 %', () => {
  assert.equal(M.seatTone(0), 'green');
  assert.equal(M.seatTone(22), 'green');
  assert.equal(M.seatTone(23), 'yellow'); // 51 %
  assert.equal(M.seatTone(36), 'yellow'); // 80 %
  assert.equal(M.seatTone(37), 'red'); // 82 %
  assert.equal(M.seatTone(45), 'red');
});

test('delay colour and metro load levels', () => {
  assert.deepEqual([0, 1, 2, 3, 7].map((n) => M.delayTone(n)), ['green', 'amber', 'amber', 'red', 'red']);
  assert.equal(M.loadLevel(0.39), 'free');
  assert.equal(M.loadLevel(0.4), 'normal');
  assert.equal(M.loadLevel(0.74), 'normal');
  assert.equal(M.loadLevel(0.75), 'crowded');
});

test('ETA: counts down one second per second, wraps at the headway, never negative, before the anchor too', () => {
  assert.equal(M.etaSec(150, 480, 0), 150);
  assert.equal(M.etaSec(150, 480, 1), 149);
  assert.equal(M.etaSec(150, 480, 150), 0);
  assert.equal(M.etaSec(150, 480, 151), 479);
  assert.equal(M.etaSec(150, 480, -1), 151);
  assert.equal(M.etaSec(150, 480, -400), 70); // 550 mod 480
  for (let d = -5000; d <= 5000; d += 37) {
    const e = M.etaSec(56, 300, d);
    assert.ok(Number.isInteger(e) && e >= 0 && e < 300, `delta ${d}: ${e}`);
  }
  // the model: 1 s later shows 1 s less
  const a = M.busAt('42', ctx());
  const b = M.busAt('42', ctx({ nowMs: ANCHOR + 1000 }));
  assert.equal(a.etaSec - b.etaSec, 1);
  assert.equal(b.eta, '2:29');
  assert.equal(M.busAt('42', ctx({ nowMs: ANCHOR + 150000 })).eta, '0:00');
  assert.equal(M.lineAt('1', ctx({ nowMs: ANCHOR + 56000 })).eta, '0:00');
  assert.equal(M.lineAt('1', ctx({ nowMs: ANCHOR + 57000 })).eta, '4:59');
});

test('mmss formats minutes and seconds; negative and odd input is 0:00', () => {
  assert.equal(M.mmss(150), '2:30');
  assert.equal(M.mmss(56), '0:56');
  assert.equal(M.mmss(50), '0:50');
  assert.equal(M.mmss(1020), '17:00');
  assert.equal(M.mmss(0), '0:00');
  assert.equal(M.mmss(-10), '0:00');
  assert.equal(M.mmss(NaN), '0:00');
  assert.equal(M.mmss(59.9), '0:59');
});

test('the same seed gives the same plan, another seed another one; stop 1 is the same for every seed', () => {
  const a = plain(fresh().plan(5));
  const b = plain(fresh().plan(5));
  assert.deepEqual(a, b);
  const other = plain(fresh().plan(6));
  assert.notDeepEqual(a, other, 'a different seed changes at least one number');
  for (const id of ['42', '85', '101']) {
    assert.equal(a.buses[id].seats[0], other.buses[id].seats[0], `${id}: seats at stop 1`);
    assert.equal(a.buses[id].speed[0] === undefined, false);
    assert.equal(a.buses[id].carried[0], 32);
  }
});

test('plan: every number of every stop is in range, for many seeds', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const p = fresh().plan(seed);
    for (const [id, bus] of Object.entries(p.buses)) {
      assert.equal(bus.seats.length, 5);
      for (let v = 0; v < 5; v++) {
        assert.ok(Number.isInteger(bus.seats[v]) && bus.seats[v] >= 0 && bus.seats[v] <= 45, `bus ${id} seed ${seed} seats ${bus.seats[v]}`);
        assert.ok(bus.speed[v] >= 0 && bus.speed[v] <= 70, `speed ${bus.speed[v]}`);
        assert.ok(bus.avg[v] >= 20 && bus.avg[v] <= 60, `avg ${bus.avg[v]}`);
        assert.ok(bus.delay[v] >= 0 && bus.delay[v] <= 9, `delay ${bus.delay[v]}`);
        assert.ok(bus.carried[v] >= 32, 'carried never falls below the start value');
        if (v > 0) assert.ok(bus.carried[v] >= bus.carried[v - 1], 'carried only grows');
      }
      assert.equal(bus.seats[4], 0, 'the terminal is empty');
      assert.equal(bus.speed[4], 0, 'the bus stands at the terminal');
    }
    for (const line of Object.values(p.lines)) {
      for (const n of line.pax) assert.ok(Number.isInteger(n) && n > 0 && n <= 2100 * 0.9, `pax ${n}`);
    }
  }
});

test('loop repeats exactly: after one lap every loop-derived number is the same', () => {
  const lapOf = (spec) => M.lap(spec.move);
  for (const id of M.BUS_IDS) {
    const L = lapOf(M.bus(id));
    for (let t = 0; t < L; t += 130) {
      const a = M.busAt(id, ctx({ loopMs: t }));
      const b = M.busAt(id, ctx({ loopMs: t + L }));
      const c = M.busAt(id, ctx({ loopMs: t + 5 * L }));
      for (const k of ['variant', 'moving', 'resetting', 'stop', 'nextStop', 'seats', 'seatTone', 'loadPct', 'speedKmh', 'avgKmh', 'delayMin', 'trip', 'carried']) {
        assert.equal(b[k], a[k], `bus ${id} t ${t} ${k} after 1 lap`);
        assert.equal(c[k], a[k], `bus ${id} t ${t} ${k} after 5 laps`);
      }
      assert.equal(b.lap, a.lap + 1);
    }
  }
  for (const id of M.LINE_IDS) {
    const L = lapOf(M.line(id));
    for (let t = 0; t < L; t += 130) {
      const a = M.lineAt(id, ctx({ loopMs: t }));
      const b = M.lineAt(id, ctx({ loopMs: t + 3 * L }));
      for (const k of ['variant', 'moving', 'stop', 'nextStop', 'pax', 'load', 'loadPct']) assert.equal(b[k], a[k], `line ${id} t ${t} ${k}`);
    }
  }
});

test('the simulated stop index and the variant of the strip are the same number at every moment', () => {
  for (const id of M.BUS_IDS) {
    for (let t = 0; t < 40000; t += 97) {
      const s = M.busAt(id, ctx({ loopMs: t }));
      assert.equal(s.stop, s.variant);
      assert.equal(s.stopNo, s.variant + 1);
      assert.equal(s.nextStop, (s.variant + 1) % 5);
      assert.ok(s.variant >= 0 && s.variant <= 4);
    }
  }
});

test('invariants over a long run: seats 0..45, ETA >= 0 and below the headway, load 0..100, variants 0..4 (many seeds, epochs, ambient values)', () => {
  const T = fresh();
  for (const seed of [1, 2, 3, 'kiosk']) {
    for (const epoch of [0, 1, 2, 9]) {
      for (const ambient of [-12, 0, 7, 22, 35]) {
        for (let t = 0; t < 60000; t += 1337) {
          const now = ANCHOR + t * 7 - 3 * 86400000;
          const c = { loopMs: t, nowMs: now, seed, epoch, ambient };
          for (const id of T.BUS_IDS) {
            const s = T.busAt(id, c);
            assert.ok(s.seats >= 0 && s.seats <= 45, `seats ${s.seats}`);
            assert.ok(s.etaSec >= 0 && s.etaSec < T.bus(id).headway, `eta ${s.etaSec}`);
            assert.ok(s.loadPct >= 0 && s.loadPct <= 100);
            assert.ok(['smooth', 'normal', 'crowded'].includes(s.traffic));
            assert.ok(Number.isFinite(s.tempC));
            assert.match(s.eta, /^\d+:\d\d$/);
            assert.match(s.trip, /^\d+:\d\d$/);
          }
          for (const id of T.LINE_IDS) {
            const s = T.lineAt(id, c);
            assert.ok(s.pax > 0 && s.pax <= s.capacity, `pax ${s.pax}`);
            assert.ok(s.etaSec >= 0 && s.etaSec < T.line(id).interval * 60);
            assert.ok(['free', 'normal', 'crowded'].includes(s.load));
            assert.ok(Number.isFinite(s.tempC));
          }
          const f = T.fleet(T.deltaSec(now));
          assert.equal(f.active, 3);
          assert.ok(f.km >= 50 && f.km < 500, `km ${f.km}`);
          assert.ok(f.fuelPct >= 12 && f.fuelPct <= 72, `fuel ${f.fuelPct}`);
          assert.ok(f.engineC >= 90 && f.engineC <= 94, `engine ${f.engineC}`);
        }
      }
    }
  }
});

test('traffic and temperature: the comps at epoch 0, a seeded roll after a refresh (same epoch, same roll)', () => {
  const T = fresh();
  const at = (epoch, seed = 1) => plain(T.busSnapshot(ctx({ epoch, seed })).buses.map((b) => `${b.traffic}/${b.tempC}`));
  assert.deepEqual(at(0), ['smooth/22', 'normal/20', 'smooth/22']);
  assert.deepEqual(at(0, 77), ['smooth/22', 'normal/20', 'smooth/22'], 'epoch 0 does not depend on the seed');
  assert.deepEqual(at(3), at(3), 'the same epoch gives the same roll');
  const seen = new Set();
  for (let e = 1; e <= 40; e++) at(e).forEach((s) => seen.add(s.split('/')[0]));
  assert.ok(seen.has('smooth') && seen.has('normal') && seen.has('crowded'), `all three levels appear: ${[...seen]}`);
  for (let e = 1; e <= 40; e++) for (const b of T.busSnapshot(ctx({ epoch: e })).buses) assert.ok(Math.abs(b.tempC - (22 + T.bus(b.id).tempOffset)) <= 1, `temp drift of ${b.id} at epoch ${e}`);
});

test('ambient temperature moves the bus chips one to one and the metro chips by a third', () => {
  const T = fresh();
  const cold = T.busSnapshot(ctx({ ambient: 7 }));
  assert.deepEqual(plain(cold.buses.map((b) => b.tempC)), [7, 5, 7]);
  const metro = plain(T.lineSnapshot(ctx({ ambient: 7 })).lines.map((l) => l.tempC));
  assert.deepEqual(metro, [11, 12, 18]); // 15 - 4.5 -> -4, ...
});

test('chipKind: the Figma kind while the sky is clear, cloudy for overcast, the weather kind when the icon knows it, else cloudy', () => {
  const T = fresh();
  const all = () => true;
  const some = (k) => ['clear', 'partly', 'cloudy'].includes(k);
  assert.equal(T.chipKind('clear', 'clear', some), 'clear');
  assert.equal(T.chipKind('cloudy', 'clear', some), 'cloudy');
  assert.equal(T.chipKind('clear', 'overcast', some), 'cloudy');
  assert.equal(T.chipKind('clear', 'rain', all), 'rain');
  assert.equal(T.chipKind('clear', 'rain', some), 'cloudy');
  assert.equal(T.chipKind('clear', 'snow', some), 'cloudy');
  assert.equal(T.chipKind('clear', undefined, some), 'clear');
  assert.equal(T.chipKind('clear', 'storm'), 'storm', 'without a checker the kind is taken as it is');
});

test('fleet figures: the comps at the anchor, then time based', () => {
  const f0 = plain(fresh().fleet(0));
  assert.deepEqual(f0, { active: 3, km: 50, fuelPct: 72, engineC: 92 });
  const later = plain(fresh().fleet(3600));
  assert.equal(later.km, 50 + 80);
  assert.equal(later.fuelPct, 72 - 12);
  assert.ok(later.engineC >= 90 && later.engineC <= 94);
  const before = plain(fresh().fleet(-100));
  assert.ok(before.km >= 50 && before.fuelPct >= 12);
  for (const d of [NaN, undefined, null, 'x']) assert.deepEqual(plain(fresh().fleet(d)), f0, String(d));
});

test('unknown ids give null and bad contexts give the defaults (never throws)', () => {
  assert.equal(M.busAt('7', ctx()), null);
  assert.equal(M.lineAt('9', ctx()), null);
  assert.equal(M.bus('7'), null);
  const s = M.busAt('42', undefined);
  assert.equal(s.seats, 15);
  assert.equal(s.eta, '2:30');
  const t = M.busAt('42', { loopMs: -50, seed: null, epoch: -3, ambient: null, nowMs: ANCHOR });
  assert.equal(t.seats, 15);
  assert.equal(t.tempC, 22);
});

test('snapshots hold three buses and three lines in the Figma order', () => {
  const b = M.busSnapshot(ctx());
  assert.deepEqual(plain(b.buses.map((x) => x.id)), ['42', '85', '101']);
  assert.deepEqual(plain(b.buses.map((x) => x.tone)), ['red', 'green', 'blue']);
  const l = M.lineSnapshot(ctx());
  assert.deepEqual(plain(l.lines.map((x) => x.id)), ['1', '2', '3']);
  assert.deepEqual(plain(l.lines.map((x) => x.tone)), ['blue', 'green', 'orange']);
});
