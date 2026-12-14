// AION.data.transit and AION.data.metro (js/data/transit-providers.js): the loop gate (runs only while the tab is shown), refresh, subscribers, QA numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const FILES = ['namespace', 'dom', 'store', 'i18n', 'rng', 'clock', 'registries', 'js/data/transit-model.js', 'js/data/transit-providers.js'];

function setup({ qa = true, weather } = {}) {
  const sb = createSandbox({ files: FILES });
  const A = sb.AION;
  A.store.set('qa', qa);
  A.qa = qa;
  A.clock.init({ qa: true }); // frozen at the time of the comps
  if (weather) A.data.register('weather', { get: () => weather });
  const ANCHOR = A.transitModel.ANCHOR_MS;
  const goto = (ms) => A.clock.set(ANCHOR + ms, { freeze: true });
  return { sb, A, ANCHOR, goto };
}

test('both providers are registered and show the first stop of every vehicle at the anchor time (the Figma comps)', () => {
  const { sb, A } = setup();
  assert.ok(A.data.has('transit') && A.data.has('metro'));
  const t = plain(A.data.transit.get());
  assert.deepEqual(t.buses.map((b) => [b.id, b.variant, b.seats, b.traffic, b.tempC, b.eta]), [
    ['42', 0, 15, 'smooth', 22, '2:30'], ['85', 0, 15, 'normal', 20, '0:50'], ['101', 0, 10, 'smooth', 22, '2:30'],
  ]);
  assert.deepEqual(t.fleet, { active: 3, km: 50, fuelPct: 72, engineC: 92 });
  const m = plain(A.data.metro.get());
  assert.deepEqual(m.lines.map((l) => [l.id, l.variant, l.pax, l.load, l.tempC, l.eta]), [
    ['1', 0, 750, 'normal', 15, '0:56'], ['2', 0, 750, 'free', 16, '0:56'], ['3', 0, 750, 'normal', 22, '0:56'],
  ]);
  assert.deepEqual(plain(A.data.names().sort()), ['metro', 'transit']);
  assert.deepEqual(sb.errors, [], 'no reported errors');
});

test('the loop only runs while the tab is shown: nothing moves before show, it stops on hide and resumes where it stopped', () => {
  const { A, goto } = setup();
  const raw = A.data.transit.raw;
  goto(5000);
  assert.equal(A.data.transit.get().buses[0].variant, 0, 'not shown: the loop stands at 0');
  assert.equal(raw.debug().loopMs, 0);
  assert.equal(raw.debug().shown, false);

  goto(10000);
  raw.setShown(true); // the loop starts here (t = 10 s)
  assert.equal(raw.debug().loopMs, 0);
  goto(10000 + 800);
  assert.equal(raw.debug().loopMs, 800);
  assert.equal(A.data.transit.get().buses[0].variant, 1, 'bus 42 left stop 1 after the 0.8 s dwell');
  assert.equal(A.data.metro.get().lines[0].variant, 1, 'the metro line shares the loop');

  goto(10000 + 2000);
  raw.setShown(false); // hidden after 2 s of loop
  goto(10000 + 60000);
  assert.equal(raw.debug().loopMs, 2000, 'frozen while hidden');
  assert.equal(raw.debug().shown, false);
  assert.equal(A.data.transit.get().buses[0].variant, 1);

  raw.setShown(true);
  goto(10000 + 60000 + 700);
  assert.equal(raw.debug().loopMs, 2700, 'resumed');
  // 2.7 s: bus 42 (move 1.5 s) started its second move at 1600 + 1500 = 3100 ms, so it is still on stop 2 (variant 1)
  assert.equal(A.data.transit.get().buses[0].variant, 1);
  goto(10000 + 60000 + 1500);
  assert.equal(A.data.transit.get().buses[0].variant, 2, 'loop time 3.5 s: second move started at 3.1 s');
});

test('setShown is idempotent', () => {
  const { A, goto } = setup();
  const raw = A.data.transit.raw;
  raw.setShown(true);
  goto(1000);
  raw.setShown(true);
  goto(2000);
  assert.equal(raw.debug().loopMs, 2000);
  raw.setShown(false);
  raw.setShown(false);
  goto(9000);
  assert.equal(raw.debug().loopMs, 2000);
});

test('loop time of one full lap brings every vehicle back to its first stop, the same numbers again', () => {
  const { A, goto } = setup();
  A.data.transit.raw.setShown(true);
  const first = plain(A.data.transit.get().buses.map((b) => [b.variant, b.seats, b.speedKmh, b.trip]));
  goto(10800 * 3); // 3 laps of bus 42 (the others are mid-lap, so only check bus 42)
  const b42 = plain(A.data.transit.get().buses[0]);
  assert.deepEqual([b42.variant, b42.seats, b42.speedKmh, b42.trip], first[0]);
  assert.equal(b42.lap, 3);
});

test('refresh starts a new epoch (new roll) and leaves the loop alone; restart() starts the lap again at the first stop; both providers answer', async () => {
  const { A, goto } = setup();
  const raw = A.data.transit.raw;
  raw.setShown(true);
  goto(4000);
  const mid = A.data.transit.get().buses[0].variant;
  assert.ok(mid >= 1);
  const seen = [];
  A.data.transit.subscribe((s) => seen.push(['t', s.epoch, s.buses[0].variant]));
  A.data.metro.subscribe((s) => seen.push(['m', s.epoch, s.lines[0].variant]));
  await A.data.refreshAll();
  assert.equal(raw.debug().loopMs, 4000, 'the auto refresh (every 30 s) does not throw the strips back to the first stop');
  assert.deepEqual(plain(raw.debug().epoch), { transit: 1, metro: 1 });
  assert.equal(A.data.transit.get().buses[0].variant, mid);
  assert.equal(A.data.transit.get().epoch, 1);
  assert.equal(A.data.metro.get().epoch, 1);
  assert.ok(seen.some((x) => x[0] === 't' && x[1] === 1 && x[2] === mid), 'transit subscribers were told');
  assert.ok(seen.some((x) => x[0] === 'm' && x[1] === 1), 'metro subscribers were told');
  // the rail button asks for the restart too
  raw.restart();
  assert.equal(raw.debug().loopMs, 0, 'the lap starts again');
  assert.equal(A.data.transit.get().buses[0].variant, 0);
  assert.equal(A.data.metro.get().lines[0].variant, 0);
  assert.ok(seen.some((x) => x[0] === 't' && x[1] === 1 && x[2] === 0), 'transit subscribers were told about the restart');
  assert.ok(seen.some((x) => x[0] === 'm' && x[1] === 1 && x[2] === 0), 'metro subscribers were told about the restart');
  // seat numbers of the first stop are anchored; the traffic roll of epoch 1 is deterministic
  const a = plain(A.data.transit.get().buses.map((b) => b.traffic));
  const b = plain(A.data.transit.get().buses.map((b2) => b2.traffic));
  assert.deepEqual(a, b);
  await A.data.refreshAll();
  assert.deepEqual(plain(raw.debug().epoch), { transit: 2, metro: 2 });
  goto(4000 + 700);
  assert.equal(raw.debug().loopMs, 700, 'and it runs from the restart');
});

test('refresh and restart while hidden keep the loop stopped', async () => {
  const { A, goto } = setup();
  const raw = A.data.transit.raw;
  raw.setShown(true);
  goto(3000);
  raw.setShown(false);
  await A.data.transit.refresh();
  assert.equal(raw.debug().loopMs, 3000, 'a refresh does not touch the loop');
  assert.equal(raw.debug().shown, false);
  raw.restart();
  assert.equal(raw.debug().loopMs, 0);
  assert.equal(raw.debug().shown, false);
  goto(9000);
  assert.equal(raw.debug().loopMs, 0);
  raw.setShown(true);
  goto(9500);
  assert.equal(raw.debug().loopMs, 500);
});

test('reset() (the session reset) goes back to epoch 0 and the first stop', async () => {
  const { A, goto } = setup();
  const raw = A.data.transit.raw;
  raw.setShown(true);
  await A.data.refreshAll();
  goto(5000);
  assert.deepEqual(plain(raw.debug().epoch), { transit: 1, metro: 1 });
  raw.reset();
  assert.deepEqual(plain(raw.debug().epoch), { transit: 0, metro: 0 });
  assert.equal(raw.debug().loopMs, 0);
  assert.equal(A.data.transit.get().epoch, 0);
  assert.equal(A.data.metro.get().epoch, 0);
  assert.equal(A.data.transit.get().buses[0].traffic, 'smooth', 'the traffic of the Figma comp is back');
});

test('subscribers get a snapshot on every clock tick while started, and none after stop() or off()', () => {
  const { A, goto } = setup();
  const got = [];
  const off = A.data.transit.subscribe((s) => got.push(s.nowMs));
  goto(1000); // clock.set emits one tick, but the provider is not started yet
  assert.equal(got.length, 0);
  A.data.startAll();
  goto(2000);
  goto(3000);
  assert.equal(got.length, 2);
  assert.equal(got[1] - got[0], 1000);
  A.data.startAll(); // starting twice does not subscribe twice
  goto(4000);
  assert.equal(got.length, 3);
  off();
  goto(5000);
  assert.equal(got.length, 3);
  const got2 = [];
  A.data.metro.subscribe((s) => got2.push(s.lines.length));
  goto(6000);
  assert.deepEqual(got2, [3]);
  A.data.stopAll();
  goto(7000);
  assert.deepEqual(got2, [3]);
});

test('setShown notifies the subscribers at once (the tab renders the state it is shown in)', () => {
  const { A } = setup();
  const got = [];
  A.data.transit.subscribe((s) => got.push(s.loopMs));
  A.data.transit.raw.setShown(true);
  assert.deepEqual(got, [0]);
  A.data.transit.raw.setShown(false);
  assert.deepEqual(got, [0, 0]);
});

test('a subscriber that throws does not stop the others (isolated and reported)', () => {
  const { A, goto } = setup();
  const got = [];
  A.data.transit.subscribe(() => { throw new Error('boom'); });
  A.data.transit.subscribe((s) => got.push(s.epoch));
  A.data.startAll();
  goto(1000);
  assert.deepEqual(got, [0]);
});

test('the seed of the loop plan is AION.rng.shared.seed (?seed=)', () => {
  const { A } = setup();
  assert.equal(A.data.transit.raw.debug().seed, 1);
  A.rng.init(77);
  assert.equal(A.data.transit.raw.debug().seed, 77);
  assert.equal(A.data.transit.get().seed, 77);
  // step 0 stays on the comps whatever the seed is
  assert.equal(A.data.transit.get().buses[0].seats, 15);
});

test('QA mode: the chips use the 22 C of the comps; live mode follows the weather provider (header number), 22 C without one', () => {
  const qa = setup({ qa: true, weather: { tempC: 7.4 } });
  assert.equal(qa.A.data.transit.get().buses[0].tempC, 22);
  const live = setup({ qa: false, weather: { tempC: 7.4 } });
  assert.deepEqual(plain(live.A.data.transit.get().buses.map((b) => b.tempC)), [7, 5, 7]);
  assert.deepEqual(plain(live.A.data.metro.get().lines.map((l) => l.tempC)), [11, 12, 18]);
  const none = setup({ qa: false });
  assert.deepEqual(plain(none.A.data.transit.get().buses.map((b) => b.tempC)), [22, 20, 22]);
  const odd = setup({ qa: false, weather: { tempC: 'x' } });
  assert.equal(odd.A.data.transit.get().buses[0].tempC, 22);
});

test('ETA follows the clock: 2:30 at the anchor, 1 s less per second, and wraps without a negative value', () => {
  const { A, goto } = setup();
  const eta = () => A.data.transit.get().buses[0].eta;
  assert.equal(eta(), '2:30');
  goto(1000);
  assert.equal(eta(), '2:29');
  goto(150000);
  assert.equal(eta(), '0:00');
  goto(151000);
  assert.equal(eta(), '7:59');
  goto(-5000);
  assert.equal(eta(), '2:35');
  assert.equal(A.data.metro.get().lines[0].eta, '1:01', 'metro line 1 at -5 s: 56 + 5 s');
});
