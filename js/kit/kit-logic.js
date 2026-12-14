/**
 * UI Kit 1/10: pure helpers (no DOM, no timers, so the unit tests load this file in Node through tests/helpers/load.mjs and
 * tools/build-kit-manifest.mjs loads it in a vm sandbox).
 *
 *   colours     parseColor, hex, compositeOver, luminance, contrast, grade, parseGradient, gradientAt
 *   tokens      parseTokenFile(cssText) -> {tokens, overrides}   (css/tokens.css: names, values, usage comments, groups, PROPOSAL flags)
 *               classifyToken, diffTokenMaps, compareTokens
 *   components  describe(registryEntry), groupComponents, filterComponents, matchesQuery, inferProps
 *   snippets    serialize(value), usageSnippet(name, props), preview(value), typeOf
 *   layout      fitScale, frameSize, formatBytes, anchorFromHash, qaId, slug
 *
 * Everything is exposed as AION.kit.logic.
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var L = (K.logic = {});

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function round(n, d) { var m = Math.pow(10, d); return Math.round(n * m) / m; }

  // ---------------------------------------------------------------------------------------------------------------------------
  // colours

  var NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] };

  /**
   * '#rgb', '#rgba', '#rrggbb', '#rrggbbaa', 'rgb(r, g, b)', 'rgba(r, g, b, a)', 'rgb(r g b / a)', 'white', 'black', 'transparent'
   * -> {r, g, b, a} (r g b 0..255, a 0..1), or null when the text is not a colour.
   */
  L.parseColor = function (input) {
    if (input && typeof input === 'object' && typeof input.r === 'number') return { r: input.r, g: input.g, b: input.b, a: typeof input.a === 'number' ? input.a : 1 };
    var s = String(input === undefined || input === null ? '' : input).trim().toLowerCase();
    if (!s) return null;
    if (has(NAMED, s)) return { r: NAMED[s][0], g: NAMED[s][1], b: NAMED[s][2], a: NAMED[s][3] };
    var m = /^#([0-9a-f]{3,8})$/.exec(s);
    if (m) {
      var h = m[1];
      if (h.length === 3 || h.length === 4) h = h.split('').map(function (c) { return c + c; }).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: h.length === 8 ? round(parseInt(h.slice(6, 8), 16) / 255, 4) : 1
      };
    }
    m = /^rgba?\(\s*([^)]*)\)$/.exec(s);
    if (m) {
      var parts = m[1].split(/[\s,\/]+/).filter(Boolean);
      if (parts.length < 3) return null;
      var nums = parts.map(function (p) { return p.slice(-1) === '%' ? parseFloat(p) / 100 : parseFloat(p); });
      if (nums.some(function (n) { return isNaN(n); })) return null;
      var alpha = parts.length > 3 ? nums[3] : 1;
      return { r: clamp(Math.round(nums[0]), 0, 255), g: clamp(Math.round(nums[1]), 0, 255), b: clamp(Math.round(nums[2]), 0, 255), a: clamp(alpha, 0, 1) };
    }
    return null;
  };

  function two(n) { var s = Math.round(n).toString(16); return s.length < 2 ? '0' + s : s; }

  /** {r,g,b,a} -> '#rrggbb' (or '#rrggbbaa' when it is not opaque). */
  L.hex = function (c) {
    c = L.parseColor(c);
    if (!c) return '';
    var out = '#' + two(c.r) + two(c.g) + two(c.b);
    if (c.a < 1) out += two(c.a * 255);
    return out;
  };

  /** Alpha compositing of `top` over `bottom` (both {r,g,b,a}); the result is opaque when `bottom` is. */
  L.compositeOver = function (top, bottom) {
    var t = L.parseColor(top);
    var b = L.parseColor(bottom);
    if (!t || !b) return null;
    var outA = t.a + b.a * (1 - t.a);
    if (outA <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    function ch(tc, bc) { return (tc * t.a + bc * b.a * (1 - t.a)) / outA; }
    return { r: ch(t.r, b.r), g: ch(t.g, b.g), b: ch(t.b, b.b), a: outA };
  };

  function lin(v) {
    v = v / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  /** WCAG relative luminance (0..1) of an opaque colour. */
  L.luminance = function (c) {
    c = L.parseColor(c);
    if (!c) return 0;
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  };

  /** WCAG contrast ratio (1..21) of two opaque colours, in either order. A colour with alpha is first put over white. */
  L.contrast = function (a, b) {
    var ca = L.parseColor(a);
    var cb = L.parseColor(b);
    if (!ca || !cb) return 1;
    if (ca.a < 1) ca = L.compositeOver(ca, { r: 255, g: 255, b: 255, a: 1 });
    if (cb.a < 1) cb = L.compositeOver(cb, { r: 255, g: 255, b: 255, a: 1 });
    var la = L.luminance(ca);
    var lb = L.luminance(cb);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };

  /** The WCAG 2.x verdicts of a ratio: normal text AA 4.5, large text AA 3, normal AAA 7, large AAA 4.5, UI parts 3. */
  L.rating = function (ratio) {
    return { aaNormal: ratio >= 4.5, aaLarge: ratio >= 3, aaaNormal: ratio >= 7, aaaLarge: ratio >= 4.5, ui: ratio >= 3 };
  };

  /** One word: 'AAA' | 'AA' | 'AA large' | 'fail' (for normal text; "AA large" means large text only). */
  L.grade = function (ratio) {
    if (ratio >= 7) return 'AAA';
    if (ratio >= 4.5) return 'AA';
    if (ratio >= 3) return 'AA large';
    return 'fail';
  };

  /** Split on commas that are not inside parentheses. */
  function splitTop(s) {
    var out = [];
    var depth = 0;
    var cur = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  L.splitTop = splitTop;

  /**
   * 'linear-gradient(180deg, #050c2bd1 0%, #07133aba 55%, #0a1a45a3 100%)' -> {angle: 180, stops: [{color, pos 0..1}]} (positions are
   * filled in evenly where the text has none); null for anything else.
   */
  L.parseGradient = function (text) {
    var m = /^\s*linear-gradient\(([\s\S]*)\)\s*$/i.exec(String(text || ''));
    if (!m) return null;
    var parts = splitTop(m[1]);
    var angle = 180;
    if (parts.length && /^-?[\d.]+deg$/i.test(parts[0])) angle = parseFloat(parts.shift());
    var stops = [];
    for (var i = 0; i < parts.length; i++) {
      var sm = /^(.*?)(?:\s+(-?[\d.]+)%)?$/.exec(parts[i]);
      var color = sm ? L.parseColor(sm[1].trim()) : null;
      if (!color) return null;
      stops.push({ color: color, pos: sm[2] !== undefined ? parseFloat(sm[2]) / 100 : null });
    }
    if (stops.length < 2) return null;
    if (stops[0].pos === null) stops[0].pos = 0;
    if (stops[stops.length - 1].pos === null) stops[stops.length - 1].pos = 1;
    var k = 0;
    while (k < stops.length) {
      if (stops[k].pos !== null) { k++; continue; }
      var a = k - 1;
      var b = k;
      while (stops[b].pos === null) b++;
      for (var j = a + 1; j < b; j++) stops[j].pos = stops[a].pos + ((stops[b].pos - stops[a].pos) * (j - a)) / (b - a);
      k = b;
    }
    return { angle: angle, stops: stops };
  };

  /** The colour of a parsed gradient at t (0..1) along its axis (straight rgba interpolation). */
  L.gradientAt = function (grad, t) {
    var s = grad.stops;
    t = clamp(t, 0, 1);
    if (t <= s[0].pos) return s[0].color;
    for (var i = 1; i < s.length; i++) {
      if (t <= s[i].pos) {
        var p = s[i - 1];
        var q = s[i];
        var f = q.pos === p.pos ? 1 : (t - p.pos) / (q.pos - p.pos);
        return {
          r: p.color.r + (q.color.r - p.color.r) * f,
          g: p.color.g + (q.color.g - p.color.g) * f,
          b: p.color.b + (q.color.b - p.color.b) * f,
          a: p.color.a + (q.color.a - p.color.a) * f
        };
      }
    }
    return s[s.length - 1].color;
  };

  // ---------------------------------------------------------------------------------------------------------------------------
  // css/tokens.css

  /**
   * Parse the rule blocks of a css text: [{selector, decls: [{prop, value, comment, note, group}]}].
   *   comment  the /* ... *\/ after the declaration on the same line (the usage text of a token)
   *   note     a comment on the lines right above the declaration
   *   group    the last "/* ---- title ---- *\/" line seen in the block
   * No nesting (tokens.css has none); comments between rules are skipped.
   */
  L.parseCssBlocks = function (text) {
    var blocks = [];
    var src = String(text || '');
    var i = 0;
    var n = src.length;
    while (i < n) {
      var open = src.indexOf('{', i);
      if (open < 0) break;
      // the selector is whatever is left of the brace once the comments in front of it are gone
      var head = src.slice(i, open).replace(/\/\*[\s\S]*?\*\//g, '');
      var selector = head.trim();
      var depth = 1;
      var j = open + 1;
      while (j < n && depth > 0) {
        var ch = src.charAt(j);
        if (ch === '/' && src.charAt(j + 1) === '*') {
          var endc = src.indexOf('*/', j + 2);
          j = endc < 0 ? n : endc + 2;
          continue;
        }
        if (ch === '{') depth++;
        if (ch === '}') depth--;
        j++;
      }
      var body = src.slice(open + 1, depth === 0 ? j - 1 : j);
      var lead = '';
      var cre = /\/\*([\s\S]*?)\*\//g;
      var cm;
      while ((cm = cre.exec(src.slice(i, open)))) lead = cm[1].replace(/\s+/g, ' ').trim();
      blocks.push({ selector: selector, decls: parseDecls(body), lead: lead });
      i = j;
    }
    return blocks;
  };

  function parseDecls(body) {
    var decls = [];
    var group = '';
    var pending = '';
    var i = 0;
    var n = body.length;
    var lineStart = true; // only whitespace since the last newline or the last declaration
    while (i < n) {
      var ch = body.charAt(i);
      if (/\s/.test(ch)) {
        if (ch === '\n') lineStart = true;
        i++;
        continue;
      }
      if (ch === '/' && body.charAt(i + 1) === '*') {
        var end = body.indexOf('*/', i + 2);
        if (end < 0) end = n;
        var inner = body.slice(i + 2, end).replace(/\s+/g, ' ').trim();
        i = Math.min(n, end + 2);
        var sec = /^-{2,}\s*(.*?)\s*-{2,}$/.exec(inner);
        if (sec) {
          group = sec[1];
          pending = '';
        } else if (!lineStart && decls.length) {
          decls[decls.length - 1].comment = inner;
        } else {
          pending = inner;
        }
        continue;
      }
      // a declaration up to the next ; outside parentheses and strings
      var k = i;
      var paren = 0;
      var quote = '';
      while (k < n) {
        var c = body.charAt(k);
        if (quote) {
          if (c === '\\') k++;
          else if (c === quote) quote = '';
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '(') paren++;
        else if (c === ')') paren--;
        else if (c === ';' && paren <= 0) break;
        else if (c === '/' && body.charAt(k + 1) === '*') {
          var e2 = body.indexOf('*/', k + 2);
          k = e2 < 0 ? n : e2 + 1;
        }
        k++;
      }
      var raw = body.slice(i, k).replace(/\/\*[\s\S]*?\*\//g, ' ');
      var colon = raw.indexOf(':');
      if (colon > 0) {
        decls.push({
          prop: raw.slice(0, colon).trim(),
          value: raw.slice(colon + 1).replace(/\s+/g, ' ').trim(),
          comment: '',
          note: pending,
          group: group
        });
      }
      pending = '';
      lineStart = false;
      i = k + 1;
    }
    return decls;
  }

  var KIND_BY_PREFIX = [
    ['--c-', 'color'], ['--g-', 'gradient'], ['--r-', 'radius'], ['--blur-', 'blur'], ['--sh-', 'shadow'], ['--f-', 'font'],
    ['--fs-', 'fontSize'], ['--lh-', 'lineHeight'], ['--sp-', 'spacing'], ['--dur-', 'duration'], ['--ease-', 'easing'], ['--z-', 'layer']
  ];

  /** 'color' | 'gradient' | 'radius' | 'blur' | 'shadow' | 'font' | 'fontSize' | 'lineHeight' | 'spacing' | 'duration' | 'easing' | 'layer' | 'layout' (stage and panel sizes) | 'other'. */
  L.classifyToken = function (name) {
    for (var i = 0; i < KIND_BY_PREFIX.length; i++) if (String(name).indexOf(KIND_BY_PREFIX[i][0]) === 0) return KIND_BY_PREFIX[i][1];
    if (/^--(stage|pr)-/.test(name)) return 'layout';
    return 'other';
  };

  /**
   * css/tokens.css -> {tokens, overrides}
   *   tokens     the custom properties of :root in file order: {name, value, kind, group, usage, proposal}
   *   overrides  the custom properties of the other blocks (the night look): {name, value, selector, when ('night' | ''), proposal}
   * `usage` is the comment after the token (or the comment right above it); `proposal` is true when that text, the group title or the
   * comment above the block says PROPOSAL.
   */
  L.parseTokenFile = function (cssText) {
    var blocks = L.parseCssBlocks(cssText);
    var tokens = [];
    var overrides = [];
    blocks.forEach(function (b) {
      var isRoot = /^:root$/i.test(b.selector);
      b.decls.forEach(function (d) {
        if (d.prop.indexOf('--') !== 0) return;
        var usage = d.comment || d.note || '';
        if (isRoot) {
          tokens.push({
            name: d.prop,
            value: d.value,
            kind: L.classifyToken(d.prop),
            group: d.group,
            usage: usage,
            proposal: /proposal/i.test(usage) || /proposal/i.test(d.group)
          });
        } else {
          overrides.push({
            name: d.prop,
            value: d.value,
            selector: b.selector,
            when: /data-day\s*=\s*["']?night/i.test(b.selector) ? 'night' : '',
            proposal: /proposal/i.test(usage) || /proposal/i.test(b.lead)
          });
        }
      });
    });
    return { tokens: tokens, overrides: overrides };
  };

  /** Night token values that differ from the day values: both are {name: value} maps -> {name: nightValue}. */
  L.diffTokenMaps = function (day, night) {
    var out = {};
    for (var k in night) if (has(night, k) && String(night[k]).trim() !== String(has(day, k) ? day[k] : '').trim()) out[k] = String(night[k]).trim();
    return out;
  };

  function norm(v) { return String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase(); }

  /**
   * Compare the token list of the manifest with the values read from the page: [{name, expected, actual}] for every token whose live value
   * differs (a missing live value is reported with actual ''). Both sides are lower-cased and have their white space collapsed.
   */
  L.compareTokens = function (manifestTokens, live) {
    var out = [];
    (manifestTokens || []).forEach(function (t) {
      var actual = has(live, t.name) ? live[t.name] : '';
      if (norm(actual) !== norm(t.value)) out.push({ name: t.name, expected: t.value, actual: actual });
    });
    return out;
  };

  // ---------------------------------------------------------------------------------------------------------------------------
  // snippets and props

  function typeOf(v) {
    if (v === null) return 'null';
    if (v === undefined) return 'undefined';
    if (typeof v === 'function') return 'function';
    if (Array.isArray(v)) return 'array';
    if (typeof v === 'object') return typeof v.nodeType === 'number' ? 'element' : 'object';
    return typeof v;
  }
  L.typeOf = typeOf;

  function quote(s) {
    return "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, '\\r').replace(/\n/g, '\\n') + "'";
  }
  L.quote = quote;

  function isIdent(k) { return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k); }

  var MAX_STRING = 600;

  /**
   * A JavaScript literal for documentation: strings in single quotes, keys unquoted where possible, functions and DOM nodes as short
   * placeholders, long lists and objects over several lines (2 spaces), cycles and depth over 6 cut with a comment.
   * opts.inline: one line (used for the table cells); opts.indent: first indent level (number of spaces).
   */
  L.serialize = function (value, opts) {
    opts = opts || {};
    var inline = !!opts.inline;
    var seen = [];
    function ser(v, depth, pad) {
      switch (typeOf(v)) {
        case 'string': return quote(v.length > MAX_STRING ? v.slice(0, MAX_STRING) + '...' : v);
        case 'number': return isFinite(v) ? String(v) : 'null';
        case 'boolean': return String(v);
        case 'null': return 'null';
        case 'undefined': return 'undefined';
        case 'function': return 'function () { /* handler */ }';
        case 'element': return '/* DOM node */ null';
        case 'array': {
          if (!v.length) return '[]';
          if (depth > 6 || seen.indexOf(v) >= 0) return '[ /* ... */ ]';
          seen.push(v);
          var items = v.map(function (x) { return ser(x, depth + 1, pad + '  '); });
          seen.pop();
          var oneLine = '[' + items.join(', ') + ']';
          if (inline || (oneLine.length <= 64 && oneLine.indexOf('\n') < 0)) return oneLine;
          return '[\n' + items.map(function (x) { return pad + '  ' + x; }).join(',\n') + '\n' + pad + ']';
        }
        case 'object': {
          var keys = Object.keys(v);
          if (!keys.length) return '{}';
          if (depth > 6 || seen.indexOf(v) >= 0) return '{ /* ... */ }';
          seen.push(v);
          var parts = keys.filter(function (k) { return v[k] !== undefined; }).map(function (k) {
            return (isIdent(k) ? k : quote(k)) + ': ' + ser(v[k], depth + 1, pad + '  ');
          });
          seen.pop();
          if (inline) return '{ ' + parts.join(', ') + ' }';
          return '{\n' + parts.map(function (x) { return pad + '  ' + x; }).join(',\n') + '\n' + pad + '}';
        }
        default: return 'null';
      }
    }
    return ser(value, 0, inline ? '' : new Array((opts.indent || 0) + 1).join(' '));
  };

  /** A short text for a table cell: strings quoted and cut, objects on one line, functions and nodes as words. */
  L.preview = function (value, max) {
    max = max || 48;
    var t = typeOf(value);
    var s;
    if (t === 'function') s = 'function';
    else if (t === 'element') s = 'DOM node';
    else if (t === 'string') s = quote(value);
    else s = L.serialize(value, { inline: true });
    s = s.replace(/\s+/g, ' ');
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  };

  /**
   * The usage text of a component:
   *   var el = AION.ui.build('ui.pill', {
   *     text: 'More'
   *   });
   *   host.appendChild(el);
   */
  L.usageSnippet = function (name, props, opts) {
    var host = (opts && opts.host) || 'host';
    var has2 = props && typeof props === 'object' && Object.keys(props).length;
    return 'var el = AION.ui.build(' + quote(name) + ', ' + (has2 ? L.serialize(props) : '{}') + ');\n' + host + '.appendChild(el);';
  };

  var STATE_CLASS = { hover: 'is-hover', focus: 'is-focus', pressed: 'is-pressed', active: 'is-active', open: 'is-open' };

  function classList(c) {
    if (!c) return [];
    if (typeof c === 'string') return c.split(/\s+/).filter(Boolean);
    if (Array.isArray(c)) return c.reduce(function (acc, x) { return acc.concat(classList(x)); }, []);
    if (typeof c === 'object') return Object.keys(c).filter(function (k) { return c[k]; });
    return [];
  }

  /**
   * The props of a declared state, with the forcing class the kit adds by the NAME of the state ('hover' -> is-hover, 'focus' -> is-focus,
   * 'pressed' -> is-pressed, 'active' -> is-active, 'open' -> is-open) when the props do not carry an is-* class of that kind already.
   * Returns {props (a copy), added ('' or the class)}. A name the kit does not know changes nothing.
   */
  L.stateProps = function (stateName, props) {
    var base = validProps(props);
    var copy = {};
    Object.keys(base).forEach(function (k) { copy[k] = base[k]; });
    var m = /^\s*(hover|focus|pressed|active|open)\b/i.exec(String(stateName || ''));
    if (!m) return { props: copy, added: '' };
    var cls = STATE_CLASS[m[1].toLowerCase()];
    var have = classList(base.class);
    if (have.indexOf(cls) >= 0) return { props: copy, added: '' };
    if (Array.isArray(base.class)) copy.class = base.class.concat(cls);
    else if (base.class && typeof base.class === 'object') { copy.class = {}; Object.keys(base.class).forEach(function (k) { copy.class[k] = base.class[k]; }); copy.class[cls] = true; }
    else copy.class = have.concat(cls).join(' ');
    return { props: copy, added: cls };
  };

  /** Props that every area passes to the same machinery (they are documented once, not per component). */
  L.COMMON_PROPS = ['class', 'qa', 'attrs', 'data', 'style', 'on'];

  function validProps(p) { return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; }

  /**
   * What the kit examples tell about the props of a component: [{name, types, values, used, common}] sorted by use (most used first), then by name.
   * `used` counts the examples and states that pass the prop; `values` are up to four different previews.
   */
  L.inferProps = function (kit) {
    var map = {};
    var order = [];
    function visit(props) {
      props = validProps(props);
      Object.keys(props).forEach(function (k) {
        var e = map[k];
        if (!e) {
          e = map[k] = { name: k, types: [], values: [], used: 0, common: L.COMMON_PROPS.indexOf(k) >= 0 };
          order.push(k);
        }
        e.used++;
        var t = typeOf(props[k]);
        if (e.types.indexOf(t) < 0) e.types.push(t);
        var pv = L.preview(props[k], 40);
        if (e.values.indexOf(pv) < 0 && e.values.length < 4) e.values.push(pv);
      });
    }
    if (kit) {
      (Array.isArray(kit.examples) ? kit.examples : []).forEach(function (x) { visit(x && x.props); });
      (Array.isArray(kit.states) ? kit.states : []).forEach(function (x) { visit(x && x.props); });
    }
    return order.map(function (k) { return map[k]; }).sort(function (a, b) { return b.used - a.used || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
  };

  // ---------------------------------------------------------------------------------------------------------------------------
  // the component registry as the page needs it

  /** The groups in the order of the demo (a group nobody knows comes after them, alphabetically). */
  L.GROUP_ORDER = ['Core', 'Transit', 'Weather', 'News', 'Culture', 'Windows', 'Voice', 'Gesture'];
  L.NO_GROUP = 'Other';

  function text(v) { return typeof v === 'string' ? v : ''; }

  /**
   * One registry entry {name, kit} -> what the page shows:
   * {name, title, group, proposal, notes, examples: [{label, props}], states: [{name, props}], propsDoc, hasKit}.
   * Missing or odd metadata never throws: a component without kit gets its name as title, group 'Other' and no specimens.
   */
  L.describe = function (entry) {
    var name = String(entry && entry.name);
    var kit = entry && entry.kit && typeof entry.kit === 'object' ? entry.kit : null;
    var examples = [];
    var states = [];
    if (kit && Array.isArray(kit.examples)) {
      kit.examples.forEach(function (x, i) {
        if (x && typeof x === 'object') examples.push({ label: text(x.label) || 'Example ' + (i + 1), props: validProps(x.props) });
      });
    }
    if (kit && Array.isArray(kit.states)) {
      kit.states.forEach(function (x, i) {
        if (x && typeof x === 'object') states.push({ name: text(x.name) || 'state ' + (i + 1), props: validProps(x.props) });
      });
    }
    return {
      name: name,
      title: (kit && text(kit.title)) || name,
      group: (kit && text(kit.group)) || L.NO_GROUP,
      proposal: !!(kit && kit.proposal),
      notes: (kit && (text(kit.notes) || text(kit.description))) || '',
      examples: examples,
      states: states,
      propsDoc: kit && Array.isArray(kit.props) ? kit.props : null,
      hasKit: !!kit
    };
  };

  /** Everything a search can match, in one lower-case string. */
  L.haystack = function (d) {
    var bits = [d.name, d.title, d.group, d.notes, d.proposal ? 'added in demo proposal' : ''];
    d.examples.forEach(function (x) { bits.push(x.label); Object.keys(x.props).forEach(function (k) { bits.push(k); }); });
    d.states.forEach(function (x) { bits.push(x.name); });
    return bits.join(' ').toLowerCase();
  };

  /** Every word of the query must occur somewhere in the description (case-insensitive); an empty query matches everything. */
  L.matchesQuery = function (d, query) {
    var words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    var hay = L.haystack(d);
    return words.every(function (w) { return hay.indexOf(w) >= 0; });
  };

  /** {query, proposalOnly} -> {items (the descriptions that stay), hidden (how many went)}. */
  L.filterComponents = function (list, opts) {
    opts = opts || {};
    var items = list.filter(function (d) { return (!opts.proposalOnly || d.proposal) && L.matchesQuery(d, opts.query); });
    return { items: items, hidden: list.length - items.length };
  };

  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  /** Descriptions -> [{group, items}] in the order of GROUP_ORDER, then the other groups by name; inside a group by title. */
  L.groupComponents = function (list, order) {
    order = order || L.GROUP_ORDER;
    var groups = {};
    var names = [];
    list.forEach(function (d) {
      if (!groups[d.group]) { groups[d.group] = []; names.push(d.group); }
      groups[d.group].push(d);
    });
    function rank(g) {
      var at = order.indexOf(g);
      if (at >= 0) return [0, at, ''];
      if (g === L.NO_GROUP) return [2, 0, ''];
      return [1, 0, g.toLowerCase()];
    }
    names.sort(function (a, b) {
      var ra = rank(a);
      var rb = rank(b);
      return ra[0] - rb[0] || ra[1] - rb[1] || cmp(ra[2], rb[2]);
    });
    return names.map(function (g) {
      return { group: g, items: groups[g].slice().sort(function (a, b) { return cmp(a.title.toLowerCase(), b.title.toLowerCase()) || cmp(a.name, b.name); }) };
    });
  };

  // ---------------------------------------------------------------------------------------------------------------------------
  // layout and small things

  /** The scale at which `content` px fit into `avail` px, never above `max` (default 1) and never below 0.05. */
  L.fitScale = function (avail, content, max) {
    var cap = max === undefined ? 1 : max;
    if (!(content > 0) || !(avail > 0)) return cap > 0 ? Math.min(cap, 1) : 1;
    return clamp(avail / content, 0.05, cap);
  };

  /** The box a scaled specimen takes: {w, h} = (content + 2 * pad) * scale, rounded up to whole pixels. */
  L.frameSize = function (contentW, contentH, scale, pad) {
    var p = pad || 0;
    return { w: Math.ceil((contentW + 2 * p) * scale), h: Math.ceil((contentH + 2 * p) * scale) };
  };

  /** 'fit' | 100 | 50 -> label ('Fit', '100%', '50%'). */
  L.scaleLabel = function (mode) { return mode === 'fit' ? 'Fit' : String(mode) + '%'; };

  L.formatBytes = function (n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n < 10240 ? round(n / 1024, 1) : Math.round(n / 1024)) + ' kB';
    return round(n / (1024 * 1024), 1) + ' MB';
  };

  /** '#ui.pill' | '#colors' | '' -> 'ui.pill' | 'colors' | ''  (decoded, without the hash; a broken escape gives the raw text). */
  L.anchorFromHash = function (hash) {
    var s = String(hash || '').replace(/^#/, '');
    try { return decodeURIComponent(s); } catch (err) { return s; }
  };

  /** A string that can go into a data-qa value: lower case, letters, digits, dot, underscore, hyphen. */
  L.qaId = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, ''); };

  /** 'Route 42, first stop (Figma comp)' -> 'route-42-first-stop-figma-comp' */
  L.slug = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); };

  /**
   * Points of the CSS cubic-bezier(x1, y1, x2, y2) timing curve as [[time, progress], ...] (n + 1 points, time and progress 0..1 for a normal
   * easing), found by solving x(s) = time with a few Newton steps and a bisection fallback. Used to draw the easing curves of the motion section.
   */
  L.bezierPoints = function (x1, y1, x2, y2, n) {
    n = n || 24;
    function coord(a, b, s) { var u = 1 - s; return 3 * u * u * s * a + 3 * u * s * s * b + s * s * s; }
    function solve(x) {
      var lo = 0;
      var hi = 1;
      var s = x;
      for (var i = 0; i < 40; i++) {
        var cx = coord(x1, x2, s);
        if (Math.abs(cx - x) < 1e-6) break;
        if (cx < x) lo = s; else hi = s;
        s = (lo + hi) / 2;
      }
      return s;
    }
    var out = [];
    for (var k = 0; k <= n; k++) {
      var x = k / n;
      out.push([x, coord(y1, y2, solve(x))]);
    }
    return out;
  };

  /** 'cubic-bezier(0, 0, 0.58, 1)' | 'linear' | 'ease-out' -> [x1, y1, x2, y2] or null. */
  L.parseEasing = function (text) {
    var s = String(text || '').trim().toLowerCase();
    var named = { linear: [0, 0, 1, 1], ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] };
    if (has(named, s)) return named[s];
    var m = /^cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/.exec(s);
    return m ? [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), parseFloat(m[4])] : null;
  };

  /** 1.15 -> '115%' */
  L.percent = function (v) { return Math.round(v * 100) + '%'; };
})(window.AION);
