/**
 * ge.indicator - the small pill on the stage that shows "gesture mode is on" (hand glyph, mode name) with two buttons: how to use, turn off.
 * Added in the demo (not in Figma): a PROPOSAL. gesture.js builds it once, puts it into its layer and shows it only while a mode is on.
 *
 * props: {mode: 'pointer' | 'camera' (default 'pointer'), static: bool (kit: no absolute position), onHelp: fn, onOff: fn, class}
 * Both mode names are in the markup; css shows the one that matches data-mode (gesture.js changes data-mode when the mode changes).
 * The two buttons are 80 x 80 touch targets (data-qa gesture.indicator.help and gesture.indicator.off).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var t = function (key) { return A.i18n.t(key); };

  var HAND = '✋';

  function tx(cls, key) {
    return h('span', { class: cls, attrs: { 'data-i18n': key }, text: t(key) });
  }

  function roundButton(qa, key, glyph, onClick) {
    return h('button', {
      class: 'ge-indicator__btn',
      qa: qa,
      attrs: { type: 'button', 'aria-label': t(key), 'data-i18n-attr': 'aria-label:' + key },
      on: { click: function () { if (typeof onClick === 'function') onClick(); } }
    }, h('span', { class: 'ge-indicator__btn-glyph', text: glyph, attrs: { 'aria-hidden': 'true' } }));
  }

  A.ui.register('ge.indicator', {
    build: function (p) {
      var mode = p.mode === 'camera' ? 'camera' : 'pointer';
      return h('div', {
        class: ['ge-indicator', p.static ? 'ge-indicator--static' : '', p.class],
        qa: 'gesture.indicator',
        attrs: { role: 'group', 'aria-label': t('gesture.indicator.on'), 'data-i18n-attr': 'aria-label:gesture.indicator.on' },
        data: { mode: mode }
      },
      h('span', { class: 'ge-indicator__glyph', text: HAND, attrs: { 'aria-hidden': 'true' } }),
      h('span', { class: 'ge-indicator__text' },
        tx('ge-indicator__title', 'gesture.indicator.on'),
        tx('ge-indicator__mode ge-indicator__mode--pointer', 'gesture.indicator.pointer'),
        tx('ge-indicator__mode ge-indicator__mode--camera', 'gesture.indicator.camera')),
      roundButton('gesture.indicator.help', 'gesture.indicator.help', '?', p.onHelp),
      roundButton('gesture.indicator.off', 'gesture.indicator.off', '×', p.onOff));
    },
    kit: {
      group: 'Gesture',
      title: 'Gesture mode indicator',
      proposal: true,
      notes: 'Added in demo: visible on the stage only while a gesture mode is on. Buttons: how to use, turn off (80 px targets).',
      examples: [
        { label: 'Pointer mode', props: { mode: 'pointer', static: true } },
        { label: 'Camera mode', props: { mode: 'camera', static: true } }
      ],
      states: []
    }
  });
})(window.AION);
