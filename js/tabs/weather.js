/**
 * Tab "weather" (날씨 / Weather): the content under the tab bar of the Figma screen "weather" (frame 1:29421), four glass panels:
 *
 *   1  current conditions   big weather icon, temperature, condition, feels-like, and four tiles: humidity, wind, UV index, fine dust
 *   2  hourly forecast      the next 24 hours in a strip of columns (five are visible; it scrolls sideways)
 *   3  weekly forecast      seven days in a list of rows (three are visible; it scrolls)
 *   4  six tiles            precipitation, chance of rain, sunset, sunrise, moon, pressure
 * plus a footer (PROPOSAL) with the data source, the update time and the Open-Meteo credit.
 *
 * Data: AION.data.weather (js/data/weather.js): live Open-Meteo, or the embedded sample (QA mode and when the network fails). The tab only
 * draws what the snapshot says; texts come from js/i18n/weather.js, numbers are formatted by AION.wxFormat.
 *
 * What is a PROPOSAL (Figma has no interaction on this screen but the tab bar):
 *   - the hourly strip and the weekly list scroll: mouse drag, wheel (a vertical wheel scrolls the strip sideways), arrow keys, and four round arrow buttons
 *   - a click on an hour, a day or a tile shows it in the current-conditions block (icon, temperature, condition and the line under them, or only that line
 *     for a tile); a second click on the same thing returns to now. One thing is selected at a time.
 *   - hover, pressed and focus states of every tile; the tiles run a short fade-in when the refresh button of the rail is pressed
 *   - the "Demo" tag while the weather is simulated, the footer
 * Observable state for the tests: data-source, data-sel and data-refresh-count on [data-qa="weather.root"].
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var F = A.wxFormat;
  var SC = A.wxScroll;

  var METRICS = ['humidity', 'wind', 'uv', 'air'];
  var BOTTOM = ['precip', 'umbrella', 'sunset', 'sunrise', 'moon', 'pressure'];
  var HOUR_STEP = 4 * 283; // four columns (247 + gap 36)
  var DAY_STEP = 2 * 256; // two rows (220 + gap 36)

  /** One tab stop per list (roving tabindex): the first cell is reachable by Tab until an arrow key moves the stop. */
  function fixTabindex(items) {
    var active = null;
    items.forEach(function (el) { if (el.getAttribute('tabindex') === '0') active = el; });
    items.forEach(function (el) { if (el.getAttribute('tabindex') === null) el.setAttribute('tabindex', '-1'); });
    if (!active && items.length) items[0].setAttribute('tabindex', '0');
  }

  A.tabs.register({
    id: 'weather',
    order: 2,
    labelKey: 'tab.weather',

    mount: function (root, ctx) {
      var t = ctx.t;
      var store = ctx.store;
      var W = A.wxUi;
      var state = { snap: null, sel: null, visible: false, dirty: true, refreshCount: 0 };

      // ---- the skeleton ------------------------------------------------------------------------------------------------------------
      // current conditions
      var iconSlot = h('div', { class: 'wx-cur__icon', qa: 'weather.current.icon' });
      var tempEl = h('p', { class: 'wx-cur__temp', qa: 'weather.current.temp' });
      var condEl = h('p', { class: 'wx-cur__cond', qa: 'weather.current.cond' });
      var detailEl = h('p', { class: 'wx-cur__detail', qa: 'weather.current.detail' });
      var demoTag = ctx.ui.build('wx.demoTag', { qa: 'weather.demo', class: 'wx-cur__demo' });
      var metricEls = {};
      var metricRow = h('div', { class: 'wx-metrics', qa: 'weather.metrics' });
      METRICS.forEach(function (id) {
        metricEls[id] = ctx.ui.build('wx.metricTile', { id: id, qa: 'weather.tile.' + id, onClick: function () { toggle('tile', id); } });
        metricRow.appendChild(metricEls[id]);
      });
      var current = ctx.ui.build('wx.panel', {
        variant: 'current',
        qa: 'weather.panel.current',
        labelKey: 'weather.current.label',
        children: [iconSlot, h('div', { class: 'wx-cur__text' }, tempEl, condEl, detailEl), demoTag, metricRow]
      });

      // hourly forecast
      var hourTrack = h('div', { class: 'wx-hours__track' });
      var hoursEl = h('div', { class: 'wx-hours', qa: 'weather.hours', attrs: { role: 'group', 'aria-label': t('weather.hourly.title'), 'data-i18n-attr': 'aria-label:weather.hourly.title' } }, hourTrack);
      var hourPrev = ctx.ui.build('wx.scrollButton', { dir: 'prev', qa: 'weather.hours.prev', onClick: function () { hoursScroll.by(-1); } });
      var hourNext = ctx.ui.build('wx.scrollButton', { dir: 'next', qa: 'weather.hours.next', onClick: function () { hoursScroll.by(1); } });
      var hourly = ctx.ui.build('wx.panel', { variant: 'hourly', qa: 'weather.panel.hourly', titleKey: 'weather.hourly.title', children: [hourPrev, hourNext, hoursEl] });

      // weekly forecast
      var dayTrack = h('div', { class: 'wx-days__track' });
      var daysEl = h('div', { class: 'wx-days', qa: 'weather.days', attrs: { role: 'group', 'aria-label': t('weather.weekly.title'), 'data-i18n-attr': 'aria-label:weather.weekly.title' } }, dayTrack);
      var dayUp = ctx.ui.build('wx.scrollButton', { dir: 'up', qa: 'weather.days.up', onClick: function () { daysScroll.by(-1); } });
      var dayDown = ctx.ui.build('wx.scrollButton', { dir: 'down', qa: 'weather.days.down', onClick: function () { daysScroll.by(1); } });
      var weekly = ctx.ui.build('wx.panel', { variant: 'weekly', qa: 'weather.panel.weekly', titleKey: 'weather.weekly.title', children: [dayUp, dayDown, daysEl] });

      // the six tiles
      var bottomEls = {};
      var bottomBox = h('div', { class: 'wx-tiles' });
      BOTTOM.forEach(function (id) {
        bottomEls[id] = ctx.ui.build('wx.bottomTile', { variant: id, qa: 'weather.tile.' + id, onClick: function () { toggle('tile', id); } });
        bottomBox.appendChild(bottomEls[id]);
      });
      var tiles = ctx.ui.build('wx.panel', { variant: 'tiles', qa: 'weather.panel.tiles', labelKey: 'weather.region', children: [bottomBox] });

      // footer
      var sourceTag = ctx.ui.build('wx.sourceTag', { source: 'sample', qa: 'weather.source' });
      var updatedEl = h('span', { class: 'wx-foot__time', qa: 'weather.updated' });
      var creditEl = h('span', { class: 'wx-foot__credit', qa: 'weather.credit', attrs: { 'data-i18n': 'weather.credit' }, text: t('weather.credit') });
      var foot = h('footer', { class: 'wx-foot', qa: 'weather.foot' }, sourceTag, updatedEl, creditEl);
      var errorEl = h('p', { class: 'wx-error', qa: 'weather.error', attrs: { role: 'alert', 'data-i18n': 'weather.error' }, text: t('weather.error') });

      var page = h('div', { class: 'wx-page', qa: 'weather.root', attrs: { 'data-sel': '', 'data-refresh-count': '0' } }, errorEl, current, hourly, weekly, tiles, foot);
      root.classList.add('wx-tab');
      root.appendChild(page);

      var hoursScroll = SC.attach(hoursEl, {
        axis: 'x',
        step: HOUR_STEP,
        onChange: function (s) {
          hourPrev.wxUpdate({ disabled: s.atStart });
          hourNext.wxUpdate({ disabled: s.atEnd });
        }
      });
      var daysScroll = SC.attach(daysEl, {
        axis: 'y',
        step: DAY_STEP,
        onChange: function (s) {
          dayUp.wxUpdate({ disabled: s.atStart });
          dayDown.wxUpdate({ disabled: s.atEnd });
        }
      });
      var hoursRoving = ctx.a11y.rovingTabs(hourTrack, { selector: '.wx-hour', orientation: 'horizontal', activateOnFocus: false });
      var daysRoving = ctx.a11y.rovingTabs(dayTrack, { selector: '.wx-day', orientation: 'vertical', activateOnFocus: false });

      // ---- selection -----------------------------------------------------------------------------------------------------------------
      function selKey() { return state.sel ? state.sel.kind + ':' + state.sel.key : ''; }

      function toggle(kind, key) {
        var same = state.sel && state.sel.kind === kind && state.sel.key === key;
        state.sel = same ? null : { kind: kind, key: key };
        render();
        var text = detailEl.textContent;
        if (text) A.a11y.announce(text);
      }

      function hourIndex(s, key) {
        for (var i = 0; i < s.hourly.length; i++) if (s.hourly[i].timeISO === key) return i;
        return -1;
      }

      function dayIndex(s, key) {
        for (var i = 0; i < s.daily.length; i++) if (s.daily[i].dateISO === key) return i;
        return -1;
      }

      /** What the big block shows: now, the selected hour, the selected day, or now with the detail of a tile. */
      function currentView(s) {
        var sel = state.sel;
        var i;
        if (sel && sel.kind === 'hour' && (i = hourIndex(s, sel.key)) >= 0) {
          var x = s.hourly[i];
          var when = { day: F.dayWord(x.timeISO), time: F.timeText(x.timeISO) };
          return {
            mode: 'hour', kind: x.kind, isDay: x.isDay, temp: x.tempC, cond: F.condition(x.code),
            detail: typeof x.popPct === 'number' ? t('weather.sel.hourPop', { day: when.day, time: when.time, pop: Math.round(x.popPct) }) : t('weather.sel.hour', when)
          };
        }
        if (sel && sel.kind === 'day' && (i = dayIndex(s, sel.key)) >= 0) {
          var d = s.daily[i];
          return {
            mode: 'day', kind: d.kind, isDay: true, temp: d.maxC, cond: F.condition(d.code),
            detail: t('weather.sel.day', { day: F.weekday(d.dateISO), min: F.temp(d.minC), max: F.temp(d.maxC) })
          };
        }
        var base = { mode: 'now', kind: s.kind, isDay: s.isDay, temp: s.tempC, cond: F.condition(s.code), detail: t('weather.feels', { temp: F.temp(s.feelsC) }) };
        if (sel && sel.kind === 'tile') {
          base.mode = 'tile';
          base.detail = F.detail(sel.key, s) || base.detail;
        }
        return base;
      }

      // ---- drawing -------------------------------------------------------------------------------------------------------------------
      function ensure(track, list, count, make) {
        while (list.length < count) {
          var el = make(list.length);
          list.push(el);
          track.appendChild(el);
        }
        while (list.length > count) track.removeChild(list.pop());
      }

      var hourCols = [];
      var dayRows = [];

      function sizeClass(el, text) { W.setAttr(el, 'data-size', F.textSize(text)); }

      function renderCurrent(s) {
        var v = currentView(s);
        W.icon(iconSlot, v.kind, v.isDay, 444);
        W.setAttr(iconSlot, 'data-kind', v.kind);
        W.setAttr(iconSlot, 'data-day', v.isDay ? '1' : '0');
        W.setText(tempEl, F.temp(v.temp));
        W.setText(condEl, v.cond);
        sizeClass(condEl, v.cond);
        W.setText(detailEl, v.detail);
        W.setAttr(detailEl, 'data-mode', v.mode);
        demoTag.hidden = s.source === 'live';
      }

      function renderMetrics(s) {
        var tag = function (id) { return state.sel && state.sel.kind === 'tile' && state.sel.key === id; };
        var air = A.data.airLevel(s.pm25, s.pm10);
        metricEls.humidity.wxUpdate({ label: t('weather.metric.humidity'), value: F.percent(s.humidity), pressed: tag('humidity') });
        metricEls.wind.wxUpdate({ label: t('weather.metric.wind'), value: F.num(s.windKmh) + ' KM/H', pressed: tag('wind') });
        metricEls.uv.wxUpdate({ label: t('weather.metric.uv'), value: A.data.uvLabel(s.uvIndex), pressed: tag('uv') });
        metricEls.air.wxUpdate({ label: t('weather.metric.air'), value: A.data.airLabel(s.pm25, s.pm10), level: air, pressed: tag('air') });
      }

      function renderHours(s) {
        ensure(hourTrack, hourCols, s.hourly.length, function (i) {
          return ctx.ui.build('wx.hourCol', { qa: 'weather.hour.' + i, onClick: function () { var hh = state.snap && state.snap.hourly[i]; if (hh) toggle('hour', hh.timeISO); } });
        });
        s.hourly.forEach(function (x, i) {
          var time = F.timeText(x.timeISO);
          var temp = F.temp(x.tempC);
          hourCols[i].wxUpdate({
            timeText: time,
            tempText: temp,
            kind: x.kind,
            isDay: x.isDay,
            selected: !!(state.sel && state.sel.kind === 'hour' && state.sel.key === x.timeISO),
            ariaLabel: t('weather.hour.aria', { day: F.dayWord(x.timeISO), time: time, temp: temp, cond: F.condition(x.code) })
          });
        });
        fixTabindex(hourCols);
      }

      function renderDays(s) {
        ensure(dayTrack, dayRows, s.daily.length, function (i) {
          return ctx.ui.build('wx.dayRow', { qa: 'weather.day.' + i, onClick: function () { var dd = state.snap && state.snap.daily[i]; if (dd) toggle('day', dd.dateISO); } });
        });
        s.daily.forEach(function (d, i) {
          var name = F.weekday(d.dateISO);
          var range = F.temp(d.minC) + ' / ' + F.temp(d.maxC);
          dayRows[i].wxUpdate({
            dayText: name,
            rangeText: range,
            condText: F.kindWord(d.kind),
            kind: d.kind,
            today: i === 0,
            selected: !!(state.sel && state.sel.kind === 'day' && state.sel.key === d.dateISO),
            ariaLabel: t('weather.day.aria', { day: i === 0 ? t('weather.today.aria', { day: name }) : name, min: F.temp(d.minC), max: F.temp(d.maxC), cond: F.condition(d.code) })
          });
        });
        fixTabindex(dayRows);
      }

      function renderTiles(s) {
        var tag = function (id) { return !!(state.sel && state.sel.kind === 'tile' && state.sel.key === id); };
        var lang = A.i18n.lang();
        var pressure = '= ' + A.i18n.fmt.number(lang)(Math.round(s.pressureHpa || 0)) + ' hPa';
        var moon = F.moonText(s.moon);
        var precipValue = F.num(s.precipMm, 1) + ' mm';
        bottomEls.precip.wxUpdate({ label: t('weather.precip'), value: precipValue, mm: s.precipMm, pressed: tag('precip'), ariaLabel: t('weather.precip') + ' ' + precipValue });
        bottomEls.umbrella.wxUpdate({ valueText: F.percent(s.popPct), pct: s.popPct, pressed: tag('umbrella'), ariaLabel: t('weather.umbrella') + ' ' + F.percent(s.popPct) });
        bottomEls.sunset.wxUpdate({ label: t('weather.sunset'), time: F.timeText(s.sunsetISO), pressed: tag('sunset'), ariaLabel: t('weather.sunset') + ' ' + F.timeText(s.sunsetISO) });
        bottomEls.sunrise.wxUpdate({ label: t('weather.sunrise'), time: F.timeText(s.sunriseISO), pressed: tag('sunrise'), ariaLabel: t('weather.sunrise') + ' ' + F.timeText(s.sunriseISO) });
        bottomEls.moon.wxUpdate({ phase: s.moon.phase, lines: [moon.name, moon.toFull, moon.days], pressed: tag('moon'), ariaLabel: t('weather.moon') + ': ' + moon.name + ', ' + moon.toFull + ' ' + moon.days });
        bottomEls.pressure.wxUpdate({ label: t('weather.pressure'), value: pressure, pressed: tag('pressure'), ariaLabel: t('weather.pressure') + ' ' + pressure });
      }

      function renderFoot(s) {
        sourceTag.wxUpdate({ source: s.source });
        W.setText(updatedEl, t('weather.updated', { time: F.timeText(s.updatedISO) }));
      }

      function dropStaleSelection(s) {
        var sel = state.sel;
        if (!sel) return;
        if (sel.kind === 'hour' && hourIndex(s, sel.key) < 0) state.sel = null;
        else if (sel.kind === 'day' && dayIndex(s, sel.key) < 0) state.sel = null;
      }

      function render() {
        var s = A.data.weather.get();
        if (!s || !s.hourly || !s.daily) {
          W.setAttr(page, 'data-state', 'error');
          return;
        }
        W.setAttr(page, 'data-state', null);
        state.snap = s;
        state.dirty = false;
        dropStaleSelection(s);
        W.setAttr(page, 'data-source', s.source);
        W.setAttr(page, 'data-sel', selKey());
        W.setAttr(page, 'data-kind', s.kind);
        renderCurrent(s);
        renderMetrics(s);
        renderHours(s);
        renderDays(s);
        renderTiles(s);
        renderFoot(s);
      }

      function measure() {
        hoursScroll.update();
        daysScroll.update();
      }

      // ---- refresh effect ------------------------------------------------------------------------------------------------------------
      function pulse() {
        var all = METRICS.map(function (id) { return metricEls[id]; }).concat(BOTTOM.map(function (id) { return bottomEls[id]; }));
        all.forEach(function (el, i) {
          ctx.motion.animate(el, [{ opacity: 0.3, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 40, fill: 'backwards' });
        });
      }

      var offs = [];
      offs.push(A.bus.on('refresh', function () {
        state.refreshCount += 1;
        W.setAttr(page, 'data-refresh-count', state.refreshCount);
        if (state.visible) {
          pulse();
          A.a11y.announce(t('weather.refreshed'));
        }
      }));
      offs.push(A.bus.on('reset', function () {
        state.sel = null;
        hoursEl.scrollLeft = 0;
        daysEl.scrollTop = 0;
        render(); // also while the tab is hidden (a reset moves to the first tab): the next visit must not show the old selection
        measure();
      }));
      offs.push(ctx.data.weather.subscribe(function () {
        if (state.visible) render();
        else state.dirty = true;
      }));

      render();

      return {
        show: function () {
          state.visible = true;
          if (state.dirty) render();
          measure();
        },
        hide: function () {
          state.visible = false;
        },
        onLang: function () {
          // static labels carry data-i18n and are translated by the shell; everything built from numbers is drawn again
          render();
        },
        destroy: function () {
          offs.forEach(function (off) { if (typeof off === 'function') off(); });
          hoursScroll.destroy();
          daysScroll.destroy();
          hoursRoving.destroy();
          daysRoving.destroy();
        }
      };
    }
  });
})(window.AION);
