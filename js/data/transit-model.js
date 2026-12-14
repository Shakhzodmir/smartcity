/**
 * AION.transitModel - the PURE model of the transit simulation (no DOM, no timers; tests/unit/transit-model.test.mjs loads it in Node).
 * The providers AION.data.transit and AION.data.metro (js/data/transit-providers.js) only add the clock, the loop gate and the subscribers.
 *
 * THE LOOP IS THE CLOCK OF THE DEMO. Figma animates every bus strip and every metro timeline through five variants (stops 1..5):
 * AFTER_DELAY 0.8 s, then SMART_ANIMATE ease-out to the next variant; the last step (variant 5 back to the first) takes 0.8 s.
 *   lap = 5 x 0.8 s (dwell) + 4 x move + 0.8 s (reset)      bus strips: move 1.5 s (42), 1.4 s (85), 1.7 s (101)  -> laps 10.8 / 10.4 / 11.6 s
 *                                                           metro timelines: move 1.4 s (line 1), 1.6 s, 1.8 s     -> laps 10.4 / 11.2 / 12.0 s
 * (The moves of the later steps of 85, 101 and lines 2, 3 were not read from Figma: they are assumed to equal the first step.)
 * The variant (= the simulated stop, 0..4) changes at the START of a move, because that is when the marker starts to travel to the next stop.
 * Everything that belongs to a stop (seats, speed, tiles, route statistics) is a pure function of (vehicle, variant, seed); the same seed and
 * the same loop time always give the same numbers, and after one lap everything repeats exactly.
 *
 * Time based values (ETA countdown, fleet figures) follow the wall clock (AION.clock), not the lap: the lap is a sped-up animation (PROPOSAL).
 *
 * ANCHORS. Step 0 at epoch 0 equals the Figma comps whatever the seed is (22 C, smooth, ETA 2:30, 15/45 ... 0:56). The EASIER page fixes a second
 * stop of buses 85 (stop 3: 25 passengers, trip time 12:00, avg speed 31 km/h, delay +2) and 101 (stop 4: 40 passengers, 17:00, 51 km/h, +7).
 * Seats of bus 42 are the five numbers of the Figma strip (15, 14, 24, 20, 0). All other numbers come from AION.rng seeded with the vehicle,
 * the seed and (for traffic and temperature) the epoch, which a refresh increments.
 */
(function (A) {
  'use strict';

  var DWELL = 800; // ms the strip / timeline rests on a variant before the next move starts
  var RESET = 800; // ms of the last step, back to the first variant
  var STEPS = 5;
  var CAPACITY = 45; // seats of a bus
  var ANCHOR_MS = Date.parse('2025-12-12T14:30:00+09:00'); // the time of the Figma comps (the frozen clock of QA mode)

  function mod(a, n) { return ((a % n) + n) % n; }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  /** 150 -> "2:30", 56 -> "0:56", 1020 -> "17:00". Negative and fractional input is floored at 0. */
  function mmss(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    return Math.floor(s / 60) + ':' + pad2(s % 60);
  }

  // ---- the vehicles (constants of the Figma comps) ---------------------------------------------------------------------------------

  var BUSES = [
    {
      id: '42', tone: 'red', move: 1500, headway: 480, eta: 150, tempOffset: 0, traffic0: 'smooth', kind: 'clear',
      tripStep: 210, delay: [0, 4],
      fixed: { seats: [15, 14, 24, 20, 0], speed: { 0: 54 }, avg: { 0: 40 }, delay: { 0: 2 }, carried: { 0: 32 } }
    },
    {
      id: '85', tone: 'green', move: 1400, headway: 360, eta: 50, tempOffset: -2, traffic0: 'normal', kind: 'cloudy',
      tripStep: 210, delay: [0, 4],
      fixed: { seats: [15, null, 25, null, 0], speed: { 2: 54 }, avg: { 2: 31 }, delay: { 2: 2 }, carried: { 0: 32 } }
    },
    {
      id: '101', tone: 'blue', move: 1700, headway: 600, eta: 150, tempOffset: 0, traffic0: 'smooth', kind: 'clear',
      tripStep: 240, delay: [1, 8],
      fixed: { seats: [10, null, null, 40, 0], speed: { 3: 54 }, avg: { 3: 51 }, delay: { 3: 7 }, carried: { 0: 32 } }
    }
  ];

  var LINES = [
    { id: '1', tone: 'blue', move: 1400, capacity: 1500, interval: 5, eta: 56, temp: 15, glyph: 'snow' },
    { id: '2', tone: 'green', move: 1600, capacity: 2100, interval: 6, eta: 56, temp: 16, glyph: 'snow' },
    { id: '3', tone: 'orange', move: 1800, capacity: 1500, interval: 4, eta: 56, temp: 22, glyph: 'sun' }
  ];

  /** The schedule labels under the five stations of every line (static in Figma; line 2 of EASIER had two slips, see the status file). */
  var STATION_TIMES = ['00:00', '01:05', '03:05', '04:56', '07:12'];
  var PAX_SHAPE = [0.5, 0.62, 0.74, 0.66, 0.4]; // share of the capacity on board after each station (station 1 is anchored on 750 passengers)

  var byBus = {};
  var byLine = {};
  BUSES.forEach(function (b) { byBus[b.id] = b; });
  LINES.forEach(function (l) { byLine[l.id] = l; });

  // ---- the loop -----------------------------------------------------------------------------------------------------------------------

  /** Length of one lap in ms for a vehicle whose moves take `move` ms. */
  function lap(move) { return STEPS * DWELL + (STEPS - 1) * move + RESET; }

  /**
   * Where a strip / timeline is at loop time `loopMs` (ms since the loop started; the loop only runs while the tab is shown).
   * -> {variant 0..4, moving, resetting, progress 0..1 (of the move in progress, else 0), lap (0-based lap number), at (ms into the lap), lapMs}
   * The variant changes at the START of a move: move k (k = 1..4) starts at k x 800 + (k - 1) x move and takes `move`; the reset starts at
   * 5 x 800 + 4 x move, takes 800 ms and shows variant 0 (the marker travels back to the first stop).
   */
  function phase(move, loopMs) {
    var total = lap(move);
    var t = Math.max(0, Number(loopMs) || 0);
    var lapIndex = Math.floor(t / total);
    var at = t - lapIndex * total;
    var out = { variant: 0, moving: false, resetting: false, progress: 0, lap: lapIndex, at: at, lapMs: total };
    var resetStart = STEPS * DWELL + (STEPS - 1) * move;
    if (at >= resetStart) {
      out.moving = true;
      out.resetting = true;
      out.progress = (at - resetStart) / RESET;
      return out;
    }
    for (var k = STEPS - 1; k >= 1; k--) {
      var start = DWELL * k + move * (k - 1);
      if (at >= start) {
        out.variant = k;
        if (at < start + move) {
          out.moving = true;
          out.progress = (at - start) / move;
        }
        return out;
      }
    }
    return out;
  }

  // ---- derived words -----------------------------------------------------------------------------------------------------------------

  /** Colour of the seat square of the strip: green up to half full, yellow above, red above 80 % (the loadClasses of the old prototype). */
  function seatTone(pax) {
    var r = pax / CAPACITY;
    return r > 0.8 ? 'red' : r > 0.5 ? 'yellow' : 'green';
  }

  /** Delay in minutes -> the colour class of the value: 0 green (on time), 1..2 amber, 3 and more red. */
  function delayTone(min) { return min <= 0 ? 'green' : min <= 2 ? 'amber' : 'red'; }

  /** Metro load from passengers / capacity: below 40 % free, below 75 % normal, else crowded. */
  function loadLevel(ratio) { return ratio < 0.4 ? 'free' : ratio < 0.75 ? 'normal' : 'crowded'; }

  /** Seconds until the next vehicle arrives: a countdown that wraps at the headway (never negative, always below the headway). */
  function etaSec(anchorSec, headwaySec, deltaSec) { return mod(Math.floor(anchorSec - deltaSec), headwaySec); }

  /** Whole seconds since the time of the Figma comps (negative before it). */
  function deltaSec(nowMs) { return Math.floor((Number(nowMs) - ANCHOR_MS) / 1000); }

  /**
   * Icon kind of a temperature chip: the Figma default of the route while the sky is clear, 'cloudy' for an overcast sky, else the kind of the
   * weather mode (rain, snow, storm); a kind the icon does not know yet (`has(kind)` false) falls back to 'cloudy'.
   */
  function chipKind(base, wx, has) {
    var want = wx === 'clear' || !wx ? base : wx === 'overcast' ? 'cloudy' : wx;
    if (typeof has !== 'function' || has(want)) return want;
    return 'cloudy';
  }

  // ---- seeded plans -------------------------------------------------------------------------------------------------------------------

  var planCache = { seed: null, value: null };

  function busPlan(spec, seed) {
    var r = A.rng('transit:bus:' + spec.id + ':' + seed);
    var p = { seats: [], speed: [], avg: [], delay: [], carried: [], trip: [] };
    for (var v = 0; v < STEPS; v++) {
      // Always draw the same five numbers per stop, so that an anchored value never shifts the numbers of the other stops.
      var dSeats = r.int(8, 34);
      var dSpeed = r.int(38, 62);
      var dAvg = r.int(30, 52);
      var dDelay = r.int(spec.delay[0], spec.delay[1]);
      var dBoard = r.int(0, 9);
      var fx = spec.fixed;
      var last = v === STEPS - 1;
      p.seats.push(fx.seats[v] !== null && fx.seats[v] !== undefined ? fx.seats[v] : last ? 0 : dSeats);
      p.speed.push(fx.speed[v] !== undefined ? fx.speed[v] : last ? 0 : dSpeed);
      p.avg.push(fx.avg[v] !== undefined ? fx.avg[v] : dAvg);
      p.delay.push(fx.delay[v] !== undefined ? fx.delay[v] : dDelay);
      p.carried.push(fx.carried[v] !== undefined ? fx.carried[v] : p.carried[v - 1] + dBoard);
      p.trip.push(300 + spec.tripStep * v);
    }
    return p;
  }

  function linePlan(spec, seed) {
    var r = A.rng('transit:line:' + spec.id + ':' + seed);
    var p = { pax: [] };
    for (var v = 0; v < STEPS; v++) {
      var jitter = r.range(0.92, 1.08);
      p.pax.push(v === 0 ? 750 : Math.round((spec.capacity * PAX_SHAPE[v] * jitter) / 10) * 10);
    }
    return p;
  }

  /** The numbers of every stop of every vehicle for a seed (memoised for the last seed). */
  function plan(seed) {
    if (planCache.seed === seed && planCache.value) return planCache.value;
    var out = { buses: {}, lines: {} };
    BUSES.forEach(function (b) { out.buses[b.id] = busPlan(b, seed); });
    LINES.forEach(function (l) { out.lines[l.id] = linePlan(l, seed); });
    planCache = { seed: seed, value: out };
    return out;
  }

  /** 'smooth' | 'normal' | 'crowded' of a bus: the Figma value at epoch 0, a seeded roll afterwards (a refresh starts a new epoch). */
  function traffic(spec, seed, epoch) {
    if (!epoch) return spec.traffic0;
    var x = A.rng('transit:traffic:' + spec.id + ':' + seed + ':' + epoch).next();
    return x < 0.5 ? 'smooth' : x < 0.85 ? 'normal' : 'crowded';
  }

  function drift(key, seed, epoch) {
    return epoch ? A.rng('transit:temp:' + key + ':' + seed + ':' + epoch).int(-1, 1) : 0;
  }

  // ---- snapshots ----------------------------------------------------------------------------------------------------------------------

  function ctxOf(c) {
    c = c || {};
    return {
      loopMs: Math.max(0, Number(c.loopMs) || 0),
      nowMs: c.nowMs === undefined ? ANCHOR_MS : Number(c.nowMs),
      seed: c.seed === undefined || c.seed === null ? 1 : c.seed,
      epoch: Math.max(0, Math.floor(Number(c.epoch) || 0)),
      ambient: c.ambient === undefined || c.ambient === null ? 22 : Number(c.ambient)
    };
  }

  /** The state of one bus: c = {loopMs, nowMs, seed, epoch, ambient}. */
  function busAt(id, c) {
    var spec = byBus[id];
    if (!spec) return null;
    c = ctxOf(c);
    var ph = phase(spec.move, c.loopMs);
    var v = ph.variant;
    var pl = plan(c.seed).buses[id];
    var seats = pl.seats[v];
    var delay = pl.delay[v];
    return {
      id: id,
      tone: spec.tone,
      capacity: CAPACITY,
      move: spec.move,
      variant: v,
      moving: ph.moving,
      resetting: ph.resetting,
      progress: ph.progress,
      lap: ph.lap,
      stop: v,
      nextStop: (v + 1) % STEPS,
      stopNo: v + 1,
      seats: seats,
      seatTone: seatTone(seats),
      loadPct: Math.round((100 * seats) / CAPACITY),
      traffic: traffic(spec, c.seed, c.epoch),
      tempC: Math.round(c.ambient) + spec.tempOffset + drift(id, c.seed, c.epoch),
      kind: spec.kind,
      etaSec: etaSec(spec.eta, spec.headway, deltaSec(c.nowMs)),
      eta: mmss(etaSec(spec.eta, spec.headway, deltaSec(c.nowMs))),
      speedKmh: pl.speed[v],
      avgKmh: pl.avg[v],
      delayMin: delay,
      delayTone: delayTone(delay),
      tripSec: pl.trip[v],
      trip: mmss(pl.trip[v]),
      carried: pl.carried[v]
    };
  }

  /** The fleet figures of the notice panel (time based): 3 buses, distance grows, fuel falls, the engine temperature wobbles. */
  function fleet(delta) {
    var d = Math.floor(Number(delta) || 0);
    var wobble = [0, 1, 2, 1, 0, -1, -2, -1];
    return {
      active: BUSES.length,
      km: 50 + mod(Math.floor(d / 45), 450),
      fuelPct: 72 - mod(Math.floor(d / 300), 61),
      engineC: 92 + wobble[mod(Math.floor(d / 20), wobble.length)]
    };
  }

  /** The state of one metro line: c = {loopMs, nowMs, seed, epoch, ambient}. */
  function lineAt(id, c) {
    var spec = byLine[id];
    if (!spec) return null;
    c = ctxOf(c);
    var ph = phase(spec.move, c.loopMs);
    var v = ph.variant;
    var pax = plan(c.seed).lines[id].pax[v];
    var ratio = pax / spec.capacity;
    var eta = etaSec(spec.eta, spec.interval * 60, deltaSec(c.nowMs));
    return {
      id: id,
      tone: spec.tone,
      move: spec.move,
      variant: v,
      moving: ph.moving,
      resetting: ph.resetting,
      progress: ph.progress,
      lap: ph.lap,
      stop: v,
      nextStop: (v + 1) % STEPS,
      stopNo: v + 1,
      pax: pax,
      capacity: spec.capacity,
      loadPct: Math.round(100 * ratio),
      load: loadLevel(ratio),
      intervalMin: spec.interval,
      etaSec: eta,
      eta: mmss(eta),
      tempC: spec.temp + Math.round(((c.ambient - 22) * 0.3)) + drift('L' + id, c.seed, c.epoch),
      glyph: spec.glyph,
      times: STATION_TIMES.slice()
    };
  }

  /** All three buses and the fleet figures. */
  function busSnapshot(c) {
    c = ctxOf(c);
    return { seed: c.seed, epoch: c.epoch, loopMs: c.loopMs, nowMs: c.nowMs, buses: BUSES.map(function (b) { return busAt(b.id, c); }), fleet: fleet(deltaSec(c.nowMs)) };
  }

  /** All three metro lines. */
  function lineSnapshot(c) {
    c = ctxOf(c);
    return { seed: c.seed, epoch: c.epoch, loopMs: c.loopMs, nowMs: c.nowMs, lines: LINES.map(function (l) { return lineAt(l.id, c); }) };
  }

  A.transitModel = {
    DWELL: DWELL,
    RESET: RESET,
    STEPS: STEPS,
    CAPACITY: CAPACITY,
    ANCHOR_MS: ANCHOR_MS,
    BUS_IDS: BUSES.map(function (b) { return b.id; }),
    LINE_IDS: LINES.map(function (l) { return l.id; }),
    STATION_TIMES: STATION_TIMES,
    bus: function (id) { return byBus[id] || null; },
    line: function (id) { return byLine[id] || null; },
    lap: lap,
    phase: phase,
    plan: plan,
    mmss: mmss,
    seatTone: seatTone,
    delayTone: delayTone,
    loadLevel: loadLevel,
    etaSec: etaSec,
    deltaSec: deltaSec,
    chipKind: chipKind,
    fleet: fleet,
    busAt: busAt,
    lineAt: lineAt,
    busSnapshot: busSnapshot,
    lineSnapshot: lineSnapshot
  };
})(window.AION);
