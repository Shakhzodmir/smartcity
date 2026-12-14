/**
 * ge.cursor - the virtual hand of the gesture control: a glass ring with a hand glyph and a progress ring (dwell).
 * Added in the demo (not in Figma): a PROPOSAL. A purely visual element (aria-hidden, pointer-events none); gesture.js moves it and sets its state.
 *
 * props: {state: 'idle' | 'hover' | 'dwell' | 'pinch' | 'palm' | 'lost', progress: 0..1, static: bool (kit: no absolute position)}
 * Driven from outside through attributes and custom properties, so that no animation is needed for the progress (QA mode has none):
 *   --ge-x, --ge-y   centre of the ring in stage px (e.g. "960px")      --ge-p   dwell progress 0..1      data-state   see above
 *   data-target      data-qa of the control under the ring (for tests)   data-p       progress rounded to 2 decimals (for tests)
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  // emoji written as escapes: the file stays plain ASCII whatever an editor does to it
  var GLYPHS = [
    { id: 'point', text: '☝️' },    // pointing up
    { id: 'pinch', text: '🤏' },    // pinching hand
    { id: 'palm', text: '✋' }            // raised hand
  ];

  /** Sets the dwell progress on a cursor element (0..1): the custom property that the css draws, and a rounded copy for tests. */
  function setProgress(el, p) {
    var v = Math.max(0, Math.min(1, +p || 0));
    el.style.setProperty('--ge-p', String(v));
    el.setAttribute('data-p', v.toFixed(2));
  }

  A.ui.register('ge.cursor', {
    build: function (p) {
      var state = p.state || 'idle';
      var arc = h('svg:circle', { class: 'ge-cursor__arc', attrs: { cx: 80, cy: 80, r: 72, pathLength: 100, fill: 'none' } });
      var track = h('svg:circle', { class: 'ge-cursor__track', attrs: { cx: 80, cy: 80, r: 72, fill: 'none' } });
      var progress = h('svg', { class: 'ge-cursor__progress', attrs: { viewBox: '0 0 160 160', 'aria-hidden': 'true', focusable: 'false' } }, track, arc);
      var glyphs = GLYPHS.map(function (g) {
        return h('span', { class: 'ge-cursor__glyph ge-cursor__glyph--' + g.id, text: g.text });
      });
      var el = h('div', {
        class: ['ge-cursor', p.static ? 'ge-cursor--static' : '', p.class],
        qa: 'gesture.cursor',
        attrs: { 'aria-hidden': 'true' },
        data: { state: state }
      }, progress, h('span', { class: 'ge-cursor__ring' }, glyphs));
      setProgress(el, p.progress || 0);
      return el;
    },
    kit: {
      group: 'Gesture',
      title: 'Hand cursor',
      proposal: true,
      notes: 'Added in demo: the virtual hand. A glass ring with a hand glyph; the yellow ring fills while the hand holds still over a control (dwell, 1.2 s).',
      examples: [
        { label: 'Idle', props: { state: 'idle', static: true } },
        { label: 'Dwell 60 %', props: { state: 'dwell', progress: 0.6, static: true } }
      ],
      states: [
        { name: 'hover', props: { state: 'hover', static: true } },
        { name: 'dwell', props: { state: 'dwell', progress: 0.3, static: true } },
        { name: 'pinch', props: { state: 'pinch', static: true } },
        { name: 'palm', props: { state: 'palm', static: true } },
        { name: 'lost', props: { state: 'lost', static: true } }
      ]
    }
  });

  (A.gesture = A.gesture || {}).setCursorProgress = setProgress;
})(window.AION);
