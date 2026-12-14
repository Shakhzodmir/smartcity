/**
 * Search window, 2/4: what can be found. Adapters turn the data providers (AION.data.*) and the emergency lines into "docs" for js/overlays/search-index.js.
 * No document access and no timers: tests/unit/overlay-search-sources.test.mjs loads it in Node with the real providers and with fakes.
 *
 *   AION.searchSources.collect()            -> docs of every adapter (an adapter that throws, or a provider that is missing, only costs its own docs)
 *   AION.searchSources.register(name, fn)   add an adapter, or replace the built-in one of the same name; fn(helpers) -> docs[]
 *                                           (a tab owner can describe its own cards better than this file: call it at load time or at READY)
 *   AION.searchSources.names()  AION.searchSources.helpers {raw, fill, tx, tf, snap, join, has}
 * Built-in adapters: transit (bus routes, stops, announcements), metro (lines, stations), culture (sight, tips, restaurants, cafes), news (headlines,
 * today's events, the notice, today in history, markets), weather (the facts of the tiles and the panels), emergency (the lines of the emergency window).
 *
 * A doc: {id, group ('transit' | 'metro' | 'places' | 'news' | 'weather' | 'emergency'), kind (search.kind.<kind>), icon (emoji), title, text, keywords,
 *         boost?, tab, target}; title / text / keywords are {ko, en} (both languages are searched, the current one is shown).
 * boost raises the main entity above the things that only mention it: a bus route above its announcement, the police line above a stop called "Police Station".
 * target says where a result leads (js/overlays/search-goto.js): {select: [data-qa, ...] the first one that exists is scrolled to and pulsed,
 *         open: [data-qa, ...] a toggle that is clicked when it says aria-expanded="false", overlay: {id, args} open a window instead of a tab}.
 * Every adapter reads the cards that the tabs build with these data-qa ids; a tab owner can also put data-search-id="<doc id>" on an element, which wins.
 */
(function (A) {
  'use strict';

  var LANGS = ['ko', 'en'];
  var registered = {};
  var order = [];

  function raw(lang, key) {
    var v = A.i18n.raw(lang, key);
    return v === undefined || v === null ? '' : String(v);
  }
  function has(key) { return A.i18n.raw('en', key) !== undefined || A.i18n.raw('ko', key) !== undefined; }

  /** "{name}" replaced from vars (the same rule as AION.i18n.t, for a language that is not the current one). */
  function fill(template, vars) {
    return String(template).replace(/\{(\w+)\}/g, function (m, name) {
      return vars && Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== null && vars[name] !== undefined ? String(vars[name]) : m;
    });
  }
  /** {ko, en} text of a key. */
  function tx(key) { return { ko: raw('ko', key), en: raw('en', key) }; }
  /** {ko, en} text of a key with variables; vars is an object or a function(lang) -> object. */
  function tf(key, vars) {
    var out = {};
    LANGS.forEach(function (l) { out[l] = fill(raw(l, key), typeof vars === 'function' ? vars(l) : vars); });
    return out;
  }
  /** {ko, en} texts of several keys joined by a space (for the keywords). */
  function join(keys) {
    var out = {};
    LANGS.forEach(function (l) { out[l] = (keys || []).filter(Boolean).map(function (k) { return raw(l, k); }).join(' '); });
    return out;
  }
  /** The snapshot of a provider, or null when there is none (the provider may not exist). */
  function snap(name) {
    var p = A.data && A.data[name];
    if (!p || typeof p.get !== 'function') return null;
    var s = p.get();
    return s && typeof s === 'object' ? s : null;
  }
  function both(text) { return { ko: text, en: text }; }
  function num(n, digits) {
    var v = Number(n);
    if (!isFinite(v)) return '';
    return String(Math.round(v * Math.pow(10, digits || 0)) / Math.pow(10, digits || 0));
  }

  var helpers = { raw: raw, fill: fill, tx: tx, tf: tf, join: join, snap: snap, has: has };

  // ---- transit: bus routes, their stops, the announcements ------------------------------------------------------------------

  function transit() {
    var s = snap('transit');
    var docs = [];
    if (!s || !Array.isArray(s.buses)) return docs;
    s.buses.forEach(function (b) {
      var id = String(b.id);
      var target = { select: ['transit.card.' + id], open: ['transit.more.' + id] };
      docs.push({ id: 'bus:' + id, group: 'transit', kind: 'bus', icon: '🚌', title: tx('transit.route.' + id), text: tx('transit.sub.' + id), keywords: tx('search.kw.bus'), boost: 1.2, tab: 'transit', target: target });
      for (var i = 0; i < 12; i++) {
        var key = 'transit.stop.' + id + '.' + i;
        if (!has(key)) break;
        docs.push({
          id: 'stop:' + id + ':' + i,
          group: 'transit',
          kind: 'stop',
          icon: '🚏',
          title: tx(key),
          text: tf('search.stop.of', function (l) { return { route: raw(l, 'transit.route.' + id), n: i + 1 }; }),
          tab: 'transit',
          target: target
        });
      }
    });
    for (var k = 1; k < 10; k++) {
      var nk = 'transit.notice.b' + k;
      if (!has(nk)) break;
      docs.push({
        id: 'notice:b' + k,
        group: 'transit',
        kind: 'notice',
        icon: '📢',
        title: tx(nk),
        text: tx('transit.notice.title'),
        keywords: tx('search.kw.bus'),
        tab: 'transit',
        target: { select: ['transit.notice.root', 'transit.notice'], open: ['transit.notice'] }
      });
    }
    return docs;
  }

  // ---- metro: the lines and their stations ----------------------------------------------------------------------------------

  function metro() {
    var s = snap('metro');
    var docs = [];
    if (!s || !Array.isArray(s.lines)) return docs;
    s.lines.forEach(function (ln) {
      var n = String(ln.id);
      var lineName = function (l) { return fill(raw(l, 'metro.line.name'), { n: n }); };
      var target = { select: ['metro.card.' + n], open: ['metro.line.' + n] };
      docs.push({ id: 'line:' + n, group: 'metro', kind: 'metro', icon: '🚇', title: { ko: lineName('ko'), en: lineName('en') }, text: tx('metro.route.' + n), keywords: tx('search.kw.metro'), boost: 1.2, tab: 'transit', target: target });
      for (var i = 0; i < 12; i++) {
        var key = 'metro.stop.' + n + '.' + i;
        if (!has(key)) break;
        docs.push({
          id: 'station:' + n + ':' + i,
          group: 'metro',
          kind: 'station',
          icon: '🚉',
          title: tx(key),
          text: tf('search.station.of', function (l) { return { line: lineName(l), n: i + 1 }; }),
          tab: 'transit',
          target: target
        });
      }
    });
    return docs;
  }

  // ---- places: the sight, the visitor tips, the restaurants and cafes ---------------------------------------------------------

  function culture() {
    var s = snap('culture');
    var docs = [];
    if (!s) return docs;
    (s.sights || []).forEach(function (x) {
      docs.push({
        id: 'sight:' + x.id,
        group: 'places',
        kind: 'sight',
        icon: '🏯',
        title: tx(x.routeKey || x.headKey),
        text: tx('culture.sight.title'),
        keywords: join([x.headKey, x.textKey].concat(x.factKeys || []).concat(['search.kw.sight'])),
        boost: 1.1,
        tab: 'culture',
        target: { select: ['culture.sight'], open: ['culture.sight.more'] }
      });
    });
    if (s.tips && s.tips.itemKeys && s.tips.itemKeys.length) {
      docs.push({
        id: 'tips',
        group: 'places',
        kind: 'tips',
        icon: '💡',
        title: tx('culture.tips.title'),
        text: tx(s.tips.itemKeys[0]),
        keywords: join(s.tips.itemKeys.concat(s.tips.moreKeys || [])),
        tab: 'culture',
        target: { select: ['culture.tips'], open: ['culture.tips.more'] }
      });
    }
    (s.restaurants || []).concat(s.cafes || []).forEach(function (p) {
      var cafe = p.kind === 'cafe';
      docs.push({
        id: 'place:' + p.id,
        group: 'places',
        kind: cafe ? 'cafe' : 'eats',
        icon: cafe ? '☕' : '🍽️',
        title: tx(p.nameKey),
        text: tx(p.walkKey),
        keywords: join([p.quoteKey, p.addressKey].concat(p.dishKeys || []).concat([cafe ? 'search.kw.cafe' : 'search.kw.eats'])),
        tab: 'culture',
        target: { select: ['culture.place.' + p.id], open: ['culture.place.' + p.id + '.more'] }
      });
    });
    return docs;
  }

  // ---- news: headlines, today's events, the notice, today in history, the markets ---------------------------------------------

  function news() {
    var s = snap('news');
    var docs = [];
    if (!s) return docs;
    (s.articles || []).forEach(function (a) {
      docs.push({
        id: 'news:' + a.id,
        group: 'news',
        kind: 'news',
        icon: '📰',
        title: tx(a.base + '.title'),
        text: tx(a.base + '.body'),
        keywords: join([a.base + '.long1', a.base + '.long2', a.base + '.byline', 'search.kw.news']),
        tab: 'news',
        target: { select: ['news.card.' + a.id], open: ['news.more.' + a.id] }
      });
    });
    (s.schedule || []).forEach(function (e) {
      docs.push({ id: 'schedule:' + e.id, group: 'news', kind: 'schedule', icon: '🗓️', title: tx(e.key), text: both(e.time), keywords: tx('news.schedule.title'), tab: 'news', target: { select: ['news.schedule'] } });
    });
    if (s.notice && s.notice.key) {
      docs.push({
        id: 'notice:' + (s.notice.id || 'n1'),
        group: 'news',
        kind: 'notice',
        icon: '🚨',
        title: tx(s.notice.key),
        text: tx('news.notice.title'),
        keywords: both(s.notice.number || ''),
        tab: 'news',
        target: { select: ['news.emergency'] }
      });
    }
    if (s.history && Array.isArray(s.history.facts)) {
      s.history.facts.forEach(function (f) {
        docs.push({
          id: 'history:' + f.year,
          group: 'news',
          kind: 'history',
          icon: '📜',
          title: tx(f.key),
          text: tf('news.history.year', { year: f.year }),
          keywords: both(String(f.year)),
          tab: 'news',
          target: { select: ['news.fact.' + f.year, 'news.history'] }
        });
      });
    }
    (s.fx || []).concat(s.stock || []).forEach(function (m) {
      docs.push({
        id: 'market:' + m.id,
        group: 'news',
        kind: 'market',
        icon: '💹',
        title: both(m.label),
        text: both((m.valueText || '') + (m.changeText ? ' ' + m.changeText : '')),
        keywords: tx('search.kw.news'),
        tab: 'news',
        target: { select: [m.group === 'fx' ? 'news.fx' : 'news.stock'] }
      });
    });
    return docs;
  }

  // ---- weather: the facts of the tiles and the panels ---------------------------------------------------------------------

  function clockOf(iso) {
    var m = /T(\d\d:\d\d)/.exec(String(iso || ''));
    return m ? m[1] : '';
  }

  function weather() {
    var s = snap('weather');
    var docs = [];
    if (!s) return docs;
    var kw = tx('search.kw.weather');
    function add(id, titleKey, value, selectIds, extra) {
      if (value === '' || value === undefined || value === null) return;
      docs.push({ id: 'wx:' + id, group: 'weather', kind: 'weather', icon: extra && extra.icon ? extra.icon : '🌤️', title: tx(titleKey), text: both(value), keywords: kw, tab: 'weather', target: { select: selectIds } });
    }
    var tile = function (id) { return ['weather.tile.' + id]; };
    if (isFinite(Number(s.tempC))) {
      docs.push({
        id: 'wx:now',
        group: 'weather',
        kind: 'weather',
        icon: '🌡️',
        title: tx('search.wx.temp'),
        text: { ko: fill(raw('ko', 'search.wx.temp.value'), { n: num(s.tempC, 1) }) + (has('weather.cond.' + s.code) ? ' · ' + raw('ko', 'weather.cond.' + s.code) : ''), en: fill(raw('en', 'search.wx.temp.value'), { n: num(s.tempC, 1) }) + (has('weather.cond.' + s.code) ? ' · ' + raw('en', 'weather.cond.' + s.code) : '') },
        keywords: kw,
        tab: 'weather',
        target: { select: ['weather.panel.current', 'weather.current.temp'] }
      });
    }
    add('humidity', 'weather.metric.humidity', isFinite(Number(s.humidity)) ? num(s.humidity) + '%' : '', tile('humidity'), { icon: '💧' });
    add('wind', 'weather.metric.wind', isFinite(Number(s.windMs)) ? num(s.windMs, 1) + ' m/s' : '', tile('wind'), { icon: '🌬️' });
    add('uv', 'weather.metric.uv', isFinite(Number(s.uvIndex)) ? num(s.uvIndex, 1) : '', tile('uv'), { icon: '☀️' });
    add('air', 'weather.metric.air', isFinite(Number(s.pm25)) ? 'PM2.5 ' + num(s.pm25, 1) + ' · PM10 ' + num(s.pm10, 1) : '', tile('air'), { icon: '😷' });
    add('precip', 'weather.precip', isFinite(Number(s.precipMm)) ? num(s.precipMm, 1) + ' mm' : '', tile('precip'), { icon: '🌧️' });
    add('umbrella', 'weather.umbrella', isFinite(Number(s.popPct)) ? num(s.popPct) + '%' : '', tile('umbrella'), { icon: '☂️' });
    add('sunrise', 'weather.sunrise', clockOf(s.sunriseISO), tile('sunrise'), { icon: '🌅' });
    add('sunset', 'weather.sunset', clockOf(s.sunsetISO), tile('sunset'), { icon: '🌇' });
    add('moon', 'weather.moon', s.moon && isFinite(Number(s.moon.illuminationPct)) ? num(s.moon.illuminationPct) + '%' : '', tile('moon'), { icon: '🌙' });
    add('pressure', 'weather.pressure', isFinite(Number(s.pressureHpa)) ? num(s.pressureHpa, 1) + ' hPa' : '', tile('pressure'), { icon: '🧭' });
    docs.push({ id: 'wx:hourly', group: 'weather', kind: 'weather', icon: '🕐', title: tx('weather.hourly.title'), text: tx('search.wx.hourly'), keywords: kw, tab: 'weather', target: { select: ['weather.panel.hourly'] } });
    docs.push({ id: 'wx:weekly', group: 'weather', kind: 'weather', icon: '📅', title: tx('weather.weekly.title'), text: tx('search.wx.hourly'), keywords: kw, tab: 'weather', target: { select: ['weather.panel.weekly'] } });
    return docs;
  }

  // ---- emergency: the lines of the emergency window ------------------------------------------------------------------------

  function emergency() {
    var E = A.emergencyData;
    var docs = [];
    if (!E) return docs;
    E.LINES.forEach(function (line) {
      var label = tx(line.labelKey);
      docs.push({
        id: 'em:' + line.id,
        group: 'emergency',
        kind: line.id === 'hospital' ? 'hospital' : 'emergency',
        icon: line.emoji,
        title: line.number ? { ko: line.number + ' · ' + label.ko, en: line.number + ' · ' + label.en } : label,
        text: tx(line.infoKey),
        keywords: tx(line.kwKey),
        boost: 1.3,
        target: { overlay: { id: 'emergency', args: { line: line.id } } }
      });
    });
    E.EXTRAS.forEach(function (x) {
      var name = tx(x.nameKey);
      docs.push({
        id: 'em:' + x.id,
        group: 'emergency',
        kind: x.id === 'pharmacy' ? 'pharmacy' : 'emergency',
        icon: x.emoji,
        title: x.number ? { ko: x.number + ' · ' + name.ko, en: x.number + ' · ' + name.en } : name,
        text: tx(x.textKey),
        keywords: tx(x.kwKey),
        target: { overlay: { id: 'emergency', args: { line: x.line } } }
      });
    });
    return docs;
  }

  // ---- registry ---------------------------------------------------------------------------------------------------------------

  function register(name, fn) {
    if (typeof name !== 'string' || typeof fn !== 'function') {
      A.report('search', 'register', new Error('searchSources.register(name, fn) needs a name and a function'));
      return;
    }
    if (!registered[name]) order.push(name);
    registered[name] = fn;
  }

  function collect() {
    var docs = [];
    var seen = {};
    order.forEach(function (name) {
      var list = A.guard('search', 'source:' + name, function () { return registered[name](helpers); }, []);
      if (!Array.isArray(list)) return;
      list.forEach(function (d) {
        if (!d || typeof d.id !== 'string' || typeof d.group !== 'string' || seen[d.id]) return;
        seen[d.id] = true;
        docs.push(d);
      });
    });
    return docs;
  }

  register('transit', transit);
  register('metro', metro);
  register('culture', culture);
  register('news', news);
  register('weather', weather);
  register('emergency', emergency);

  A.searchSources = { register: register, collect: collect, names: function () { return order.slice(); }, helpers: helpers };
})(window.AION);
