/**
 * tr.progressStrip - the progress strip of a bus card (Figma component set "Component 10" / "Component 11" / "Component 5": track, elapsed line,
 * five stop dots, bus marker with the seat badge, five stop labels). The strip is driven by ONE number, the step 0..4 (= the simulated stop):
 * data-step on the root selects the positions (css/ui/tr-strip.css) and every moving part has a CSS transition of --tr-move (1.5 s ease-out for
 * the forward moves, 0.8 s for the way back to the first stop), exactly as the SMART_ANIMATE of the prototype.
 *
 * props: {bus: '42' | '85' | '101', tone: 'red' | 'green' | 'blue' (default: the one of the bus), step: 0..4, seats: n (default: the first plan), qa}
 * api (element.trApi): update(state) with a state of AION.transitModel.busAt (variant, seats, seatTone), stops() re-reads the stop names (language).
 * The stop names are the strings transit.stop.<bus>.<0..4>; in English the css writes them in capitals (as the EASIER page does).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var M = A.transitModel;

  function clampStep(n) {
    n = Math.floor(Number(n));
    return n >= 0 && n <= 4 ? n : 0;
  }

  function build(p) {
    var bus = M.bus(p.bus) ? p.bus : '42';
    var spec = M.bus(bus);
    var tone = p.tone || spec.tone;
    var step = clampStep(p.step);
    var defaults = M.busAt(bus, { loopMs: 0 });
    var seats = typeof p.seats === 'number' ? p.seats : M.plan(1).buses[bus].seats[step];
    var shown = { step: step, seats: null, seatTone: null };

    var dots = [];
    var labels = [];
    for (var i = 0; i < M.STEPS; i++) {
      dots.push(h('i', { class: 'tr-strip__dot', data: { i: i } }));
      labels.push(h('span', { class: 'tr-strip__label', data: { i: i } }));
    }
    var seatSquare = h('i', { class: 'tr-strip__sq' });
    var seatText = h('span', { class: 'tr-strip__seatText' });
    var elapsed = h('i', { class: 'tr-strip__elapsed' });

    var el = h('div', {
      class: ['tr-b', 'tr-strip', 'tr-strip--' + bus],
      qa: p.qa || 'transit.strip.' + bus,
      data: { bus: bus, tone: tone, step: step, seat: M.seatTone(seats) },
      style: { '--tr-move': spec.move + 'ms' },
      attrs: { role: 'group' }
    },
    h('div', { class: 'tr-strip__clip' },
      h('div', { class: 'tr-strip__track' }, elapsed),
      h('div', { class: 'tr-strip__seat' }, seatSquare, seatText),
      dots,
      h('div', { class: 'tr-strip__bus' }, h('img', { class: 'tr-strip__busimg', attrs: { src: 'assets/icons/sh-bus.png', alt: '', width: 31, height: 33, draggable: 'false' } }))),
    labels);

    function setLabels() {
      for (var k = 0; k < M.STEPS; k++) A.dom.text(labels[k], A.i18n.t('transit.stop.' + bus + '.' + k));
      el.setAttribute('aria-label', A.i18n.t('transit.strip.aria', { route: A.i18n.t('transit.route.' + bus).replace(/\s+/g, ' ') }));
    }

    function setStep(next) {
      next = clampStep(next);
      if (shown.step === next && el.getAttribute('data-step') === String(next) && dots[next].classList.contains('is-on')) return;
      shown.step = next;
      // the way back to the first stop is a short step (0.8 s), every forward step takes the speed of the route
      el.style.setProperty('--tr-move', (next === 0 ? M.RESET : spec.move) + 'ms');
      el.setAttribute('data-step', String(next));
      for (var k = 0; k < M.STEPS; k++) {
        dots[k].classList.toggle('is-on', k === next);
        labels[k].classList.toggle('is-on', k === next);
        if (k === next) labels[k].setAttribute('aria-current', 'step');
        else labels[k].removeAttribute('aria-current');
      }
    }

    function setSeats(n, tone2) {
      if (shown.seats !== n) {
        shown.seats = n;
        A.dom.text(seatText, n + '/' + M.CAPACITY);
      }
      var t = tone2 || M.seatTone(n);
      if (shown.seatTone !== t) {
        shown.seatTone = t;
        el.setAttribute('data-seat', t);
      }
    }

    setLabels();
    setStep(step);
    setSeats(seats, defaults && seats === defaults.seats ? defaults.seatTone : null);

    el.trApi = {
      update: function (s) {
        setStep(s.variant);
        setSeats(s.seats, s.seatTone);
        setLabels();
      },
      stops: setLabels
    };
    return el;
  }

  A.ui.register('tr.progressStrip', {
    build: build,
    kit: {
      group: 'Transit',
      title: 'Progress strip (bus card)',
      proposal: false,
      notes: 'Props: {bus: 42 | 85 | 101, step 0..4, seats}. 5 stops, a marker with the seat badge, the elapsed line and the dots follow the step with a CSS transition of 1.5 s (1.4 s / 1.7 s for 85 / 101), the way back takes 0.8 s. Seat colour: green up to 50 %, yellow above, red above 80 %.',
      examples: [
        { label: 'Route 42, first stop (Figma comp)', props: { bus: '42', step: 0, seats: 15 } },
        { label: 'Route 42, third stop (yellow seats)', props: { bus: '42', step: 2, seats: 24 } },
        { label: 'Route 85 (green), third stop', props: { bus: '85', step: 2, seats: 25 } },
        { label: 'Route 101 (blue), fourth stop (red seats)', props: { bus: '101', step: 3, seats: 40 } }
      ],
      states: [
        { name: 'terminal (empty bus)', props: { bus: '42', step: 4, seats: 0 } }
      ]
    }
  });
})(window.AION);
