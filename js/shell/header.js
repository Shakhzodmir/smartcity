/**
 * Shell part: the header (Figma "Frame 32": 1435 x 187 at stage x 243, y 67): title, the large clock with the date, city, weather icon and temperature.
 * Clock and date come from AION.clock through Intl (zone Asia/Seoul). The weather comes from AION.data.weather.get() (addendum 1);
 * until that provider is registered a built-in sample is shown (22 C, partly cloudy, day).
 * The icon follows the day part of the screen (store.daypart), so the night button also changes the header symbol.
 */
(function (A) {
  'use strict';

  var S = (A.shell = A.shell || {});
  var h = A.dom.h;

  /** Shown until a weather provider is registered. */
  var SAMPLE = { source: 'sample', tempC: 22, kind: 'partly', isDay: true };

  function snapshot() {
    var p = A.data && A.data.weather;
    var s = p && typeof p.get === 'function' ? p.get() : null;
    return s && typeof s.tempC === 'number' && isFinite(s.tempC) ? s : SAMPLE; // NaN or Infinity is not a reading: fall back like a non-number does
  }

  S.mountHeader = function (stage) {
    var t = A.i18n.t;

    // the page title is the one level-1 heading of the shell (RT-13); a div with a role keeps the Figma text style
    var title = h('div', { class: 'sh-header__title', qa: 'header.title', attrs: { role: 'heading', 'aria-level': '1', 'data-i18n': 'shell.title' }, text: t('shell.title') });
    var time = h('p', { class: 'sh-clock__time', qa: 'header.clock' });
    var date = h('p', { class: 'sh-clock__date', qa: 'header.date' });
    var clock = h('div', { class: 'sh-clock' }, time, date);

    var city = h('span', { class: 'sh-city__name', qa: 'header.city', attrs: { 'data-i18n': 'shell.city' }, text: t('shell.city') });
    var iconHost = h('span', { class: 'sh-city__icon', qa: 'header.weather' });
    var temp = h('span', { class: 'sh-city__temp', qa: 'header.temp' });
    var cityBlock = h('div', { class: 'sh-city' }, city, iconHost, temp);

    var header = A.ui.build('ui.glass', {
      tag: 'header',
      class: 'sh-header',
      radius: 20,
      qa: 'shell.header',
      children: [title, clock, cityBlock]
    });
    stage.appendChild(header);
    S.header = header;

    var shown = { kind: null, isDay: null };

    function render() {
      var lang = A.store.get('lang');
      var now = A.clock.now();
      A.dom.text(time, A.i18n.fmt.time(lang)(now, { seconds: true }));
      A.dom.text(date, A.i18n.fmt.date(lang)(now, 'full'));

      var snap = snapshot();
      var isDay = A.store.get('daypart') === 'day';
      var kind = snap.kind || 'partly';
      if (shown.kind !== kind || shown.isDay !== isDay) {
        shown.kind = kind;
        shown.isDay = isDay;
        A.dom.clear(iconHost);
        iconHost.appendChild(A.ui.build('ui.weatherIcon', { kind: kind, isDay: isDay, size: 111 }));
        A.i18n.apply(iconHost);
      }
      A.dom.text(temp, A.i18n.fmt.number(lang)(Math.round(snap.tempC)) + '°C');
      cityBlock.setAttribute('title', t(snap.source === 'live' ? 'shell.weather.live' : 'shell.weather.sample'));
    }

    render();
    A.clock.on('tick', render);
    A.store.on('lang', render);
    A.store.on('daypart', render);
    if (A.data && A.data.weather) A.data.weather.subscribe(render);
  };
})(window.AION);
