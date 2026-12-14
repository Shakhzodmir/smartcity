/**
 * tr.fleetPanel - the "Integrated Bus Management System" panel that opens under the notice bar (Figma set "Overlay+Border+Shadow+OverlayBlur", open variant
 * "Component 6": 1438 x 235, radius 12): the title (Regular 60 px) and four tiles (active buses, total distance, average fuel, average engine temperature).
 * tr.noticeBar - the notice bar (1438 x 175, radius 22, border 2 px #ffffff80): the megaphone and "Announcements" (64 px) on the left, three bullet lines
 * (32 px, capitals) on the right. Click: the bar grows to 429 px (0.3 s ease-out) and the fleet panel shows from y 194. The whole item is one button:
 * a transparent overlay button (data-qa transit.notice) with aria-expanded and aria-controls.
 *
 * tr.fleetPanel props: {fleet: {active, km, fuelPct, engineC}}; api: update(fleet), relang(fleet).
 * tr.noticeBar props: {open, fleet, onToggle(open)}; api: update(fleet), relang(fleet), setOpen(open, focus), toggle(focus), isOpen(), fleet.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var M = A.transitModel;

  var TILES = [
    { id: 'active', key: 'transit.fleet.active', value: 'transit.fleet.active.value', field: 'active' },
    { id: 'distance', key: 'transit.fleet.distance', value: 'transit.fleet.distance.value', field: 'km' },
    { id: 'fuel', key: 'transit.fleet.fuel', value: 'transit.fleet.fuel.value', field: 'fuelPct' },
    { id: 'engine', key: 'transit.fleet.engine', value: 'transit.fleet.engine.value', field: 'engineC' }
  ];

  // ---- tr.fleetPanel ------------------------------------------------------------------------------------------------------------------
  function buildFleet(p) {
    var f0 = p.fleet || M.fleet(0);
    var values = {};
    var tiles = TILES.map(function (t) {
      var value = h('span', { class: 'tr-fleet__value', qa: 'transit.fleet.' + t.id });
      values[t.id] = value;
      return h('span', { class: ['tr-fleet__tile', 'tr-fleet__tile--' + t.id] }, A.tr.tx('span', 'tr-fleet__label', t.key), value);
    });

    var el = h('div', {
      class: ['tr-fleet', 'ui-glass', 'ui-glass--blur', 'ui-glass--thick', 'ui-glass--mid', p.class],
      qa: p.qa || 'transit.fleet',
      attrs: { role: 'group' }
    }, A.tr.tx('span', 'tr-fleet__title', 'transit.fleet.title'), h('span', { class: 'tr-fleet__tiles' }, tiles));

    function label() { el.setAttribute('aria-label', A.i18n.t('transit.fleet.title')); }

    function update(f) {
      TILES.forEach(function (t) { A.dom.text(values[t.id], A.i18n.t(t.value, { n: f[t.field] })); });
    }

    label();
    update(f0);
    el.trApi = {
      update: update,
      relang: function (f) {
        label();
        update(f || f0);
      }
    };
    return el;
  }

  A.ui.register('tr.fleetPanel', {
    build: buildFleet,
    kit: {
      group: 'Transit',
      title: 'Fleet panel (notice, open)',
      proposal: false,
      notes: 'Props: {fleet: {active, km, fuelPct, engineC}}. Figma 1438 x 235, radius 12, border 2 px #ffffff80, blur 5; the four tiles have a 3 px left border in red, green, purple and amber. The figures are simulated.',
      examples: [{ label: 'Figma comp (3 buses, 50 km, 72 %, 92 C)', props: {} }],
      states: []
    }
  });

  // ---- tr.noticeBar -------------------------------------------------------------------------------------------------------------------
  function buildNotice(p) {
    var open = !!p.open;
    var onToggle = typeof p.onToggle === 'function' ? p.onToggle : null;
    var fleetId = A.tr.uid('tr-fleet');
    var fleet = A.ui.build('tr.fleetPanel', { fleet: p.fleet });
    fleet.id = fleetId;
    if (!open) fleet.setAttribute('inert', '');

    var bar = A.ui.build('ui.glass', {
      radius: 22,
      thick: true,
      mid: true,
      class: 'tr-notice__bar',
      children: [
        h('p', { class: 'tr-notice__head' },
          h('span', { class: 'tr-notice__icon', text: '📢', attrs: { 'aria-hidden': 'true' } }),
          A.tr.tx('span', 'tr-notice__title', 'transit.notice.title')),
        h('ul', { class: 'tr-notice__list' },
          A.tr.tx('li', 'tr-notice__item', 'transit.notice.b1'),
          A.tr.tx('li', 'tr-notice__item', 'transit.notice.b2'),
          A.tr.tx('li', 'tr-notice__item', 'transit.notice.b3'))
      ]
    });

    var hit = h('button', {
      class: 'tr-hit tr-notice__hit',
      qa: 'transit.notice',
      attrs: { type: 'button', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': fleetId }
    });

    var el = h('div', {
      class: ['tr-notice', open ? 'is-open' : ''],
      qa: 'transit.notice.root',
      data: { open: open ? '1' : '0' }
    }, bar, fleet, hit);

    function name() { hit.setAttribute('aria-label', A.i18n.t('transit.notice.aria')); }

    function setOpen(next, focus) {
      next = !!next;
      if (next === open) return;
      open = next;
      el.classList.toggle('is-open', open);
      el.setAttribute('data-open', open ? '1' : '0');
      hit.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) fleet.removeAttribute('inert');
      else fleet.setAttribute('inert', '');
      if (focus) hit.focus();
      if (onToggle) onToggle(open, el);
    }

    hit.addEventListener('click', function () { setOpen(!open, false); });

    name();
    el.trApi = {
      fleet: fleet,
      hit: hit,
      isOpen: function () { return open; },
      setOpen: setOpen,
      toggle: function (focus) { setOpen(!open, focus); },
      update: function (f) { fleet.trApi.update(f); },
      relang: function (f) {
        name();
        fleet.trApi.relang(f);
      }
    };
    return el;
  }

  A.ui.register('tr.noticeBar', {
    build: buildNotice,
    kit: {
      group: 'Transit',
      title: 'Notice bar',
      proposal: false,
      notes: 'Props: {open, fleet, onToggle}. Closed 1438 x 175; open 1438 x 429 with the fleet panel (tr.fleetPanel) from y 194. One button for the whole item. The bullet texts are made up (they follow the Figma texts).',
      examples: [
        { label: 'Closed (Figma comp)', props: {} },
        { label: 'Open (Figma variant "Component 6")', props: { open: true } }
      ],
      states: []
    }
  });
})(window.AION);
