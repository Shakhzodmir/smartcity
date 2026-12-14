/**
 * Weather area components 4/4: the six tiles of the bottom panel and the moon drawing.
 *
 *   wx.bottomTile  props: {variant: 'precip' | 'umbrella' | 'sunset' | 'sunrise' | 'moon' | 'pressure', pressed, ariaLabel, qa, onClick, class, ...variant props}
 *       precip    {label, value, mm}              rain cloud icon, label + value (Regular 36) and a bar of five segments, one per millimetre
 *       umbrella  {valueText, pct}                umbrella icon, the figure in Afacad Bold 48 and a track filled to pct %
 *       sunset    {label, time}                   half sun going down, "일몰 17:47" (Regular 36)
 *       sunrise   {label, time}                   half sun coming up, "일출 06:47"
 *       moon      {phase (0..1), lines: [name, toFull, days]}   the moon drawn for the phase, three lines of text (Regular 32)
 *       pressure  {label, value}                  gauge icon, label (Regular 36) and value (Bold 36)
 *   Figma: tiles 407 x 215 in three columns, radius 21.903, border 2.92 #ffffffbf (the sun column: radius 19.918, border 2.656), blur 7.3 / 6.64.
 *   A button: a click shows the detail of the tile in the current-conditions block, a second click returns (PROPOSAL).
 *   `wxUpdate(patch)` changes the props in place.
 *
 *   wx.moonGlyph   props: {phase (0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter), size = 102}. Seen from the northern hemisphere: the lit side is on the right while the moon waxes.
 *                  Figma draws one fixed waxing crescent; the other phases are drawn in the same style (PROPOSAL).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var W = A.wxUi;

  // ---- wx.moonGlyph ----------------------------------------------------------------------------------------------------------------
  var R = 44.4989; // the dark / lit disc inside the black ring of the Figma icon (102 x 102, ring radius 48.1978, stroke 5.604)
  var C = 51;

  /** SVG path of the lit part of the moon for a phase (0..1). */
  function litPath(phase) {
    var p = ((phase % 1) + 1) % 1;
    var c = Math.cos(2 * Math.PI * p);
    var rx = (R * Math.abs(c)).toFixed(3);
    var top = C - R;
    var bottom = C + R;
    var d;
    if (p <= 0.5) {
      // waxing: lit on the right; the terminator bulges right of the middle until the first quarter, left of it afterwards
      d = 'M' + C + ' ' + top + 'A' + R + ' ' + R + ' 0 0 1 ' + C + ' ' + bottom + 'A' + rx + ' ' + R + ' 0 0 ' + (p < 0.25 ? 0 : 1) + ' ' + C + ' ' + top + 'Z';
    } else {
      // waning: lit on the left; the terminator bulges right of the middle until the last quarter, left of it afterwards
      d = 'M' + C + ' ' + top + 'A' + R + ' ' + R + ' 0 0 0 ' + C + ' ' + bottom + 'A' + rx + ' ' + R + ' 0 0 ' + (p < 0.75 ? 0 : 1) + ' ' + C + ' ' + top + 'Z';
    }
    return d;
  }

  A.ui.register('wx.moonGlyph', {
    build: function (p) {
      var size = p.size > 0 ? p.size : 102;
      var lit = h('svg:path', { class: 'wx-moon__lit', attrs: { fill: '#D9D9D9' } });
      var svg = h('svg', { class: ['wx-moon', p.class], qa: p.qa, attrs: { viewBox: '0 0 102 102', width: size, height: size, 'aria-hidden': 'true', focusable: 'false' } },
        h('svg:circle', { attrs: { cx: C, cy: C, r: 48.1978, fill: '#D9D9D9', stroke: '#000', 'stroke-width': 5.60442 } }),
        h('svg:circle', { attrs: { cx: C, cy: C, r: R, fill: '#000' } }),
        lit);
      svg.wxUpdate = function (patch) {
        if (!patch || patch.phase === undefined) return;
        var ph = Number(patch.phase);
        var d = isFinite(ph) ? litPath(ph) : '';
        lit.setAttribute('d', d);
        svg.setAttribute('data-phase', isFinite(ph) ? ph.toFixed(3) : '');
      };
      svg.wxUpdate({ phase: p.phase === undefined ? 0.5 : p.phase });
      return svg;
    },
    kit: {
      group: 'Weather',
      title: 'Moon phase drawing',
      proposal: true,
      notes: 'Drawn for any phase from the date. Figma has one fixed waxing crescent (the "waxing crescent" example); the other phases follow the same style.',
      examples: [
        { label: 'new', props: { phase: 0 } },
        { label: 'waxing crescent (Figma)', props: { phase: 0.1 } },
        { label: 'first quarter', props: { phase: 0.25 } },
        { label: 'waxing gibbous', props: { phase: 0.38 } },
        { label: 'full', props: { phase: 0.5 } },
        { label: 'waning gibbous', props: { phase: 0.62 } },
        { label: 'last quarter', props: { phase: 0.75 } },
        { label: 'waning crescent', props: { phase: 0.9 } }
      ],
      states: []
    }
  });

  // ---- wx.bottomTile ---------------------------------------------------------------------------------------------------------------
  var VARIANTS = ['precip', 'umbrella', 'sunset', 'sunrise', 'moon', 'pressure'];

  function span(cls) { return h('span', { class: cls }); }

  function buildPrecip() {
    var label = span('wx-bt__label');
    var value = span('wx-bt__value');
    var cells = [];
    var fills = [];
    for (var i = 0; i < 5; i++) {
      var fill = span('wx-seg__fill');
      fills.push(fill);
      cells.push(h('span', { class: 'wx-seg__cell' }, fill));
    }
    return {
      nodes: [
        h('span', { class: 'wx-bt__icon wx-bt__icon--precip' }, W.img('wx-bt__cloud', 'assets/wx/wx-precip-cloud.svg'), W.img('wx-bt__rain', 'assets/wx/wx-precip-rain.svg')),
        h('span', { class: 'wx-bt__block wx-bt__block--precip' }, h('span', { class: 'wx-bt__pair' }, label, value), h('span', { class: 'wx-seg' }, cells))
      ],
      update: function (p) {
        W.setText(label, p.label);
        W.setText(value, p.value);
        var f = W.precipSegments(p.mm);
        for (var k = 0; k < 5; k++) fills[k].style.setProperty('--wx-f', String(f[k]));
      }
    };
  }

  function buildUmbrella() {
    var big = span('wx-bt__big');
    var fill = span('wx-track__fill');
    return {
      nodes: [
        h('span', { class: 'wx-bt__icon wx-bt__icon--umbrella' }, W.img('wx-bt__img', 'assets/wx/wx-umbrella.svg')),
        h('span', { class: 'wx-bt__block wx-bt__block--umbrella' }, big, h('span', { class: 'wx-track' }, fill))
      ],
      update: function (p) {
        W.setText(big, p.valueText);
        var pct = Number(p.pct);
        fill.style.setProperty('--wx-p', String(isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0));
      }
    };
  }

  function buildSun(kind) {
    var label = span('wx-bt__sunlabel');
    return {
      nodes: [
        h('span', { class: 'wx-bt__sun wx-bt__sun--' + kind }, W.img('wx-bt__img', 'assets/wx/wx-' + kind + '.svg')),
        label
      ],
      update: function (p) { W.setText(label, (p.label || '') + ' ' + (p.time || '')); }
    };
  }

  function buildMoon() {
    var glyph = A.ui.build('wx.moonGlyph', { phase: 0.5, size: 102 });
    var l1 = span('wx-bt__mline');
    var l2 = span('wx-bt__mline');
    var l3 = span('wx-bt__mline');
    return {
      nodes: [
        h('span', { class: 'wx-bt__icon wx-bt__icon--moon' }, glyph),
        h('span', { class: 'wx-bt__block wx-bt__block--moon' }, l1, l2, l3)
      ],
      update: function (p) {
        if (typeof glyph.wxUpdate === 'function') glyph.wxUpdate({ phase: p.phase });
        var lines = p.lines || [];
        W.setText(l1, lines[0]);
        W.setText(l2, lines[1]);
        W.setText(l3, lines[2]);
      }
    };
  }

  function buildPressure() {
    var label = span('wx-bt__label');
    var value = span('wx-bt__value wx-bt__value--bold');
    return {
      nodes: [
        h('span', { class: 'wx-bt__icon wx-bt__icon--gauge' }, W.img('wx-bt__img', 'assets/wx/wx-gauge.svg')),
        h('span', { class: 'wx-bt__block wx-bt__block--pressure' }, label, value)
      ],
      update: function (p) {
        W.setText(label, p.label);
        W.setText(value, p.value);
      }
    };
  }

  var BUILDERS = { precip: buildPrecip, umbrella: buildUmbrella, sunset: function () { return buildSun('sunset'); }, sunrise: function () { return buildSun('sunrise'); }, moon: buildMoon, pressure: buildPressure };

  A.ui.register('wx.bottomTile', {
    build: function (p) {
      var variant = VARIANTS.indexOf(p.variant) >= 0 ? p.variant : 'precip';
      var part = BUILDERS[variant]();
      var el = h('button', {
        class: ['wx-bt', 'wx-bt--' + variant, p.class],
        qa: p.qa,
        attrs: { type: 'button', 'aria-pressed': 'false' },
        data: { id: variant },
        on: p.onClick ? { click: p.onClick } : undefined
      }, part.nodes);
      var props = {};
      function apply(next) {
        props = W.merge(props, next);
        part.update(props);
        W.setAttr(el, 'aria-pressed', props.pressed ? 'true' : 'false');
        W.setAttr(el, 'aria-label', props.ariaLabel || null);
      }
      el.wxUpdate = apply;
      apply(W.merge(p, { pressed: !!p.pressed }));
      return el;
    },
    kit: {
      group: 'Weather',
      title: 'Bottom tile',
      proposal: false,
      notes: 'Precipitation, chance of rain, sunset, sunrise, moon and pressure. Figma shows "1.4 cm" for the precipitation; the demo uses millimetres (PROPOSAL).',
      examples: [
        { label: 'precipitation', props: { variant: 'precip', label: '강수량', value: '1.4 mm', mm: 1.4 } },
        { label: 'chance of rain (Afacad Bold)', props: { variant: 'umbrella', valueText: '42%', pct: 42 } },
        { label: 'sunset', props: { variant: 'sunset', label: '일몰', time: '17:47' } },
        { label: 'sunrise', props: { variant: 'sunrise', label: '일출', time: '06:47' } },
        { label: 'moon', props: { variant: 'moon', phase: 0.1, lines: ['초승달', '보름달까지', '12 일'] } },
        { label: 'pressure', props: { variant: 'pressure', label: '기압', value: '= 1,020 hPa' } },
        { label: 'English: sunset', props: { variant: 'sunset', label: 'Sunset', time: '17:47' } }
      ],
      states: [
        { name: 'hover', props: { variant: 'pressure', label: '기압', value: '= 1,020 hPa', class: 'is-hover' } },
        { name: 'focus', props: { variant: 'pressure', label: '기압', value: '= 1,020 hPa', class: 'is-focus' } },
        { name: 'pressed (finger down)', props: { variant: 'pressure', label: '기압', value: '= 1,020 hPa', class: 'is-pressed' } },
        { name: 'selected (detail shown)', props: { variant: 'pressure', label: '기압', value: '= 1,020 hPa', pressed: true } }
      ]
    }
  });
})(window.AION);
