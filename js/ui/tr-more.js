/**
 * tr.expandedStats - the OPEN block under a bus card (Figma set "Frame 221", variant 2, 216 px high): left a 2 x 2 grid of tiles (current stop, next stop,
 * passengers, speed; 266 x 104 each, a 4 px left border in the route colour), right the "Route Statistics" panel (900 x 214: stops, trip time, total
 * carried | average speed, delay, load).
 * tr.morePill - the toggle row of a bus card: the "More" pill (159 x 46, bottom right) closed; the block above, 216 px high, open. Height 46 -> 216 in 0.3 s
 * ease-out (SMART_ANIMATE of Figma). The whole Figma block is the button: here a transparent overlay button (data-qa transit.less.<bus>) lies over the
 * open block, and the pill (data-qa transit.more.<bus>) is the button of the closed row. Both carry aria-expanded and aria-controls; the closed block is inert.
 *
 * tr.expandedStats props: {bus, step, state}; api: update(state), relang(state).
 * tr.morePill props: {bus, open: bool, step, state, onToggle(open)}; api: update(state), relang(state), setOpen(open, focus), toggle(focus), isOpen(), stats.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var M = A.transitModel;

  var EMOJI = {
    stops: '🚏',
    trip: '⏱️',
    carried: '👤',
    avg: '⚡',
    delay: '🕐',
    load: '💺'
  };

  function stopName(bus, i) { return A.i18n.t('transit.stop.' + bus + '.' + i); }

  // ---- tr.expandedStats ---------------------------------------------------------------------------------------------------------------
  function buildStats(p) {
    var bus = M.bus(p.bus) ? p.bus : '42';
    var spec = M.bus(bus);
    var step = Math.max(0, Math.min(M.STEPS - 1, Math.floor(Number(p.step) || 0)));
    var s0 = p.state || M.busAt(bus, { loopMs: A.tr.loopAt(spec.move, step) });
    var v = {};

    function tile(name, labelKey, extra) {
      var value = h('span', { class: ['tr-tile__value', extra], qa: 'transit.stat.' + bus + '.' + name });
      v[name] = value;
      return h('span', { class: 'tr-tile' }, A.tr.tx('span', 'tr-tile__label', labelKey), value);
    }

    function row(name, labelKey, extra) {
      var value = h('span', { class: ['tr-stat__value', extra], qa: 'transit.stat.' + bus + '.' + name });
      v[name] = value;
      return h('span', { class: 'tr-stat' },
        h('span', { class: 'tr-stat__label' },
          h('span', { class: 'tr-stat__emoji', text: EMOJI[name], attrs: { 'aria-hidden': 'true' } }),
          A.tr.tx('span', 'tr-stat__text', labelKey)),
        value);
    }

    var tiles = h('span', { class: 'tr-stats__tiles' },
      tile('current', 'transit.tile.current', 'tr-tile__value--stop'),
      tile('next', 'transit.tile.next', 'tr-tile__value--stop'),
      tile('pax', 'transit.tile.pax'),
      tile('speed', 'transit.tile.speed'));

    var panel = h('span', { class: 'tr-stats__panel' },
      A.tr.tx('span', 'tr-stats__title', 'transit.stats.title'),
      h('span', { class: 'tr-stats__cols' },
        h('span', { class: 'tr-stats__col tr-stats__col--a' },
          row('stops', 'transit.stats.stops'),
          row('trip', 'transit.stats.trip'),
          row('carried', 'transit.stats.carried')),
        h('span', { class: 'tr-stats__col tr-stats__col--b' },
          row('avg', 'transit.stats.avg'),
          row('delay', 'transit.stats.delay', 'tr-grad'),
          row('load', 'transit.stats.load'))));

    var el = h('div', {
      class: ['tr-b', 'tr-stats', 'tr-stats--' + bus],
      qa: p.qa || 'transit.stats.' + bus,
      data: { bus: bus },
      attrs: { role: 'group' }
    }, tiles, panel);

    function label() {
      el.setAttribute('aria-label', A.i18n.t('transit.stats.title') + ': ' + A.tr.routeName(bus));
    }

    function update(s) {
      A.dom.text(v.current, stopName(bus, s.stop));
      A.dom.text(v.next, stopName(bus, s.nextStop));
      A.dom.text(v.pax, s.seats);
      A.dom.text(v.speed, A.i18n.t('transit.speed', { n: s.speedKmh }));
      A.dom.text(v.stops, s.stopNo + '/' + M.STEPS);
      A.dom.text(v.trip, s.trip);
      A.dom.text(v.carried, s.carried);
      A.dom.text(v.avg, A.i18n.t('transit.speed', { n: s.avgKmh }));
      A.dom.text(v.delay, s.delayMin > 0 ? A.i18n.t('transit.stats.delay.value', { n: s.delayMin }) : A.i18n.t('transit.stats.delay.none'));
      v.delay.setAttribute('data-tone', s.delayTone);
      A.dom.text(v.load, s.loadPct + '%');
    }

    label();
    update(s0);
    el.trApi = {
      update: update,
      relang: function (s) {
        label();
        update(s || s0);
      }
    };
    return el;
  }

  A.ui.register('tr.expandedStats', {
    build: buildStats,
    kit: {
      group: 'Transit',
      title: 'Expanded statistics (bus)',
      proposal: false,
      notes: 'Props: {bus, step, state}. Figma set "Frame 221" variant 2: tiles 266 x 104 (2 x 2) and the statistics panel 900 x 214. The delay value is amber (+2 MIN) or red (+7 MIN on the 101 card of the EASIER page); the limit between them (3 min) and green for on time are a PROPOSAL.',
      examples: [
        { label: 'Route 42, first stop (Figma comp)', props: { bus: '42', step: 0 } },
        { label: 'Route 85 (green), third stop', props: { bus: '85', step: 2 } },
        { label: 'Route 101 (blue), fourth stop (late 7 min: red delay as on the EASIER page)', props: { bus: '101', step: 3 } }
      ],
      states: [{ name: 'terminal stop', props: { bus: '42', step: 4 } }]
    }
  });

  // ---- tr.morePill --------------------------------------------------------------------------------------------------------------------
  function buildMore(p) {
    var bus = M.bus(p.bus) ? p.bus : '42';
    var open = !!p.open;
    var onToggle = typeof p.onToggle === 'function' ? p.onToggle : null;
    var panelId = A.tr.uid('tr-more');

    var stats = A.ui.build('tr.expandedStats', { bus: bus, step: p.step, state: p.state });
    stats.id = panelId;
    if (!open) stats.setAttribute('inert', '');

    var pill = A.ui.build('ui.pill', { key: 'transit.more', qa: 'transit.more.' + bus, expanded: open, controls: panelId, class: 'tr-more__pill' });
    var close = h('button', {
      class: 'tr-hit tr-more__close',
      qa: 'transit.less.' + bus,
      attrs: { type: 'button', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': panelId }
    });

    var el = h('div', {
      class: ['tr-b', 'tr-more', 'tr-more--' + bus, open ? 'is-open' : ''],
      qa: 'transit.row.' + bus,
      data: { bus: bus, open: open ? '1' : '0' }
    }, h('div', { class: 'tr-more__clip' }, stats, close), pill);

    function names() {
      var route = A.tr.routeName(bus);
      pill.setAttribute('aria-label', A.i18n.t('transit.more.aria', { route: route }));
      close.setAttribute('aria-label', A.i18n.t('transit.less.aria', { route: route }));
    }

    function setOpen(next, focus) {
      next = !!next;
      if (next === open) return;
      open = next;
      el.classList.toggle('is-open', open);
      el.setAttribute('data-open', open ? '1' : '0');
      var flag = open ? 'true' : 'false';
      pill.setAttribute('aria-expanded', flag);
      close.setAttribute('aria-expanded', flag);
      if (open) stats.removeAttribute('inert');
      else stats.setAttribute('inert', '');
      // the button that was just pressed hides: the focus goes to the one that shows now
      if (focus) (open ? close : pill).focus();
      if (onToggle) onToggle(open, el);
    }

    pill.addEventListener('click', function () { setOpen(true, true); });
    close.addEventListener('click', function () { setOpen(false, true); });

    names();
    el.trApi = {
      stats: stats,
      pill: pill,
      close: close,
      isOpen: function () { return open; },
      setOpen: setOpen,
      toggle: function (focus) { setOpen(!open, focus); },
      update: function (s) { stats.trApi.update(s); },
      relang: function (s) {
        names();
        stats.trApi.relang(s);
      }
    };
    return el;
  }

  A.ui.register('tr.morePill', {
    build: buildMore,
    kit: {
      group: 'Transit',
      title: 'More pill + open block (bus)',
      proposal: false,
      notes: 'Props: {bus, open, step, state, onToggle}. Closed: the "More" pill, 46 px high. Open: the statistics block, 216 px high; the whole block closes it again. Height change 0.3 s ease-out. The label of the first pill is empty in Figma (a slip): all three have it (PROPOSAL).',
      examples: [
        { label: 'Closed (the pill)', props: { bus: '42' } },
        { label: 'Open (Figma variant 2)', props: { bus: '42', open: true } }
      ],
      states: [
        { name: 'open, route 85', props: { bus: '85', open: true, step: 2 } }
      ]
    }
  });
})(window.AION);
