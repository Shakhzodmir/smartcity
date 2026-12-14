/**
 * UI Kit 2/12: the sky photos as numbers (for the contrast tables) and the five skies of the weather modes.
 *
 * The three photos (assets/bg/sky-clear.jpg, sky-snow.jpg, sky-overcast.jpg, 1920 x 3414) were measured once with Pillow (python -I):
 * the photo was cut into the six bands that lie behind the header, the tab bar and the four content blocks of the stage, only the
 * content column was looked at (x 243 .. 1678), and for every band two colours were taken: the MEAN colour and the mean of the LIGHTEST
 * 5 % of the pixels. White text must hold up on the lightest part, so the contrast tables use the second colour ("light").
 * Rain and storm have no photo of their own: they are the overcast photo under a tint (--g-sky-rain, --g-sky-storm of css/tokens.css).
 * Night = the same sky under a flat black 50 % overlay (--g-sky-night). If the photos are ever replaced, measure again and edit the numbers.
 *
 *   AION.kit.skies.MODES                   ['clear', 'snow', 'overcast', 'rain', 'storm']
 *   AION.kit.skies.photoOf(mode)           'clear' | 'snow' | 'overcast' (rain and storm use the overcast photo)
 *   AION.kit.skies.region(mode, band, which, opts) -> {r, g, b, a}  colour of one band; which 'mean' | 'light'
 *       opts: {night: bool, tints: {rain: <css gradient>, storm: <css gradient>}, nightOverlay: <css colour>}
 *   AION.kit.skies.worst(mode, opts)       the band with the lightest "light" colour: {band, color}
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});

  var MODES = ['clear', 'snow', 'overcast', 'rain', 'storm'];

  /** y0..y1 = rows of the 1920 x 3414 photo; at = the middle of the band as a fraction of the height (for the vertical tints). */
  var BANDS = [
    { id: 'header', y0: 67, y1: 254 },
    { id: 'tabs', y0: 270, y1: 486 },
    { id: 'content-1', y0: 518, y1: 1230 },
    { id: 'content-2', y0: 1230, y1: 1940 },
    { id: 'content-3', y0: 1940, y1: 2650 },
    { id: 'content-4', y0: 2650, y1: 3370 }
  ].map(function (b) { b.at = (b.y0 + b.y1) / 2 / 3414; return b; });

  /** photo -> band -> [mean, lightest 5 %] */
  var SAMPLES = {
    clear: {
      header: ['#526a91', '#bbc1d5'],
      tabs: ['#405d87', '#99a8c2'],
      'content-1': ['#30507f', '#3e5d89'],
      'content-2': ['#315583', '#345a89'],
      'content-3': ['#3b628f', '#a2b3cf'],
      'content-4': ['#4c72a0', '#d0d8ec']
    },
    snow: {
      header: ['#618ac3', '#a5d0fb'],
      tabs: ['#567bb1', '#9bc4f2'],
      'content-1': ['#4e6c9f', '#80a2d5'],
      'content-2': ['#465d88', '#6a82ad'],
      'content-3': ['#465b7f', '#869dc3'],
      'content-4': ['#40516e', '#637592']
    },
    overcast: {
      header: ['#979a97', '#9fa09c'],
      tabs: ['#989995', '#9fa09b'],
      'content-1': ['#888a87', '#9e9f99'],
      'content-2': ['#585c61', '#686c6d'],
      'content-3': ['#58595c', '#666769'],
      'content-4': ['#525355', '#595a5c']
    }
  };

  var FILES = { clear: 'assets/bg/sky-clear.jpg', snow: 'assets/bg/sky-snow.jpg', overcast: 'assets/bg/sky-overcast.jpg' };

  function photoOf(mode) {
    return mode === 'rain' || mode === 'storm' ? 'overcast' : SAMPLES[mode] ? mode : 'clear';
  }

  function bandById(id) {
    for (var i = 0; i < BANDS.length; i++) if (BANDS[i].id === id) return BANDS[i];
    return BANDS[0];
  }

  /** The colour of a band of a sky mode (opaque unless a tint without a base is asked for). */
  function region(mode, band, which, opts) {
    var L = K.logic;
    opts = opts || {};
    var b = typeof band === 'string' ? bandById(band) : band;
    var pair = SAMPLES[photoOf(mode)][b.id];
    var base = L.parseColor(pair[which === 'mean' ? 0 : 1]);
    var tintText = (opts.tints || {})[mode];
    if (tintText && (mode === 'rain' || mode === 'storm')) {
      var grad = L.parseGradient(tintText);
      var tint = grad ? L.gradientAt(grad, b.at) : L.parseColor(tintText);
      if (tint) base = L.compositeOver(tint, base);
    }
    if (opts.night) {
      // the night overlay is a flat colour today (--g-sky-night: rgba(0, 0, 0, 0.5)); a gradient value is read at the height of the band
      var text = opts.nightOverlay || 'rgba(0, 0, 0, 0.5)';
      var overlay = L.parseColor(text);
      if (!overlay) {
        var og = L.parseGradient(text);
        overlay = og ? L.gradientAt(og, b.at) : null;
      }
      if (overlay) base = L.compositeOver(overlay, base);
    }
    return base;
  }

  /** The band whose lightest colour is the lightest of the sky (the hardest place for white text). */
  function worst(mode, opts) {
    var L = K.logic;
    var best = null;
    BANDS.forEach(function (b) {
      var c = region(mode, b, 'light', opts);
      var lum = L.luminance(c);
      if (!best || lum > best.lum) best = { band: b, color: c, lum: lum };
    });
    return best;
  }

  K.skies = { MODES: MODES, BANDS: BANDS, SAMPLES: SAMPLES, FILES: FILES, photoOf: photoOf, region: region, worst: worst };
})(window.AION);
