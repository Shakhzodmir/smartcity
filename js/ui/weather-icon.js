/**
 * ui.weatherIcon - the weather symbol (sun, clouds, rain, snow, bolts) built from the SVG layers of the Figma frames (assets/wx/).
 *
 * FIXED PROPS (never change, docs/ARCHITECTURE.md addendum 4): {kind, isDay, size}
 *   kind   'clear' | 'partly' | 'cloudy' | 'overcast' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm'. The weather area adds kinds by extending
 *          AION.ui.weatherKinds. An unknown kind falls back to 'partly'. ('cloudy' is the two-cloud header art; the data layer says 'overcast'.)
 *   isDay  true = day art, false = night art (moon, night clouds)
 *   size   the EDGE of the square icon box, in px (width = height = size). The artwork is centred in that box; the glow of the sun may extend
 *          beyond it (the box does not clip). The "partly" artwork is as wide as the box, so size 111 gives the 111 x 65.6 px symbol of the header.
 * The size is applied through the custom property --ui-wxicon-size; positions of the layers are percentages of the box (css/ui/weather-icon.css).
 *
 * AION.ui.weatherKinds[kind] = {day: [layer, ...], night: [layer, ...]}, a layer is {role, src} and, for the kinds of the ICONS page, also
 * box = [left, top, width, height] in percent of the icon box (role 'fit': the box goes through the custom properties --wx-l, --wx-t, --wx-w, --wx-h).
 * A role is a css class suffix (ui-wxicon__<role>); the roles sun, cloud-a and cloud-b are placed by css, 'fit' by its box.
 *
 * The kinds overcast, fog, drizzle, rain, snow and storm, and the night art of clear and partly, are the finished glossy icons of the ICONS page
 * (Figma SMART CITY, .work/refs/icons/README.md), recomposed from their layer sheets (assets/wx/ico-*.svg: the two background rects and the size
 * note stripped, cropped to the layer plus its shadow). Every one is laid out on the scale of the header art (the box edge is 869 sheet px, a 650 px
 * cloud is 74.80 % of the box), so a cloud has the same size in every kind, and the ink of each composition is centred in the box.
 * Taken from the finished icons: overcast day (cloudy-a), drizzle day (sun-cloud-rain), drizzle night (night rain), rain day, snow night (night
 * snow), storm day (thunder), clear night (the seven stars are drawn here: the sheets do not hold them), partly night (night cloudy a).
 * PROPOSALS (the page has no such icon): fog (the cloud pair of the rain icon with three mist bars drawn here), snow day, rain night, storm night,
 * overcast night. The cloudy kind (the header's two clouds, day and night) is the art of the shell frame.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var SUN = { role: 'sun', src: 'assets/wx/sun.svg' };
  var CLOUD_A = { role: 'cloud-a', src: 'assets/wx/cloud-day-a.svg' };
  var CLOUD_B = { role: 'cloud-b', src: 'assets/wx/cloud-day-b.svg' };
  var NIGHT_A = { role: 'cloud-a', src: 'assets/wx/cloud-night.svg' };
  var NIGHT_B = { role: 'cloud-b', src: 'assets/wx/cloud-night.svg' };

  // a layer of the ICONS page art: file name without assets/wx/ico- and .svg, then left, top, width, height in percent of the icon box
  function L(name, left, top, width, height) {
    return { role: 'fit', src: 'assets/wx/ico-' + name + '.svg', box: [left, top, width, height] };
  }

  var kinds = {
    clear: { day: [SUN], night: [] },
    partly: { day: [SUN, CLOUD_A, CLOUD_B], night: [] },
    cloudy: { day: [CLOUD_A, CLOUD_B], night: [NIGHT_A, NIGHT_B] },
  overcast: {
    day: [L('day-cloud-3', -9.95, 18.47, 124.17, 59.26)],
    night: [L('night-cloud-3', -10.18, 18.58, 124.17, 59.26)]
  },
  fog: {
    day: [L('day-cloud-2', 9.49, 11.8, 97.81, 59.26),
      L('day-cloud-1', -3.05, 12.95, 71.35, 48.33),
      L('fog', 4.55, 47.93, 95.51, 34.52)],
    night: [L('night-cloud-2', 9.49, 11.8, 97.81, 59.26),
      L('night-cloud-1', -3.05, 12.95, 71.35, 48.33),
      L('fog', 4.55, 47.93, 95.51, 34.52)]
  },
  drizzle: {
    day: [L('drops', 32.16, 59.21, 49.48, 39.59),
      L('sun', 20.52, 6.13, 61.38, 61.38),
      L('rain-cloud-2', 9.49, 25.37, 97.81, 59.26),
      L('rain-cloud-1', -3.05, 26.52, 71.35, 48.33)],
    night: [L('drops', 36.08, 61.16, 49.48, 39.59),
      L('moon', 4.32, -3.51, 62.95, 67.2),
      L('night-cloud-2', 10.41, 26.87, 97.81, 59.26),
      L('night-cloud-1', -4.43, 28.71, 71.35, 48.33)]
  },
  rain: {
    day: [L('drops', 33.66, 47.81, 49.48, 39.59),
      L('rain-cloud-2', 9.49, 13.87, 97.81, 59.26),
      L('rain-cloud-1', -3.05, 15.02, 71.35, 48.33)],
    night: [L('drops', 33.66, 47.81, 49.48, 39.59),
      L('night-cloud-2', 9.49, 13.87, 97.81, 59.26),
      L('night-cloud-1', -3.05, 15.02, 71.35, 48.33)]
  },
  snow: {
    day: [L('snow', 34, 40.68, 48.79, 50.75),
      L('rain-cloud-2', 9.49, 8.92, 97.81, 59.26),
      L('rain-cloud-1', -3.05, 10.07, 71.35, 48.33)],
    night: [L('snow', 35.44, 51.61, 48.79, 50.75),
      L('moon', 4.43, -5.93, 62.95, 67.2),
      L('night-cloud-2', 10.53, 24.45, 97.81, 59.26),
      L('night-cloud-1', -4.32, 26.29, 71.35, 48.33)]
  },
  storm: {
    day: [L('bolt', 32.62, 33.66, 48.33, 59.03),
      L('rain-cloud-2', 9.49, 7.19, 97.81, 59.26),
      L('bolt', 13.83, 29.71, 30.11, 36.78),
      L('rain-cloud-1', -3.05, 8.34, 71.35, 48.33)],
    night: [L('bolt', 32.62, 33.66, 48.33, 59.03),
      L('night-cloud-2', 9.49, 7.19, 97.81, 59.26),
      L('bolt', 13.83, 29.71, 30.11, 36.78),
      L('night-cloud-1', -3.05, 8.34, 71.35, 48.33)]
  },
  };
  // night art of clear and partly: the finished icons "clear night" (crescent, seven stars drawn here) and "night cloudy" of the ICONS page
  kinds.clear.night = [L('stars', 21.81, 25.14, 56.39, 50.63),
    L('moon', 19.51, 18.47, 62.95, 67.2)];
  kinds.partly.night = [L('moon', 4.55, 1.32, 62.95, 67.2),
    L('night-cloud-2', 10.64, 31.7, 97.81, 59.26),
    L('night-cloud-1', -4.2, 33.54, 71.35, 48.33)];
  A.ui.weatherKinds = kinds;

  /*
   * Glass of the clouds. Figma gives a cloud a background blur, so the sun or moon behind it looks soft. An svg shown as <img> cannot blur what lies
   * under it, so under every cloud that covers a sun or moon the page puts an empty element with backdrop-filter, cut to the outline of the cloud
   * (polygon in percent of the cloud layer, flattened from the clip path of the svg). blur = CSS blur radius / icon size.
   * (generated by .work/scratch/weather/gen-glass.mjs from assets/wx/)
   */
  var GLASS = {
    'assets/wx/cloud-day-a.svg': {
      blur: 0.111,
      shape: 'polygon(40.3% 0%, 43.2% 0.4%, 46% 1.4%, 48.7% 3.2%, 51.2% 5.5%, 53.5% 8.4%, 55.5% 11.8%, 57.4% 15.6%, 59% 19.9%, 60.9% 18%, 62.9% 16.6%, 65% 15.7%, 67.3% 15.4%, 70% 15.9%, 72.6% 17.2%, 75% 19.4%, 77.2% 22.2%, 79% 25.7%, 80.6% 29.7%, 81.8% 34.2%, 82.6% 39.1%, 83.6% 39.1%, 83.6% 39.3%, 84.3% 39.2%, 87.4% 39.8%, 90.4% 41.6%, 93.1% 44.4%, 95.4% 48.1%, 97.3% 52.6%, 98.8% 57.8%, 99.7% 63.5%, 100% 69.6%, 99.7% 75.7%, 98.8% 81.4%, 97.3% 86.6%, 95.4% 91.1%, 93.1% 94.8%, 90.4% 97.6%, 87.4% 99.4%, 84.3% 100%, 83.1% 99.9%, 17.2% 99.9%, 17.2% 99.9%, 15.7% 100%, 12.6% 99.4%, 9.6% 97.6%, 6.9% 94.8%, 4.6% 91.1%, 2.7% 86.6%, 1.2% 81.4%, 0.3% 75.7%, 0% 69.6%, 0.3% 63.5%, 1.2% 57.8%, 2.7% 52.6%, 4.6% 48.1%, 6.9% 44.4%, 9.6% 41.6%, 12.6% 39.8%, 15.7% 39.2%, 18.4% 39.7%, 19.1% 31.6%, 20.5% 24.1%, 22.6% 17.4%, 25.3% 11.5%, 28.5% 6.7%, 32.1% 3.1%, 36.1% 0.8%, 40.3% 0%)'
    },
    'assets/wx/cloud-day-b.svg': {
      blur: 0.111,
      shape: 'polygon(40.3% 0%, 43.2% 0.4%, 46% 1.4%, 48.7% 3.2%, 51.2% 5.5%, 53.5% 8.4%, 55.5% 11.8%, 57.4% 15.7%, 59% 20%, 60.9% 18%, 62.9% 16.6%, 65% 15.7%, 67.3% 15.4%, 69.9% 15.9%, 72.5% 17.1%, 74.8% 19.1%, 76.9% 21.8%, 78.8% 25.1%, 80.4% 29%, 81.6% 33.3%, 82.5% 38%, 82.7% 38%, 82.7% 39.4%, 84.3% 39.2%, 87.4% 39.8%, 90.4% 41.6%, 93.1% 44.4%, 95.4% 48.1%, 97.3% 52.6%, 98.8% 57.8%, 99.7% 63.5%, 100% 69.6%, 99.7% 75.7%, 98.8% 81.4%, 97.3% 86.6%, 95.4% 91.1%, 93.1% 94.8%, 90.4% 97.6%, 87.4% 99.4%, 84.3% 100%, 82% 99.7%, 79.8% 98.8%, 20.2% 98.8%, 18% 99.7%, 15.7% 100%, 12.6% 99.4%, 9.6% 97.6%, 6.9% 94.8%, 4.6% 91.1%, 2.7% 86.6%, 1.2% 81.4%, 0.3% 75.7%, 0% 69.6%, 0.3% 63.5%, 1.2% 57.8%, 2.7% 52.6%, 4.6% 48.1%, 6.9% 44.4%, 9.6% 41.6%, 12.6% 39.8%, 15.7% 39.2%, 18.4% 39.7%, 19.1% 31.6%, 20.5% 24.1%, 22.6% 17.4%, 25.3% 11.5%, 28.5% 6.7%, 32.1% 3.1%, 36.1% 0.8%, 40.3% 0%)'
    },
    'assets/wx/ico-rain-cloud-1.svg': {
      blur: 0.00806,
      shape: 'polygon(56.5% 23.8%, 54.3% 24.1%, 52.2% 24.8%, 50.2% 25.9%, 48.3% 27.5%, 46.6% 29.4%, 45.2% 31.7%, 43.9% 34.3%, 42.2% 33%, 40.3% 32.2%, 38.3% 31.9%, 36.2% 32.2%, 34.2% 33.1%, 32.4% 34.5%, 30.8% 36.4%, 29.5% 38.7%, 28.6% 41.4%, 27.9% 44.3%, 27.3% 44.3%, 27.3% 44.4%, 26.8% 44.4%, 24.6% 44.7%, 22.6% 45.6%, 20.8% 47.1%, 19.3% 49%, 18% 51.4%, 17% 54.1%, 16.3% 57.1%, 16.1% 60.3%, 16.3% 63.5%, 17% 66.5%, 18% 69.2%, 19.3% 71.5%, 20.8% 73.5%, 22.6% 74.9%, 24.6% 75.9%, 26.8% 76.2%, 27.6% 76.1%, 72.2% 76.1%, 72.2% 76.1%, 73.2% 76.2%, 75.4% 75.9%, 77.4% 74.9%, 79.2% 73.5%, 80.7% 71.5%, 82% 69.2%, 83% 66.5%, 83.7% 63.5%, 83.9% 60.3%, 83.7% 57.1%, 83% 54.1%, 82% 51.4%, 80.7% 49%, 79.2% 47.1%, 77.4% 45.6%, 75.4% 44.7%, 73.2% 44.4%, 71.4% 44.6%, 71% 40.4%, 70% 36.4%, 68.6% 32.9%, 66.8% 29.8%, 64.6% 27.3%, 62.1% 25.4%, 59.4% 24.2%, 56.5% 23.8%)'
    },
    'assets/wx/ico-rain-cloud-2.svg': {
      blur: 0.00806,
      shape: 'polygon(57.4% 19.4%, 55.2% 19.6%, 53% 20.3%, 51% 21.3%, 49.1% 22.8%, 47.4% 24.5%, 45.8% 26.6%, 44.3% 29%, 43.1% 31.6%, 41.2% 30.1%, 39.1% 29.2%, 36.8% 28.9%, 34.4% 29.2%, 32.2% 30.3%, 30.2% 32%, 28.4% 34.2%, 26.9% 36.9%, 25.8% 39.9%, 25.1% 43.4%, 24.3% 43.4%, 24.3% 43.4%, 23.8% 43.4%, 21.4% 43.8%, 19.1% 44.9%, 17.1% 46.6%, 15.3% 48.9%, 13.8% 51.6%, 12.7% 54.8%, 12% 58.3%, 11.8% 62%, 12% 65.7%, 12.7% 69.2%, 13.8% 72.4%, 15.3% 75.1%, 17.1% 77.4%, 19.1% 79.1%, 21.4% 80.2%, 23.8% 80.6%, 24.7% 80.5%, 75.1% 80.5%, 75% 80.5%, 76.2% 80.6%, 78.6% 80.2%, 80.9% 79.1%, 82.9% 77.4%, 84.7% 75.1%, 86.2% 72.4%, 87.3% 69.2%, 88% 65.7%, 88.2% 62%, 88% 58.3%, 87.3% 54.8%, 86.2% 51.6%, 84.7% 48.9%, 82.9% 46.6%, 80.9% 44.9%, 78.6% 43.8%, 76.2% 43.4%, 74.2% 43.7%, 73.7% 38.7%, 72.6% 34.2%, 71% 30%, 68.9% 26.5%, 66.5% 23.5%, 63.7% 21.3%, 60.7% 19.9%, 57.4% 19.4%)'
    },
    'assets/wx/ico-night-cloud-1.svg': {
      blur: 0.00806,
      shape: 'polygon(56.5% 23.8%, 54.3% 24.1%, 52.2% 24.8%, 50.2% 25.9%, 48.3% 27.5%, 46.6% 29.4%, 45.2% 31.7%, 43.9% 34.3%, 42.2% 33%, 40.3% 32.2%, 38.3% 31.9%, 36.2% 32.2%, 34.2% 33.1%, 32.4% 34.5%, 30.8% 36.4%, 29.5% 38.7%, 28.6% 41.4%, 27.9% 44.3%, 27.3% 44.3%, 27.3% 44.4%, 26.8% 44.4%, 24.6% 44.7%, 22.6% 45.6%, 20.8% 47.1%, 19.3% 49%, 18% 51.4%, 17% 54.1%, 16.3% 57.1%, 16.1% 60.3%, 16.3% 63.5%, 17% 66.5%, 18% 69.2%, 19.3% 71.5%, 20.8% 73.5%, 22.6% 74.9%, 24.6% 75.9%, 26.8% 76.2%, 27.6% 76.1%, 72.2% 76.1%, 72.2% 76.1%, 73.2% 76.2%, 75.4% 75.9%, 77.4% 74.9%, 79.2% 73.5%, 80.7% 71.5%, 82% 69.2%, 83% 66.5%, 83.7% 63.5%, 83.9% 60.3%, 83.7% 57.1%, 83% 54.1%, 82% 51.4%, 80.7% 49%, 79.2% 47.1%, 77.4% 45.6%, 75.4% 44.7%, 73.2% 44.4%, 71.4% 44.6%, 71% 40.4%, 70% 36.4%, 68.6% 32.9%, 66.8% 29.8%, 64.6% 27.3%, 62.1% 25.4%, 59.4% 24.2%, 56.5% 23.8%)'
    },
    'assets/wx/ico-night-cloud-2.svg': {
      blur: 0.00806,
      shape: 'polygon(57.4% 19.4%, 55.2% 19.6%, 53% 20.3%, 51% 21.3%, 49.1% 22.8%, 47.4% 24.5%, 45.8% 26.6%, 44.3% 29%, 43.1% 31.6%, 41.2% 30.1%, 39.1% 29.2%, 36.8% 28.9%, 34.4% 29.2%, 32.2% 30.3%, 30.2% 32%, 28.4% 34.2%, 26.9% 36.9%, 25.8% 39.9%, 25.1% 43.4%, 24.3% 43.4%, 24.3% 43.4%, 23.8% 43.4%, 21.4% 43.8%, 19.1% 44.9%, 17.1% 46.6%, 15.3% 48.9%, 13.8% 51.6%, 12.7% 54.8%, 12% 58.3%, 11.8% 62%, 12% 65.7%, 12.7% 69.2%, 13.8% 72.4%, 15.3% 75.1%, 17.1% 77.4%, 19.1% 79.1%, 21.4% 80.2%, 23.8% 80.6%, 24.7% 80.5%, 75.1% 80.5%, 75% 80.5%, 76.2% 80.6%, 78.6% 80.2%, 80.9% 79.1%, 82.9% 77.4%, 84.7% 75.1%, 86.2% 72.4%, 87.3% 69.2%, 88% 65.7%, 88.2% 62%, 88% 58.3%, 87.3% 54.8%, 86.2% 51.6%, 84.7% 48.9%, 82.9% 46.6%, 80.9% 44.9%, 78.6% 43.8%, 76.2% 43.4%, 74.2% 43.7%, 73.7% 38.7%, 72.6% 34.2%, 71% 30%, 68.9% 26.5%, 66.5% 23.5%, 63.7% 21.3%, 60.7% 19.9%, 57.4% 19.4%)'
    }
  };

  /** The <img> layers of an icon, each cloud above a sun or moon preceded by its glass. */
  function buildLayers(list) {
    var out = [];
    var lit = false; // a sun or moon lies below
    list.forEach(function (l) {
      var cls = 'ui-wxicon__' + l.role;
      var vars = l.box ? { '--wx-l': l.box[0] + '%', '--wx-t': l.box[1] + '%', '--wx-w': l.box[2] + '%', '--wx-h': l.box[3] + '%' } : null;
      var glass = lit ? GLASS[l.src] : null;
      if (glass) {
        var gv = { '--wx-shape': glass.shape, '--wx-blur': String(glass.blur) };
        if (vars) Object.keys(vars).forEach(function (k) { gv[k] = vars[k]; });
        out.push(h('span', { class: ['ui-wxicon__glass', cls], attrs: { 'aria-hidden': 'true' }, style: gv }));
      }
      var spec = { class: ['ui-wxicon__layer', cls], attrs: { src: l.src, alt: '', draggable: 'false' } };
      if (vars) spec.style = vars;
      out.push(h('img', spec));
      if (l.role === 'sun' || /ico-(sun|moon)\.svg$/.test(l.src)) lit = true;
    });
    return out;
  }

  A.ui.register('ui.weatherIcon', {
    build: function (p) {
      var kind = p && Object.prototype.hasOwnProperty.call(kinds, p.kind) ? p.kind : 'partly';
      var isDay = !(p && p.isDay === false);
      var size = Number(p && p.size);
      if (!isFinite(size) || size < 8) size = 64;
      var layers = buildLayers(kinds[kind][isDay ? 'day' : 'night']);
      return h('span', {
        class: ['ui-wxicon', 'ui-wxicon--' + kind, isDay ? 'ui-wxicon--day' : 'ui-wxicon--night'],
        attrs: { role: 'img', 'aria-label': A.i18n.t('wx.kind.' + kind), 'data-i18n-attr': 'aria-label:wx.kind.' + kind },
        data: { kind: kind, day: isDay ? '1' : '0' },
        style: { '--ui-wxicon-size': size + 'px' }
      }, layers);
    },
    kit: {
      group: 'Core',
      title: 'Weather icon',
      proposal: false,
      notes: 'Props are fixed: {kind, isDay, size}. size = edge of the square box in px; the art is as wide as the box (the header uses 111). Kinds: clear, partly, cloudy, overcast, fog, drizzle, rain, snow, storm. Fog, snow by day, and rain, storm and overcast by night are PROPOSALS (the ICONS page has no such icon); so are the stars of clear night.',
      examples: [
        { label: 'clear, day', props: { kind: 'clear', isDay: true, size: 111 } },
        { label: 'partly, day (header)', props: { kind: 'partly', isDay: true, size: 111 } },
        { label: 'cloudy, day', props: { kind: 'cloudy', isDay: true, size: 111 } },
        { label: 'overcast, day', props: { kind: 'overcast', isDay: true, size: 111 } },
        { label: 'fog, day (PROPOSAL)', props: { kind: 'fog', isDay: true, size: 111 } },
        { label: 'drizzle, day', props: { kind: 'drizzle', isDay: true, size: 111 } },
        { label: 'rain, day', props: { kind: 'rain', isDay: true, size: 111 } },
        { label: 'snow, day (PROPOSAL)', props: { kind: 'snow', isDay: true, size: 111 } },
        { label: 'storm, day', props: { kind: 'storm', isDay: true, size: 111 } },
        { label: 'clear, night', props: { kind: 'clear', isDay: false, size: 111 } },
        { label: 'partly, night', props: { kind: 'partly', isDay: false, size: 111 } },
        { label: 'cloudy, night', props: { kind: 'cloudy', isDay: false, size: 111 } },
        { label: 'overcast, night (PROPOSAL)', props: { kind: 'overcast', isDay: false, size: 111 } },
        { label: 'fog, night (PROPOSAL)', props: { kind: 'fog', isDay: false, size: 111 } },
        { label: 'drizzle, night', props: { kind: 'drizzle', isDay: false, size: 111 } },
        { label: 'rain, night (PROPOSAL)', props: { kind: 'rain', isDay: false, size: 111 } },
        { label: 'snow, night', props: { kind: 'snow', isDay: false, size: 111 } },
        { label: 'storm, night (PROPOSAL)', props: { kind: 'storm', isDay: false, size: 111 } },
        { label: 'unknown kind falls back to partly', props: { kind: 'tornado', isDay: true, size: 111 } }
      ],
      states: []
    }
  });
})(window.AION);
