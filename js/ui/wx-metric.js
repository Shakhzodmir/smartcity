/**
 * Weather area components 2/4: wx.metricTile - one of the four small tiles under the current conditions (humidity, wind, UV index, fine dust).
 * Figma "Frame 9": tiles 298.39 x 129.17, radius 16.158, border 2.154 #ffffff2e, blur 5.386; icon, gap 20, two lines of text (label Regular 36, value Bold 35/36).
 *
 * props: {id: 'humidity' | 'wind' | 'uv' | 'air', label, value, level (air only: 'good' | 'moderate' | 'bad' | 'veryBad' | 'none' picks the face),
 *         pressed (the tile whose detail is shown), ariaLabel, qa, onClick, class}
 * A button: a click shows the detail of the metric in the current-conditions block, a second click returns (PROPOSAL, Figma has no interaction here).
 * `wxUpdate(patch)` changes label, value, level and pressed in place.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var W = A.wxUi;

  var ICONS = {
    humidity: 'assets/wx/wx-humidity.svg',
    wind: 'assets/wx/wx-wind.svg',
    uv: 'assets/wx/wx-uv.svg'
  };
  var FACES = {
    good: 'assets/wx/wx-air-good.svg',
    moderate: 'assets/wx/wx-air-moderate.svg',
    bad: 'assets/wx/wx-air-bad.svg',
    veryBad: 'assets/wx/wx-air-verybad.svg',
    none: 'assets/wx/wx-air-moderate.svg'
  };

  A.ui.register('wx.metricTile', {
    build: function (p) {
      var id = p.id === 'wind' || p.id === 'uv' || p.id === 'air' ? p.id : 'humidity';
      var img = h('img', { class: 'wx-metric__img', attrs: { src: id === 'air' ? FACES.good : ICONS[id], alt: '', draggable: 'false' } });
      var label = h('span', { class: 'wx-metric__label' });
      var value = h('span', { class: 'wx-metric__value' });
      var el = h('button', {
        class: ['wx-metric', 'wx-metric--' + id, p.class],
        qa: p.qa,
        attrs: { type: 'button', 'aria-pressed': 'false' },
        data: { id: id },
        on: p.onClick ? { click: p.onClick } : undefined
      }, h('span', { class: 'wx-metric__icon' }, img), h('span', { class: 'wx-metric__text' }, label, value));

      var props = {};
      function apply(next) {
        props = W.merge(props, next);
        W.setText(label, props.label);
        W.setText(value, props.value);
        var src = id === 'air' ? FACES[Object.prototype.hasOwnProperty.call(FACES, props.level) ? props.level : 'good'] : ICONS[id];
        W.setAttr(img, 'src', src);
        W.setAttr(el, 'aria-pressed', props.pressed ? 'true' : 'false');
        W.setAttr(el, 'aria-label', props.ariaLabel || (props.label ? props.label + ' ' + (props.value || '') : null));
        W.setAttr(el, 'data-level', id === 'air' ? props.level || 'good' : null);
      }
      el.wxUpdate = apply;
      apply({ label: p.label, value: p.value, level: p.level, pressed: !!p.pressed, ariaLabel: p.ariaLabel });
      return el;
    },
    kit: {
      group: 'Weather',
      title: 'Metric tile',
      proposal: false,
      notes: 'Humidity, wind, UV index and fine dust. The face of the fine-dust tile follows the air quality (good is the Figma face; the other three are PROPOSAL).',
      examples: [
        { label: 'humidity', props: { id: 'humidity', label: '습도', value: '65%' } },
        { label: 'wind', props: { id: 'wind', label: '바람', value: '12 KM/H' } },
        { label: 'UV index', props: { id: 'uv', label: '자외선 지수', value: '보통' } },
        { label: 'fine dust: good', props: { id: 'air', label: '미세먼지', value: '좋음', level: 'good' } },
        { label: 'fine dust: moderate (PROPOSAL)', props: { id: 'air', label: '미세먼지', value: '보통', level: 'moderate' } },
        { label: 'fine dust: bad (PROPOSAL)', props: { id: 'air', label: '미세먼지', value: '나쁨', level: 'bad' } },
        { label: 'fine dust: very bad (PROPOSAL)', props: { id: 'air', label: '미세먼지', value: '매우 나쁨', level: 'veryBad' } },
        { label: 'English label', props: { id: 'uv', label: 'UV index', value: 'Medium' } }
      ],
      states: [
        { name: 'hover', props: { id: 'humidity', label: '습도', value: '65%', class: 'is-hover' } },
        { name: 'focus', props: { id: 'humidity', label: '습도', value: '65%', class: 'is-focus' } },
        { name: 'pressed (finger down)', props: { id: 'humidity', label: '습도', value: '65%', class: 'is-pressed' } },
        { name: 'selected (detail shown)', props: { id: 'humidity', label: '습도', value: '65%', pressed: true } }
      ]
    }
  });
})(window.AION);
