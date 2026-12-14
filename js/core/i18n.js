/**
 * AION core 4/16: AION.i18n (docs/ARCHITECTURE.md 5.4).
 *
 *   add({ko: {key: 'text'}, en: {key: 'text'}})   merge strings (each area has its own js/i18n/<area>.js, both languages in each file)
 *   t(key, vars)                                   text in the current language; "{name}" is replaced from vars; a missing key returns the key
 *                                                  (in QA mode it is also listed in __AION.missingKeys)
 *   apply(root)                                    data-i18n="key" sets the text, data-i18n-attr="aria-label:key;title:key" sets attributes
 *   fmt.number|time|date|relative(lang)            return a formatting function built on Intl (zone Asia/Seoul for times and dates)
 *                                                  fmt.time(lang)(date, {seconds: true}) -> "14:30:00"
 *                                                  fmt.date(lang)(date, 'full'|'short'|'weekday'|'monthDay'|IntlOptions)
 *                                                  fmt.number(lang)(n, IntlOptions?)   fmt.relative(lang)(delta, unit) or (date)
 * A format function can also be called in one go: fmt.time('ko', date, opts).
 * Tests and tools may read the dictionaries through keys(lang) / has(key).
 */
(function (A) {
  'use strict';

  var LANGS = ['ko', 'en'];
  var LOCALE = { ko: 'ko-KR', en: 'en-US' };
  // null-prototype dictionaries: a key such as "constructor" or "toString" is just a missing key, not a member of Object.prototype
  var dict = { ko: Object.create(null), en: Object.create(null) };

  function currentLang() {
    var l = A.store && A.store.get('lang');
    return l === 'en' ? 'en' : 'ko';
  }

  function add(bundle) {
    if (!bundle || typeof bundle !== 'object') return;
    for (var lang in bundle) {
      if (!Object.prototype.hasOwnProperty.call(bundle, lang)) continue;
      if (LANGS.indexOf(lang) < 0) {
        A.report('i18n', 'add', new Error('unknown language "' + lang + '" (only ko and en)'));
        continue;
      }
      var src = bundle[lang];
      for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) dict[lang][k] = String(src[k]);
    }
  }

  function noteMissing(key) {
    var qa = A.store && A.store.get('qa');
    if (!qa) return;
    var list = window.__AION && window.__AION.missingKeys;
    if (list && list.indexOf(key) < 0) list.push(key);
  }

  function t(key, vars) {
    var s = dict[currentLang()][key];
    if (s === undefined) {
      noteMissing(key);
      return key;
    }
    if (vars) {
      s = s.replace(/\{(\w+)\}/g, function (m, name) {
        return Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== null && vars[name] !== undefined ? String(vars[name]) : m;
      });
    }
    return s;
  }

  function applyTo(el) {
    var key = el.getAttribute('data-i18n');
    if (key) {
      var text = t(key);
      if (el.textContent !== text) el.textContent = text;
    }
    var spec = el.getAttribute('data-i18n-attr');
    if (spec) {
      spec.split(';').forEach(function (pair) {
        var at = pair.indexOf(':');
        if (at < 1) return;
        var attr = pair.slice(0, at).trim();
        var k = pair.slice(at + 1).trim();
        if (attr && k) el.setAttribute(attr, t(k));
      });
    }
  }

  /** Translate `root` and everything inside it. The root element itself counts (the overlay manager puts data-i18n-attr on the window root). */
  function apply(root) {
    root = root || document;
    if (root.nodeType === 1 && typeof root.hasAttribute === 'function' && (root.hasAttribute('data-i18n') || root.hasAttribute('data-i18n-attr'))) applyTo(root);
    var nodes = root.querySelectorAll ? root.querySelectorAll('[data-i18n], [data-i18n-attr]') : [];
    for (var i = 0; i < nodes.length; i++) applyTo(nodes[i]);
  }

  // ---- Intl formatters --------------------------------------------------------------------------------
  var cache = {};
  function intl(Ctor, lang, opts) {
    var key = Ctor.name + '|' + lang + '|' + JSON.stringify(opts || {});
    return cache[key] || (cache[key] = new Ctor(LOCALE[lang] || LOCALE.ko, opts));
  }
  function zone() { return (A.clock && A.clock.zone) || 'Asia/Seoul'; }
  function toDate(d) { return d instanceof Date ? d : new Date(d === undefined ? (A.clock ? A.clock.now() : Date.now()) : d); }

  function mergeOpts(base, extra) {
    var o = {};
    var k;
    for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) o[k] = base[k];
    if (extra) for (k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) o[k] = extra[k];
    return o;
  }

  var negativeSignOk = true;
  /**
   * Number format with signDisplay 'negative' (no sign on a zero that was rounded from a negative value: "0", never "-0") unless the caller chose
   * a signDisplay itself. An engine that does not know that value (before 2022) gets the plain format; number() then removes the sign by hand.
   */
  function numberFormat(lang, o) {
    if ((o && o.signDisplay !== undefined) || !negativeSignOk) return intl(Intl.NumberFormat, lang, o);
    var opts = {};
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) opts[k] = o[k];
    opts.signDisplay = 'negative';
    try {
      return intl(Intl.NumberFormat, lang, opts);
    } catch (err) {
      negativeSignOk = false;
      return intl(Intl.NumberFormat, lang, o);
    }
  }

  function parts(lang, date, opts) {
    var out = {};
    intl(Intl.DateTimeFormat, lang, mergeOpts({ timeZone: zone() }, opts)).formatToParts(date).forEach(function (p) { out[p.type] = p.value; });
    return out;
  }

  /** The date in the order of the Figma header: weekday, month and day, year ("금요일, 12월 12일 2025년" / "Friday, December 12, 2025"). */
  function fullDate(lang, date) {
    if (lang === 'ko') {
      var weekday = parts('ko', date, { weekday: 'long' }).weekday;
      var month = intl(Intl.DateTimeFormat, 'ko', { timeZone: zone(), month: 'long' }).format(date); // "12월"
      var day = intl(Intl.DateTimeFormat, 'ko', { timeZone: zone(), day: 'numeric' }).format(date); // "12일"
      var year = intl(Intl.DateTimeFormat, 'ko', { timeZone: zone(), year: 'numeric' }).format(date); // "2025년"
      return weekday + ', ' + month + ' ' + day + ' ' + year;
    }
    return intl(Intl.DateTimeFormat, 'en', { timeZone: zone(), weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(date);
  }

  var DATE_STYLES = {
    short: { month: 'short', day: 'numeric' },
    weekday: { weekday: 'long' },
    weekdayShort: { weekday: 'short' },
    monthDay: { month: 'long', day: 'numeric' },
    dayMonthYear: { year: 'numeric', month: 'long', day: 'numeric' }
  };

  var fmt = {
    time: function (lang, date, opts) {
      if (arguments.length > 1) return fmt.time(lang)(date, opts);
      return function (d, o) {
        o = o || {};
        var f = { timeZone: zone(), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
        if (o.seconds) f.second = '2-digit';
        if (o.hour12) { f.hourCycle = 'h12'; f.hour = 'numeric'; }
        return intl(Intl.DateTimeFormat, lang, f).format(toDate(d));
      };
    },

    date: function (lang, date, style) {
      if (arguments.length > 1) return fmt.date(lang)(date, style);
      return function (d, s) {
        d = toDate(d);
        if (s === undefined || s === 'full') return fullDate(lang, d);
        if (typeof s === 'string') s = DATE_STYLES[s] || DATE_STYLES.short;
        return intl(Intl.DateTimeFormat, lang, mergeOpts({ timeZone: zone() }, s)).format(d);
      };
    },

    number: function (lang, n, opts) {
      if (arguments.length > 1) return fmt.number(lang)(n, opts);
      return function (value, o) {
        if (value === 0) value = 0; // negative zero (Math.round(-0.4)) has no sign: "0", never "-0"
        var out = numberFormat(lang, o).format(value);
        return /^[-\u2212]0(?:[.,]0+)?$/.test(out) ? out.slice(1) : out; // engines without signDisplay 'negative': "-0" (a value that rounds to zero) loses its sign here
      };
    },

    relative: function (lang, a, b) {
      if (arguments.length > 1) return fmt.relative(lang)(a, b);
      return function (value, unit) {
        var rtf = intl(Intl.RelativeTimeFormat, lang, { numeric: 'auto' });
        if (unit) return rtf.format(value, unit);
        var secs = Math.round((toDate(value).getTime() - (A.clock ? A.clock.now() : new Date()).getTime()) / 1000);
        var abs = Math.abs(secs);
        if (abs < 60) return rtf.format(secs, 'second');
        if (abs < 3600) return rtf.format(Math.round(secs / 60), 'minute');
        if (abs < 86400) return rtf.format(Math.round(secs / 3600), 'hour');
        return rtf.format(Math.round(secs / 86400), 'day');
      };
    }
  };

  A.i18n = {
    LANGS: LANGS,
    add: add,
    t: t,
    apply: apply,
    fmt: fmt,
    /** Current language ('ko' | 'en'). */
    lang: currentLang,
    has: function (key) { return Object.prototype.hasOwnProperty.call(dict[currentLang()], key); },
    /** All keys of a language (for the parity test). */
    keys: function (lang) { return Object.keys(dict[lang] || {}); },
    /** The raw string of a key in a given language, or undefined. */
    raw: function (lang, key) { return (dict[lang] || {})[key]; }
  };
})(window.AION);
