/**
 * Shared helpers of the weather components (js/ui/wx-*.js). Components stay presentational: the tab hands them finished strings and numbers.
 *
 *   AION.wxUi.setText(el, value)       textContent only when it changed
 *   AION.wxUi.setAttr(el, name, value) null / undefined / false removes the attribute, anything else is written as a string
 *   AION.wxUi.merge(a, b)              a copy of a with the own properties of b on top (props of a component update)
 *   AION.wxUi.icon(slot, kind, isDay, size)   put an AION.ui.weatherIcon into `slot`, rebuilding it only when kind, day part or size changed
 *   AION.wxUi.precipSegments(mm)       the five fill fractions of the precipitation bar (1 mm per segment)
 *   AION.wxUi.img(cls, src)            a decorative <img> (alt "", not draggable)
 * Every component that can change after it was built gives its element a `wxUpdate(patch)` function: the tab calls it with the changed props.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var W = (A.wxUi = {});

  W.setText = function (el, value) {
    var s = value === null || value === undefined ? '' : String(value);
    if (el.textContent !== s) el.textContent = s;
  };

  W.setAttr = function (el, name, value) {
    if (value === null || value === undefined || value === false) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
      return;
    }
    var s = String(value);
    if (el.getAttribute(name) !== s) el.setAttribute(name, s);
  };

  W.merge = function (a, b) {
    var o = {};
    var k;
    for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) o[k] = a[k];
    for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) o[k] = b[k];
    return o;
  };

  W.icon = function (slot, kind, isDay, size) {
    var key = kind + '|' + (isDay === false ? 'n' : 'd') + '|' + size;
    var cur = slot.firstElementChild;
    if (cur && cur.getAttribute('data-wx-key') === key) return cur;
    var el = A.ui.build('ui.weatherIcon', { kind: kind, isDay: isDay !== false, size: size });
    el.setAttribute('data-wx-key', key);
    if (cur) slot.replaceChild(el, cur);
    else slot.appendChild(el);
    return el;
  };

  /** Five segments, one per millimetre of precipitation: how full each one is (0..1). More than 5 mm fills them all. */
  W.precipSegments = function (mm) {
    var v = typeof mm === 'number' && isFinite(mm) && mm > 0 ? mm : 0;
    var out = [];
    for (var i = 0; i < 5; i++) out.push(Math.max(0, Math.min(1, Math.round((v - i) * 100) / 100)));
    return out;
  };

  W.img = function (cls, src) {
    return h('img', { class: cls, attrs: { src: src, alt: '', draggable: 'false' } });
  };
})(window.AION);
