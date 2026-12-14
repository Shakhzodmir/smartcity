/**
 * UI Kit 9/12: foundations, part 3 - motion (durations and easing with replay demos), the glass utility, the focus ring.
 * The replays use AION.motion.animate, which does nothing (and says so) when motion is reduced: the in-app switch of the top bar, the
 * operating system setting, or QA mode. Each replay row carries data-plays (how often it ran) and data-motion (playing, done, reduced).
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var sections = (K.sections = K.sections || []);

  function h() { return A.dom.h.apply(null, arguments); }
  function t(key, vars) { return A.i18n.t(key, vars); }

  // ---------------------------------------------------------------------------------------------------------------------------
  // motion

  var DUR_USE = { instant: 'kit.motion.use.instant', fast: 'kit.motion.use.fast', base: 'kit.motion.use.base', slow: 'kit.motion.use.slow', progress: 'kit.motion.use.progress' };

  function milliseconds(text) {
    var m = /^\s*([\d.]+)\s*(ms|s)\s*$/.exec(String(text || ''));
    if (!m) return 0;
    return m[2] === 's' ? parseFloat(m[1]) * 1000 : parseFloat(m[1]);
  }

  function setMotionState(row, state) {
    row.setAttribute('data-motion', state);
    var note = row.querySelector('.kit-motion__note');
    if (note) note.textContent = state === 'reduced' ? t('kit.motion.reduced') : state === 'playing' ? t('kit.motion.playing') : state === 'done' ? t('kit.motion.done') : '';
  }

  /** Move every ball of the row along its track in `ms` with `easing`; reduced motion skips the movement and says so. */
  function replay(row, ms, easing) {
    row.setAttribute('data-plays', String(Number(row.getAttribute('data-plays') || 0) + 1));
    var balls = A.dom.qsa('.kit-motion__ball', row);
    if (A.motion.reduced()) { setMotionState(row, 'reduced'); return; }
    if (ms <= 0) { setMotionState(row, 'done'); return; }
    setMotionState(row, 'playing');
    var pending = balls.length;
    balls.forEach(function (ball) {
      var track = ball.parentNode;
      var dist = Math.max(0, track.clientWidth - ball.offsetWidth);
      var easeName = ball.getAttribute('data-ease');
      var ease = (easeName && A.motion.ease[easeName]) || easing;
      A.motion.animate(ball, [{ transform: 'translateX(0)' }, { transform: 'translateX(' + dist + 'px)' }], { duration: ms, easing: ease }).then(function () {
        pending--;
        if (!pending) setMotionState(row, 'done');
      });
    });
  }

  function motionRow(ctx, tok) {
    var U = K.ui;
    var id = tok.name.replace(/^--dur-/, '');
    var live = K.found.live(ctx, tok.name, 'day') || tok.value;
    var ms = milliseconds(live);
    var easing = K.found.live(ctx, '--ease-out', 'day') || A.motion.ease.out;
    var row = h('li', { class: 'kit-motion', data: { token: tok.name, ms: String(ms), plays: '0', motion: 'idle' } },
      h('div', { class: 'kit-motion__meta' }, K.found.tokenHead(tok),
        h('p', { class: 'kit-token__value' }, U.code(live), ' ', h('span', { class: 'kit-muted', text: DUR_USE[id] ? t(DUR_USE[id]) : (tok.usage || '') }))),
      h('div', { class: 'kit-motion__demo' },
        h('div', { class: 'kit-motion__track' }, h('span', { class: 'kit-motion__ball' })),
        h('button', { class: 'kit-btn', qa: U.qa('motion', 'replay', id), attrs: { type: 'button', 'aria-label': t('kit.motion.replay.label', { name: tok.name }) }, on: { click: function () { replay(row, ms, easing); } } }, t('kit.motion.replay'))),
      h('p', { class: 'kit-motion__note kit-muted', attrs: { role: 'status' } }));
    return row;
  }

  function easingPlot(name, easing) {
    var L = K.logic;
    var pts = L.parseEasing(easing);
    var path = '';
    if (pts) {
      path = L.bezierPoints(pts[0], pts[1], pts[2], pts[3], 24).map(function (p, i) { return (i ? 'L' : 'M') + (4 + p[0] * 92).toFixed(1) + ' ' + (96 - p[1] * 92).toFixed(1); }).join(' ');
    }
    return h('figure', { class: 'kit-ease', data: { ease: name } },
      h('svg', { class: 'kit-ease__plot', attrs: { viewBox: '0 0 100 100', role: 'img', 'aria-label': name + ' ' + easing } },
        h('svg:rect', { attrs: { x: 4, y: 4, width: 92, height: 92, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.3' } }),
        h('svg:path', { attrs: { d: path, fill: 'none', stroke: 'currentColor', 'stroke-width': '3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } })),
      h('figcaption', { class: 'kit-ease__cap' }, h('strong', { text: name }), ' ', K.ui.code(easing)));
  }

  function buildMotion(ctx) {
    var U = K.ui;
    var F = K.found;
    var rows = F.tokens('duration').map(function (tok) { return motionRow(ctx, tok); });
    var ease = A.motion.ease;
    var easeRow = h('li', { class: 'kit-motion kit-motion--ease', data: { plays: '0', motion: 'idle' } },
      h('div', { class: 'kit-motion__meta' }, h('p', { class: 'kit-token__value' }, h('strong', { text: t('kit.motion.easing') }), ' ', h('span', { class: 'kit-muted', text: t('kit.motion.easing.note') }))),
      h('div', { class: 'kit-motion__demo' },
        h('div', { class: 'kit-motion__tracks' }, Object.keys(ease).map(function (name) {
          return h('div', { class: 'kit-motion__track' }, h('span', { class: 'kit-motion__ball', data: { ease: name } }), h('span', { class: 'kit-motion__tracklabel', text: name }));
        })),
        h('button', { class: 'kit-btn', qa: U.qa('motion', 'replay', 'easing'), attrs: { type: 'button', 'aria-label': t('kit.motion.replay.label', { name: 'AION.motion.ease' }) }, on: { click: function () { replay(easeRow, 1400, ease.out); } } }, t('kit.motion.replay'))),
      h('p', { class: 'kit-motion__note kit-muted', attrs: { role: 'status' } }));
    var easeToken = F.tokens('easing')[0];
    return U.section({ id: 'motion', title: t('kit.sec.motion'), intro: t('kit.motion.intro') },
      U.note(t('kit.motion.reduced.note')),
      h('ul', { class: 'kit-motions', attrs: { 'aria-label': t('kit.sec.motion') } }, rows, easeRow),
      U.subhead(t('kit.motion.curves')),
      easeToken ? h('p', { class: 'kit-muted' }, U.code(easeToken.name), ' = ', U.code(F.live(ctx, easeToken.name, 'day') || easeToken.value)) : null,
      h('div', { class: 'kit-eases' }, Object.keys(ease).map(function (name) { return easingPlot(name, ease[name]); })));
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // the glass utility

  var GLASS_MODS = [
    { cls: 'ui-glass', key: 'base', props: { radius: 20, text: 'ui-glass' } },
    { cls: 'ui-glass--blur', key: 'blur', props: { radius: 20, blur: true, text: 'blur' } },
    { cls: 'ui-glass--soft', key: 'soft', props: { radius: 20, soft: true, text: 'soft' } },
    { cls: 'ui-glass--thick', key: 'thick', props: { radius: 20, thick: true, text: 'thick' } },
    { cls: 'ui-glass--mid', key: 'mid', props: { radius: 20, mid: true, text: 'mid' } },
    { cls: 'ui-glass--r14', key: 'r14', props: { radius: 14, text: 'r14' } },
    { cls: 'ui-glass--r16', key: 'r16', props: { radius: 16, text: 'r16' } },
    { cls: 'ui-glass--r20', key: 'r20', props: { radius: 20, text: 'r20' } },
    { cls: 'ui-glass--r22', key: 'r22', props: { radius: 22, text: 'r22' } },
    { cls: 'ui-glass--round', key: 'round', props: { round: true, text: 'round' } }
  ];

  function buildGlass() {
    var U = K.ui;
    var F = K.frame;
    var app = K.app;
    var box = F.stagebox({ backdrop: 'page', scale: 'fit' });
    GLASS_MODS.forEach(function (m) {
      var props = {};
      Object.keys(m.props).forEach(function (k) { props[k] = m.props[k]; });
      props.class = 'kit-glassdemo';
      F.add(box, F.specimen('ui.glass', props, { label: m.cls, code: true, kind: 'example' }).figure);
    });
    var rows = GLASS_MODS.map(function (m) { return [U.code('.' + m.cls), t('kit.glass.mod.' + m.key)]; });
    var current = (app && app.scope && app.scope.getAttribute('data-fx')) || 'high';
    var fxButtons = ['high', 'low', 'off'].map(function (mode) {
      return h('button', {
        class: 'kit-btn kit-seg__btn',
        qa: U.qa('fx', mode),
        attrs: { type: 'button', 'aria-pressed': current === mode ? 'true' : 'false', 'data-fx': mode },
        text: t('kit.fx.' + mode),
        on: {
          click: function () {
            if (app && app.scope) app.scope.setAttribute('data-fx', mode);
            fxButtons.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-fx') === mode ? 'true' : 'false'); });
          }
        }
      });
    });
    return U.section({ id: 'glass', title: t('kit.sec.glass'), intro: t('kit.glass.intro') },
      h('div', { class: 'kit-comp__bar' },
        h('div', { class: 'kit-field' }, h('span', { class: 'kit-field__label', text: t('kit.glass.quality') }), h('div', { class: 'kit-seg', attrs: { role: 'group', 'aria-label': t('kit.glass.quality') } }, fxButtons)),
        h('p', { class: 'kit-muted kit-glass__quality', text: t('kit.glass.quality.note') })),
      box,
      U.subhead(t('kit.glass.mods')),
      U.table({ qa: U.qa('glass', 'mods'), head: [t('kit.glass.class'), t('kit.glass.effect')], rows: rows }));
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // the focus ring

  function buildFocus(ctx) {
    var U = K.ui;
    var L = K.logic;
    var S = K.skies;
    var F = K.found;
    var ring = F.live(ctx, '--c-focus', 'day') || '#ffe066';
    var ringC = L.parseColor(ring);
    var rows = F.WX.map(function (wx) {
      var cells = [false, true].map(function (night) {
        var opts = { night: night, tints: { rain: F.live(ctx, '--g-sky-rain', 'root'), storm: F.live(ctx, '--g-sky-storm', 'root') }, nightOverlay: F.live(ctx, '--g-sky-night', 'root') };
        var worst = Infinity;
        var typical = Infinity;
        S.BANDS.forEach(function (b) {
          worst = Math.min(worst, L.contrast(ringC, S.region(wx, b, 'light', opts)));
          typical = Math.min(typical, L.contrast(ringC, S.region(wx, b, 'mean', opts)));
        });
        return h('span', { class: 'kit-ratio-pair' }, F.ratioChip(t('kit.focus.worst'), worst), F.ratioChip(t('kit.focus.typical'), typical));
      });
      return [h('strong', { text: t('kit.wx.' + wx) }), cells[0], cells[1]];
    });
    return U.section({ id: 'focus', title: t('kit.sec.focus'), intro: t('kit.focus.intro') },
      U.note(t('kit.focus.rule')),
      h('div', { class: 'kit-focusdemo' },
        h('button', { class: 'kit-btn kit-btn--solid', qa: U.qa('focus', 'demo'), attrs: { type: 'button' }, text: t('kit.focus.live') }),
        h('span', { class: 'kit-focusdemo__forced kit-force-focus', attrs: { 'aria-hidden': 'true' }, text: t('kit.focus.forced') }),
        U.code('outline: 4px solid ' + ring + '; outline-offset: 4px;')),
      U.subhead(t('kit.focus.contrast')),
      U.p(t('kit.focus.contrast.note'), 'kit-muted'),
      U.table({ qa: U.qa('focus', 'contrast'), head: [t('kit.skies.mode'), t('kit.day.day'), t('kit.day.night')], rows: rows, wide: true }));
  }

  sections.push({ id: 'motion', group: 'foundations', order: 100, titleKey: 'kit.sec.motion', build: buildMotion });
  sections.push({ id: 'glass', group: 'foundations', order: 110, titleKey: 'kit.sec.glass', build: buildGlass });
  sections.push({ id: 'focus', group: 'foundations', order: 120, titleKey: 'kit.sec.focus', build: buildFocus });
})(window.AION);
