/**
 * Weather area components 3/4: the cells of the two forecast lists.
 *
 *   wx.hourCol   one column of the hourly strip (Figma "Frame 15": 247 x 300, radius 16, border 1 px white): the time (Regular 48), the weather icon, the temperature (Bold 40).
 *                props: {timeText, tempText, kind, isDay, selected, ariaLabel, qa, onClick, class}
 *   wx.dayRow    one row of the weekly list (Figma "Frame 24": 1375 x 220, radius 16, border 1 px #ffffff2e): weekday (Regular 64), icon, "min / max" (Bold 48), condition word (Bold 48).
 *                props: {dayText, rangeText, condText, kind, selected, today, ariaLabel, qa, onClick, class}
 * Both are buttons (PROPOSAL, Figma has no interaction here): a click shows that hour or day in the current-conditions block, a second click returns.
 * `wxUpdate(patch)` changes any prop in place (the weather icon is replaced only when its kind or day part changes).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var W = A.wxUi;

  var ICON_SIZE = 170; // edge of the square icon box; the visible artwork is about 170 px wide (Figma "Group 177": 170.14 x 141)

  A.ui.register('wx.hourCol', {
    build: function (p) {
      var time = h('span', { class: 'wx-hour__time' });
      var slot = h('span', { class: 'wx-ico wx-hour__icon' });
      var temp = h('span', { class: 'wx-hour__temp' });
      var el = h('button', {
        class: ['wx-hour', p.class],
        qa: p.qa,
        attrs: { type: 'button', 'aria-pressed': 'false' },
        on: p.onClick ? { click: p.onClick } : undefined
      }, time, slot, temp);
      var props = {};
      function apply(next) {
        props = W.merge(props, next);
        W.setText(time, props.timeText);
        W.setText(temp, props.tempText);
        W.icon(slot, props.kind || 'partly', props.isDay, ICON_SIZE);
        W.setAttr(el, 'aria-pressed', props.selected ? 'true' : 'false');
        W.setAttr(el, 'aria-label', props.ariaLabel || null);
        W.setAttr(el, 'data-kind', props.kind || null);
      }
      el.wxUpdate = apply;
      apply({ timeText: p.timeText, tempText: p.tempText, kind: p.kind, isDay: p.isDay, selected: !!p.selected, ariaLabel: p.ariaLabel });
      return el;
    },
    kit: {
      group: 'Weather',
      title: 'Hourly column',
      proposal: false,
      notes: 'One hour of the strip. The strip shows five columns and scrolls sideways (drag, wheel, arrow keys, the two arrow buttons).',
      examples: [
        { label: 'partly cloudy, day', props: { timeText: '15:00', tempText: '22°C', kind: 'partly', isDay: true } },
        { label: 'clear, day', props: { timeText: '16:00', tempText: '24°C', kind: 'clear', isDay: true } },
        { label: 'cloudy, night', props: { timeText: '23:00', tempText: '14°C', kind: 'cloudy', isDay: false } }
      ],
      states: [
        { name: 'hover', props: { timeText: '15:00', tempText: '22°C', kind: 'partly', isDay: true, class: 'is-hover' } },
        { name: 'focus', props: { timeText: '15:00', tempText: '22°C', kind: 'partly', isDay: true, class: 'is-focus' } },
        { name: 'pressed (finger down)', props: { timeText: '15:00', tempText: '22°C', kind: 'partly', isDay: true, class: 'is-pressed' } },
        { name: 'selected', props: { timeText: '15:00', tempText: '22°C', kind: 'partly', isDay: true, selected: true } }
      ]
    }
  });

  A.ui.register('wx.dayRow', {
    build: function (p) {
      var day = h('span', { class: 'wx-day__name' });
      var slot = h('span', { class: 'wx-ico wx-day__icon' });
      var range = h('span', { class: 'wx-day__range' });
      var cond = h('span', { class: 'wx-day__cond' });
      var el = h('button', {
        class: ['wx-day', p.class],
        qa: p.qa,
        attrs: { type: 'button', 'aria-pressed': 'false' },
        on: p.onClick ? { click: p.onClick } : undefined
      }, day, slot, range, cond);
      var props = {};
      function apply(next) {
        props = W.merge(props, next);
        W.setText(day, props.dayText);
        W.setText(range, props.rangeText);
        W.setText(cond, props.condText);
        W.icon(slot, props.kind || 'partly', true, ICON_SIZE);
        W.setAttr(el, 'aria-pressed', props.selected ? 'true' : 'false');
        W.setAttr(el, 'aria-label', props.ariaLabel || null);
        W.setAttr(el, 'data-kind', props.kind || null);
        W.setAttr(el, 'data-today', props.today ? '1' : null);
      }
      el.wxUpdate = apply;
      apply({ dayText: p.dayText, rangeText: p.rangeText, condText: p.condText, kind: p.kind, selected: !!p.selected, today: !!p.today, ariaLabel: p.ariaLabel });
      return el;
    },
    kit: {
      group: 'Weather',
      title: 'Weekly row',
      proposal: false,
      notes: 'One day of the weekly list. The list shows three rows (732 px) and scrolls; the Figma EASIER page shows all seven.',
      examples: [
        { label: 'Monday, partly cloudy', props: { dayText: '월요일', rangeText: '19°C / 25°C', condText: '구름 조금', kind: 'partly' } },
        { label: 'Tuesday, clear', props: { dayText: '화요일', rangeText: '19°C / 25°C', condText: '맑음', kind: 'clear' } },
        { label: 'Wednesday, cloudy', props: { dayText: '수요일', rangeText: '19°C / 25°C', condText: '흐림', kind: 'cloudy' } }
      ],
      states: [
        { name: 'hover', props: { dayText: '월요일', rangeText: '19°C / 25°C', condText: '흐림', kind: 'cloudy', class: 'is-hover' } },
        { name: 'focus', props: { dayText: '월요일', rangeText: '19°C / 25°C', condText: '흐림', kind: 'cloudy', class: 'is-focus' } },
        { name: 'pressed (finger down)', props: { dayText: '월요일', rangeText: '19°C / 25°C', condText: '흐림', kind: 'cloudy', class: 'is-pressed' } },
        { name: 'selected', props: { dayText: '월요일', rangeText: '19°C / 25°C', condText: '흐림', kind: 'cloudy', selected: true } }
      ]
    }
  });
})(window.AION);
