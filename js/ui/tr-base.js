/**
 * TRANSIT tab, shared parts (loaded first of the tr-*.js files, "tr-ba" sorts before "tr-bu", "tr-m", "tr-n", "tr-s", "tr-t"):
 * helpers on AION.tr and the small component
 *   tr.demoTag   the "Demo" pill (a plain label, not a button)                                  PROPOSAL (Figma has no label)
 *
 * The components of the transit tab (js/ui/tr-*.js, css/ui/tr-*.css) take their data as props (a state of AION.transitModel), so each one also builds
 * from its UI Kit example alone (ui-kit.html loads no shell and no data provider). Every component element carries an API object `el.trApi`
 * ({update(state, sky), relang(), ...}) that the tab calls: texts that are plain i18n keys are data-i18n elements (translated by AION.i18n.apply),
 * texts with a variable are written by update() / relang(). Helpers are looked up at call time: the files load in alphabetical order.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var seq = 0;

  var tr = (A.tr = A.tr || {});

  /** A page-unique id for aria-controls and friends. */
  tr.uid = function (prefix) {
    seq += 1;
    return (prefix || 'tr') + '-' + seq;
  };

  /** An element whose text is an i18n key (re-translated by AION.i18n.apply on a language change). extra: {id, qa, attrs{}}. */
  tr.tx = function (tag, cls, key, extra) {
    var attrs = { 'data-i18n': key };
    var props = { class: cls, attrs: attrs, text: A.i18n.t(key) };
    if (extra) {
      if (extra.id) props.id = extra.id;
      if (extra.qa) props.qa = extra.qa;
      if (extra.attrs) for (var k in extra.attrs) if (Object.prototype.hasOwnProperty.call(extra.attrs, k)) attrs[k] = extra.attrs[k];
    }
    return h(tag, props);
  };

  /** The route name on one line (the Korean title has two spaces before the number): used in accessible names. */
  tr.routeName = function (bus) { return A.i18n.t('transit.route.' + bus).replace(/\s+/g, ' ').trim(); };

  /** "1 호선" / "LINE 1". */
  tr.lineName = function (line) { return A.i18n.t('metro.line.name', { n: line }); };

  /** The sky the temperature chips draw: {wx: 'clear' | 'overcast' | ..., isDay} from the store (defaults: clear, day). */
  tr.sky = function () {
    var s = A.store;
    var wx = s && s.get ? s.get('wx') : null;
    var part = s && s.get ? s.get('daypart') : null;
    return { wx: wx || 'clear', isDay: part !== 'night' };
  };

  /** The loop time (ms) at which the strip / timeline of a vehicle rests on stop `step` (0..4): for the UI Kit and the tests. */
  tr.loopAt = function (move, step) {
    var k = Math.max(0, Math.min(A.transitModel.STEPS - 1, Math.floor(Number(step) || 0)));
    return k * (A.transitModel.DWELL + move);
  };

  /**
   * A weather icon that follows the sky. host = the element that holds it, sizes = {kind: edge in px, def: px} (the Figma art differs per kind:
   * the sun art is 225 % of its box, the clouds are as wide as the box). Returns sync(baseKind, sky): rebuilds the icon only when the kind or
   * day / night changed (the kind is the route's own while the sky is clear, 'cloudy' for an overcast sky, the weather mode otherwise).
   */
  tr.skyIcon = function (host, sizes) {
    var cur = { kind: null, day: null };
    return function sync(baseKind, sky) {
      sky = sky || tr.sky();
      var kind = A.transitModel.chipKind(baseKind, sky.wx, function (k) { return Object.prototype.hasOwnProperty.call(A.ui.weatherKinds, k); });
      var day = sky.isDay !== false;
      if (cur.kind === kind && cur.day === day) return;
      cur.kind = kind;
      cur.day = day;
      A.dom.clear(host);
      host.setAttribute('data-kind', kind);
      host.setAttribute('data-day', day ? '1' : '0');
      // a cloud on a bus card is the single grey cloud of the Figma frame ("N CLOUD"), not the blue pair of the header
      host.appendChild(kind === 'cloudy'
        ? h('img', { class: 'tr-chip__cloud', attrs: { src: 'assets/wx/cloud-night.svg', alt: '', draggable: 'false' } })
        : A.ui.build('ui.weatherIcon', { kind: kind, isDay: day, size: sizes[kind] || sizes.def }));
    };
  };

  // ---- tr.demoTag ---------------------------------------------------------------------------------------------------------------------
  /** props: {class, qa}. A small static glass pill: the buses and trains of this tab are simulated. */
  A.ui.register('tr.demoTag', {
    build: function (p) {
      var tag = tr.tx('span', ['tr-demo', 'ui-glass', 'ui-glass--round', p.class], 'transit.demo', {
        qa: p.qa || 'transit.demo',
        attrs: { 'data-i18n-attr': 'title:transit.demo.hint' }
      });
      tag.setAttribute('title', A.i18n.t('transit.demo.hint'));
      return tag;
    },
    kit: {
      group: 'Transit',
      title: 'Demo tag',
      proposal: true,
      examples: [{ label: 'Default', props: {} }],
      states: []
    }
  });
})(window.AION);
