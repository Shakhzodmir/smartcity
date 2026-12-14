/**
 * Weather area components 1/4: the panel shell and the small labels.
 *
 *   wx.panel         the glass panel of the weather tab (Figma "Overlay+Border+Shadow+OverlayBlur": 1435 px wide, radius 14, border 2 px, blur 5, shadow 0 8 32).
 *                    props: {variant: 'current' | 'hourly' | 'weekly' | 'tiles', titleKey, labelKey, qa, class, children}
 *                    `el.wxBody` is the content box; its origin is the OUTER corner of the panel, so Figma coordinates apply unchanged.
 *   wx.scrollButton  the 80 px round arrow button in the title row of the forecast panels. props: {dir: 'prev' | 'next' | 'up' | 'down', qa, labelKey, onClick}
 *                    `wxUpdate({disabled})` greys it when the list cannot scroll that way (aria-disabled, the button stays focusable)    PROPOSAL
 *   wx.demoTag       the small "Demo" pill (a plain label, not a button) that marks simulated weather                                    PROPOSAL (Figma has no label)
 *   wx.sourceTag     the footer pill with the data source: Open-Meteo (live) | Sample data (sample) | Demo (demo)                         PROPOSAL
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var W = A.wxUi;

  var VARIANTS = ['current', 'hourly', 'weekly', 'tiles'];

  A.ui.register('wx.panel', {
    build: function (p) {
      var variant = VARIANTS.indexOf(p.variant) >= 0 ? p.variant : 'current';
      var body = h('div', { class: 'wx-panel__body' });
      if (p.titleKey) body.appendChild(h('h2', { class: 'wx-panel__title', attrs: { 'data-i18n': p.titleKey }, text: A.i18n.t(p.titleKey) }));
      if (p.children) A.dom.append(body, p.children);
      var attrs = {};
      var key = p.labelKey || p.titleKey;
      if (key) {
        attrs['aria-label'] = A.i18n.t(key);
        attrs['data-i18n-attr'] = 'aria-label:' + key;
      }
      var el = h('section', {
        class: ['wx-panel', 'wx-panel--' + variant, 'ui-glass', 'ui-glass--blur', 'ui-glass--thick', 'ui-glass--r14', variant === 'current' ? 'ui-glass--soft' : '', p.class],
        qa: p.qa,
        attrs: attrs
      }, body);
      el.wxBody = body;
      return el;
    },
    kit: {
      group: 'Weather',
      title: 'Panel',
      proposal: false,
      notes: 'The four glass panels of the weather tab. The current-conditions panel has the lighter fill (#badfff33), the other three #badfff59.',
      examples: [
        { label: 'current (fill 20 %)', props: { variant: 'current', labelKey: 'weather.current.label', class: 'wx-panel--kit' } },
        { label: 'hourly (with title)', props: { variant: 'hourly', titleKey: 'weather.hourly.title', class: 'wx-panel--kit' } },
        { label: 'weekly (with title)', props: { variant: 'weekly', titleKey: 'weather.weekly.title', class: 'wx-panel--kit' } }
      ],
      states: []
    }
  });

  // ---- wx.scrollButton ----------------------------------------------------------------------------------------------------------
  var ARROWS = {
    prev: 'M23 8 L13 18 L23 28',
    next: 'M13 8 L23 18 L13 28',
    up: 'M8 23 L18 13 L28 23',
    down: 'M8 13 L18 23 L28 13'
  };

  A.ui.register('wx.scrollButton', {
    build: function (p) {
      var dir = Object.prototype.hasOwnProperty.call(ARROWS, p.dir) ? p.dir : 'next';
      var labelKey = p.labelKey || (dir === 'prev' || dir === 'next' ? 'weather.hours.' : 'weather.days.') + dir;
      var icon = h('svg', { class: 'wx-arrow__icon', attrs: { viewBox: '0 0 36 36', width: 36, height: 36, 'aria-hidden': 'true', focusable: 'false' } },
        h('svg:path', { attrs: { d: ARROWS[dir], fill: 'none', stroke: 'currentColor', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } }));
      var el = h('button', {
        class: ['wx-arrow', 'wx-arrow--' + dir, 'ui-glass', 'ui-glass--round', p.class],
        qa: p.qa,
        attrs: { type: 'button', 'aria-label': A.i18n.t(labelKey), 'data-i18n-attr': 'aria-label:' + labelKey },
        on: p.onClick ? { click: p.onClick } : undefined
      }, icon);
      el.wxUpdate = function (patch) {
        if (patch && Object.prototype.hasOwnProperty.call(patch, 'disabled')) W.setAttr(el, 'aria-disabled', patch.disabled ? 'true' : null);
      };
      if (p.disabled) el.wxUpdate({ disabled: true });
      return el;
    },
    kit: {
      group: 'Weather',
      title: 'Scroll button',
      proposal: true,
      notes: 'Not in Figma: the hourly strip and the weekly list scroll by drag, wheel and keys; these four buttons do the same with one tap.',
      examples: [
        { label: 'previous', props: { dir: 'prev' } },
        { label: 'next', props: { dir: 'next' } },
        { label: 'up', props: { dir: 'up' } },
        { label: 'down', props: { dir: 'down' } }
      ],
      states: [
        { name: 'hover', props: { dir: 'next', class: 'is-hover' } },
        { name: 'focus', props: { dir: 'next', class: 'is-focus' } },
        { name: 'pressed', props: { dir: 'next', class: 'is-pressed' } },
        { name: 'nothing to scroll (aria-disabled)', props: { dir: 'next', disabled: true } }
      ]
    }
  });

  // ---- wx.demoTag / wx.sourceTag --------------------------------------------------------------------------------------------------
  A.ui.register('wx.demoTag', {
    build: function (p) {
      var tag = h('span', {
        class: ['wx-demo', 'ui-glass', 'ui-glass--round', p.class],
        qa: p.qa,
        attrs: { 'data-i18n': 'weather.source.demo', 'data-i18n-attr': 'title:weather.demo.hint', title: A.i18n.t('weather.demo.hint') },
        text: A.i18n.t('weather.source.demo')
      });
      return tag;
    },
    kit: {
      group: 'Weather',
      title: 'Demo tag',
      proposal: true,
      notes: 'Shown in the weather tab while the weather is simulated (the embedded sample or a hand-made weather). Live Open-Meteo weather shows no tag.',
      examples: [{ label: 'Default', props: {} }],
      states: []
    }
  });

  var SOURCES = ['live', 'sample', 'demo'];

  A.ui.register('wx.sourceTag', {
    build: function (p) {
      var dot = h('span', { class: 'wx-source__dot', attrs: { 'aria-hidden': 'true' } });
      var text = h('span', { class: 'wx-source__text' });
      var el = h('span', {
        class: ['wx-source', 'ui-glass', 'ui-glass--round', p.class],
        qa: p.qa,
        attrs: { role: 'status' }
      }, dot, text);
      function apply(src) {
        var s = SOURCES.indexOf(src) >= 0 ? src : 'sample';
        el.setAttribute('data-source', s);
        W.setText(text, A.i18n.t('weather.source.' + s));
        el.setAttribute('aria-label', A.i18n.t('weather.source.label') + ': ' + A.i18n.t('weather.source.' + s));
      }
      el.wxUpdate = function (patch) { if (patch && patch.source) apply(patch.source); };
      apply(p.source);
      return el;
    },
    kit: {
      group: 'Weather',
      title: 'Data source tag',
      proposal: true,
      notes: 'The footer of the weather tab names where the numbers come from.',
      examples: [
        { label: 'live: Open-Meteo', props: { source: 'live' } },
        { label: 'sample data', props: { source: 'sample' } },
        { label: 'demo (hand-made weather)', props: { source: 'demo' } }
      ],
      states: []
    }
  });
})(window.AION);
