/**
 * tr.routeCard - one bus route card of the transit tab (Figma "Overlay+Border+OverlayBlur", 1435 x 304 / 303 / 305): the route badge and the two title
 * lines, three chips (temperature with the weather icon, traffic, arrival countdown) and the progress strip (tr.progressStrip).
 *
 * props: {bus: '42' | '85' | '101', step: 0..4 (the stop the card shows when it is built without data), state: a state of AION.transitModel.busAt, qa}
 * api (element.trApi): update(state, sky) writes a model state (stop, seats, temperature, traffic, ETA) into the card; relang() writes the texts
 * that have a variable again; strip = the strip element. The card is not a button: the "more" toggle under it is tr.morePill.
 * Figma sizes: temperature chip 175 x 80, traffic chip 166 x 80, ETA chip 262 x 80 (hugging its text in Figma; fixed here so that a shorter English
 * text does not move the other chips), gap 5 px, the row sits at (803, 26) in the card.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var M = A.transitModel;

  // edge of the weather icon box (px) per kind: the artwork is scaled so that the sun disc is about 28 px and the cloud pair about 61 px wide
  var ICON_SIZES = { clear: 70, partly: 64, cloudy: 62, def: 64 };

  function tempText(c) { return c + '°C'; }

  function build(p) {
    var bus = M.bus(p.bus) ? p.bus : '42';
    var spec = M.bus(bus);
    var step = Math.max(0, Math.min(M.STEPS - 1, Math.floor(Number(p.step) || 0)));
    var s0 = p.state || M.busAt(bus, { loopMs: A.tr.loopAt(spec.move, step) });
    var sky0 = A.tr.sky();

    var badge = A.ui.build('ui.badge', { text: bus, tone: spec.tone });
    var title = A.tr.tx('p', 'tr-card__title', 'transit.route.' + bus);
    var sub = A.tr.tx('p', 'tr-card__sub', 'transit.sub.' + bus);

    var wxHost = h('span', { class: 'tr-chip__wx', attrs: { 'aria-hidden': 'true' } });
    var syncIcon = A.tr.skyIcon(wxHost, ICON_SIZES);
    var tempChip = A.ui.build('ui.chip', { variant: 'temp', icon: wxHost, text: tempText(s0.tempC), width: 175, exact: true, class: 'tr-chip tr-chip--temp', qa: 'transit.chip.temp.' + bus });
    var trafficChip = A.ui.build('ui.chip', { variant: 'label', icon: '🚦', text: A.i18n.t('transit.traffic.' + s0.traffic), width: 166, exact: true, class: 'tr-chip tr-chip--traffic', qa: 'transit.chip.traffic.' + bus });
    var etaChip = A.ui.build('ui.chip', { variant: 'arrival', text: A.i18n.t('transit.eta', { time: s0.eta }), class: 'tr-chip tr-chip--eta', qa: 'transit.chip.eta.' + bus });
    var tempEl = tempChip.querySelector('.ui-chip__text');
    var trafficEl = trafficChip.querySelector('.ui-chip__text');
    var etaEl = etaChip.querySelector('.ui-chip__text');

    var strip = A.ui.build('tr.progressStrip', { bus: bus, step: s0.variant, seats: s0.seats });

    var box = h('div', { class: 'tr-card__box' },
      h('div', { class: 'tr-card__head' }, badge, h('div', { class: 'tr-card__titles' }, title, sub)),
      h('div', { class: 'tr-card__chips' }, tempChip, trafficChip, etaChip),
      strip);

    var el = A.ui.build('ui.glass', {
      tag: 'article',
      radius: 14,
      soft: true,
      thick: true,
      blur: true,
      class: ['tr-b', 'tr-card', 'tr-card--' + bus],
      qa: p.qa || 'transit.card.' + bus,
      data: { bus: bus, stop: s0.variant },
      children: [box]
    });

    function labelText() {
      el.setAttribute('aria-label', A.i18n.t('transit.card.aria', { route: A.tr.routeName(bus), sub: A.i18n.t('transit.sub.' + bus) }));
    }

    function update(s, sky) {
      A.dom.text(tempEl, tempText(s.tempC));
      syncIcon(s.kind, sky);
      A.dom.text(trafficEl, A.i18n.t('transit.traffic.' + s.traffic));
      trafficChip.setAttribute('data-traffic', s.traffic);
      A.dom.text(etaEl, A.i18n.t('transit.eta', { time: s.eta }));
      el.setAttribute('data-stop', String(s.variant));
      el.setAttribute('data-eta', String(s.etaSec));
      strip.trApi.update(s);
    }

    labelText();
    syncIcon(s0.kind, sky0);
    trafficChip.setAttribute('data-traffic', s0.traffic);
    el.setAttribute('data-eta', String(s0.etaSec));

    el.trApi = {
      update: update,
      strip: strip,
      relang: function (s) {
        labelText();
        strip.trApi.stops();
        if (s) update(s);
      }
    };
    return el;
  }

  A.ui.register('tr.routeCard', {
    build: build,
    kit: {
      group: 'Transit',
      title: 'Route card (bus)',
      proposal: false,
      notes: 'Props: {bus: 42 | 85 | 101, step 0..4, state}. Figma sizes: 1435 x 304 (85: 303, 101: 305); chips 175 / 166 / 262 x 80; the strip is a tr.progressStrip. The temperature icon follows the weather mode and day / night.',
      examples: [
        { label: 'Route 42 (red), first stop: the Figma comp', props: { bus: '42', step: 0 } },
        { label: 'Route 85 (green), third stop', props: { bus: '85', step: 2 } },
        { label: 'Route 101 (blue), fourth stop', props: { bus: '101', step: 3 } }
      ],
      states: [
        { name: 'terminal stop (empty bus)', props: { bus: '42', step: 4 } }
      ]
    }
  });
})(window.AION);
