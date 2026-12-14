/**
 * AION core 14/16: AION.fx - the weather canvas host (docs/ARCHITECTURE.md 5.13).
 *
 * The core owns the canvas (inside #stage, between the sky and the content) and the loop; the weather area plugs in renderers:
 *   AION.fx.register({id, setScene(wx, daypart, quality), frame(ctx2d, dtMs, width, height), still?(ctx2d, width, height), stop?()})
 *   AION.fx.setScene(wx, daypart)      called by itself on every store change of wx / daypart
 * The internal resolution is at most half the stage (960 x 1707; a quarter for store.fx = 'low'); store.fx = 'off' hides the canvas and stops the loop.
 * The loop stops while the page is hidden (AION.motion.loop). In QA mode there is no loop: renderers only get one still frame.
 * Without a renderer the canvas stays empty.
 */
(function (A) {
  'use strict';

  var renderers = [];
  var scene = { wx: 'clear', daypart: 'day' };
  var canvas = null;
  var ctx = null;
  var stopLoop = null;

  function quality() { return A.store.get('fx'); }

  function resolution() {
    var q = quality();
    var f = q === 'low' ? 0.25 : 0.5;
    return { w: Math.round(1920 * f), h: Math.round(3414 * f) };
  }

  function resize() {
    if (!canvas) return;
    var r = resolution();
    if (canvas.width !== r.w) canvas.width = r.w;
    if (canvas.height !== r.h) canvas.height = r.h;
  }

  function each(method, args) {
    renderers.forEach(function (r) {
      if (typeof r[method] === 'function') A.guard('fx', (r.id || 'renderer') + ':' + method, function () { r[method].apply(r, args); });
    });
  }

  function frame(dt) {
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    each('frame', [ctx, dt, canvas.width, canvas.height]);
  }

  function refreshLoop() {
    if (stopLoop) { stopLoop(); stopLoop = null; }
    if (!canvas) return;
    var off = quality() === 'off';
    canvas.hidden = off;
    if (off || !renderers.length) return;
    if (A.store.get('qa')) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      each('still', [ctx, canvas.width, canvas.height]);
      return;
    }
    stopLoop = A.motion.loop(frame);
  }

  A.fx = {
    get scene() { return { wx: scene.wx, daypart: scene.daypart }; },
    get canvas() { return canvas; },

    register: function (renderer) {
      if (!renderer || typeof renderer !== 'object') {
        A.report('fx', 'register', new Error('register(renderer) needs an object'));
        return;
      }
      renderers = renderers.filter(function (r) { return r.id !== renderer.id || !renderer.id; });
      renderers.push(renderer);
      if (canvas) {
        A.guard('fx', (renderer.id || 'renderer') + ':setScene', function () {
          if (typeof renderer.setScene === 'function') renderer.setScene(scene.wx, scene.daypart, quality());
        });
        refreshLoop();
      }
    },

    setScene: function (wx, daypart) {
      scene.wx = wx || scene.wx;
      scene.daypart = daypart || scene.daypart;
      if (canvas) canvas.setAttribute('data-scene', scene.wx + ':' + scene.daypart);
      each('setScene', [scene.wx, scene.daypart, quality()]);
      if (canvas && A.store.get('qa') && renderers.length) refreshLoop();
    },

    /** Create the canvas inside the stage and follow the store. Without a stage (ui-kit.html) there is no canvas. */
    init: function () {
      var parent = A.stage && A.stage.el;
      if (!parent || canvas) return;
      canvas = A.dom.h('canvas', { class: 'sh-fx', qa: 'fx.canvas', attrs: { 'aria-hidden': 'true' } });
      ctx = canvas.getContext ? canvas.getContext('2d') : null;
      resize();
      parent.appendChild(canvas);
      scene.wx = A.store.get('wx');
      scene.daypart = A.store.get('daypart');
      canvas.setAttribute('data-scene', scene.wx + ':' + scene.daypart);
      A.store.on('wx', function (v) { A.fx.setScene(v, scene.daypart); });
      A.store.on('daypart', function (v) { A.fx.setScene(scene.wx, v); });
      A.store.on('fx', function () {
        resize();
        each('setScene', [scene.wx, scene.daypart, quality()]);
        refreshLoop();
      });
      refreshLoop();
    }
  };
})(window.AION);
