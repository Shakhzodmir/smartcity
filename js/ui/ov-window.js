/**
 * ov.window - the frame of the three windows of the design (search, emergency info, settings): ui.window with the look of the Figma
 * ICONS-page windows (1159 px wide, radius 60, fill #00325e80, 1 px border, title Bold, a plain white "X" at the top right).
 *
 * props: {id ('search' | 'emergency' | 'settings'; the data-qa of the close button is overlay.<id>.close), titleKey, class, children}
 *
 * The close button is the one of ui.window (it keeps the data-qa, the accessible name and the focus handling); its "×" is replaced by the
 * drawn X (assets/overlays/ov-close-x.svg, the Figma glyph is Advent Pro, which is not bundled) and its touch area is 110 px.
 * A click on it closes the window with the 190 ms dissolve of the prototype: the backdrop and the window fade out together, then
 * AION.overlay.close() runs (the manager closes at once on Escape and on a click outside; that is requested in docs/REQUESTS.md).
 * With reduced motion (or QA mode) it closes at once. Where the window is not inside the manager (the UI Kit page) it does nothing special.
 */
(function (A) {
  'use strict';

  var closing = false;
  var OWN = ['search', 'emergency', 'settings'];

  // #stage[data-ov="<id>"] while one of the three windows is open: css/overlays/ov-position.css (design backdrop, rail above it) hangs on it
  A.ready(function markStageWhileOpen() {
    var stage = A.stage && A.stage.el;
    if (!stage) return; // the UI Kit page has no stage
    function sync() {
      var id = A.overlay.current();
      if (OWN.indexOf(id) >= 0) stage.setAttribute('data-ov', id);
      else stage.removeAttribute('data-ov');
    }
    A.bus.on('overlay:open', sync);
    A.bus.on('overlay:close', sync);
    sync();
  });

  function dissolveClose(win, id) {
    var host = win.closest ? win.closest('.ui-overlay') : null;
    if (A.motion.immediate() || !host || typeof host.animate !== 'function') {
      A.overlay.close();
      return;
    }
    if (closing) return;
    closing = true;
    var fade = A.motion.animate(host, [{ opacity: 1 }, { opacity: 0 }], { duration: A.motion.dur.fast, fill: 'forwards' });
    fade.then(function () {
      closing = false;
      if (A.overlay.current() === id) A.overlay.close();
      fade.cancel(); // the host is shown again by the next open
    });
  }

  A.ui.register('ov.window', {
    build: function (p) {
      var id = p.id || 'window';
      var el = A.ui.build('ui.window', {
        id: id,
        titleKey: p.titleKey,
        title: p.title,
        class: ['ov-win', 'ov-win--' + id, p.class],
        children: p.children
      });
      el.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('.ui-window__close') : null;
        if (!btn || !el.contains(btn) || A.overlay.current() !== id) return;
        e.stopPropagation(); // the button's own handler would close without the dissolve
        dissolveClose(el, id);
      }, true);
      return el;
    },
    kit: {
      group: 'Windows',
      title: 'Window frame (Figma look)',
      proposal: false,
      notes: 'Frame of the search, emergency info and settings windows: 1159 px wide, radius 60, fill #00325e80, border 1 px #ffffffbf, Bold title, drawn "X" (110 px touch area) that closes with the 190 ms dissolve. Built on ui.window.',
      examples: [
        { label: 'Search (title only)', props: { id: 'kit-search', titleKey: 'overlay.search.title', children: 'Body' } }
      ],
      states: []
    }
  });
})(window.AION);
