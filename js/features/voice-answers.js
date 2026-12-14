/**
 * AION.voiceAnswers - the sentences the AI voice screen says and writes (pure: a translator t(key, vars), the language and plain data go in, a string
 * comes out; tests/unit/voice-answers.test.mjs loads it with the real i18n in Node). The wording of the route answer is the Figma answer.
 *
 *   route(t, lang, plan, index)          the answer for option `index` of a plan (the recommended one says "I recommend ...", another one says how much slower it is)
 *   noPlace(t, place)                    a destination we do not know ("" asks where to go)
 *   info(t, lang, intent, data)          every other intent. data (all optional, gathered by the screen from the providers):
 *                                        {weather: {tempC, feelsC, kind}, buses: [{id, etaSec}], metro: [{id, etaSec}], headline: 'text'}
 *   sentences(text)                      the text split into sentences (the highlight while the answer is spoken walks through them)
 */
(function (A) {
  'use strict';

  var POPULAR = ['hongdae', 'gangnam', 'cityhall', 'itaewon', 'jamsil', 'myeongdong'];
  var WX_KINDS = ['clear', 'partly', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'snow', 'storm'];

  function V() { return A.voiceView; }

  /** Split after . ! ? (and the CJK full stop) that is followed by a space or the end; "8.2 km" stays in one piece. */
  function sentences(text) {
    var s = String(text === null || text === undefined ? '' : text).trim();
    var out = [];
    var start = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === '.' || c === '!' || c === '?' || c === '。') {
        var next = s.charAt(i + 1);
        // swallow a closing quote that belongs to the sentence
        var end = i + 1;
        if (next === '"' || next === '”') { end = i + 2; next = s.charAt(end); }
        if (next === '' || next === ' ') {
          out.push(s.slice(start, end).trim());
          start = end;
          i = end - 1;
        }
      }
    }
    if (start < s.length) {
      var rest = s.slice(start).trim();
      if (rest) out.push(rest);
    }
    return out;
  }

  function placeList(t) {
    return POPULAR.map(function (id) { return V().name(t, id, 'full'); }).join(', ');
  }

  function noPlace(t, place) {
    var p = String(place || '').trim();
    if (!p) return t('voice.say.noplace.blank', { list: placeList(t) });
    return t('voice.say.noplace', { place: p, list: placeList(t) });
  }

  function route(t, lang, plan, index) {
    var v = V();
    if (!plan || !plan.ok) return t('voice.say.unknown');
    if (plan.here) return t('voice.say.here', { station: v.name(t, plan.to, 'full') });
    var idx = index >= 0 && index < plan.options.length ? index : 0;
    var opt = plan.options[idx];
    var best = plan.options[0];
    var kind = opt.title.kind;
    var dest = v.name(t, plan.to, 'full');
    var intro;
    if (opt.recommended) {
      intro = t('voice.say.intro.rec.' + kind, { line: opt.title.line, line2: opt.title.line2, route: opt.title.route });
    } else {
      intro = t('voice.say.intro.alt', { title: v.cardTitle(t, opt), diff: v.unit(t, 'min', opt.minutes - best.minutes) });
    }
    var s = opt.steps;
    var board = opt.marks[2];
    var time = v.clock(lang, board ? board.at : opt.depart);
    var body;
    if (kind === 'metro') {
      body = t('voice.say.body.metro', {
        platform: s[0].platform, time: time, wait: v.unit(t, 'min', s[0].nextMin), stops: v.unit(t, 'stops', s[1].stops), dest: dest
      });
    } else if (kind === 'metro2') {
      body = t('voice.say.body.metro2', {
        platform: s[0].platform, time: time, wait: v.unit(t, 'min', s[0].nextMin), at: v.name(t, s[1].at), line2: s[1].toLine,
        stops: v.unit(t, 'stops', s[2].stops), dest: dest
      });
    } else if (kind === 'busmetro') {
      body = t('voice.say.body.busmetro', {
        bay: s[0].bay, route: s[0].route, wait: v.unit(t, 'min', s[0].arriveMin), time: time, at: v.name(t, s[1].at), line: s[1].toLine,
        stops: v.unit(t, 'stops', s[2].stops), dest: dest
      });
    } else {
      body = t('voice.say.body.bus', {
        bay: s[0].bay, route: s[0].route, wait: v.unit(t, 'min', s[0].arriveMin), time: time, ride: v.unit(t, 'min', s[1].min),
        stops: v.unit(t, 'busstops', s[1].stops), dest: dest
      });
    }
    var total = t('voice.say.total', { total: v.unit(t, 'min', opt.minutes), arrive: v.clock(lang, opt.arrive) });
    return intro + ' ' + body + ' ' + total;
  }

  function weatherText(t, w) {
    if (!w || typeof w.tempC !== 'number') return t('voice.say.nodata');
    var kind = WX_KINDS.indexOf(w.kind) >= 0 ? w.kind : 'cloudy';
    var feels = typeof w.feelsC === 'number' ? w.feelsC : w.tempC;
    return t('voice.say.weather', { kind: t('voice.wx.' + kind), temp: Math.round(w.tempC), feels: Math.round(feels) });
  }

  function busText(t, intent, data) {
    var v = V();
    if (intent.metro) {
      var lines = (data && data.metro) || [];
      if (!lines.length) return t('voice.say.nodata');
      return t('voice.say.metro.all', {
        list: lines.map(function (l) { return t('voice.say.metro.item', { line: l.id, eta: v.eta(t, l.etaSec) }); }).join(', ')
      });
    }
    var buses = (data && data.buses) || [];
    if (!buses.length) return t('voice.say.nodata');
    var all = buses.map(function (b) { return t('voice.say.bus.item', { route: b.id, eta: v.eta(t, b.etaSec) }); }).join(', ');
    if (intent.route) {
      var hit = null;
      buses.forEach(function (b) { if (String(b.id) === String(intent.route)) hit = b; });
      if (hit) return t('voice.say.bus.one', { route: hit.id, eta: v.eta(t, hit.etaSec) });
      return t('voice.say.bus.none', { route: intent.route, list: all });
    }
    return t('voice.say.bus.all', { list: all });
  }

  function info(t, lang, intent, data) {
    var type = intent && intent.type;
    switch (type) {
      case 'weather': return weatherText(t, data && data.weather);
      case 'next-bus': return busText(t, intent, data);
      case 'news': return data && data.headline ? t('voice.say.news', { headline: data.headline }) : t('voice.say.nodata');
      case 'culture': return t('voice.say.culture');
      case 'open-tab': return t('voice.say.tab', { tab: t('voice.tab.' + intent.tab) });
      case 'language': return t(intent.lang === 'en' ? 'voice.say.lang.en' : 'voice.say.lang.ko');
      case 'daynight': return t('voice.say.daynight.' + (intent.mode === 'night' || intent.mode === 'day' ? intent.mode : 'auto'));
      case 'search': return intent.query ? t('voice.say.search.query', { query: intent.query }) : t('voice.say.search');
      case 'emergency': return t('voice.say.emergency');
      case 'settings': return t('voice.say.settings');
      case 'help': return t('voice.say.help');
      default: return t('voice.say.unknown');
    }
  }

  A.voiceAnswers = {
    route: route,
    noPlace: noPlace,
    info: info,
    sentences: sentences,
    placeList: placeList
  };
})(window.AION);
