/**
 * AION core 9/16: AION.stage (docs/ARCHITECTURE.md section 3).
 *
 * The design stage is exactly 1920 x 3414 px. #stage is scaled with transform: scale() to fit the area of #viewport
 * (mode 'contain' with letterbox, 'width' or 'height'; ?fit=...). The scale goes to the custom property --stage-scale on #viewport,
 * the css does the rest (css/stage.css). The stage element also carries the app state as attributes:
 *   data-wx (store.wx), data-day (store.daypart), data-day-mode, data-fx, data-lang, data-reduced, data-text-scale.
 *
 *   scale                     current scale factor (a number)
 *   toStage(clientX, clientY) -> {x, y}   pointer coordinates in stage px (for gestures and hit tests)
 *   fitScale(availW, availH, mode)        the pure calculation
 *   onResize(fn) -> off       fn(scale) after every re-fit
 *   fit()                     measure and apply (called by itself on resize)
 */
(function (A) {
  'use strict';

  var W = 1920;
  var H = 3414;
  var MODES = ['contain', 'width', 'height'];
  var resizeHandlers = [];
  var observer = null;

  function fitScale(availW, availH, mode) {
    var sw = availW / W;
    var sh = availH / H;
    var s = mode === 'width' ? sw : mode === 'height' ? sh : Math.min(sw, sh);
    return s > 0.01 && isFinite(s) ? s : 0.01;
  }

  var stage = {
    w: W,
    h: H,
    scale: 1,
    mode: 'contain',
    el: null,
    wrap: null,
    viewport: null,
    fitScale: fitScale,

    setMode: function (mode) {
      if (MODES.indexOf(mode) < 0) return;
      stage.mode = mode;
      if (stage.viewport) stage.viewport.setAttribute('data-fit', mode);
      stage.fit();
    },

    fit: function () {
      var vp = stage.viewport;
      if (!vp) return stage.scale;
      var s = fitScale(vp.clientWidth, vp.clientHeight, stage.mode);
      if (Math.abs(s - stage.scale) > 1e-6 || !vp.style.getPropertyValue('--stage-scale')) {
        stage.scale = s;
        vp.style.setProperty('--stage-scale', String(s));
        var list = resizeHandlers.slice();
        for (var i = 0; i < list.length; i++) {
          (function (fn) { A.guard('stage', 'onResize', function () { return fn(s); }); })(list[i]); // returned: an async handler that rejects is recorded (CT-02)
        }
      }
      return stage.scale;
    },

    onResize: function (fn) {
      resizeHandlers.push(fn);
      return function off() {
        var at = resizeHandlers.indexOf(fn);
        if (at >= 0) resizeHandlers.splice(at, 1);
      };
    },

    /** Client (pointer) coordinates -> stage px. Uses the measured box, so it is right whatever the transform is. */
    toStage: function (clientX, clientY) {
      var el = stage.el;
      if (!el) return { x: clientX, y: clientY };
      var r = el.getBoundingClientRect();
      var sx = r.width ? r.width / W : stage.scale;
      var sy = r.height ? r.height / H : stage.scale;
      return { x: (clientX - r.left) / sx, y: (clientY - r.top) / sy };
    },

    /** Find the page skeleton, bind the attributes to the store, fit. Returns false when the page has no stage (ui-kit.html). */
    init: function (opts) {
      opts = opts || {};
      stage.viewport = document.getElementById('viewport');
      stage.wrap = document.getElementById('stage-wrap');
      stage.el = document.getElementById('stage');
      if (!stage.el || !stage.viewport) return false;
      if (MODES.indexOf(opts.fit) >= 0) stage.mode = opts.fit;
      else if (opts.fit !== undefined && opts.fit !== '') A.report('stage', 'fit', new Error('ignored invalid start value for "fit": ' + JSON.stringify(opts.fit)));
      stage.viewport.setAttribute('data-fit', stage.mode);

      var el = stage.el;
      var docEl = document.documentElement;
      var store = A.store;
      function bind(key, apply) {
        apply(store.get(key));
        store.on(key, apply);
      }
      bind('wx', function (v) { el.setAttribute('data-wx', v); });
      bind('daypart', function (v) { el.setAttribute('data-day', v); });
      bind('dayMode', function (v) { el.setAttribute('data-day-mode', v); });
      bind('fx', function (v) { el.setAttribute('data-fx', v); });
      bind('lang', function (v) {
        el.setAttribute('data-lang', v);
        docEl.setAttribute('lang', v);
      });
      bind('reduced', function (v) { el.setAttribute('data-reduced', v ? '1' : '0'); });
      bind('textScale', function (v) {
        el.setAttribute('data-text-scale', String(v));
        el.style.setProperty('--text-scale', String(v));
      });

      stage.fit();
      if (typeof ResizeObserver === 'function') {
        observer = new ResizeObserver(function () { stage.fit(); });
        observer.observe(stage.viewport);
      } else {
        window.addEventListener('resize', stage.fit);
      }
      return true;
    }
  };

  A.stage = stage;
})(window.AION);
