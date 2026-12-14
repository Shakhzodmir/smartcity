/**
 * AION.wxFormat - the small pure helpers of the weather tab: temperatures, times, weekdays, levels and the texts that need numbers.
 * No DOM here (unit tested in tests/unit/weather-format.test.mjs). Texts come from js/i18n/weather.js through AION.i18n.
 *
 *   temp(v)                    7 -> "7°C", -0.4 -> "0°C" (never "-0"), null -> "--"
 *   num(v, digits)             a number as text with a fixed number of decimals, "--" when there is none
 *   timeText(iso)              "2025-12-12T15:00:00+09:00" -> "15:00" (the ISO strings of the snapshot are Seoul time)
 *   dateOf(iso)                "2025-12-12"
 *   weekday(dateISO, lang)     "금요일" / "Friday" (Intl, zone Asia/Seoul)
 *   relativeDay(iso)           'today' | 'tomorrow' | null, against AION.clock
 *   dayWord(iso)               "오늘" / "내일" / the weekday of that date
 *   condition(code)            the long text of a WMO code ("약한 비"), "weather.cond.unknown" for a code without text
 *   kindWord(kind)             the short word of an icon kind ("비"), as used in the weekly rows
 *   humidityLevel, pressureLevel, umbrellaLevel, daylight(sunriseISO, sunsetISO) -> {h, m}
 *   precipSegments(mm)         five fill fractions (0..1), one segment per millimetre
 *   moonText(moon)             {name, toFull, days}: the three lines of the moon tile
 *   textSize(text)             's' | 'm' | 'l' by the visual length of the text (Hangul counts 1, Latin 0.45): which font size class fits
 *   detail(kind, snap)         the sentence a tile click shows in the current-conditions block
 */
(function (A) {
  'use strict';

  var F = (A.wxFormat = {});
  var DEG = '\u00b0';

  function t(key, vars) { return A.i18n.t(key, vars); }
  function lang() { return A.i18n.lang(); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function pad(n) { return n < 10 ? '0' + n : String(n); }

  F.temp = function (v) {
    if (!isNum(v)) return '--';
    var r = Math.round(v) || 0; // Math.round(-0.4) is -0: "|| 0" makes it 0
    return r + DEG + 'C';
  };

  F.num = function (v, digits) {
    if (!isNum(v)) return '--';
    var s = v.toFixed(digits === undefined ? 0 : digits);
    return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
  };

  F.percent = function (v) { return isNum(v) ? Math.round(v) + '%' : '--'; };

  F.timeText = function (iso) {
    var s = String(iso || '');
    return /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s) ? s.slice(11, 16) : '--:--';
  };

  F.dateOf = function (iso) { return String(iso || '').slice(0, 10); };

  F.weekday = function (dateISO, l) {
    var ms = Date.parse(F.dateOf(dateISO) + 'T12:00:00+09:00');
    if (isNaN(ms)) return '';
    return A.i18n.fmt.date(l || lang())(new Date(ms), 'weekday');
  };

  /** Today's date in Seoul as "YYYY-MM-DD", moved by `plusDays`. */
  F.ymd = function (plusDays) {
    var p = A.clock.parts(new Date(A.clock.now().getTime() + (plusDays || 0) * 86400000));
    return p.year + '-' + pad(p.month) + '-' + pad(p.day);
  };

  F.relativeDay = function (iso) {
    var d = F.dateOf(iso);
    if (d === F.ymd(0)) return 'today';
    if (d === F.ymd(1)) return 'tomorrow';
    return null;
  };

  F.dayWord = function (iso) {
    var rel = F.relativeDay(iso);
    if (rel === 'today') return t('weather.sel.today');
    if (rel === 'tomorrow') return t('weather.sel.tomorrow');
    return F.weekday(iso);
  };

  F.condition = function (code) {
    var key = 'weather.cond.' + (isNum(code) ? Math.round(code) : 'unknown');
    return A.i18n.has(key) ? t(key) : t('weather.cond.unknown');
  };

  F.kindWord = function (kind) {
    var key = 'wx.kind.' + kind;
    return A.i18n.has(key) ? t(key) : t('wx.kind.overcast');
  };

  F.humidityLevel = function (h) {
    if (!isNum(h)) return 'comfortable';
    if (h < 30) return 'dry';
    if (h < 60) return 'comfortable';
    if (h < 80) return 'humid';
    return 'veryHumid';
  };

  F.pressureLevel = function (hpa) {
    if (!isNum(hpa)) return 'normal';
    if (hpa < 1005) return 'low';
    if (hpa <= 1020) return 'normal';
    return 'high';
  };

  F.umbrellaLevel = function (pop) {
    if (!isNum(pop) || pop < 30) return 'low';
    if (pop < 60) return 'mid';
    return 'high';
  };

  F.daylight = function (sunriseISO, sunsetISO) {
    var a = Date.parse(sunriseISO);
    var b = Date.parse(sunsetISO);
    if (isNaN(a) || isNaN(b) || b <= a) return null;
    var mins = Math.round((b - a) / 60000);
    return { h: Math.floor(mins / 60), m: mins % 60 };
  };

  /** Five segments, one per millimetre: how full each one is (0..1). More than 5 mm fills them all. */
  F.precipSegments = function (mm) { return A.wxUi.precipSegments(mm); };

  F.moonText = function (moon) {
    var m = moon || { name: 'full', daysToFull: 0 };
    var d = m.daysToFull;
    return {
      name: t('weather.moon.' + m.name),
      toFull: t('weather.moon.toFull'),
      days: d === 0 ? t('weather.moon.today') : d === 1 ? t('weather.moon.day1') : t('weather.moon.days', { n: d })
    };
  };

  /** Visual length of a text in "Hangul widths": Hangul and CJK count 1, everything else 0.45 (the Latin font is condensed). */
  F.visualLength = function (s) {
    var n = 0;
    String(s || '').split('').forEach(function (ch) {
      var c = ch.charCodeAt(0);
      n += (c >= 0x1100 && c <= 0x11ff) || (c >= 0x3130 && c <= 0x318f) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0x4e00 && c <= 0x9fff) ? 1 : 0.45;
    });
    return n;
  };

  F.textSize = function (s) {
    var n = F.visualLength(s);
    return n <= 6.2 ? 's' : n <= 8.4 ? 'm' : 'l'; // 60 px | 46 px | 36 px (may wrap to two lines) inside the 379 px text column
  };

  /** The sentence a tile click shows (ids of the tiles: humidity wind uv air precip umbrella sunrise sunset moon pressure). */
  F.detail = function (id, s) {
    switch (id) {
      case 'humidity':
        return t('weather.detail.humidity', { n: F.num(s.humidity), level: t('weather.humidity.' + F.humidityLevel(s.humidity)) });
      case 'wind':
        return t('weather.detail.wind', { dir: A.data.windLabel(s.windDeg) || '--', ms: F.num(s.windMs, 1) });
      case 'uv':
        return t('weather.detail.uv', { n: F.num(s.uvIndex, s.uvIndex !== null && s.uvIndex < 10 ? 1 : 0), level: A.data.uvLabel(s.uvIndex) });
      case 'air':
        return t('weather.detail.air', { pm25: F.num(s.pm25), pm10: F.num(s.pm10) });
      case 'precip':
        return t('weather.detail.precip', { n: F.num(s.precipMm, 1) });
      case 'umbrella':
        return t('weather.detail.umbrella', { n: F.num(s.popPct), advice: t('weather.umbrella.' + F.umbrellaLevel(s.popPct)) });
      case 'sunrise':
      case 'sunset': {
        var dl = F.daylight(s.sunriseISO, s.sunsetISO) || { h: 0, m: 0 };
        return t('weather.detail.' + id, { time: F.timeText(id === 'sunrise' ? s.sunriseISO : s.sunsetISO), h: dl.h, m: dl.m });
      }
      case 'moon':
        return t('weather.detail.moon', { name: t('weather.moon.' + s.moon.name), n: s.moon.illuminationPct });
      case 'pressure':
        return t('weather.detail.pressure', { n: F.num(s.pressureHpa), level: t('weather.pressure.' + F.pressureLevel(s.pressureHpa)) });
      default:
        return '';
    }
  };
})(window.AION);
