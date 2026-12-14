/**
 * UI Kit 4/12: the specimen frame. A specimen is a component built by AION.ui.build and shown in a box that copies the CONTEXT of the stage:
 * the font, size, line height and colour that css/stage.css gives to .stage, and the 1443 px wide column of the tab content. The box is
 * scaled with transform: scale() and has a sizer of the scaled size next to it (a transform does not change the layout), so that the page
 * flows around the real size. The specimen is inert: it is a picture, not a control. Hover, focus and pressed looks are forced with the
 * is-* classes the components bring themselves (kit.states); nothing here changes a component.
 *
 *   AION.kit.frame.CONTEXT_WIDTH   1443
 *   AION.kit.frame.BACKDROPS       ['page', 'clear', 'snow', 'overcast', 'dark', 'light']
 *   AION.kit.frame.SCALES          ['fit', 100, 50]
 *   AION.kit.frame.specimen(name, props, opts) -> {figure, node, failed}   opts: {label, code (label in the code font), kind: 'example' | 'state', actions: [Element]}
 *   AION.kit.frame.composition(parts, opts) -> {figure, node, failed}   parts: [{name, props}], opts as above plus layout 'stack' | 'row'
 *   AION.kit.frame.stagebox(opts) -> Element     opts: {backdrop, scale, qa}; F.add(box, figure) for each specimen, then layout(box)
 *   AION.kit.frame.layout(box)     measure the specimens of a box and apply the scale
 *   AION.kit.frame.setBackdrop(box, name) / setScale(box, mode) / layoutAll()
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var F = (K.frame = {});

  F.CONTEXT_WIDTH = 1443;
  F.BACKDROPS = ['page', 'clear', 'snow', 'overcast', 'dark', 'light'];
  F.SCALES = ['fit', 100, 50];

  function h() { return A.dom.h.apply(null, arguments); }

  var observer = null;
  var pending = {};
  var scheduled = false;
  var boxes = [];

  /** The figure of a specimen (caption + inert stage context) around an already built node. */
  function figureFor(node, failed, opts) {
    var ctx = h('div', { class: 'kit-ctx', attrs: { inert: '' } }, node);
    var sizer = h('div', { class: 'kit-spec__sizer' }, ctx);
    var caption = h('figcaption', { class: 'kit-spec__cap' },
      h('span', { class: ['kit-spec__label', opts.code ? 'kit-spec__label--code' : ''], text: opts.label || '' }),
      opts.kind === 'state' ? h('span', { class: 'kit-spec__kind', text: K.ui ? A.i18n.t('kit.kind.state') : 'state' }) : null,
      opts.actions || null);
    var figure = h('figure', {
      class: ['kit-spec', failed ? 'kit-spec--error' : ''],
      data: { kind: opts.kind || 'example', failed: failed ? '1' : '0' }
    }, caption, h('div', { class: 'kit-spec__view' }, sizer));
    return { figure: figure, node: node, ctx: ctx, sizer: sizer, failed: failed };
  }

  function isError(node) {
    return !!(node && node.classList && (node.classList.contains('ui-error') || (node.querySelector && node.querySelector('.ui-error'))));
  }

  /** Build one specimen. Never throws: AION.ui.build answers a broken component with the small error panel. */
  F.specimen = function (name, props, opts) {
    var node = A.ui.build(name, props);
    return figureFor(node, isError(node), opts || {});
  };

  /**
   * A composition: several registry components (parts: [{name, props} | {node}], a node is one that AION.ui.build made already) put together in ONE stage context, in a column
   * (opts.layout 'stack', the default: like the content of a tab) or in a row ('row'). Nothing is built by hand: every part is a component.
   */
  F.composition = function (parts, opts) {
    opts = opts || {};
    var kids = parts.map(function (p) { return p.node || A.ui.build(p.name, p.props || {}); });
    var node = h('div', { class: ['kit-compose', 'kit-compose--' + (opts.layout || 'stack')], data: { parts: String(parts.length) } }, kids);
    return figureFor(node, isError(node), opts);
  };

  /**
   * The box with the backdrop: an outer element (rounded, clips, carries data-backdrop and data-scale) with three backdrop layers (photo, rain or
   * storm tint, night overlay, like the sky of the shell) and an inner scroller that holds the specimens. Add specimens with F.add(box, figure).
   */
  F.stagebox = function (opts) {
    opts = opts || {};
    var scroller = h('div', { class: 'kit-stagebox__scroll' });
    var box = h('div', {
      class: 'kit-stagebox',
      qa: opts.qa,
      attrs: { 'data-backdrop': opts.backdrop || 'page', 'data-scale': String(opts.scale || 'fit') }
    }, F.backdropLayers(), scroller);
    box.__scroll = scroller;
    boxes.push(box);
    return box;
  };

  /** The three layers of a sky (photo, tint, night), the same markup for the page sky and for the boxes. */
  F.backdropLayers = function () {
    return h('div', { class: 'kit-bd', attrs: { 'aria-hidden': 'true' } },
      h('span', { class: 'kit-bd__photo' }), h('span', { class: 'kit-bd__tint' }), h('span', { class: 'kit-bd__night' }));
  };

  F.add = function (box, figure) {
    (box.__scroll || box).appendChild(figure);
    return figure;
  };

  F.setBackdrop = function (box, name) {
    if (F.BACKDROPS.indexOf(name) < 0) return;
    box.setAttribute('data-backdrop', name);
  };

  F.setScale = function (box, mode) {
    box.setAttribute('data-scale', String(mode));
    F.layout(box);
  };

  /** Natural size of a specimen: where the built element ends inside the context box (at scale 1, the box is 1443 px wide). */
  function natural(spec) {
    var sizer = spec.querySelector('.kit-spec__sizer');
    var ctx = sizer && sizer.firstElementChild;
    var node = ctx && ctx.firstElementChild;
    if (!node) return { w: 0, h: 0 };
    var w = Math.ceil(node.offsetLeft + node.offsetWidth);
    var hgt = Math.ceil(node.offsetTop + node.offsetHeight);
    if (!w || !hgt) {
      var r = node.getBoundingClientRect();
      var cr = ctx.getBoundingClientRect();
      var k = cr.width && ctx.offsetWidth ? cr.width / ctx.offsetWidth : 1;
      w = Math.ceil((r.right - cr.left) / k) || 0;
      hgt = Math.ceil((r.bottom - cr.top) / k) || 0;
    }
    return { w: Math.max(w, 1), h: Math.max(hgt, 1) };
  }

  /** Measure every specimen of the box (one read pass), then write sizes and scale (one write pass). */
  F.layout = function (box) {
    if (!box || !box.isConnected) return;
    var L = K.logic;
    var mode = box.getAttribute('data-scale');
    var scroller = box.__scroll || box;
    var cs = window.getComputedStyle(scroller);
    var avail = scroller.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var specs = Array.prototype.slice.call(scroller.querySelectorAll(':scope > .kit-spec'));
    var sizes = specs.map(function (s) { return natural(s); });
    specs.forEach(function (s, i) {
      var nat = sizes[i];
      var scale = mode === 'fit' ? L.fitScale(avail - 4, nat.w, 1) : Number(mode) / 100;
      var sizer = s.querySelector('.kit-spec__sizer');
      sizer.style.setProperty('--kit-w', String(nat.w));
      sizer.style.setProperty('--kit-h', String(nat.h));
      sizer.style.setProperty('--kit-s', String(Math.round(scale * 10000) / 10000));
      s.setAttribute('data-natural', nat.w + 'x' + nat.h);
      s.setAttribute('data-scale-now', String(Math.round(scale * 1000) / 1000));
    });
  };

  F.layoutAll = function () {
    boxes = boxes.filter(function (b) { return b.isConnected; });
    boxes.forEach(F.layout);
  };

  function flush() {
    scheduled = false;
    var list = Object.keys(pending);
    pending = {};
    if (list.length) F.layoutAll();
  }

  function schedule() {
    pending.all = true;
    if (scheduled) return;
    scheduled = true;
    if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(flush);
    else window.setTimeout(flush, 16);
  }

  /** Re-measure when a box changes its width, a specimen changes its size, or the fonts arrive. Safe to call more than once. */
  F.watch = function (box) {
    if (typeof ResizeObserver !== 'function') return;
    if (!observer) observer = new ResizeObserver(schedule);
    observer.observe(box);
    Array.prototype.forEach.call(box.querySelectorAll('.kit-ctx > *'), function (n) { observer.observe(n); });
    if (box.__scroll) observer.observe(box.__scroll);
  };

  F.watchFonts = function () {
    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      document.fonts.ready.then(schedule, function () {});
    }
    window.addEventListener('resize', schedule);
  };

  /** Forget the boxes that are no longer on the page (after a rebuild). */
  F.prune = function () { boxes = boxes.filter(function (b) { return b.isConnected; }); };
})(window.AION);
