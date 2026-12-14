/**
 * Voice area components 5/8: the journey timeline (Figma 1:5165, 1435 x 626): vo.journeyBar (the coloured bar), vo.timesRow (the four clock times) and
 * vo.journeyPanel (title, bar, times, divider, total). All three only DRAW what AION.voiceView.journey() returns.
 *
 *   vo.journeyBar    props {items: [{kind: 'walk' | 'wait' | 'ride', icon, text}]}    el.voUpdate({items})
 *   vo.timesRow      props {marks: [{time, caption}]}                                   el.voUpdate({marks})
 *   vo.journeyPanel  props {journey: {bar, marks, total: {value, label}}, demo: bool (shows the "Demo" pill: the numbers are simulated)}
 *                    el.voUpdate({journey})   el.voStart() measures the bar once the panel is on the page
 *
 * The bar colours (Figma): walk light blue, wait orange, ride green, each 70 % opaque, over a 20 % white layer. The gradient stops sit at the CENTRES of the
 * labels (Figma: 9.4 / 34.1 / 64.4 / 92.6 % for its four labels); they are measured once the bar is on the page, until then the Figma numbers are used.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  var TONE = { walk: 'var(--vo-walk)', wait: 'var(--vo-wait)', ride: 'var(--vo-ride)' };
  // the stops of Figma's four labels: used until the real label centres are measured
  var FIGMA_STOPS = [9.4147, 34.056, 64.35, 92.587];

  function segTone(it) { return TONE[it.kind] || TONE.ride; }

  function gradient(items, stops) {
    if (!items.length) return '';
    if (items.length === 1) return 'linear-gradient(90deg, ' + segTone(items[0]) + ', ' + segTone(items[0]) + ')';
    var parts = items.map(function (it, i) { return segTone(it) + ' ' + stops[i].toFixed(3) + '%'; });
    return 'linear-gradient(90deg, ' + parts.join(', ') + ')';
  }

  /** Stops for n labels when nothing was measured: Figma's own for four, an even spread between 9 and 93 % otherwise. */
  function fallbackStops(n) {
    if (n === FIGMA_STOPS.length) return FIGMA_STOPS.slice();
    var out = [];
    for (var i = 0; i < n; i++) out.push(n === 1 ? 50 : 9.4 + (83.2 * i) / (n - 1));
    return out;
  }

  // ---- the bar -----------------------------------------------------------------------------------------------------------------------------------
  A.ui.register('vo.journeyBar', {
    build: function (p) {
      var el = h('ul', { class: 'vo-bar', qa: 'voice.bar' });
      var items = [];
      var segs = [];

      function paint(stops) {
        el.style.setProperty('--vo-bar-fill', gradient(items, stops));
      }

      function measure() {
        if (!items.length || !el.isConnected || !el.clientWidth) return;
        var w = el.clientWidth;
        var stops = segs.map(function (s) { return ((s.offsetLeft + s.offsetWidth / 2) / w) * 100; });
        paint(stops);
      }

      el.voMeasure = measure;
      el.voUpdate = function (np) {
        if (!np || !Array.isArray(np.items)) return;
        items = np.items;
        A.dom.clear(el);
        segs = items.map(function (it) {
          return h('li', { class: 'vo-bar__seg', data: { kind: it.kind } },
            h('span', { class: 'vo-bar__icon', attrs: { 'aria-hidden': 'true' }, text: it.icon }), ' ', h('span', { class: 'vo-bar__text', text: it.text }));
        });
        segs.forEach(function (s) { el.appendChild(s); });
        paint(fallbackStops(items.length));
        measure();
      };
      el.voUpdate({ items: p.items || [] });
      window.setTimeout(measure, 0);
      if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') document.fonts.ready.then(measure);
      return el;
    },
    kit: {
      group: 'Voice',
      title: 'Journey bar',
      proposal: false,
      notes: 'The coloured journey bar (Figma 1363 x 95): blue = walk, orange = wait, green = ride. Gradient stops follow the centres of the labels.',
      examples: [
        { label: 'Walk, wait, metro, walk', props: { items: [{ kind: 'walk', icon: '🚶', text: '2분' }, { kind: 'wait', icon: '⏳', text: '2분' }, { kind: 'ride', icon: '🚇', text: '지하철 11분' }, { kind: 'walk', icon: '🚶', text: '1분' }] } },
        { label: 'Three segments', props: { items: [{ kind: 'walk', icon: '🚶', text: '1분' }, { kind: 'ride', icon: '🚌', text: '버스 30분' }, { kind: 'walk', icon: '🚶', text: '1분' }] } }
      ],
      states: []
    }
  });

  // ---- the four clock times ----------------------------------------------------------------------------------------------------------------------
  A.ui.register('vo.timesRow', {
    build: function (p) {
      var el = h('ul', { class: 'vo-times' });
      el.voUpdate = function (np) {
        if (!np || !Array.isArray(np.marks)) return;
        A.dom.clear(el);
        np.marks.forEach(function (m) {
          el.appendChild(h('li', { class: 'vo-times__mark', data: { key: m.key || '' } },
            h('strong', { class: 'vo-times__time', text: m.time }), h('span', { class: 'vo-times__caption', text: m.caption })));
        });
      };
      el.voUpdate({ marks: p.marks || [] });
      return el;
    },
    kit: {
      group: 'Voice',
      title: 'Journey times',
      proposal: false,
      notes: 'The four clock times under the bar: time Bold 50, caption Regular 40.',
      examples: [
        { label: 'Departure to arrival', props: { marks: [{ time: '14:30', caption: '출발' }, { time: '14:32', caption: '3번 승강장' }, { time: '14:34', caption: '열차 탑승' }, { time: '14:46', caption: '도착' }] } }
      ],
      states: []
    }
  });

  // ---- the panel ----------------------------------------------------------------------------------------------------------------------------------
  A.ui.register('vo.journeyPanel', {
    build: function (p) {
      var t = A.i18n.t;
      var bar = A.ui.build('vo.journeyBar', { items: [] });
      var times = A.ui.build('vo.timesRow', { marks: [] });
      var value = h('p', { class: 'vo-journey__value', qa: 'voice.total' });
      var label = h('p', { class: 'vo-journey__label' });
      var title = h('h2', { class: 'vo-journey__title' },
        h('span', { class: 'vo-journey__icon', attrs: { 'aria-hidden': 'true' }, text: '⏱' }), ' ', A.voUi.i18n(h('span', { class: 'vo-journey__name' }), 'voice.journey.title'));
      var demo = p.demo === false ? null : h('span', {
        class: 'vo-demo',
        attrs: { title: t('voice.journey.demoNote'), 'data-i18n-attr': 'title:voice.journey.demoNote', 'data-i18n': 'voice.journey.demo' },
        text: t('voice.journey.demo')
      });
      var el = A.voUi.panel('vo-journey', {
        qa: 'voice.journey',
        attrs: { role: 'region', 'aria-label': t('voice.journey.title'), 'data-i18n-attr': 'aria-label:voice.journey.title' }
      }, h('div', { class: 'vo-journey__head' }, title, demo), bar, times, h('div', { class: 'vo-journey__rule', attrs: { 'aria-hidden': 'true' } }),
      h('div', { class: 'vo-journey__total' }, value, label));

      el.voUpdate = function (np) {
        var j = np && np.journey;
        if (!j) return;
        if (typeof bar.voUpdate === 'function') bar.voUpdate({ items: j.bar });
        if (typeof times.voUpdate === 'function') times.voUpdate({ marks: j.marks });
        value.textContent = j.total.value;
        label.textContent = j.total.label;
        el.setAttribute('data-journey', j.id || '');
      };
      el.voStart = function () { if (typeof bar.voMeasure === 'function') bar.voMeasure(); };
      el.voBar = bar;
      if (p.journey) el.voUpdate({ journey: p.journey });
      return el;
    },
    kit: {
      group: 'Voice',
      title: 'Journey timeline panel',
      proposal: false,
      notes: 'Figma panel 1435 x 626: title, bar, four times, divider, total. The Demo pill is a PROPOSAL: the numbers come from a simulated network.',
      examples: [
        {
          label: 'Metro journey, 16 minutes',
          props: {
            journey: {
              id: 'metro',
              bar: [{ kind: 'walk', icon: '🚶', text: '2분' }, { kind: 'wait', icon: '⏳', text: '2분' }, { kind: 'ride', icon: '🚇', text: '지하철 11분' }, { kind: 'walk', icon: '🚶', text: '1분' }],
              marks: [{ time: '14:30', caption: '출발' }, { time: '14:32', caption: '3번 승강장' }, { time: '14:34', caption: '열차 탑승' }, { time: '14:46', caption: '도착' }],
              total: { value: '16 분', label: '총 소요 시간' }
            }
          }
        }
      ],
      states: []
    }
  });
})(window.AION);
