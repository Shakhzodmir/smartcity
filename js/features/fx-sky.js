/**
 * Sky effects: the static sky grade under the weather canvas (the look of rain, storm and night; PROPOSAL: Figma has no such skies).
 * The shell shows the overcast photo with a flat tint for rain and storm and a flat navy overlay for night. Three layers improve that without touching
 * the shell: a dark gradient from the top, a cool mist at the bottom and a vignette. They are plain CSS (css/features/fx-sky.css), so they cost nothing per
 * frame, cross-fade like the sky layers of the shell, and are hidden with fx = off together with the canvas. This file only creates the elements, at READY
 * time, between the sky (z bg) and the canvas (z fx).
 */
(function (A) {
  'use strict';

  A.ready(function () {
    var stage = A.stage && A.stage.el;
    if (!stage) return; // ui-kit.html has no stage
    var h = A.dom.h;
    var sky = h('div', { class: 'fx-sky', attrs: { 'aria-hidden': 'true' } },
      h('div', { class: 'fx-sky__layer fx-sky__layer--rain' }),
      h('div', { class: 'fx-sky__layer fx-sky__layer--storm' }),
      h('div', { class: 'fx-sky__layer fx-sky__layer--night' }));
    var canvas = A.fx && A.fx.canvas;
    stage.insertBefore(sky, canvas && canvas.parentNode === stage ? canvas : null);
    A.fxkit.sky = sky;
  });
})(window.AION);
