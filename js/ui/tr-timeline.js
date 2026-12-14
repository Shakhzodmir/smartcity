/**
 * tr.metroTimeline - the timeline of a metro card (Figma sets "Component 14" for line 1, "Component 13" for line 2, "Component 15" for line 3: 1410.346 x 133.136):
 * a white track with five station discs, the travelled part in the line colour, the train (a plate with three bars and a window) and under every
 * disc a name chip and a time chip. One number drives everything: data-step 0..4 = the station the train is travelling to / standing at; every moving
 * part has a CSS transition of --tr-move (the Figma SMART_ANIMATE: 1.4 s ease-out for line 1, 1.6 s for line 2, 1.8 s for line 3; 0.8 s for the last step
 * back to the first station). Positions of the five steps are in css/ui/tr-timeline.css.
 *
 * props: {line: '1' | '2' | '3', step: 0..4, state: a state of AION.transitModel.lineAt, qa}
 * api (element.trApi): update(state) writes the step and the station names / times; relang() writes the names again.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var M = A.transitModel;

  function build(p) {
    var line = M.line(p.line) ? p.line : '1';
    var spec = M.line(line);
    var step = Math.max(0, Math.min(M.STEPS - 1, Math.floor(Number(p.step) || 0)));
    var s0 = p.state || M.lineAt(line, { loopMs: A.tr.loopAt(spec.move, step) });
    var shown = { step: -1 };

    var discs = [];
    var names = [];
    var times = [];
    for (var i = 0; i < M.STEPS; i++) {
      discs.push(h('i', { class: 'tr-tl__disc', data: { i: i } }));
      names.push(h('span', { class: 'tr-tl__name', data: { i: i } }));
      times.push(h('span', { class: 'tr-tl__time', data: { i: i } }));
    }

    var el = h('div', {
      class: ['tr-l', 'tr-tl', 'tr-tl--' + line],
      qa: p.qa || 'metro.timeline.' + line,
      data: { line: line, step: step },
      style: { '--tr-move': spec.move + 'ms' },
      attrs: { role: 'group' }
    },
    h('div', { class: 'tr-tl__track' }),
    h('div', { class: 'tr-tl__done' }),
    h('div', { class: 'tr-tl__discs' }, discs),
    h('div', { class: 'tr-tl__train' },
      h('div', { class: 'tr-tl__bars' }, h('i'), h('i'), h('i')),
      h('div', { class: 'tr-tl__win' })),
    names,
    times);

    function writeNames() {
      for (var k = 0; k < M.STEPS; k++) A.dom.text(names[k], A.i18n.t('metro.stop.' + line + '.' + k));
      el.setAttribute('aria-label', A.i18n.t('metro.timeline.aria', { line: A.tr.lineName(line) }));
    }

    function writeTimes(list) {
      for (var k = 0; k < M.STEPS; k++) A.dom.text(times[k], list[k]);
    }

    function setStep(next) {
      next = Math.max(0, Math.min(M.STEPS - 1, Math.floor(Number(next) || 0)));
      if (shown.step === next) return;
      shown.step = next;
      // the last step (back to the first station) is a short one (0.8 s), every other step takes the speed of the line
      el.style.setProperty('--tr-move', (next === 0 ? M.RESET : spec.move) + 'ms');
      el.setAttribute('data-step', String(next));
      for (var k = 0; k < M.STEPS; k++) {
        discs[k].classList.toggle('is-seen', k <= next);
        names[k].classList.toggle('is-on', k === next);
        times[k].classList.toggle('is-on', k === next);
        if (k === next) names[k].setAttribute('aria-current', 'step');
        else names[k].removeAttribute('aria-current');
      }
    }

    writeNames();
    writeTimes(s0.times);
    setStep(s0.variant);

    el.trApi = {
      update: function (s) {
        setStep(s.variant);
        writeTimes(s.times);
      },
      relang: writeNames
    };
    return el;
  }

  A.ui.register('tr.metroTimeline', {
    build: build,
    kit: {
      group: 'Transit',
      title: 'Metro timeline',
      proposal: false,
      notes: 'Props: {line: 1 | 2 | 3, step 0..4, state}. Five stations, the train and the travelled line follow the step with a CSS transition of 1.4 s (line 1; 1.6 s / 1.8 s for lines 2 / 3), the way back takes 0.8 s. The later moves of lines 2 and 3 were not read from Figma: they are assumed equal to line 1.',
      examples: [
        { label: 'Line 1, first station (Figma comp)', props: { line: '1', step: 0 } },
        { label: 'Line 2, third station', props: { line: '2', step: 2 } },
        { label: 'Line 3, last station', props: { line: '3', step: 4 } }
      ],
      states: []
    }
  });
})(window.AION);
