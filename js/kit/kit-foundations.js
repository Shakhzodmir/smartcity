/**
 * UI Kit 7/12: foundations, part 1 - colours, gradients, the skies, type. (Part 2: kit-metrics.js, part 3: kit-motion.js.)
 * Names, usage notes and PROPOSAL flags come from the manifest (css/tokens.css parsed by tools/build-kit-manifest.mjs); every VALUE shown is read from
 * the live page (getComputedStyle), so a change of tokens.css shows at once. The contrast numbers are WCAG 2.x ratios of white text over the glass
 * over the lightest part of the sky photos (measured in kit-skies.js). The text shadow the demo adds to its titles is NOT counted.
 *
 *   AION.kit.found   shared helpers of the foundation sections (tokens of a kind, live values, the token card, contrast of a surface on a sky)
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var F = (K.found = {});
  var sections = (K.sections = K.sections || []);

  function h() { return A.dom.h.apply(null, arguments); }
  function t(key, vars) { return A.i18n.t(key, vars); }

  // ---------------------------------------------------------------------------------------------------------------------------
  // helpers shared by the foundation sections

  /** The tokens of the manifest of one kind (or of several), in the order of the file. */
  F.tokens = function (kinds) {
    var list = Array.isArray(kinds) ? kinds : [kinds];
    return ((K.manifest && K.manifest.tokens) || []).filter(function (x) { return list.indexOf(x.kind) >= 0; });
  };

  /** The live value of a token by day ('day', default), by night, or in :root ('root'). */
  F.live = function (ctx, name, mode) { return ((ctx.tokens || {})[mode || 'day'] || {})[name] || ''; };

  /** The night value when it differs from the day value, else ''. */
  F.nightValue = function (ctx, name) {
    var d = F.live(ctx, name, 'day');
    var n = F.live(ctx, name, 'night');
    return n && n !== d ? n : '';
  };

  /** name + copy button + PROPOSAL badge. */
  F.tokenHead = function (tok) {
    var U = K.ui;
    return h('div', { class: 'kit-token__head' }, U.code(tok.name),
      U.copyButton({ qa: U.qa('token', 'copy', tok.name), label: t('kit.copy.name', { name: tok.name }), text: tok.name, short: true }),
      tok.proposal ? U.proposalBadge() : null);
  };

  /** One card: sample, head, value (and the night value), usage. `extra` is appended at the end. */
  F.tokenCard = function (ctx, tok, sample, extra) {
    var U = K.ui;
    var value = F.live(ctx, tok.name, 'day');
    var night = F.nightValue(ctx, tok.name);
    return h('li', { class: 'kit-token', data: { token: tok.name, proposal: tok.proposal ? '1' : '0', kind: tok.kind } },
      sample,
      F.tokenHead(tok),
      h('p', { class: 'kit-token__value' }, U.code(value || tok.value)),
      night ? h('p', { class: 'kit-token__value kit-token__value--night' }, h('span', { class: 'kit-token__tag', text: t('kit.day.night') }), ' ', U.code(night)) : null,
      tok.usage ? h('p', { class: 'kit-token__usage', attrs: { lang: 'en' }, text: tok.usage.replace(/^PROPOSAL:?\s*/i, '') }) : null,
      extra || null);
  };

  F.grid = function (cards, cls) {
    return h('ul', { class: ['kit-tokens', cls || ''] }, cards);
  };

  /** Group heading texts of the token file ("colours", "radius", ...) come out of the manifest as they are written there. */
  F.groupBy = function (list) {
    var order = [];
    var map = {};
    list.forEach(function (x) {
      var g = x.group || '';
      if (!map[g]) { map[g] = []; order.push(g); }
      map[g].push(x);
    });
    return order.map(function (g) { return { group: g, items: map[g] }; });
  };

  function skyTints(ctx) {
    return { rain: F.live(ctx, '--g-sky-rain', 'root'), storm: F.live(ctx, '--g-sky-storm', 'root') };
  }

  /**
   * White text on `surface` (a colour with or without alpha) over one sky mode: {worst, typical, band}.
   * worst = the smallest ratio over the six bands with the LIGHTEST 5 % colour of the band behind; typical = the same with the mean colour.
   */
  F.contrastOnSky = function (ctx, surface, mode, night) {
    var L = K.logic;
    var S = K.skies;
    var surf = L.parseColor(surface);
    var opts = { night: !!night, tints: skyTints(ctx), nightOverlay: F.live(ctx, '--g-sky-night', 'root') };
    var worst = { ratio: Infinity, band: '' };
    var typical = Infinity;
    S.BANDS.forEach(function (b) {
      var light = L.compositeOver(surf, S.region(mode, b, 'light', opts));
      var mean = L.compositeOver(surf, S.region(mode, b, 'mean', opts));
      var rl = L.contrast('#ffffff', light);
      var rm = L.contrast('#ffffff', mean);
      if (rl < worst.ratio) worst = { ratio: rl, band: b.id };
      if (rm < typical) typical = rm;
    });
    return { worst: worst.ratio, typical: typical, band: worst.band };
  };
  F.WX = ['clear', 'snow', 'overcast', 'rain', 'storm'];

  function ratioChip(label, ratio, title) {
    var U = K.ui;
    return h('li', { class: 'kit-ratio', attrs: { title: title || '' }, data: { grade: K.logic.grade(ratio) } },
      h('span', { class: 'kit-ratio__label', text: label }), h('span', { class: 'kit-ratio__n', text: (Math.round(ratio * 10) / 10).toFixed(1) }), U.gradeBadge(ratio));
  }
  F.ratioChip = ratioChip;

  function isFillColour(name) {
    return !/^--c-(white|line|line-mid|line-faint|track|focus)$/.test(name);
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // colours

  function buildColors(ctx) {
    var U = K.ui;
    var L = K.logic;
    var cols = F.tokens('color').concat(F.tokens('gradient').filter(function (x) { return L.parseColor(F.live(ctx, x.name, 'day') || x.value); }));
    var cards = cols.map(function (tok) {
      var value = F.live(ctx, tok.name, 'day') || tok.value;
      var c = L.parseColor(value);
      var sample = h('div', { class: 'kit-swatch', style: { '--kit-sw': value }, attrs: { role: 'img', 'aria-label': tok.name + ' ' + value } });
      var extra = null;
      if (c && isFillColour(tok.name)) {
        if (c.a < 1) {
          extra = h('ul', { class: 'kit-ratios', attrs: { 'aria-label': t('kit.colors.contrast.label', { name: tok.name }) } }, F.WX.map(function (wx) {
            var r = F.contrastOnSky(ctx, c, wx, false);
            return ratioChip(t('kit.wx.' + wx), r.worst, t('kit.colors.contrast.title', { wx: t('kit.wx.' + wx), worst: r.worst.toFixed(2), typical: r.typical.toFixed(2), band: r.band }));
          }));
        } else {
          extra = h('ul', { class: 'kit-ratios', attrs: { 'aria-label': t('kit.colors.contrast.label', { name: tok.name }) } }, ratioChip(t('kit.colors.white'), L.contrast('#ffffff', c)));
        }
      }
      return F.tokenCard(ctx, tok, sample, extra);
    });
    var groups = F.groupBy(cols);
    var body = groups.map(function (g) { return F.grid(g.items.map(function (x) { return cards[cols.indexOf(x)]; })); });
    return U.section({ id: 'colors', title: t('kit.sec.colors'), intro: t('kit.colors.intro') },
      U.note(t('kit.colors.note')),
      body,
      U.p(t('kit.colors.night'), 'kit-muted'));
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // gradients

  function buildGradients(ctx) {
    var U = K.ui;
    var L = K.logic;
    var list = F.tokens('gradient').filter(function (x) { return !L.parseColor(F.live(ctx, x.name, 'day') || x.value); });
    var cards = list.map(function (tok) {
      var value = F.live(ctx, tok.name, 'day') || tok.value;
      var grad = L.parseGradient(value);
      var sample = h('div', { class: 'kit-swatch kit-swatch--gradient', style: { '--kit-sw': value }, attrs: { role: 'img', 'aria-label': tok.name } });
      var stops = grad ? h('ul', { class: 'kit-stops', attrs: { 'aria-label': t('kit.gradients.stops') } }, grad.stops.map(function (s) {
        return h('li', { class: 'kit-stop' }, h('span', { class: 'kit-dot', style: { '--kit-sw': L.hex(s.color) } }), U.code(L.hex(s.color) + ' ' + Math.round(s.pos * 100) + '%'));
      })) : null;
      return F.tokenCard(ctx, tok, sample, stops);
    });
    var logo = h('li', { class: 'kit-token', data: { token: 'brand-gradient', proposal: '0', kind: 'gradient' } },
      h('div', { class: 'kit-swatch kit-swatch--gradient', style: { '--kit-sw': 'linear-gradient(90deg, #00a3ff, #00d3ed)' }, attrs: { role: 'img', 'aria-label': t('kit.gradients.brand') } }),
      h('div', { class: 'kit-token__head' }, h('strong', { text: t('kit.gradients.brand') })),
      h('p', { class: 'kit-token__value' }, U.code('linear-gradient(90deg, #00a3ff, #00d3ed)')),
      h('p', { class: 'kit-token__usage', text: t('kit.gradients.brand.usage') }));
    return U.section({ id: 'gradients', title: t('kit.sec.gradients'), intro: t('kit.gradients.intro') }, F.grid(cards.concat([logo])));
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // the skies

  function skyTile(sky, tone) {
    return h('li', { class: 'kit-skytile', data: { sky: sky, tone: tone } },
      h('div', { class: 'kit-skytile__pic', attrs: { role: 'img', 'aria-label': t('kit.wx.' + sky) + ' / ' + t('kit.day.' + tone) } }, K.frame.backdropLayers()),
      h('p', { class: 'kit-skytile__cap' }, h('strong', { text: t('kit.wx.' + sky) }), ' ', h('span', { class: 'kit-muted', text: t('kit.day.' + tone) })));
  }

  function buildSkies(ctx) {
    var U = K.ui;
    var L = K.logic;
    var S = K.skies;
    var files = S.FILES;
    var assets = (K.manifest && K.manifest.assets) || [];
    function info(path) { return assets.filter(function (a) { return a.path === path; })[0]; }
    var rows = F.WX.map(function (wx) {
      var photo = S.photoOf(wx);
      var a = info(files[photo]);
      return [
        h('strong', { text: t('kit.wx.' + wx) }),
        U.code(files[photo]),
        a ? a.w + ' x ' + a.h + ', ' + L.formatBytes(a.bytes) : '',
        wx === 'rain' ? U.code('--g-sky-rain') : wx === 'storm' ? U.code('--g-sky-storm') : '-'
      ];
    });
    var samples = S.BANDS.map(function (b) {
      return {
        cells: [U.code(b.id), ['clear', 'snow', 'overcast'].map(function (sky) {
          var pair = S.SAMPLES[sky][b.id];
          return h('span', { class: 'kit-pair' }, h('span', { class: 'kit-dot', style: { '--kit-sw': pair[0] } }), h('span', { class: 'kit-dot', style: { '--kit-sw': pair[1] } }), ' ', U.code(pair[0] + ' / ' + pair[1]));
        })].reduce(function (acc, x) { return acc.concat(x); }, [])
      };
    });
    return U.section({ id: 'skies', title: t('kit.sec.skies'), intro: t('kit.skies.intro') },
      h('ul', { class: 'kit-skytiles', attrs: { 'aria-label': t('kit.skies.day') } }, F.WX.map(function (wx) { return skyTile(wx, 'day'); })),
      h('ul', { class: 'kit-skytiles', attrs: { 'aria-label': t('kit.skies.night') } }, F.WX.map(function (wx) { return skyTile(wx, 'night'); })),
      U.p(t('kit.skies.night.note', { token: '--g-sky-night', value: F.live(ctx, '--g-sky-night', 'root') }), 'kit-muted'),
      U.table({ qa: U.qa('skies', 'files'), head: [t('kit.skies.mode'), t('kit.skies.file'), t('kit.skies.size'), t('kit.skies.tint')], rows: rows }),
      U.subhead(t('kit.skies.samples')),
      U.p(t('kit.skies.samples.note'), 'kit-muted'),
      U.table({ qa: U.qa('skies', 'samples'), head: [t('kit.skies.band'), 'clear (mean / light)', 'snow (mean / light)', 'overcast (mean / light)'], rows: samples, wide: true }));
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // type

  function buildType(ctx) {
    var U = K.ui;
    var stacks = F.tokens('font');
    var sizes = F.tokens('fontSize');
    var figmaFont = ['Agency', 'FB'].join(' ');
    var stackRows = stacks.map(function (tok) {
      return [U.code(tok.name), U.code(F.live(ctx, tok.name, 'root') || tok.value), h('span', { attrs: { lang: 'en' }, text: tok.usage || '' })];
    });
    var scaleRows = sizes.map(function (tok) {
      var rootV = F.live(ctx, tok.name, 'root') || tok.value;
      var stageV = F.live(ctx, tok.name, 'day');
      var cell = h('div', { class: 'kit-type__sample', style: { '--kit-fs': 'var(' + tok.name + ')' } },
        h('span', { class: 'kit-type__ko', text: t('kit.type.sample.ko') }), ' ', h('span', { class: 'kit-type__en', text: t('kit.type.sample.en') }));
      return h('li', { class: 'kit-type__row', data: { token: tok.name } },
        h('div', { class: 'kit-type__meta' }, F.tokenHead(tok), h('p', { class: 'kit-token__value' }, U.code(rootV), stageV && stageV !== rootV ? [' ', h('span', { class: 'kit-muted', text: t('kit.type.stage') }), ' ', U.code(stageV)] : null)),
        cell);
    });
    return U.section({ id: 'typography', title: t('kit.sec.typography'), intro: t('kit.type.intro') },
      U.note(t('kit.type.honest', { stand: 'Barlow Condensed', figma: figmaFont })),
      U.table({ qa: U.qa('type', 'stacks'), head: [t('kit.type.token'), t('kit.type.stack'), t('kit.type.usage')], rows: stackRows, wide: true, rowHead: true }),
      U.subhead(t('kit.type.weights')),
      h('div', { class: 'kit-weights' },
        h('p', { class: 'kit-weights__row kit-weights__row--400' }, h('span', { class: 'kit-token__tag', text: '400' }), ' ', t('kit.type.sample.en'), ' / ', t('kit.type.sample.ko')),
        h('p', { class: 'kit-weights__row kit-weights__row--700' }, h('span', { class: 'kit-token__tag', text: '700' }), ' ', t('kit.type.sample.en'), ' / ', t('kit.type.sample.ko'))),
      U.subhead(t('kit.type.scale')),
      U.p(t('kit.type.scale.note'), 'kit-muted'),
      h('ul', { class: 'kit-type', attrs: { 'aria-label': t('kit.type.scale') } }, scaleRows),
      U.subhead(t('kit.type.hangul')),
      U.p(t('kit.type.hangul.note'), 'kit-muted'),
      h('p', { class: 'kit-hangul', attrs: { lang: 'ko' }, text: t('kit.type.hangul.sample') }));
  }

  sections.push({ id: 'colors', group: 'foundations', order: 10, titleKey: 'kit.sec.colors', build: buildColors });
  sections.push({ id: 'gradients', group: 'foundations', order: 20, titleKey: 'kit.sec.gradients', build: buildGradients });
  sections.push({ id: 'skies', group: 'foundations', order: 30, titleKey: 'kit.sec.skies', build: buildSkies });
  sections.push({ id: 'typography', group: 'foundations', order: 40, titleKey: 'kit.sec.typography', build: buildType });
})(window.AION);
