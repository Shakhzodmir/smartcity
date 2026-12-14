/**
 * UI Kit 12/12 (part 2): the accessibility sections.
 *   a11y-contrast   white text on the glass fills, windows, toast and the route / status colours (the values are read from the live tokens;
 *                   the translucent fills are worked out over the lightest part of every sky photo, day and night, as in the colour section)
 *   a11y-touch      the smallest interactive element of every component specimen, MEASURED from the specimens in the page (after the page is built),
 *                   in stage px. The table is filled by an after-render hook of kit-app.js.
 *   a11y-basics     focus ring, reduced motion (live state), language, text size, keyboard, landmarks: what the page and the demo do
 * Ratios are WCAG 2.x: text 4.5 (AA) / 7 (AAA), large text 3, non-text 3.
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var sections = (K.sections = K.sections || []);

  function h() { return A.dom.h.apply(null, arguments); }
  function t(key, vars) { return A.i18n.t(key, vars); }

  // ---------------------------------------------------------------------------------------------------------------------------
  // contrast

  /** [id, token, what]: white text on a translucent fill that lies over the sky. */
  var SKY_PAIRS = [
    ['glass', '--c-glass', 'kit.a11y.pair.glass'],
    ['glass-soft', '--c-glass-soft', 'kit.a11y.pair.glass-soft'],
    ['window', '--c-window', 'kit.a11y.pair.window'],
    ['toast', '--c-toast', 'kit.a11y.pair.toast'],
    ['overlay', '--c-overlay-dim', 'kit.a11y.pair.overlay']
  ];
  /** [id, background colour (token or hex), text colour (token or hex), what]: opaque pairs, the ratio is the same on every sky. */
  var FLAT_PAIRS = [
    ['route-red', '--c-route-red', '#ffffff', 'kit.a11y.pair.route-red'],
    ['route-green', '--c-route-green', '#ffffff', 'kit.a11y.pair.route-green'],
    ['route-blue', '--c-route-blue', '#ffffff', 'kit.a11y.pair.route-blue'],
    ['ok', '--c-ok', '#ffffff', 'kit.a11y.pair.ok'],
    ['warn', '--c-warn', '#ffffff', 'kit.a11y.pair.warn'],
    ['error', '--c-error', '#ffffff', 'kit.a11y.pair.error'],
    ['ink', '#ffffff', '--c-ink', 'kit.a11y.pair.ink']
  ];

  function resolve(ctx, ref) { return ref.charAt(0) === '#' ? ref : K.found.live(ctx, ref, 'day'); }

  function skyChips(ctx, token, night) {
    var F = K.found;
    var surface = F.live(ctx, token, night ? 'night' : 'day') || F.live(ctx, token, 'day');
    return h('ul', { class: 'kit-ratios', data: { tone: night ? 'night' : 'day' } }, F.WX.map(function (wx) {
      var r = F.contrastOnSky(ctx, surface, wx, night);
      return F.ratioChip(t('kit.wx.' + wx), r.worst, t('kit.a11y.worst.title', { band: r.band, typical: (Math.round(r.typical * 10) / 10).toFixed(1) }));
    }));
  }

  function buildContrast(ctx) {
    var U = K.ui;
    var F = K.found;
    var L = K.logic;
    var skyRows = SKY_PAIRS.map(function (p) {
      return { cells: [U.code(p[1]), t(p[2]), skyChips(ctx, p[1], false), skyChips(ctx, p[1], true)], data: { pair: p[0], kind: 'sky' } };
    });
    var flatRows = FLAT_PAIRS.map(function (p) {
      var bg = resolve(ctx, p[1]);
      var fg = resolve(ctx, p[2]);
      var ratio = L.contrast(fg, bg);
      return {
        cells: [U.code(p[1].charAt(0) === '#' ? p[2] + ' / ' + p[1] : p[1]), t(p[3]), h('ul', { class: 'kit-ratios' }, F.ratioChip(p[1].charAt(0) === '#' ? t('kit.a11y.ink.on') : t('kit.colors.white'), ratio))],
        data: { pair: p[0], kind: 'flat', ratio: String(Math.round(ratio * 100) / 100) }
      };
    });
    return U.section({ id: 'a11y-contrast', title: t('kit.sec.a11y-contrast'), intro: t('kit.a11y.contrast.intro') },
      U.note(t('kit.a11y.contrast.note')),
      U.subhead(t('kit.a11y.sky')),
      U.table({ qa: U.qa('a11y', 'sky'), head: [t('kit.a11y.col.token'), t('kit.a11y.col.use'), t('kit.day.day'), t('kit.day.night')], rows: skyRows, wide: true, rowHead: true }),
      U.subhead(t('kit.a11y.flat')),
      U.table({ qa: U.qa('a11y', 'flat'), head: [t('kit.a11y.col.token'), t('kit.a11y.col.use'), t('kit.a11y.col.ratio')], rows: flatRows, wide: true, rowHead: true }));
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // touch targets, measured

  var CONTROLS = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="option"], [role="checkbox"], [role="switch"], [role="radio"], [tabindex]:not([tabindex="-1"])';

  /** The smallest control of a specimen context: {n, w, h, el}. Hidden or empty elements (0 x 0) do not count. */
  function smallest(root) {
    var best = null;
    var n = 0;
    Array.prototype.forEach.call(root.querySelectorAll(CONTROLS), function (el) {
      var w = el.offsetWidth;
      var hh = el.offsetHeight;
      if (!w || !hh) return;
      n++;
      var side = Math.min(w, hh);
      if (!best || side < best.side) best = { side: side, w: w, h: hh, el: el };
    });
    return best ? { n: n, w: best.w, h: best.h, side: best.side } : { n: n, w: 0, h: 0, side: 0 };
  }

  /** Measure every component of the page. Returns [{name, n, w, h, side}] of the components that have controls, smallest first. */
  K.measureTouch = function (root) {
    var out = [];
    Array.prototype.forEach.call((root || document).querySelectorAll('.kit-comp[data-component]'), function (sec) {
      var best = null;
      var count = 0;
      Array.prototype.forEach.call(sec.querySelectorAll('.kit-spec .kit-ctx'), function (ctx) {
        var s = smallest(ctx);
        count += s.n;
        if (s.n && (!best || s.side < best.side)) best = s;
      });
      if (best) out.push({ name: sec.getAttribute('data-component'), n: count, w: best.w, h: best.h, side: best.side });
    });
    out.sort(function (a, b) { return a.side - b.side || (a.name < b.name ? -1 : 1); });
    return out;
  };

  function verdict(side) {
    var U = K.ui;
    if (side >= 44) return U.badge('ok', t('kit.a11y.touch.ok'));
    if (side >= 24) return U.badge('warn', t('kit.a11y.touch.warn'));
    return U.badge('bad', t('kit.a11y.touch.bad'));
  }

  function buildTouch() {
    var U = K.ui;
    return U.section({ id: 'a11y-touch', title: t('kit.sec.a11y-touch'), intro: t('kit.a11y.touch.intro') },
      U.note(t('kit.a11y.touch.note')),
      h('div', { class: 'kit-touch', attrs: { 'data-touch': 'pending' } }, h('p', { class: 'kit-touch__empty', text: t('kit.a11y.touch.wait') })));
  }

  function fillTouch() {
    var U = K.ui;
    var host = document.querySelector('#a11y-touch .kit-touch');
    if (!host) return;
    var list = K.measureTouch(document.querySelector('.kit-components') || document);
    var small = list.filter(function (x) { return x.side < 44; });
    var rows = list.map(function (x) {
      return { cells: [h('a', { class: 'kit-link', qa: U.qa('a11y', 'touch', x.name), attrs: { href: '#' + x.name }, text: x.name }), String(x.n), x.w + ' x ' + x.h + ' px', verdict(x.side)], data: { component: x.name, side: String(x.side) } };
    });
    A.dom.clear(host);
    host.setAttribute('data-touch', 'done');
    host.setAttribute('data-count', String(list.length));
    host.setAttribute('data-small', String(small.length));
    if (!rows.length) {
      host.appendChild(h('p', { class: 'kit-touch__empty', text: t('kit.a11y.touch.none') }));
      return;
    }
    host.appendChild(U.p(t('kit.a11y.touch.summary', { n: list.length, small: small.length }), 'kit-muted'));
    host.appendChild(U.table({ qa: U.qa('a11y', 'touch-table'), head: [t('kit.a11y.touch.component'), t('kit.a11y.touch.count'), t('kit.a11y.touch.smallest'), t('kit.a11y.touch.verdict')], rows: rows, wide: true }));
  }

  (K.afterRender = K.afterRender || []).push(fillTouch);

  // ---------------------------------------------------------------------------------------------------------------------------
  // basics

  function buildBasics() {
    var U = K.ui;
    var osReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var inApp = !!A.store.get('reduced');
    var qa = !!A.qa;
    var motionNow = A.motion && typeof A.motion.reduced === 'function' ? A.motion.reduced() : (osReduced || inApp || qa);
    function yes(v) { return t(v ? 'kit.a11y.yes' : 'kit.a11y.no'); }
    var items = [
      ['focus', U.badge('info', t('kit.a11y.focus.state')), t('kit.a11y.focus.text')],
      ['motion', U.badge(motionNow ? 'ok' : 'info', motionNow ? t('kit.a11y.motion.on') : t('kit.a11y.motion.off')), t('kit.a11y.motion.text', { os: yes(osReduced), app: yes(inApp), qa: yes(qa) })],
      ['lang', U.badge('info', A.store.get('lang')), t('kit.a11y.lang.text')],
      ['scale', U.badge('info', Math.round(A.store.get('textScale') * 100) + '%'), t('kit.a11y.scale.text')],
      ['keyboard', U.badge('info', t('kit.a11y.keyboard.state')), t('kit.a11y.keyboard.text')],
      ['landmarks', U.badge('info', t('kit.a11y.landmarks.state')), t('kit.a11y.landmarks.text')],
      ['names', U.badge('info', t('kit.a11y.names.state')), t('kit.a11y.names.text')]
    ];
    return U.section({ id: 'a11y-basics', title: t('kit.sec.a11y-basics'), intro: t('kit.a11y.basics.intro') },
      h('ul', { class: 'kit-check' }, items.map(function (it) {
        return h('li', { class: 'kit-check__item', data: { item: it[0] } },
          it[1], h('p', { class: 'kit-check__title', text: t('kit.a11y.' + it[0] + '.title') }), U.p(it[2], 'kit-check__text'));
      })));
  }

  sections.push({ id: 'a11y-contrast', group: 'accessibility', order: 10, titleKey: 'kit.sec.a11y-contrast', build: buildContrast });
  sections.push({ id: 'a11y-touch', group: 'accessibility', order: 20, titleKey: 'kit.sec.a11y-touch', build: buildTouch });
  sections.push({ id: 'a11y-basics', group: 'accessibility', order: 30, titleKey: 'kit.sec.a11y-basics', build: buildBasics });
})(window.AION);
