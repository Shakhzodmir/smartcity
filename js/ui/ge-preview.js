/**
 * ge.preview - the small mirrored camera preview of the gesture control (camera mode): the live picture, the hand landmarks on top, a status badge.
 * Added in the demo (not in Figma): a PROPOSAL. gesture-camera.js plays the stream into .ge-preview__video and draws the landmarks onto .ge-preview__canvas.
 *
 * props: {state: 'starting' | 'loading' | 'live' | 'tracking' (default 'starting'), static: bool (kit: no absolute position), class}
 *   starting = waiting for the camera, loading = the hand-tracking files are loading, live = the camera runs and no hand is seen, tracking = a hand is seen.
 * Mirroring: the video and the canvas are both flipped by css (scaleX(-1)), like a mirror; the landmarks are drawn in the unflipped picture coordinates,
 * so the flip happens exactly once, in css. The badge text is not flipped. Purely visual (pointer-events none, the video is aria-hidden).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var t = function (key) { return A.i18n.t(key); };

  var STATES = ['starting', 'loading', 'live', 'tracking'];

  /** Sets the state of a preview element: data-state and the translated badge text. Unknown states are ignored. */
  function setState(el, state) {
    if (!el || STATES.indexOf(state) < 0) return;
    el.setAttribute('data-state', state);
    var badge = el.querySelector('.ge-preview__badge');
    if (!badge) return;
    var key = 'gesture.preview.' + state;
    badge.setAttribute('data-i18n', key);
    A.dom.text(badge, t(key));
  }

  A.ui.register('ge.preview', {
    build: function (p) {
      var state = STATES.indexOf(p.state) >= 0 ? p.state : 'starting';
      var video = h('video', {
        class: 'ge-preview__video',
        attrs: { playsinline: true, autoplay: true, 'aria-hidden': 'true', tabindex: '-1', disablepictureinpicture: true, disableremoteplayback: true }
      });
      video.muted = true;
      var canvas = h('canvas', { class: 'ge-preview__canvas', attrs: { width: 640, height: 480, 'aria-hidden': 'true' } });
      var badge = h('span', { class: 'ge-preview__badge', attrs: { role: 'status' } });
      var el = h('div', {
        class: ['ge-preview', p.static ? 'ge-preview--static' : '', p.class],
        qa: 'gesture.preview',
        attrs: { role: 'group', 'aria-label': t('gesture.preview.label'), 'data-i18n-attr': 'aria-label:gesture.preview.label' }
      }, video, canvas, badge);
      setState(el, state);
      return el;
    },
    kit: {
      group: 'Gesture',
      title: 'Camera preview',
      proposal: true,
      notes: 'Added in demo: mirrored camera picture with the hand landmarks (camera mode only). In the kit there is no camera: the box shows its states.',
      examples: [
        { label: 'Live', props: { state: 'live', static: true } },
        { label: 'Tracking', props: { state: 'tracking', static: true } }
      ],
      states: [
        { name: 'starting', props: { state: 'starting', static: true } },
        { name: 'loading', props: { state: 'loading', static: true } }
      ]
    }
  });

  (A.gesture = A.gesture || {}).setPreviewState = setState;
})(window.AION);
