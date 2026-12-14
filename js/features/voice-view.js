/**
 * AION.voiceView - turns a plan of AION.voicePlanner into the TEXTS of the journey screen (pure: it only needs a translator t(key, vars) and the language;
 * tests/unit/voice-answers.test.mjs loads it with the real i18n in Node). The components (js/ui/vo-*.js) only draw what this module returns.
 *
 *   journey(t, lang, plan, index) -> {bar: [{kind, mode, icon, text, min}], marks: [{time, caption}], total: {value, label}}
 *   card(t, lang, plan, index)    -> {id, recommended, icon: 'metro'|'bus', title, duration, steps: [{n, title, badge: {text, tone}|null, d1, d2}], stats: [{label, value}]}
 *   Also the small formatters the answers use: clock(lang, "14:34"), money(t, 1400), unit(t, 'min'|'stops'|'busstops', n), eta(t, sec), name(t, id, form).
 */
(function (A) {
  'use strict';

  var ICON_WALK = '🚶';
  var ICON_WAIT = '⏳';
  var ICON_METRO = '🚇';
  var ICON_BUS = '🚌';

  /** "14:34" -> "14시 34분" (ko, spoken style) | "14:34" (en). */
  function clock(lang, hhmm) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm));
    if (!m) return String(hhmm);
    if (lang === 'en') return (m[1].length < 2 ? '0' : '') + m[1] + ':' + m[2];
    var h = parseInt(m[1], 10);
    var min = parseInt(m[2], 10);
    return min === 0 ? h + '시' : h + '시 ' + min + '분';
  }

  function money(t, n) {
    var s = String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return t('voice.fmt.won', { n: s });
  }

  /** kind: 'min' | 'stops' | 'busstops'. 0 minutes reads "less than a minute", 1 uses the singular key. */
  function unit(t, kind, n) {
    var key = 'voice.unit.' + kind;
    if (kind === 'min' && n <= 0) return t(key + '.zero', { n: n });
    if (n === 1) return t(key + '.one', { n: n });
    return t(key, { n: n });
  }

  /** 150 -> "2분 30초" | "2 min 30 s"; 50 -> "50초". */
  function eta(t, sec) {
    var s = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(s / 60);
    var r = s % 60;
    if (m === 0) return t('voice.unit.eta.s', { s: r });
    if (r === 0) return unit(t, 'min', m);
    return t('voice.unit.eta', { m: m, s: r });
  }

  /** form: 'short' (direction, path) | 'full' (sentences) | 'exitm' (title of the metro exit step) | 'exitb' (title of the bus exit step). */
  function name(t, id, form) {
    return t('voice.st.' + id + (form && form !== 'short' ? '.' + form : ''));
  }

  var LINE_TONE = { '1': 'blue', '2': 'green', '3': 'orange' };

  function cardTitle(t, opt) {
    var ti = opt.title;
    if (ti.kind === 'metro') return t('voice.card.metro', { line: ti.line });
    if (ti.kind === 'metro2') return t('voice.card.metro2', { line: ti.line, line2: ti.line2 });
    if (ti.kind === 'busmetro') return t('voice.card.busmetro', { route: ti.route });
    if (ti.kind === 'bus') return t('voice.card.bus', { route: ti.route });
    return t('voice.card.localbus', { route: ti.route });
  }

  function step(t, s, n) {
    var out = { n: n, kind: s.kind, title: '', badge: null, d1: '', d2: '' };
    switch (s.kind) {
      case 'metro-board':
        out.title = t('voice.step.metroBoard.title', { line: s.line });
        out.badge = { text: t('voice.badge.line', { line: s.line }), tone: LINE_TONE[s.line] || 'green' };
        out.d1 = t('voice.step.metroBoard.dir', { station: name(t, s.towards) });
        out.d2 = t('voice.step.metroBoard.detail', { platform: s.platform, min: s.nextMin });
        break;
      case 'metro-ride':
        out.title = t('voice.step.metroRide.title', { stops: unit(t, 'stops', s.stops) });
        out.d1 = s.path.map(function (id) { return name(t, id); }).join(' → ');
        out.d2 = t('voice.step.travel', { time: unit(t, 'min', s.min) });
        break;
      case 'exit':
        out.title = t('voice.step.exit.title', { station: name(t, s.station, 'exitm') });
        out.d1 = t('voice.exit.' + s.station + '.1');
        out.d2 = t('voice.exit.' + s.station + '.2');
        break;
      case 'bus-board':
        out.title = t('voice.step.busBoard.title', { route: s.route });
        out.badge = { text: t('voice.badge.bus', { route: s.route }), tone: 'bus' };
        out.d1 = t('voice.busKind.' + s.bus);
        out.d2 = t('voice.step.busBoard.detail', { bay: s.bay, min: s.arriveMin });
        break;
      case 'transfer':
        out.title = t('voice.step.transfer.title', { station: name(t, s.at) });
        out.d1 = t('voice.step.transfer.walk', { line: s.toLine, m: s.walkM });
        out.d2 = t('voice.step.transfer.time', { time: unit(t, 'min', s.min) });
        break;
      case 'metro-to':
        out.title = t('voice.step.metroTo.title', { station: name(t, s.to) });
        out.badge = { text: t('voice.badge.line', { line: s.line }), tone: LINE_TONE[s.line] || 'green' };
        out.d1 = t('voice.step.metroTo.stops', { stops: unit(t, 'stops', s.stops) });
        out.d2 = t('voice.step.travel', { time: unit(t, 'min', s.min) });
        break;
      case 'bus-ride':
        out.title = t('voice.step.busRide.title', { station: name(t, s.to) });
        out.d1 = t('voice.step.busRide.direct');
        out.d2 = t('voice.step.busRide.detail', { stops: unit(t, 'busstops', s.stops), time: unit(t, 'min', s.min) });
        break;
      case 'bus-exit':
        out.title = t('voice.step.busExit.title', { station: name(t, s.station, 'exitb') });
        out.d1 = t('voice.step.busExit.detail');
        out.d2 = t('voice.exit.' + s.station + '.near');
        break;
      default:
        break;
    }
    return out;
  }

  function card(t, lang, plan, index) {
    var opt = plan.options[index];
    var kind = opt.title.kind;
    return {
      id: opt.id,
      index: index,
      recommended: !!opt.recommended,
      icon: kind === 'metro' || kind === 'metro2' ? 'metro' : 'bus',
      title: cardTitle(t, opt),
      duration: t('voice.card.duration', { min: opt.minutes }),
      minutes: opt.minutes,
      steps: opt.steps.map(function (s, i) { return step(t, s, i + 1); }),
      stats: [
        { key: 'distance', label: t('voice.stat.distance'), value: t('voice.fmt.km', { km: opt.km.toFixed(1) }) },
        { key: 'cost', label: t('voice.stat.cost'), value: money(t, opt.fare) },
        { key: 'stops', label: t('voice.stat.stops'), value: String(opt.stops) }
      ]
    };
  }

  function journey(t, lang, plan, index) {
    var opt = plan.options[index];
    var bar = [];
    opt.segments.forEach(function (sg, i) {
      if (sg.min <= 0) return;
      var item = { kind: sg.kind, mode: sg.mode || '', min: sg.min, icon: ICON_WALK, text: '' };
      if (sg.kind === 'walk') {
        item.text = t('voice.seg.walk', { min: sg.min });
      } else if (sg.kind === 'wait') {
        item.icon = ICON_WAIT;
        item.text = t('voice.seg.wait', { min: sg.min });
      } else {
        item.icon = sg.mode === 'metro' ? ICON_METRO : ICON_BUS;
        item.text = t('voice.seg.' + sg.mode, { min: sg.min });
      }
      item.index = i;
      bar.push(item);
    });
    var marks = opt.marks.map(function (m) {
      var caption;
      if (m.key === 'start') caption = t('voice.mark.start');
      else if (m.key === 'stop') caption = t('voice.mark.stop', { platform: m.platform });
      else if (m.key === 'board') caption = t(m.mode === 'metro' ? 'voice.mark.board.metro' : 'voice.mark.board.bus');
      else caption = t('voice.mark.arrive');
      return { key: m.key, time: m.at, caption: caption };
    });
    return {
      id: opt.id,
      bar: bar,
      marks: marks,
      total: { value: t('voice.total.value', { min: opt.minutes }), label: t('voice.total.label'), minutes: opt.minutes }
    };
  }

  A.voiceView = {
    clock: clock,
    money: money,
    unit: unit,
    eta: eta,
    name: name,
    cardTitle: cardTitle,
    card: card,
    journey: journey
  };
})(window.AION);
