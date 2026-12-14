/**
 * Voice area components 1/8: the shared parts of every vo.* component (AION.voUi) and the panel look.
 *
 *   voUi.panel(class, props)   the dark glass panel of the Figma voice screen: fill #122c3d80, border 1 px #ffffffbf, radius 20 (css class .vo-panel)
 *   voUi.micSvg()              the grey handheld microphone drawn on the round mic button (the Figma button shows the system emoji, which looks different on every
 *                              platform; this drawing looks the same everywhere)
 *   voUi.speakerSvg(muted)     the loudspeaker of the mute button (with a slash when muted)
 *   voUi.closeSvg()            the cross of the close button
 *   voUi.sendSvg()             the arrow of the send button
 *   voUi.i18n(el, key, attr)   mark an element so that AION.i18n.apply() keeps its text (or the attribute) in the current language
 *
 * Every component of this area is registered under the name vo.<part> (group "Voice" of the UI Kit) and has the class prefix vo-.
 * A component that changes while the screen runs gets `el.voUpdate(props)`; building one needs only AION.dom and AION.i18n (the UI Kit page has no stage).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var U = (A.voUi = A.voUi || {});

  var MIC_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
    '<g transform="rotate(40 50 50)">' +
    '<rect x="38" y="37" width="24" height="9" rx="3.5" fill="#d2d2d2"/>' +
    '<path d="M41 44H59L56.5 80Q56.2 86 51 86H49Q43.8 86 43.5 80Z" fill="#4b4b4b"/>' +
    '<path d="M44 46H49L48.2 84H47Q44.6 84 44.4 80Z" fill="#7a7a7a"/>' +
    '<rect x="46.5" y="54" width="7" height="13" rx="2" fill="#dcdcdc"/>' +
    '<rect x="48" y="56.5" width="4" height="8" rx="1.2" fill="#8c8c8c"/>' +
    '<circle cx="50" cy="26" r="18" fill="#9d9d9d"/>' +
    '<circle cx="48.6" cy="24.6" r="15.2" fill="#c4c4c4"/>' +
    '<path d="M36 25Q50 12 64 25" fill="none" stroke="#efefef" stroke-width="2.4" stroke-linecap="round"/>' +
    '<path d="M35.5 30Q50 22 64.5 30M37 35Q50 28 63 35" fill="none" stroke="#9a9a9a" stroke-width="1.2"/>' +
    '</g></svg>';

  var SPEAKER_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
    '<path d="M6 18H14L24 9V39L14 30H6Z" fill="#ffffff"/>' +
    '<path d="M31 17Q36 24 31 31M36.5 12Q45 24 36.5 36" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>' +
    '</svg>';

  var SPEAKER_MUTED_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
    '<path d="M6 18H14L24 9V39L14 30H6Z" fill="#ffffff"/>' +
    '<path d="M32 18L44 30M44 18L32 30" fill="none" stroke="#ffffff" stroke-width="3.4" stroke-linecap="round"/>' +
    '</svg>';

  var CLOSE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
    '<path d="M13 13L35 35M35 13L13 35" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>' +
    '</svg>';

  var SEND_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
    '<path d="M8 24H37M26 12L38 24L26 36" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  U.micSvg = function () { return A.dom.svg(MIC_SVG); };
  U.speakerSvg = function (muted) { return muted ? A.dom.svg(SPEAKER_MUTED_SVG) : A.dom.svg(SPEAKER_SVG); };
  U.closeSvg = function () { return A.dom.svg(CLOSE_SVG); };
  U.sendSvg = function () { return A.dom.svg(SEND_SVG); };

  U.panel = function (cls, props) {
    var p = props || {};
    p.class = ['vo-panel', cls, p.class];
    return h.apply(null, ['div', p].concat(Array.prototype.slice.call(arguments, 2)));
  };

  /** Keep the text (or one attribute) of an element in the current language: AION.i18n.apply() reads these attributes. */
  U.i18n = function (el, key, attr) {
    if (attr) {
      var prev = el.getAttribute('data-i18n-attr');
      el.setAttribute('data-i18n-attr', (prev ? prev + ';' : '') + attr + ':' + key);
      el.setAttribute(attr, A.i18n.t(key));
    } else {
      el.setAttribute('data-i18n', key);
      el.textContent = A.i18n.t(key);
    }
    return el;
  };

  /** A visually hidden text for screen readers (class .ui-sr-only of css/base.css). */
  U.sr = function (text) { return h('span', { class: 'ui-sr-only', text: text }); };
})(window.AION);
