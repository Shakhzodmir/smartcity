/**
 * ge.help - the small "how to" card of the gesture control: point, pinch, swipe, open palm, and (pointer mode) the mouse and keyboard stand-ins.
 * Added in the demo (not in Figma): a PROPOSAL. The icons are the emoji of the AION brochure (Interface Design: swipe up / down / left / right, select);
 * the brochure selects with a fist, the demo selects by holding still (dwell) or by a pinch: that part is a PROPOSAL too.
 *
 * props: {mode: 'pointer' | 'camera' (default 'pointer'), static: bool (kit: no absolute position), onClose: fn, class}
 * The card is not modal (the screen behind it keeps working); gesture.js shows it when a mode is turned on and when the "how to use" button is pressed.
 * Texts come from js/i18n/gesture.js (data-i18n, so a language change translates them in place); the keys of the two modes are both in the markup,
 * css shows the one that matches data-mode (gesture.js changes data-mode when the mode changes).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var t = function (key) { return A.i18n.t(key); };

  // emoji written as escapes: the file stays plain ASCII whatever an editor does to it
  var POINT = '☝️';
  var PINCH = '🤏';
  var SWIPE = '👈👉';   // left and right
  var SCROLL = '👆👇';  // up and down
  var PALM = '✋';
  var seq = 0;

  /** An element whose text is a translated key (re-translated by AION.i18n.apply on a language change). */
  function tx(tag, cls, key) {
    return h(tag, { class: cls, attrs: { 'data-i18n': key }, text: t(key) });
  }

  function item(id, icon, extraIcon) {
    var glyph = h('span', { class: 'ge-help__icon', attrs: { 'aria-hidden': 'true' } },
      h('span', { class: 'ge-help__emoji', text: icon }),
      extraIcon ? h('span', { class: 'ge-help__emoji ge-help__emoji--second', text: extraIcon }) : null);
    return h('li', { class: 'ge-help__item', data: { item: id } },
      glyph,
      h('div', { class: 'ge-help__copy' },
        tx('h3', 'ge-help__item-title', 'gesture.help.' + id + '.title'),
        tx('p', 'ge-help__item-text', 'gesture.help.' + id + '.text')));
  }

  A.ui.register('ge.help', {
    build: function (p) {
      var mode = p.mode === 'camera' ? 'camera' : 'pointer';
      var titleId = 'ge-help-title-' + (++seq);
      var close = h('button', {
        class: 'ge-help__close',
        qa: 'gesture.help.close',
        attrs: { type: 'button', 'data-i18n': 'gesture.help.close' },
        text: t('gesture.help.close'),
        on: { click: function () { if (typeof p.onClose === 'function') p.onClose(); } }
      });
      return h('section', {
        class: ['ge-help', p.static ? 'ge-help--static' : '', p.class],
        qa: 'gesture.help',
        attrs: { role: 'dialog', 'aria-labelledby': titleId },
        data: { mode: mode }
      },
      h('header', { class: 'ge-help__head' },
        h('span', { class: 'ge-help__badge', text: PALM, attrs: { 'aria-hidden': 'true' } }),
        h('div', { class: 'ge-help__headtext' },
          h('h2', { class: 'ge-help__title', id: titleId, attrs: { 'data-i18n': 'gesture.help.title' }, text: t('gesture.help.title') }),
          tx('p', 'ge-help__lead ge-help__lead--pointer', 'gesture.help.lead.pointer'),
          tx('p', 'ge-help__lead ge-help__lead--camera', 'gesture.help.lead.camera'))),
      h('ul', { class: 'ge-help__list' },
        item('point', POINT),
        item('pinch', PINCH),
        item('swipe', SWIPE, SCROLL),
        item('palm', PALM)),
      h('div', { class: 'ge-help__keys' },
        tx('h3', 'ge-help__keys-title', 'gesture.help.keys.title'),
        tx('p', 'ge-help__keys-line', 'gesture.help.keys.mouse'),
        tx('p', 'ge-help__keys-line', 'gesture.help.keys.keyboard')),
      h('footer', { class: 'ge-help__foot' }, close));
    },
    kit: {
      group: 'Gesture',
      title: 'Gesture help card',
      proposal: true,
      notes: 'Added in demo: shown when gesture mode is turned on. Icons follow the brochure (swipe arrows, select); the pinch and the 1.2 s hold are PROPOSALS.',
      examples: [
        { label: 'Pointer mode', props: { mode: 'pointer', static: true } },
        { label: 'Camera mode', props: { mode: 'camera', static: true } }
      ],
      states: []
    }
  });
})(window.AION);
