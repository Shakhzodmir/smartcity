/**
 * Search window, 1/4: the PURE search logic (no document, no timers; tests/unit/search-index.test.mjs loads it in Node).
 *
 *   AION.searchIndex.normalize(text)       lower case, no accents, punctuation and symbols become single spaces ("Market St." -> "market st")
 *   AION.searchIndex.jamo(text)            Hangul syllables split into jamo, so a half typed syllable still matches ("마케" is a prefix of "마켓")
 *   AION.searchIndex.choseong(text)        the initial consonants of the Hangul syllables ("마켓" -> "ㅁㅋ"); other letters stay
 *   AION.searchIndex.tokens(query)         the words of a normalised query
 *   AION.searchIndex.create(docs, opts)    -> index {size, query(text, {lang, perGroup, maxTotal}) -> {query, tokens, total, groups: [{group, results}]}}
 *   AION.searchIndex.highlight(text, query)  -> [{text, hit}] pieces of `text`, the words of the query marked (for the result rows)
 *   AION.searchIndex.suggest(docs, lang, n)  one title per group (the "try one of these" chips of the no-result state)
 *
 * A doc is {id, group, title, text?, keywords?, boost?, ...anything else (the window keeps it: tab, kind, icon, target)}.
 * title / text / keywords may be a string (the same in both languages) or {ko, en}; keywords may be an array or a string.
 * Matching: every word of the query must match somewhere (title, secondary text, keywords, in either language); a word matches as a whole word,
 * as the start of a word, or inside a word; a query written only with consonants (ㅁㅋ) matches initial consonants (PROPOSAL, a bonus).
 * The current language counts a little more than the other one, the title more than the text. Groups are ordered by their best result.
 */
(function (A) {
  'use strict';

  var LANGS = ['ko', 'en'];
  var GROUP_ORDER = ['transit', 'metro', 'places', 'news', 'weather', 'emergency'];

  var S_BASE = 0xac00; // first Hangul syllable
  var S_END = 0xd7a3;
  var L_BASE = 0x1100; // conjoining initial consonants
  var V_BASE = 0x1161; // vowels
  var T_BASE = 0x11a7; // final consonants (T_BASE itself means "none")
  var V_COUNT = 21;
  var T_COUNT = 28;

  // compatibility jamo (what the keyboard types alone) of the 19 initial consonants, in syllable order
  var CHOSEONG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  // compound vowels and compound final consonants are split into their parts, so a half typed syllable is a prefix of the finished one
  var V_SPLIT = { 9: [8, 0], 10: [8, 1], 11: [8, 20], 14: [13, 4], 15: [13, 5], 16: [13, 20], 19: [18, 20] };
  var T_SPLIT = { 3: [1, 19], 5: [4, 22], 6: [4, 27], 9: [8, 1], 10: [8, 16], 11: [8, 17], 12: [8, 19], 13: [8, 25], 14: [8, 26], 15: [8, 27], 18: [17, 19] };
  // final consonant (index 1..27) -> the initial consonant (index 0..18) with the same letter
  var T_TO_L = { 1: 0, 2: 1, 4: 2, 7: 3, 8: 5, 16: 6, 17: 7, 19: 9, 20: 10, 21: 11, 22: 12, 23: 14, 24: 15, 25: 16, 26: 17, 27: 18 };

  function str(v) { return v === undefined || v === null ? '' : String(v); }

  function isSyllable(code) { return code >= S_BASE && code <= S_END; }

  // NFKC would turn the single letters of the Hangul keyboard (\u3141\u314b) into conjoining jamo and spoil the initial-consonant search: keep them
  function fold(ch) {
    var c = ch.charCodeAt(0);
    return c >= 0x3131 && c <= 0x318e ? ch : ch.normalize('NFKC');
  }

  /** Lower case, full-width letters folded, accents removed, every run of characters that are not letters or digits becomes one space. Hangul stays composed. */
  function normalize(text) {
    var s = str(text).split('').map(fold).join('').toLowerCase();
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
    return s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  /** Hangul syllables -> simple jamo (initial, vowel parts, final parts); everything else unchanged. */
  function jamo(text) {
    var s = str(text);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (isSyllable(c)) {
        var idx = c - S_BASE;
        var t = idx % T_COUNT;
        var v = Math.floor(idx / T_COUNT) % V_COUNT;
        var l = Math.floor(idx / (T_COUNT * V_COUNT));
        out += String.fromCharCode(L_BASE + l);
        var vs = V_SPLIT[v] || [v];
        for (var a = 0; a < vs.length; a++) out += String.fromCharCode(V_BASE + vs[a]);
        if (t) {
          var ts = T_SPLIT[t] || [t];
          for (var b = 0; b < ts.length; b++) out += String.fromCharCode(T_BASE + ts[b]);
        }
      } else {
        out += s.charAt(i);
      }
    }
    return out;
  }

  /** Initial consonants of the Hangul syllables as compatibility jamo; every other character is kept. */
  function choseong(text) {
    var s = str(text);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      out += isSyllable(c) ? CHOSEONG.charAt(Math.floor((c - S_BASE) / (T_COUNT * V_COUNT))) : s.charAt(i);
    }
    return out;
  }

  /** true when the text is made of consonant letters only (ㅁㅋ, typed without vowels). */
  function isChoseongOnly(text) {
    return text.length > 0 && /^[ㄱ-ㅎ]+$/.test(text);
  }

  /**
   * While a syllable is being typed its last letter sits as a final consonant ("맠" on the way to "마케"; the next vowel will take it over as
   * an initial consonant). The jamo form of the word with that last final consonant turned into the initial consonant, or '' when the word
   * does not end with a final consonant.
   */
  function jamoAlt(word) {
    var j = jamo(word);
    if (!j) return '';
    var last = j.charCodeAt(j.length - 1) - T_BASE;
    if (last < 1 || last > 27 || T_TO_L[last] === undefined) return '';
    return j.slice(0, -1) + String.fromCharCode(L_BASE + T_TO_L[last]);
  }

  function tokens(query) {
    var n = normalize(query);
    return n ? n.split(' ') : [];
  }

  // ---- docs -> fields ------------------------------------------------------------------------------------------------------

  function pick(value, lang) {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (Array.isArray(value)) return value.map(function (v) { return pick(v, lang); }).join(' ');
    if (typeof value === 'object') return str(value[lang]);
    return '';
  }

  function makeField(text) {
    var norm = normalize(text);
    var words = norm ? norm.split(' ') : [];
    return {
      norm: norm,
      words: words.map(function (w) { return { w: w, j: jamo(w), c: choseong(w) }; }),
      cho: choseong(norm.replace(/ /g, ''))
    };
  }

  function prepare(doc, order) {
    var p = { doc: doc, order: order, fields: {} };
    LANGS.forEach(function (lang) {
      p.fields[lang] = {
        title: makeField(pick(doc.title, lang)),
        text: makeField(pick(doc.text, lang)),
        keywords: makeField(pick(doc.keywords, lang))
      };
    });
    return p;
  }

  // ---- scoring -------------------------------------------------------------------------------------------------------------

  /** One query word against one field: 0 (no match) .. 100 (the same word). */
  function wordScore(q, field) {
    var best = 0;
    var words = field.words;
    for (var i = 0; i < words.length; i++) {
      var fw = words[i];
      if (fw.w === q.w) return 100;
      if (fw.j.indexOf(q.j) === 0 || (q.alt && fw.j.indexOf(q.alt) === 0)) best = Math.max(best, 80);
      else if (q.j.length >= 2 && (fw.j.indexOf(q.j) > 0 || (q.alt && fw.j.indexOf(q.alt) > 0))) best = Math.max(best, 45);
      if (q.cho && fw.c.indexOf(q.w) === 0) best = Math.max(best, 70);
    }
    if (q.cho && best < 50 && field.cho.indexOf(q.w) >= 0) best = 50;
    return best;
  }

  var FIELD_WEIGHT = { title: 1, text: 0.55, keywords: 0.45 };
  var OTHER_LANGUAGE = 0.85;

  function scoreDoc(p, qs, lang) {
    var total = 0;
    for (var i = 0; i < qs.length; i++) {
      var best = 0;
      for (var li = 0; li < LANGS.length; li++) {
        var l = LANGS[li];
        var langW = l === lang ? 1 : OTHER_LANGUAGE;
        for (var f in FIELD_WEIGHT) {
          var s = wordScore(qs[i], p.fields[l][f]) * FIELD_WEIGHT[f] * langW;
          if (s > best) best = s;
        }
      }
      if (!best) return 0; // every word of the query has to match
      total += best;
    }
    // the whole query against the title: an exact title, or a title that starts with it, is the best hit
    // (only the better of the two languages counts: a title that is the same string in both must not be paid twice)
    var joined = qs.map(function (q) { return q.w; }).join(' ');
    var titles = [p.fields[lang].title, p.fields[lang === 'ko' ? 'en' : 'ko'].title];
    var bonus = 0;
    for (var k = 0; k < titles.length; k++) {
      var tn = titles[k].norm;
      if (!tn) continue;
      var at = tn.indexOf(joined);
      var b = tn === joined ? 60 : at === 0 ? 30 : at > 0 ? 12 : 0;
      if (k > 0) b *= OTHER_LANGUAGE;
      if (b > bonus) bonus = b;
    }
    total += bonus;
    return total * (typeof p.doc.boost === 'number' ? p.doc.boost : 1);
  }

  function prepareQuery(query) {
    return tokens(query).map(function (w) {
      var j = jamo(w);
      var alt = jamoAlt(w);
      return { w: w, j: j, alt: alt && alt !== j ? alt : '', cho: isChoseongOnly(w) };
    });
  }

  function groupRank(g) {
    var i = GROUP_ORDER.indexOf(g);
    return i < 0 ? GROUP_ORDER.length : i;
  }

  /**
   * @param {Array} docs  see the file header
   * @param {{lang?: string}} [opts]
   */
  function create(docs, opts) {
    opts = opts || {};
    var list = (docs || []).filter(function (d) { return d && typeof d.id === 'string' && typeof d.group === 'string'; });
    var prepared = list.map(function (d, i) { return prepare(d, i); });
    var defaultLang = opts.lang === 'en' ? 'en' : 'ko';

    return {
      size: prepared.length,
      docs: list,
      /**
       * @param {string} query
       * @param {{lang?: string, perGroup?: number, maxTotal?: number}} [o]
       */
      query: function (query, o) {
        o = o || {};
        var lang = o.lang === 'en' || o.lang === 'ko' ? o.lang : defaultLang;
        var perGroup = o.perGroup > 0 ? o.perGroup : 8;
        var maxTotal = o.maxTotal > 0 ? o.maxTotal : 30;
        var qs = prepareQuery(query);
        var out = { query: str(query), tokens: qs.map(function (q) { return q.w; }), total: 0, groups: [] };
        if (!qs.length) return out;

        var byGroup = {};
        prepared.forEach(function (p) {
          var s = scoreDoc(p, qs, lang);
          if (s <= 0) return;
          (byGroup[p.doc.group] = byGroup[p.doc.group] || []).push({ doc: p.doc, id: p.doc.id, group: p.doc.group, score: Math.round(s * 10) / 10, order: p.order });
        });

        var groups = Object.keys(byGroup).map(function (g) {
          var results = byGroup[g].sort(function (a, b) { return b.score - a.score || a.order - b.order; });
          return { group: g, best: results[0].score, found: results.length, results: results };
        });
        groups.sort(function (a, b) { return b.best - a.best || groupRank(a.group) - groupRank(b.group); });

        var left = maxTotal;
        groups.forEach(function (g) {
          g.results = g.results.slice(0, Math.min(perGroup, Math.max(0, left)));
          left -= g.results.length;
          g.results.forEach(function (r) {
            r.title = pick(r.doc.title, lang);
            r.text = pick(r.doc.text, lang);
          });
        });
        out.groups = groups.filter(function (g) { return g.results.length; });
        out.total = out.groups.reduce(function (n, g) { return n + g.results.length; }, 0);
        return out;
      }
    };
  }

  /** The words of the query marked inside the text, as pieces: [{text, hit}]. A word is found as it is typed (case does not matter). */
  function highlight(text, query) {
    var s = str(text);
    if (!s) return [];
    var lower = s.toLowerCase();
    if (lower.length !== s.length) return [{ text: s, hit: false }];
    var ranges = [];
    tokens(query).forEach(function (w) {
      var at = lower.indexOf(w);
      if (at >= 0) ranges.push([at, at + w.length]);
    });
    if (!ranges.length) return [{ text: s, hit: false }];
    ranges.sort(function (a, b) { return a[0] - b[0]; });
    var merged = [ranges[0].slice()];
    for (var i = 1; i < ranges.length; i++) {
      var last = merged[merged.length - 1];
      if (ranges[i][0] <= last[1]) last[1] = Math.max(last[1], ranges[i][1]);
      else merged.push(ranges[i].slice());
    }
    var out = [];
    var pos = 0;
    merged.forEach(function (r) {
      if (r[0] > pos) out.push({ text: s.slice(pos, r[0]), hit: false });
      out.push({ text: s.slice(r[0], r[1]), hit: true });
      pos = r[1];
    });
    if (pos < s.length) out.push({ text: s.slice(pos), hit: false });
    return out;
  }

  var SHORT_TITLE = 22; // a suggestion is a short word: the first title of a group that is not longer than this

  /** One title of each group, in group order: what to try when nothing was found (always finds something). The first short title of the group, else its shortest. */
  function suggest(docs, lang, n) {
    var best = {};
    (docs || []).forEach(function (d) {
      if (!d) return;
      var t = pick(d.title, lang === 'en' ? 'en' : 'ko');
      if (!t) return;
      var cur = best[d.group];
      if (!cur) best[d.group] = { group: d.group, title: t };
      else if (cur.title.length > SHORT_TITLE && t.length < cur.title.length) best[d.group] = { group: d.group, title: t };
    });
    var out = Object.keys(best).map(function (g) { return best[g]; });
    out.sort(function (a, b) { return groupRank(a.group) - groupRank(b.group); });
    return out.slice(0, n > 0 ? n : 4);
  }

  A.searchIndex = {
    GROUP_ORDER: GROUP_ORDER,
    normalize: normalize,
    jamo: jamo,
    jamoAlt: jamoAlt,
    choseong: choseong,
    tokens: tokens,
    create: create,
    highlight: highlight,
    suggest: suggest
  };
})(window.AION);
