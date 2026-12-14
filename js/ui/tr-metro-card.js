/**
 * tr.metroCard - the card of a metro line (Figma sets "Group 204" / "205" / "206": 1438 x 265 closed, 1438 x 414 open): the line chip ("1 호선" with the
 * number in a white disc), the route text, three small chips (headway, temperature with a glyph, arrival countdown) and the timeline (tr.metroTimeline).
 * Open, four tiles show under the timeline (current station, next station, passengers, load). The whole card is one button: a transparent overlay
 * button (data-qa metro.line.<n>) with aria-expanded and aria-controls; the height changes in 0.4 s (lines 1 and 2) / 0.3 s (line 3), ease-out.
 *
 * props: {line: '1' | '2' | '3', open, step, state: a state of AION.transitModel.lineAt, onToggle(open)}
 * api (element.trApi): update(state), relang(state), setOpen(open, focus), toggle(focus), isOpen(), timeline, hit.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var M = A.transitModel;

  var NUMBER_COLOR = { '1': '#0789c3', '2': '#10b981', '3': '#ff7a00' };

  function stationName(line, i) { return A.i18n.t('metro.stop.' + line + '.' + i); }

  /** The temperature glyph of the small chip: a snowflake and a thermometer (lines 1, 2) or a sun and a thermometer (line 3); drawn from the Figma vectors. */
  function glyph(kind) {
    var snow = kind !== 'sun';
    var parts = snow
      ? [
        h('img', { class: 'tr-glyph__flake', attrs: { src: 'assets/transit/tr-snowflake.svg', alt: '', draggable: 'false' } }),
        h('span', { class: 'tr-glyph__therm' },
          h('img', { class: 'tr-glyph__capsule', attrs: { src: 'assets/transit/tr-capsule-snow.svg', alt: '', draggable: 'false' } }),
          h('img', { class: 'tr-glyph__mercury', attrs: { src: 'assets/transit/tr-mercury-snow.svg', alt: '', draggable: 'false' } }))
      ]
      : [
        h('img', { class: 'tr-glyph__sun', attrs: { src: 'assets/transit/tr-sun.svg', alt: '', draggable: 'false' } }),
        h('span', { class: 'tr-glyph__therm' },
          h('img', { class: 'tr-glyph__capsule', attrs: { src: 'assets/transit/tr-capsule-sun.svg', alt: '', draggable: 'false' } }),
          h('img', { class: 'tr-glyph__stem', attrs: { src: 'assets/transit/tr-stem.svg', alt: '', draggable: 'false' } }),
          h('img', { class: 'tr-glyph__bulb', attrs: { src: 'assets/transit/tr-bulb.svg', alt: '', draggable: 'false' } }))
      ];
    return h('span', { class: ['tr-glyph', snow ? 'tr-glyph--snow' : 'tr-glyph--sun'], attrs: { 'aria-hidden': 'true' } }, parts);
  }

  function build(p) {
    var line = M.line(p.line) ? p.line : '1';
    var spec = M.line(line);
    var open = !!p.open;
    var onToggle = typeof p.onToggle === 'function' ? p.onToggle : null;
    var step = Math.max(0, Math.min(M.STEPS - 1, Math.floor(Number(p.step) || 0)));
    var s0 = p.state || M.lineAt(line, { loopMs: A.tr.loopAt(spec.move, step) });
    var tilesId = A.tr.uid('tr-metro');
    var v = {};

    // ---- the line chip and the route text ----
    var lineText = h('span', { class: 'tr-metro__linetext' });
    var chip = h('div', { class: 'tr-metro__chip' },
      h('span', { class: 'tr-metro__disc' }, h('span', { class: 'tr-metro__digit', text: line, style: { '--tr-digit': NUMBER_COLOR[line] } })),
      lineText);
    var route = A.tr.tx('p', 'tr-metro__route', 'metro.route.' + line);

    // ---- the three small chips ----
    var intervalChip = A.ui.build('ui.chip', { variant: 'metro', text: A.i18n.t('metro.interval', { n: spec.interval }), class: 'tr-mchip tr-mchip--interval', qa: 'metro.chip.interval.' + line });
    var tempText = h('span', { class: 'tr-mchip__temp' });
    var tempChip = A.ui.build('ui.chip', { variant: 'metro', icon: h('span', { class: 'tr-mchip__body' }, tempText, glyph(spec.glyph)), class: 'tr-mchip tr-mchip--temp', qa: 'metro.chip.temp.' + line });
    var etaLabel = A.tr.tx('span', 'tr-mchip__etalabel', 'metro.eta');
    var etaTime = h('span', { class: 'tr-mchip__etatime' });
    var etaChip = A.ui.build('ui.chip', { variant: 'metro', icon: h('span', { class: 'tr-mchip__body' }, etaLabel, etaTime), class: 'tr-mchip tr-mchip--eta', qa: 'metro.chip.eta.' + line });
    var intervalEl = intervalChip.querySelector('.ui-chip__text');

    // ---- the timeline ----
    var timeline = A.ui.build('tr.metroTimeline', { line: line, step: s0.variant, state: s0 });

    // ---- the four tiles of the open card ----
    function tile(name, labelKey, extra) {
      var value = h('span', { class: ['tr-mtile__value', extra], qa: 'metro.stat.' + line + '.' + name });
      v[name] = value;
      return h('span', { class: ['tr-mtile', 'tr-mtile--' + name] }, h('span', { class: 'tr-mtile__in' }, A.tr.tx('span', 'tr-mtile__label', labelKey), value));
    }
    var tiles = h('div', { class: 'tr-metro__tiles', id: tilesId, attrs: { role: 'group' } },
      tile('current', 'metro.tile.current'),
      tile('next', 'metro.tile.next'),
      tile('pax', 'metro.tile.pax', 'tr-mtile__value--pax'),
      tile('load', 'metro.tile.load'));
    if (!open) tiles.setAttribute('inert', '');

    var hit = h('button', {
      class: 'tr-hit tr-metro__hit',
      qa: 'metro.line.' + line,
      attrs: { type: 'button', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': tilesId }
    });

    var box = h('div', { class: 'tr-metro__box' }, chip, route, h('div', { class: 'tr-metro__chips' }, intervalChip, tempChip, etaChip), timeline, tiles);

    var el = A.ui.build('ui.glass', {
      tag: 'article',
      radius: 14,
      class: ['tr-l', 'tr-metro', 'tr-metro--' + line, open ? 'is-open' : ''],
      qa: 'metro.card.' + line,
      data: { line: line, open: open ? '1' : '0', stop: s0.variant },
      children: [box, hit]
    });

    function names() {
      var lineName = A.tr.lineName(line);
      A.dom.text(lineText, lineName);
      var routeName = A.i18n.t('metro.route.' + line).replace(/\s+/g, ' ');
      hit.setAttribute('aria-label', A.i18n.t('metro.card.aria', { line: lineName, route: routeName }));
    }

    function update(s) {
      var temp = s.tempC + '°C';
      A.dom.text(intervalEl, A.i18n.t('metro.interval', { n: s.intervalMin }));
      A.dom.text(tempText, temp);
      A.dom.text(etaTime, ' ' + s.eta);
      A.dom.text(v.current, stationName(line, s.stop));
      A.dom.text(v.next, stationName(line, s.nextStop));
      A.dom.text(v.pax, s.pax);
      A.dom.text(v.load, A.i18n.t('metro.load.' + s.load));
      v.load.setAttribute('data-load', s.load);
      el.setAttribute('data-stop', String(s.variant));
      el.setAttribute('data-eta', String(s.etaSec));
      timeline.trApi.update(s);
    }

    function setOpen(next, focus) {
      next = !!next;
      if (next === open) return;
      open = next;
      el.classList.toggle('is-open', open);
      el.setAttribute('data-open', open ? '1' : '0');
      hit.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) tiles.removeAttribute('inert');
      else tiles.setAttribute('inert', '');
      if (focus) hit.focus();
      if (onToggle) onToggle(open, el);
    }

    hit.addEventListener('click', function () { setOpen(!open, false); });

    names();
    update(s0);
    el.trApi = {
      timeline: timeline,
      hit: hit,
      isOpen: function () { return open; },
      setOpen: setOpen,
      toggle: function (focus) { setOpen(!open, focus); },
      update: update,
      relang: function (s) {
        names();
        timeline.trApi.relang();
        update(s || s0);
      }
    };
    return el;
  }

  A.ui.register('tr.metroCard', {
    build: build,
    kit: {
      group: 'Transit',
      title: 'Metro card',
      proposal: false,
      notes: 'Props: {line: 1 | 2 | 3, open, step, state, onToggle}. Figma 1438 x 265 closed, 1438 x 414 open (four tiles under the timeline); the whole card is the button. The line chip, the route text and the timeline are the same in both states. Line 1 and 2 glyph: snowflake + thermometer, line 3: sun + thermometer (the Figma comps).',
      examples: [
        { label: 'Line 1, closed (Figma comp)', props: { line: '1' } },
        { label: 'Line 2, closed', props: { line: '2', step: 2 } },
        { label: 'Line 3, closed (35 px route text)', props: { line: '3' } },
        { label: 'Line 1, open (Figma variant)', props: { line: '1', open: true } }
      ],
      states: []
    }
  });
})(window.AION);
