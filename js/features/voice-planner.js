/**
 * AION.voicePlanner - the PURE journey planner of the AI voice screen (no DOM, no timers, no i18n; tests/unit/voice-planner.test.mjs loads it in Node).
 *
 * THE NETWORK IS FICTIONAL (labelled "Demo" on screen): 13 stations on three metro lines, a feeder bus 101 and direct buses. Names, fares, times and
 * distances are made up; they only have to be plausible and consistent. The kiosk stands at the bus stop in front of Seoul Station (HOME).
 *
 *   plan(origin, destination, now, opts) -> {ok, here, from, to, depart, departMin, options: [option, option, option]}
 *     origin / destination: station ids ('seoul', 'hongdae', ...). now: Date | ms | undefined. opts: {busEta: {'101': 5, express: 5}} (minutes until the
 *     bus arrives; the screen passes real values from AION.data.transit outside QA mode, QA mode and the unit tests use the fixture below).
 *   option: {id, recommended, minutes, km, fare, stops, depart, arrive, departMin, arriveMin,
 *            segments: [{kind: 'walk'|'wait'|'ride'|'walk', min, mode?}],            the four parts of the timeline bar, minutes add up to `minutes`
 *            marks: [{key: 'start'|'stop'|'board'|'arrive', at: 'HH:MM', ...}],      the four blocks of the times row
 *            steps: [step, step, step]}                                              the three steps of the card (kinds: see STEP KINDS below)
 *   The options are sorted by minutes (fastest first, recommended). Ids: 'metro' (one or two lines), 'busmetro' (feeder bus 101 + metro), 'bus' (direct
 *   bus) and 'localbus' (direct local bus, only when no sensible bus + metro transfer exists).
 *
 * THE NUMBERS OF THE FIGMA EXAMPLE (Seoul Station -> Hongdae at 14:30, QA clock): the design is not consistent with itself (bar 2+2+12+1 = 17 min, times row
 * 14:30 -> 14:46 = 16 min, total says 15). Rule used here: total = arrival - departure = the sum of the four bar segments. So option 1 is walk 2, wait 2,
 * ride 11, walk 1 = 16 min (14:30 / 14:32 / 14:34 / 14:46); the Figma "12 min" ride and "15 min" total are corrected (recorded in .work/status/voice.md).
 * Options 2 and 3 match the design: 28 min (walk 1, wait 4, ride 22 = bus 11 + transfer 3 + metro 8, walk 1; 9.1 km, 1,500 won, 8 stops) and 35 min
 * (walk 1, wait 4, ride 30, walk 0; 11.5 km, 1,300 won, 12 stops).
 *
 * STEP KINDS: metro-board {line, towards, platform, nextMin}   metro-ride {stops, path[], min}   exit {station}
 *             bus-board {route, bay, arriveMin, bus: 'regular'|'direct'}   transfer {at, mode: 'bus'|'metro', toLine, walkM, min}
 *             metro-to {line, to, stops, min}   bus-ride {to, stops, min}   bus-exit {station}
 * Clock times use a fixed UTC+9 offset (never getHours()): the kiosk's own time zone must not change the answer.
 */
(function (A) {
  'use strict';

  var TZ_MIN = 540; // Seoul, UTC+9, no summer time
  var HOME = 'seoul';

  // ---- the network ----------------------------------------------------------------------------------------------------------------------------
  // Coordinates in km (Seoul Station = 0,0; x east, y north). Used for bus distances only; the unit tests check that no metro segment is shorter than the
  // straight line between its stations.
  var STATIONS = {
    seoul: { x: 0, y: 0 },
    cityhall: { x: -1.86, y: 0.46 },
    hongdae: { x: -7.45, y: 1.85 },
    sinchon: { x: -5.4, y: 1.34 },
    hapjeong: { x: -8.9, y: 2.2 },
    dongdaemun: { x: 2.6, y: 1.0 },
    jamsil: { x: 7.0, y: -1.2 },
    gwanghwamun: { x: -1.9, y: 1.6 },
    myeongdong: { x: -0.7, y: 0.9 },
    itaewon: { x: 1.2, y: -0.9 },
    gangnam: { x: 3.2, y: -3.0 },
    yeouido: { x: -4.9, y: -3.6 },
    terminal: { x: 1.1, y: -2.9 }
  };

  // stops: [station, cumulative km, cumulative minutes]
  var LINES = {
    '1': {
      id: '1', tone: 'blue', headway: 5, phase: 2, platform: 1,
      stops: [['gwanghwamun', 0, 0], ['cityhall', 1.2, 3], ['myeongdong', 2.6, 6], ['itaewon', 5.4, 11], ['gangnam', 10.8, 20]]
    },
    '2': {
      id: '2', tone: 'green', headway: 6, phase: 4, platform: 3,
      stops: [['hapjeong', 0, 0], ['hongdae', 1.5, 3], ['sinchon', 3.7, 6], ['cityhall', 7.5, 11], ['seoul', 9.7, 14], ['dongdaemun', 12.6, 18], ['jamsil', 19.0, 26]]
    },
    '3': {
      id: '3', tone: 'orange', headway: 4, phase: 1, platform: 2,
      stops: [['yeouido', 0, 0], ['terminal', 6.1, 9], ['gangnam', 8.3, 13], ['jamsil', 13.6, 21]]
    }
  };
  var LINE_IDS = ['1', '2', '3'];

  // Bus models: road km = straight line x circuity, minutes = km x minPerKm, stops = km x stopsPerKm (all rounded).
  var BUSES = {
    feeder: { route: '101', kind: 'regular', circuity: 1.6, minPerKm: 3.5, stopsPerKm: 1.9, bay: 4, eta: 5 },
    direct: { kind: 'direct', circuity: 1.5, minPerKm: 2.6, stopsPerKm: 1.05, bay: 4, eta: 5 },
    local: { kind: 'regular', circuity: 1.7, minPerKm: 3.6, stopsPerKm: 1.9, bay: 4, eta: 5 }
  };
  // the direct bus that runs to a destination (fictional numbers) and the local bus that runs there
  var DIRECT_NO = {
    hongdae: '271', sinchon: '271', hapjeong: '271', cityhall: '7016', gwanghwamun: '7016', myeongdong: '7016', dongdaemun: '1020',
    jamsil: '1020', itaewon: '400', gangnam: '401', terminal: '401', yeouido: '260', seoul: '271'
  };
  var LOCAL_NO = {
    hongdae: '7011', sinchon: '7011', hapjeong: '7011', cityhall: '152', gwanghwamun: '152', myeongdong: '152', dongdaemun: '144',
    jamsil: '144', itaewon: '405', gangnam: '405', terminal: '405', yeouido: '261', seoul: '152'
  };

  var WALK_TO_PLATFORM = 2; // kiosk -> metro platform
  var WALK_TO_BUS = 1; // kiosk -> bus stop
  var WALK_OUT_METRO = 1; // station exit -> destination
  var WALK_OUT_BUS = 0; // the direct bus stops at the main entrance
  var TRANSFER_BUS = 3; // bus -> metro (200 m, includes the wait for the train)
  var TRANSFER_METRO = 4; // metro -> metro
  var TRANSFER_WALK_M = 200;

  // ---- small helpers --------------------------------------------------------------------------------------------------------------------------
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function round1(x) { return Math.round(x * 10) / 10; }
  function mod(a, n) { return ((a % n) + n) % n; }

  /** Local minutes since the epoch in Seoul (floor to the minute). */
  function localMinute(now) {
    var ms = typeof now === 'number' ? now : now && typeof now.getTime === 'function' ? now.getTime() : Date.now(); // not instanceof: a Date may come from another realm
    if (!isFinite(ms)) ms = Date.now();
    return Math.floor(ms / 60000) + TZ_MIN;
  }

  /** 874 -> "14:34" (minutes since the local epoch or of the day; wraps at 24 h). */
  function clockStr(absMin) {
    var m = mod(Math.round(absMin), 1440);
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }

  function hasStation(id) { return typeof id === 'string' && Object.prototype.hasOwnProperty.call(STATIONS, id); }

  function euclid(a, b) {
    var p = STATIONS[a];
    var q = STATIONS[b];
    return Math.sqrt((p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y));
  }

  function linesOf(id) {
    return LINE_IDS.filter(function (lid) {
      return LINES[lid].stops.some(function (s) { return s[0] === id; });
    });
  }

  function indexOnLine(lid, station) {
    var st = LINES[lid].stops;
    for (var i = 0; i < st.length; i++) if (st[i][0] === station) return i;
    return -1;
  }

  /** First minute m >= t on which a train of the line leaves (the same phase at every station: a simplification). */
  function nextTrain(t, lid) {
    var line = LINES[lid];
    var m = Math.ceil(t);
    var guard = 0;
    while (mod(m - line.phase, line.headway) !== 0 && guard++ < 60) m++;
    return m;
  }

  /** One ride on one line: {line, from, to, min, km, stops, path[]}. */
  function metroLeg(lid, from, to) {
    var st = LINES[lid].stops;
    var i = indexOnLine(lid, from);
    var j = indexOnLine(lid, to);
    var path = [];
    var step = j >= i ? 1 : -1;
    for (var k = i; k !== j + step; k += step) path.push(st[k][0]);
    return {
      line: lid, from: from, to: to,
      min: Math.abs(st[j][2] - st[i][2]), km: round1(Math.abs(st[j][1] - st[i][1])), stops: Math.abs(j - i), path: path
    };
  }

  // fares (fictional, won)
  function fareMetro(km) { return 1400 + 100 * Math.ceil(Math.max(0, km - 10) / 5); }
  function fareBusMetro(km) { return 1500 + 100 * Math.ceil(Math.max(0, km - 10) / 5); }
  function fareDirect(km) { return 1300 + 100 * Math.floor(Math.max(0, km - 10) / 10); }
  function fareLocal() { return 1250; }

  /** A bus ride between two stations: {km, min, stops}. */
  function busLeg(model, from, to) {
    var km = round1(euclid(from, to) * model.circuity);
    return { km: km, min: Math.max(1, Math.round(km * model.minPerKm)), stops: Math.max(1, Math.round(km * model.stopsPerKm)) };
  }

  function clampEta(v, fallback) {
    var n = Number(v);
    if (!isFinite(n)) return fallback;
    return Math.max(2, Math.min(15, Math.round(n)));
  }

  function etaFor(opts, key, fallback) {
    var table = (opts && opts.busEta) || {};
    return clampEta(table[key], fallback);
  }

  // ---- building options -----------------------------------------------------------------------------------------------------------------------
  function segs(walk1, wait, ride, rideMode, walk2) {
    return [
      { kind: 'walk', min: walk1 },
      { kind: 'wait', min: wait },
      { kind: 'ride', min: ride, mode: rideMode },
      { kind: 'walk', min: walk2 }
    ];
  }

  function finish(opt, t0) {
    var total = opt.segments.reduce(function (s, x) { return s + x.min; }, 0);
    opt.minutes = total;
    opt.departMin = t0;
    opt.arriveMin = t0 + total;
    opt.depart = clockStr(t0);
    opt.arrive = clockStr(t0 + total);
    opt.km = round1(opt.km);
    opt.marks[opt.marks.length - 1].at = opt.arrive;
    return opt;
  }

  /** Metro with one line, or two lines and one transfer. */
  function metroOption(legs, t0) {
    var first = legs[0];
    var line = LINES[first.line];
    var platformAt = t0 + WALK_TO_PLATFORM;
    var boardAt = nextTrain(platformAt, first.line);
    var wait = boardAt - platformAt;
    var transfer = legs.length === 2 ? TRANSFER_METRO : 0;
    var ride = legs.reduce(function (s, l) { return s + l.min; }, 0) + transfer;
    var km = legs.reduce(function (s, l) { return s + l.km; }, 0);
    var stops = legs.reduce(function (s, l) { return s + l.stops; }, 0);
    var steps;
    var title;
    if (legs.length === 1) {
      title = { kind: 'metro', line: first.line };
      steps = [
        { kind: 'metro-board', line: first.line, towards: first.to, platform: line.platform, nextMin: wait },
        { kind: 'metro-ride', stops: first.stops, path: first.path, min: first.min },
        { kind: 'exit', station: first.to }
      ];
    } else {
      var second = legs[1];
      title = { kind: 'metro2', line: first.line, line2: second.line };
      steps = [
        { kind: 'metro-board', line: first.line, towards: first.to, platform: line.platform, nextMin: wait },
        { kind: 'transfer', at: first.to, mode: 'metro', toLine: second.line, walkM: TRANSFER_WALK_M, min: TRANSFER_METRO },
        { kind: 'metro-to', line: second.line, to: second.to, stops: second.stops, min: second.min }
      ];
    }
    return finish({
      id: 'metro', title: title, km: km, stops: stops, fare: fareMetro(km),
      segments: segs(WALK_TO_PLATFORM, wait, ride, 'metro', WALK_OUT_METRO),
      marks: [
        { key: 'start', at: clockStr(t0) },
        { key: 'stop', at: clockStr(platformAt), mode: 'metro', platform: line.platform },
        { key: 'board', at: clockStr(boardAt), mode: 'metro' },
        { key: 'arrive', at: '' } // filled in by finish()
      ],
      steps: steps
    }, t0);
  }

  /** Feeder bus 101 to an interchange station, then one metro line. */
  function busMetroOption(bus, leg, t0, eta) {
    var m = BUSES.feeder;
    var wait = eta - WALK_TO_BUS;
    var ride = bus.min + TRANSFER_BUS + leg.min;
    var boardAt = t0 + eta;
    return finish({
      id: 'busmetro', title: { kind: 'busmetro', route: m.route }, km: bus.km + leg.km, stops: bus.stops + leg.stops, fare: fareBusMetro(bus.km + leg.km),
      segments: segs(WALK_TO_BUS, wait, ride, 'busmetro', WALK_OUT_METRO),
      marks: [
        { key: 'start', at: clockStr(t0) },
        { key: 'stop', at: clockStr(t0 + WALK_TO_BUS), mode: 'bus', platform: m.bay },
        { key: 'board', at: clockStr(boardAt), mode: 'bus' },
        { key: 'arrive', at: '' } // filled in by finish()
      ],
      steps: [
        { kind: 'bus-board', route: m.route, bay: m.bay, arriveMin: eta, bus: m.kind },
        { kind: 'transfer', at: leg.from, mode: 'bus', toLine: leg.line, walkM: TRANSFER_WALK_M, min: TRANSFER_BUS },
        { kind: 'metro-to', line: leg.line, to: leg.to, stops: leg.stops, min: leg.min }
      ]
    }, t0);
  }

  /** A direct bus (kind 'direct' = the express "270 type", 'regular' = the local one). */
  function busOption(id, model, route, from, to, t0, eta) {
    var leg = busLeg(model, from, to);
    var wait = eta - WALK_TO_BUS;
    var boardAt = t0 + eta;
    return finish({
      id: id, title: { kind: id === 'bus' ? 'bus' : 'localbus', route: route }, km: leg.km, stops: leg.stops,
      fare: id === 'bus' ? fareDirect(leg.km) : fareLocal(leg.km),
      segments: segs(WALK_TO_BUS, wait, leg.min, 'bus', WALK_OUT_BUS),
      marks: [
        { key: 'start', at: clockStr(t0) },
        { key: 'stop', at: clockStr(t0 + WALK_TO_BUS), mode: 'bus', platform: model.bay },
        { key: 'board', at: clockStr(boardAt), mode: 'bus' },
        { key: 'arrive', at: '' } // filled in by finish()
      ],
      steps: [
        { kind: 'bus-board', route: route, bay: model.bay, arriveMin: eta, bus: model.kind },
        { kind: 'bus-ride', to: to, stops: leg.stops, min: leg.min },
        { kind: 'bus-exit', station: to }
      ]
    }, t0);
  }

  /** Every metro itinerary from -> to with at most one transfer, as a list of leg lists. */
  function metroLegSets(from, to) {
    var out = [];
    linesOf(from).forEach(function (a) {
      linesOf(to).forEach(function (b) {
        if (a === b) {
          out.push([metroLeg(a, from, to)]);
          return;
        }
        LINES[a].stops.forEach(function (s) {
          var x = s[0];
          if (x === from || x === to || indexOnLine(b, x) < 0) return;
          out.push([metroLeg(a, from, x), metroLeg(b, x, to)]);
        });
      });
    });
    return out;
  }

  function bestMetro(from, to, t0) {
    var best = null;
    metroLegSets(from, to).forEach(function (legs) {
      var opt = metroOption(legs, t0);
      if (!best || opt.minutes < best.minutes) best = opt;
    });
    return best;
  }

  /** Bus 101 to the best interchange station T (T shares a metro line with the destination, no absurd detour), then the metro. */
  function bestBusMetro(from, to, t0, eta) {
    var direct = euclid(from, to);
    var best = null;
    Object.keys(STATIONS).forEach(function (t) {
      if (t === from || t === to) return;
      var shared = linesOf(t).filter(function (l) { return linesOf(to).indexOf(l) >= 0; });
      if (!shared.length) return;
      var bus = busLeg(BUSES.feeder, from, t);
      if (bus.km < 1) return;
      shared.forEach(function (lid) {
        var leg = metroLeg(lid, t, to);
        if (bus.km + leg.km > 1.8 * direct + 2) return;
        var opt = busMetroOption(bus, leg, t0, eta);
        if (!best || opt.minutes < best.minutes) best = opt;
      });
    });
    return best;
  }

  /**
   * The journey. Unknown stations give {ok: false, reason}; the same station gives {ok: true, here: true}.
   */
  function plan(origin, destination, now, opts) {
    var from = origin || HOME;
    if (!hasStation(from)) return { ok: false, reason: 'unknown-origin', from: from, to: destination };
    if (!hasStation(destination)) return { ok: false, reason: 'unknown-destination', from: from, to: destination };
    var abs = localMinute(now);
    var res = { ok: true, here: false, from: from, to: destination, departMin: abs, depart: clockStr(abs), options: [] };
    if (from === destination) {
      res.here = true;
      return res;
    }
    var list = [];
    var metro = bestMetro(from, destination, abs);
    if (metro) list.push(metro);
    var viaBus = bestBusMetro(from, destination, abs, etaFor(opts, BUSES.feeder.route, BUSES.feeder.eta));
    if (viaBus) list.push(viaBus);
    else list.push(busOption('localbus', BUSES.local, LOCAL_NO[destination], from, destination, abs, etaFor(opts, 'local', BUSES.local.eta)));
    list.push(busOption('bus', BUSES.direct, DIRECT_NO[destination], from, destination, abs, etaFor(opts, 'express', BUSES.direct.eta)));
    list.forEach(function (o, i) { o.order = i; });
    list.sort(function (a, b) { return a.minutes - b.minutes || a.order - b.order; });
    list.forEach(function (o, i) {
      delete o.order;
      o.recommended = i === 0;
    });
    res.options = list;
    return res;
  }

  A.voicePlanner = {
    HOME: HOME,
    TZ_MIN: TZ_MIN,
    plan: plan,
    clockStr: clockStr,
    localMinute: localMinute,
    nextTrain: nextTrain,
    stationIds: function () { return Object.keys(STATIONS); },
    hasStation: hasStation,
    station: function (id) { return hasStation(id) ? { id: id, x: STATIONS[id].x, y: STATIONS[id].y, lines: linesOf(id) } : null; },
    lineIds: function () { return LINE_IDS.slice(); },
    line: function (id) {
      var l = LINES[id];
      return l ? { id: l.id, tone: l.tone, headway: l.headway, phase: l.phase, platform: l.platform, stops: l.stops.map(function (s) { return { station: s[0], km: s[1], min: s[2] }; }) } : null;
    },
    distanceKm: function (a, b) { return hasStation(a) && hasStation(b) ? euclid(a, b) : NaN; },
    directBus: function (id) { return DIRECT_NO[id] || null; },
    localBus: function (id) { return LOCAL_NO[id] || null; }
  };
})(window.AION);
