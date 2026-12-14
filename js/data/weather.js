/**
 * Weather data provider AION.data.weather (docs/ARCHITECTURE.md addendum 1) and the pure weather helpers.
 *
 * SNAPSHOT  AION.data.weather.get() -> {source: 'live'|'sample'|'demo', updatedISO, tempC, feelsC, humidity, windMs, windDeg, uvIndex, pm25, pm10, aqi,
 *   pressureHpa, precipMm, popPct, code (WMO), kind, wx, isDay, sunriseISO, sunsetISO, moon: {phase, illuminationPct, ageDays, daysToFull, name},
 *   windKmh (extra: the wind in km/h as Open-Meteo gives it, windMs is that value rounded in m/s),
 *   hourly: [{timeISO, tempC, code, kind, popPct, isDay}] (the next 24 hours), daily: [{dateISO, code, kind, minC, maxC, popPct, uvMax}] (7 days)}
 *   source 'live'   an Open-Meteo answer (api.open-meteo.com + air-quality-api.open-meteo.com), at most 10 minutes old unless the network fails
 *   source 'sample' the embedded real answer of 2026-12-11 (js/data/weather-fixture.js) shifted by whole days to the date of AION.clock;
 *                   used in QA mode (?qa=1: the network is never touched) and as the fallback when a live request fails
 *   source 'demo'   the QA hook __AION.setWeather(wmoCode) changed the weather by hand (setOverride); the tab shows the "Demo" pill
 *   get() is cheap and follows the clock: isDay, "the next 24 hours" and the sample week are worked out against AION.clock.now() (cached per minute),
 *   so AION.derive (day mode 'auto') and the header see the right values after __AION.setTime().
 *
 * LIVE MODE  start() asks both hosts at once (6 s timeout through an AbortController), then every 10 minutes and on every refresh() (the rail button).
 *   A failure never reaches the console: the last live answer stays while it is younger than an hour, otherwise the embedded sample is used
 *   (source 'sample'), and the request is repeated after 30 s, 60 s, 2 min, 5 min ... The air answer is optional (without it the air values are null).
 *
 * PURE HELPERS (also unit tested; no DOM): AION.data.weatherKind(code, isDay), weatherWx(code), moonPhase(date), uvLevel / uvLabel, airLevel / airLabel,
 *   windDirection / windLabel, buildWeatherSnapshot(forecast, air, opts), weatherEndpoints.
 *   The map from WMO codes to icon kinds: 0 1 clear | 2 partly | 3 overcast | 45 48 fog | 51-57 drizzle | 61-67 80-82 rain | 71-77 85 86 snow | 95-99 storm.
 *   `isDay` is accepted so that callers can pass it uniformly; today the icon decides its day or night art itself, so the kind does not depend on it.
 *   An unknown code is an 'overcast' sky (the safest neutral picture).
 *   AION.derive.wxForCode (core) does not know code 97, so the provider works out `wx` itself (97 is a storm) - see docs/REQUESTS.md.
 */
(function (A) {
  'use strict';

  var data = (A.data = A.data || {});

  var HOUR = 3600000;
  var DAY = 86400000;
  var OFFSET = 9 * HOUR; // Asia/Seoul is UTC+9 all year (no daylight saving time)
  var TIMEOUT_MS = 6000;
  var REFRESH_MS = 10 * 60 * 1000;
  var STALE_MS = 60 * 60 * 1000; // a live answer younger than this is kept when a refresh fails
  var RETRY_MS = [30000, 60000, 120000, 300000];

  var COMMON = 'latitude=37.5665&longitude=126.978&timezone=Asia%2FSeoul';
  var FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
  var FORECAST_PARAMS = COMMON + '&forecast_days=7' +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,precipitation,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m' +
    '&hourly=temperature_2m,weather_code,precipitation_probability,uv_index' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max';
  var AIR_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
  var AIR_PARAMS = COMMON + '&current=pm2_5,pm10,us_aqi&hourly=pm2_5,pm10,us_aqi';

  // ---- WMO weather codes ------------------------------------------------------------------------------------------------------
  var KIND = {
    0: 'clear', 1: 'clear', 2: 'partly', 3: 'overcast', 45: 'fog', 48: 'fog',
    51: 'drizzle', 53: 'drizzle', 55: 'drizzle', 56: 'drizzle', 57: 'drizzle',
    61: 'rain', 63: 'rain', 65: 'rain', 66: 'rain', 67: 'rain',
    71: 'snow', 73: 'snow', 75: 'snow', 77: 'snow',
    80: 'rain', 81: 'rain', 82: 'rain', 85: 'snow', 86: 'snow',
    95: 'storm', 96: 'storm', 97: 'storm', 99: 'storm'
  };
  var KINDS = ['clear', 'partly', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'snow', 'storm'];

  /** WMO code -> icon kind (see the file header). `isDay` is accepted for symmetry and does not change the kind. */
  function weatherKind(code, isDay) {
    var k = Object.prototype.hasOwnProperty.call(KIND, code) ? KIND[code] : null;
    return k || 'overcast';
  }

  /** WMO code -> weather mode of the sky: clear | overcast | snow | rain | storm (97 included, unlike the core's derive.wxForCode). */
  function weatherWx(code) {
    var k = weatherKind(code, true);
    if (k === 'storm') return 'storm';
    if (k === 'snow') return 'snow';
    if (k === 'rain' || k === 'drizzle') return 'rain';
    if (k === 'overcast' || k === 'fog' || k === 'cloudy') return 'overcast';
    return 'clear';
  }

  // ---- time (all arithmetic in UTC milliseconds; the zone is fixed) ------------------------------------------------------------
  function pad(n) { return n < 10 ? '0' + n : String(n); }

  /** 'YYYY-MM-DD[THH:mm[:ss]]' without a zone is Seoul local time (what Open-Meteo returns for timezone=Asia/Seoul); with Z or an offset it is taken as written. */
  function parseTime(s) {
    var m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d)(?::(\d\d))?)?(Z|[+-]\d\d:\d\d)?$/.exec(String(s));
    if (!m) return NaN;
    if (m[7]) return Date.parse(String(s));
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) - OFFSET;
  }

  /** ms -> 'YYYY-MM-DDTHH:mm:ss+09:00' */
  function isoSeoul(ms) {
    var d = new Date(ms + OFFSET);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()) + '+09:00';
  }

  function dayStart(ms) { return Math.floor((ms + OFFSET) / DAY) * DAY - OFFSET; }

  function isDate(v) { return Object.prototype.toString.call(v) === '[object Date]'; } // not instanceof: a Date of another frame or realm is a Date too

  function toMs(v) {
    if (isDate(v)) return v.getTime();
    if (typeof v === 'number') return v;
    var ms = parseTime(v);
    return isNaN(ms) ? Date.now() : ms;
  }

  // ---- moon (mean synodic month; good to about half a day) ---------------------------------------------------------------------
  var SYNODIC = 29.530588853;
  var NEW_MOON_JD = 2451550.09766; // 2000-01-06 18:14 UT
  var MOON_NAMES = ['new', 'waxingCrescent', 'firstQuarter', 'waxingGibbous', 'full', 'waningGibbous', 'lastQuarter', 'waningCrescent'];

  function moonName(phase) {
    if (phase < 0.03 || phase >= 0.97) return 'new';
    if (phase < 0.22) return 'waxingCrescent';
    if (phase < 0.28) return 'firstQuarter';
    if (phase < 0.47) return 'waxingGibbous';
    if (phase < 0.53) return 'full';
    if (phase < 0.72) return 'waningGibbous';
    if (phase < 0.78) return 'lastQuarter';
    return 'waningCrescent';
  }

  /** The moon at a moment: {phase 0..1 (0 new, 0.5 full), illuminationPct 0..100, ageDays, daysToFull (whole days, 0 around full moon), name}. */
  function moonPhase(date) {
    var jd = toMs(date) / DAY + 2440587.5;
    var age = (((jd - NEW_MOON_JD) % SYNODIC) + SYNODIC) % SYNODIC;
    var phase = age / SYNODIC;
    var toFull = phase <= 0.5 ? (0.5 - phase) * SYNODIC : (1.5 - phase) * SYNODIC;
    return {
      phase: Math.round(phase * 10000) / 10000,
      illuminationPct: Math.round((1 - Math.cos(2 * Math.PI * phase)) / 2 * 100),
      ageDays: Math.round(age * 10) / 10,
      daysToFull: Math.round(toFull),
      name: moonName(phase)
    };
  }

  // ---- levels and labels ---------------------------------------------------------------------------------------------------------
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

  /** UV index -> 'low' (0-2) | 'moderate' (3-5) | 'high' (6-7) | 'veryHigh' (8-10) | 'extreme' (11+) | 'none' (no value). */
  function uvLevel(index) {
    var v = num(index);
    if (v === null) return 'none';
    if (v < 3) return 'low';
    if (v < 6) return 'moderate';
    if (v < 8) return 'high';
    if (v < 11) return 'veryHigh';
    return 'extreme';
  }

  function worse(a, b) { return a > b ? a : b; }

  /** Fine dust (Korean grades; the worse of PM2.5 and PM10) -> 'good' | 'moderate' | 'bad' | 'veryBad' | 'none'.
   *  PM2.5 ug/m3: good <= 15, moderate <= 35, bad <= 75;  PM10: good <= 30, moderate <= 80, bad <= 150. */
  function airLevel(pm25, pm10) {
    var a = num(pm25);
    var b = num(pm10);
    if (a === null && b === null) return 'none';
    var rank = 0;
    if (a !== null) rank = worse(rank, a <= 15 ? 0 : a <= 35 ? 1 : a <= 75 ? 2 : 3);
    if (b !== null) rank = worse(rank, b <= 30 ? 0 : b <= 80 ? 1 : b <= 150 ? 2 : 3);
    return ['good', 'moderate', 'bad', 'veryBad'][rank];
  }

  var COMPASS16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  var COMPASS8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

  /** Degrees (where the wind comes FROM) -> {index16, abbr16, index8, abbr8}, or null without a value. */
  function windDirection(deg) {
    var v = num(deg);
    if (v === null) return null;
    var d = ((v % 360) + 360) % 360;
    var i16 = Math.round(d / 22.5) % 16;
    var i8 = Math.round(d / 45) % 8;
    return { index16: i16, abbr16: COMPASS16[i16], index8: i8, abbr8: COMPASS8[i8] };
  }

  function text(key, lang) {
    var i18n = A.i18n;
    if (!i18n || typeof i18n.raw !== 'function') return null;
    var l = lang || (typeof i18n.lang === 'function' ? i18n.lang() : 'ko');
    var s = i18n.raw(l, key);
    return s === undefined ? null : s;
  }

  /** Texts come from js/i18n/weather.js (keys weather.uv.<level>, weather.air.<level>, weather.wind.dir.<abbr8>); the level id when no bundle is loaded. */
  function uvLabel(index, lang) { var l = uvLevel(index); return text('weather.uv.' + l, lang) || l; }
  function airLabel(pm25, pm10, lang) { var l = airLevel(pm25, pm10); return text('weather.air.' + l, lang) || l; }
  function windLabel(deg, lang) {
    var d = windDirection(deg);
    return d ? (text('weather.wind.dir.' + d.abbr8, lang) || d.abbr8) : '';
  }

  // ---- the snapshot -------------------------------------------------------------------------------------------------------------
  function at(arr, i) { return arr && i >= 0 && i < arr.length && arr[i] !== undefined ? arr[i] : null; }

  function kmhToMs(v, unit) {
    if (v === null) return null;
    var u = String(unit || 'km/h').toLowerCase();
    if (u === 'm/s' || u === 'ms') return v;
    if (u === 'mp/h' || u === 'mph') return v * 0.44704;
    if (u === 'kn') return v * 0.514444;
    return v / 3.6;
  }

  function toKmh(v, unit) {
    if (v === null) return null;
    var u = String(unit || 'km/h').toLowerCase();
    if (u === 'm/s' || u === 'ms') return v * 3.6;
    if (u === 'mp/h' || u === 'mph') return v * 1.609344;
    if (u === 'kn') return v * 1.852;
    return v;
  }

  function round1(v) {
    if (v === null) return null;
    var r = Math.round(v * 10) / 10;
    return r === 0 ? 0 : r; // never -0 (it would print as "-0")
  }

  /** Throws when an Open-Meteo answer lacks what the snapshot needs (the provider then falls back to the sample). */
  function validateForecast(f) {
    if (!f || typeof f !== 'object') throw new Error('weather: no answer');
    var c = f.current;
    if (!c || num(c.temperature_2m) === null || num(c.weather_code) === null) throw new Error('weather: no current values');
    if (!f.hourly || !Array.isArray(f.hourly.time) || !f.hourly.time.length || !Array.isArray(f.hourly.temperature_2m)) throw new Error('weather: no hourly values');
    if (!f.daily || !Array.isArray(f.daily.time) || !f.daily.time.length || !Array.isArray(f.daily.temperature_2m_max)) throw new Error('weather: no daily values');
    return f;
  }

  /**
   * Open-Meteo answers -> snapshot (pure).
   * @param {object} forecast  the api.open-meteo.com answer (see FORECAST_PARAMS)
   * @param {object|null} air  the air-quality answer, or null
   * @param {{now?: Date|number|string, source?: string, shift?: boolean, updatedMs?: number}} [o]
   *   now      the moment the snapshot is for (default: the clock); isDay, "the next 24 hours" and the current hour are worked out against it
   *   shift    true for the embedded sample: every time is moved by whole days so that the first day of the answer is the day of `now`
   *   updatedMs  when the data was fetched (default: now)
   */
  function buildSnapshot(forecast, air, o) {
    o = o || {};
    validateForecast(forecast);
    var now = o.now === undefined ? (A.clock ? A.clock.now().getTime() : Date.now()) : toMs(o.now);
    var cur = forecast.current;
    var hh = forecast.hourly;
    var dd = forecast.daily;
    var units = forecast.current_units || {};

    var shift = 0;
    if (o.shift) shift = dayStart(now) - parseTime(dd.time[0] + 'T00:00');

    var hTimes = hh.time.map(function (t) { return parseTime(t) + shift; });
    var dStarts = dd.time.map(function (t) { return parseTime(t + 'T00:00') + shift; });
    var rises = (dd.sunrise || []).map(function (t) { return t ? parseTime(t) + shift : null; });
    var sets = (dd.sunset || []).map(function (t) { return t ? parseTime(t) + shift : null; });

    // today's row of the daily table: the last day that has started (the first one when the answer lies in the future)
    var today = dayStart(now);
    var di = 0;
    for (var i = 0; i < dStarts.length; i++) if (dStarts[i] <= today) di = i;

    function dayAt(ms) { // is it daylight at ms? (sun times of that date; 06:00-18:00 when the answer has none)
      var k = -1;
      var start = dayStart(ms);
      for (var n = 0; n < dStarts.length; n++) if (dStarts[n] === start) k = n;
      if (k >= 0 && rises[k] !== null && sets[k] !== null && rises[k] !== undefined && sets[k] !== undefined) return ms >= rises[k] && ms < sets[k];
      var hour = new Date(ms + OFFSET).getUTCHours();
      return hour >= 6 && hour < 18;
    }

    var isDay = dayAt(now);
    var curIdx = 0;
    for (var j = 0; j < hTimes.length; j++) if (hTimes[j] <= now) curIdx = j;

    var code = Math.round(cur.weather_code);
    var hourly = [];
    for (var h = 0; h < hTimes.length && hourly.length < 24; h++) {
      if (hTimes[h] <= now) continue;
      var hc = at(hh.weather_code, h);
      var hDay = dayAt(hTimes[h]);
      hourly.push({
        timeISO: isoSeoul(hTimes[h]),
        tempC: round1(num(at(hh.temperature_2m, h))),
        code: hc === null ? null : Math.round(hc),
        kind: weatherKind(hc, hDay),
        popPct: num(at(hh.precipitation_probability, h)),
        isDay: hDay
      });
    }

    var daily = [];
    for (var d = di; d < dStarts.length && daily.length < 7; d++) {
      var dc = at(dd.weather_code, d);
      daily.push({
        dateISO: isoSeoul(dStarts[d]).slice(0, 10),
        code: dc === null ? null : Math.round(dc),
        kind: weatherKind(dc, true),
        minC: round1(num(at(dd.temperature_2m_min, d))),
        maxC: round1(num(at(dd.temperature_2m_max, d))),
        popPct: num(at(dd.precipitation_probability_max, d)),
        uvMax: num(at(dd.uv_index_max, d))
      });
    }

    var popNow = num(at(hh.precipitation_probability, curIdx));
    if (popNow === null && daily.length) popNow = daily[0].popPct;
    var ac = air && air.current ? air.current : null;
    var updated = o.updatedMs === undefined ? now : o.updatedMs;

    return {
      source: o.source || (o.shift ? 'sample' : 'live'),
      updatedISO: isoSeoul(updated),
      tempC: round1(num(cur.temperature_2m)),
      feelsC: round1(num(cur.apparent_temperature)),
      humidity: num(cur.relative_humidity_2m),
      windMs: round1(kmhToMs(num(cur.wind_speed_10m), units.wind_speed_10m)),
      windKmh: round1(toKmh(num(cur.wind_speed_10m), units.wind_speed_10m)), // the tab shows km/h (the Figma tile: "12 KM/H"); windMs is rounded, this one is not
      windDeg: num(cur.wind_direction_10m),
      uvIndex: num(at(hh.uv_index, curIdx)),
      pm25: ac ? num(ac.pm2_5) : null,
      pm10: ac ? num(ac.pm10) : null,
      aqi: ac ? num(ac.us_aqi) : null,
      pressureHpa: num(cur.surface_pressure),
      precipMm: num(cur.precipitation),
      popPct: popNow,
      code: code,
      kind: weatherKind(code, isDay),
      wx: weatherWx(code),
      isDay: isDay,
      sunriseISO: rises[di] ? isoSeoul(rises[di]) : null,
      sunsetISO: sets[di] ? isoSeoul(sets[di]) : null,
      moon: moonPhase(now),
      hourly: hourly,
      daily: daily
    };
  }

  /** A hand-made weather (QA hook setWeather(code)): the snapshot with another code and values that fit it. Marked source 'demo'. */
  function demoSnapshot(base, code) {
    var s = {};
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) s[k] = base[k];
    s.source = 'demo';
    s.code = code;
    s.kind = weatherKind(code, s.isDay);
    s.wx = weatherWx(code);
    function atLeast(v, min) { return v === null || v < min ? min : v; }
    if (s.wx === 'snow') {
      if (s.tempC === null || s.tempC > -1) s.tempC = -1;
      s.feelsC = s.tempC - 4;
      s.humidity = atLeast(s.humidity, 80);
      s.popPct = atLeast(s.popPct, 70);
      s.precipMm = atLeast(s.precipMm, 0.8);
    } else if (s.wx === 'rain' || s.wx === 'storm') {
      s.humidity = atLeast(s.humidity, 85);
      s.popPct = atLeast(s.popPct, s.wx === 'storm' ? 90 : 80);
      s.precipMm = atLeast(s.precipMm, s.wx === 'storm' ? 3.5 : 1.4);
      if (s.wx === 'storm') s.windMs = atLeast(s.windMs, 8);
    } else if (s.kind === 'fog') {
      s.humidity = atLeast(s.humidity, 95);
    } else if (s.wx === 'clear') {
      if (s.popPct !== null && s.popPct > 10) s.popPct = 10;
    }
    return s;
  }

  // ---- the provider -------------------------------------------------------------------------------------------------------------
  /**
   * @param {{now?: function(): Date, qa?: function(): boolean, fetch?: function, store?: object, clock?: object}} [env] for tests; the
   *   registered instance uses AION.clock, AION.qa, window.fetch and AION.store.
   */
  function createProvider(env) {
    env = env || {};
    var nowFn = env.now || function () { return A.clock.now(); };
    var qaFn = env.qa || function () { return !!A.qa; };
    var fetchFn = env.fetch || function (url, opts) { return window.fetch(url, opts); };

    var listeners = [];
    var version = 0;
    var cache = null;
    var started = false;
    var override = null;
    var active = null; // {forecast, air, shift, source, at}
    var live = null; // the last good live answer
    var inflight = null;
    var failures = 0;
    var lastError = '';
    var requests = 0;
    var timers = { interval: null, retry: null };
    var offs = [];
    var lastSig = '';
    var broken = false;

    function sample() {
      var f = A.fixtures && A.fixtures.weather;
      if (!f) throw new Error('weather: the embedded sample (js/data/weather-fixture.js) is not loaded');
      return { forecast: f, air: (A.fixtures && A.fixtures.air) || null, shift: true, source: 'sample', at: 0 };
    }

    function trySample() { // the sample is part of the page; if it is missing get() reports that once
      try { return sample(); } catch (err) { return null; }
    }

    function build(nowMs) {
      var src = active || (active = sample());
      var snap = buildSnapshot(src.forecast, src.air, {
        now: nowMs, source: src.source, shift: src.shift, updatedMs: src.shift ? nowMs : src.at
      });
      return override === null ? snap : demoSnapshot(snap, override);
    }

    function get() {
      var nowMs = nowFn().getTime();
      var key = Math.floor(nowMs / 60000) + '|' + version;
      if (cache && cache.key === key) return cache.snap;
      var snap;
      try {
        snap = build(nowMs);
        broken = false;
      } catch (err) {
        if (!broken && A.report) A.report('data', 'weather:build', err);
        broken = true;
        return cache ? cache.snap : undefined;
      }
      cache = { key: key, snap: snap };
      return snap;
    }

    function signature(s) {
      return s ? [s.source, s.code, s.isDay, s.hourly.length ? s.hourly[0].timeISO : '', s.daily.length ? s.daily[0].dateISO : ''].join('|') : '';
    }

    function notify() {
      var snap = get();
      lastSig = signature(snap);
      var list = listeners.slice();
      for (var i = 0; i < list.length; i++) {
        try { list[i](snap); } catch (err) { if (A.report) A.report('data', 'weather:listener', err); }
      }
    }

    function changed() { version += 1; cache = null; }

    function onTick() { // the clock moved: a new hour or the sun went down -> subscribers see the new snapshot
      var s = get();
      if (signature(s) !== lastSig) notify();
    }

    function getJson(url) {
      requests += 1;
      return new Promise(function (resolve, reject) {
        var ctl = typeof AbortController === 'function' ? new AbortController() : null;
        var done = false;
        var timer = setTimeout(function () {
          if (done) return;
          done = true;
          if (ctl) ctl.abort();
          reject(new Error('timeout after ' + TIMEOUT_MS + ' ms'));
        }, TIMEOUT_MS);
        function finish(fn, value) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          fn(value);
        }
        var p;
        try {
          p = fetchFn(url, ctl ? { signal: ctl.signal } : undefined);
        } catch (err) {
          finish(reject, err);
          return;
        }
        Promise.resolve(p).then(function (res) {
          if (!res || !res.ok) throw new Error('HTTP ' + (res && res.status));
          return res.json();
        }).then(function (json) { finish(resolve, json); }, function (err) { finish(reject, err); });
      });
    }

    function scheduleRetry() {
      if (timers.retry !== null) clearTimeout(timers.retry);
      var wait = RETRY_MS[Math.min(failures - 1, RETRY_MS.length - 1)];
      timers.retry = setTimeout(function () { timers.retry = null; refresh(); }, wait);
    }

    function loadLive() {
      var forecast = getJson(FORECAST_URL + '?' + FORECAST_PARAMS);
      var air = getJson(AIR_URL + '?' + AIR_PARAMS).then(function (a) { return a; }, function () { return null; });
      return Promise.all([forecast, air]).then(function (r) {
        validateForecast(r[0]);
        buildSnapshot(r[0], r[1], { now: nowFn().getTime(), source: 'live' }); // throws when the answer cannot be shown
        live = { forecast: r[0], air: r[1], shift: false, source: 'live', at: nowFn().getTime() };
        active = live;
        failures = 0;
        lastError = '';
      }).catch(function (err) {
        failures += 1;
        lastError = String(err && err.message ? err.message : err);
        if (live && nowFn().getTime() - live.at < STALE_MS) active = live;
        else active = trySample();
        scheduleRetry();
      }).then(function () {
        changed();
        notify();
        return get();
      });
    }

    function refresh() {
      if (qaFn()) { // QA mode never touches the network: rebuild from the embedded sample
        active = trySample();
        changed();
        notify();
        return Promise.resolve(get());
      }
      if (inflight) return inflight;
      inflight = loadLive().then(function (s) { inflight = null; return s; }, function () { inflight = null; return get(); });
      return inflight;
    }

    function dropOverride() {
      if (override === null) return;
      override = null;
      changed();
      notify();
    }

    function start() {
      if (started) return;
      started = true;
      get();
      lastSig = signature(get());
      var clock = env.clock || A.clock;
      var store = env.store || A.store;
      if (clock && typeof clock.on === 'function') offs.push(clock.on('tick', onTick));
      if (store && typeof store.on === 'function') {
        // a hand-made weather lives only as long as the manual weather mode that went with it
        offs.push(store.on('wxSource', function (v) { if (v === 'auto') dropOverride(); }));
        offs.push(store.on('wx', function (v) { if (override !== null && v !== weatherWx(override)) dropOverride(); }));
      }
      if (!qaFn() && A.page !== 'kit') { // the UI kit page shows no weather: no network there either
        refresh();
        timers.interval = setInterval(refresh, REFRESH_MS);
      }
    }

    function stop() {
      started = false;
      if (timers.interval !== null) clearInterval(timers.interval);
      if (timers.retry !== null) clearTimeout(timers.retry);
      timers.interval = timers.retry = null;
      offs.forEach(function (off) { if (typeof off === 'function') off(); });
      offs = [];
    }

    return {
      get: get,
      start: start,
      stop: stop,
      refresh: refresh,
      subscribe: function (fn) {
        if (typeof fn !== 'function') return function () {};
        listeners.push(fn);
        return function off() {
          var at2 = listeners.indexOf(fn);
          if (at2 >= 0) listeners.splice(at2, 1);
        };
      },
      /** QA hook (__AION.setWeather(code)): show that WMO code with fitting values (source 'demo'); null removes it. */
      setOverride: function (code) {
        var c = code === null || code === undefined ? null : Math.round(Number(code));
        if (c !== null && !isFinite(c)) return;
        if (c === override) return;
        override = c;
        changed();
        notify();
      },
      /** Feed the provider with answers of the two APIs (tests, visual checks): source 'live' unless said otherwise. */
      inject: function (forecast, airAnswer, source, shift) {
        validateForecast(forecast);
        var moved = shift === undefined ? source === 'sample' : !!shift;
        active = { forecast: forecast, air: airAnswer || null, shift: moved, source: source || 'live', at: nowFn().getTime() };
        if (!moved && (source || 'live') === 'live') live = active;
        changed();
        notify();
      },
      /** What the provider is doing, for tests and the footer: {mode, source, failures, lastError, requests, override}. */
      status: function () {
        var s = get();
        return { mode: qaFn() ? 'qa' : 'live', source: s ? s.source : null, failures: failures, lastError: lastError, requests: requests, override: override, started: started };
      }
    };
  }

  data.weatherKind = weatherKind;
  data.weatherWx = weatherWx;
  data.weatherKinds = KINDS.slice();
  data.moonPhase = moonPhase;
  data.moonNames = MOON_NAMES.slice();
  data.uvLevel = uvLevel;
  data.uvLabel = uvLabel;
  data.airLevel = airLevel;
  data.airLabel = airLabel;
  data.windDirection = windDirection;
  data.windLabel = windLabel;
  data.buildWeatherSnapshot = buildSnapshot;
  data.createWeatherProvider = createProvider;
  data.weatherEndpoints = {
    forecast: FORECAST_URL, air: AIR_URL, forecastParams: FORECAST_PARAMS, airParams: AIR_PARAMS,
    timeoutMs: TIMEOUT_MS, refreshMs: REFRESH_MS, retryMs: RETRY_MS.slice()
  };

  if (typeof data.register === 'function') data.register('weather', createProvider());
})(window.AION);
