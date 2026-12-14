/**
 * Shell part: the sky. Three photographic skies from Figma (clear, snow, overcast: assets/bg/sky-*.jpg, 1920 x 3414), tints for
 * rain and storm (PROPOSAL: not in Figma) and the night overlay (Figma night screen: the day sky under a flat black 50 % overlay, rgba(0, 0, 0, 0.5);
 * the layer is last, so the tints are composed under it). Everything is switched by the attributes data-wx and data-day on #stage
 * (css/shell/background.css); there is no JS logic here.
 * Note: the four Figma tab screens of one weather mode share the same sky (checked pixel by pixel), so every tab shows the one sky of the mode.
 */
(function (A) {
  'use strict';

  var S = (A.shell = A.shell || {});
  var h = A.dom.h;

  S.mountBackground = function (stage) {
    var bg = h('div', { class: 'sh-bg', attrs: { 'aria-hidden': 'true' } },
      h('div', { class: 'sh-bg__layer sh-bg__layer--clear' }),
      h('div', { class: 'sh-bg__layer sh-bg__layer--snow' }),
      h('div', { class: 'sh-bg__layer sh-bg__layer--overcast' }),
      h('div', { class: 'sh-bg__tint sh-bg__tint--rain' }),
      h('div', { class: 'sh-bg__tint sh-bg__tint--storm' }),
      h('div', { class: 'sh-bg__night' }));
    stage.appendChild(bg);
    S.bg = bg;
  };
})(window.AION);
