/**
 * AION core 15/16: AION.derive - what the core works out from other state (docs/ARCHITECTURE.md addendum 1).
 *
 *   store.wxSource === 'auto'  -> store.wx follows AION.data.weather.get().wx (when a snapshot exists)
 *   store.dayMode              -> store.daypart: 'day' and 'night' are taken as they are; 'auto' uses snapshot.isDay, and without a
 *                                 snapshot the hour in Seoul (06:00-17:59 is day)
 *   Anything that sets a weather mode by hand (presenter, ?wx=, __AION.setWeather) must set wxSource 'manual' together with wx:
 *   AION.derive.setWx(wx) does exactly that.
 *
 * Pure helpers (also used by the unit tests): daypartFor(dayMode, snapshot, hour), wxForCode(wmoCode), wxForKind(kind).
 */
(function (A) {
  'use strict';

  function daypartFor(dayMode, snapshot, hour) {
    if (dayMode === 'day' || dayMode === 'night') return dayMode;
    if (snapshot && typeof snapshot.isDay === 'boolean') return snapshot.isDay ? 'day' : 'night';
    return hour >= 6 && hour < 18 ? 'day' : 'night';
  }

  /** WMO weather code -> weather mode. 95-99 are all thunderstorm codes (97 is not in the WMO table of Open-Meteo, but it is a storm). */
  function wxForCode(code) {
    if (code >= 95 && code <= 99) return 'storm';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if (code === 3 || code === 45 || code === 48) return 'overcast';
    return 'clear';
  }

  /** Weather icon kind (addendum 1) -> weather mode. */
  function wxForKind(kind) {
    switch (kind) {
      case 'cloudy': case 'overcast': case 'fog': return 'overcast';
      case 'drizzle': case 'rain': return 'rain';
      case 'snow': return 'snow';
      case 'storm': return 'storm';
      default: return 'clear';
    }
  }

  function snapshot() {
    var p = A.data && A.data.weather;
    return p && typeof p.get === 'function' ? p.get() : null;
  }

  function recompute() {
    var s = snapshot();
    var store = A.store;
    var hour = A.clock.parts().hour;
    var next = {};
    next.daypart = daypartFor(store.get('dayMode'), s, hour);
    if (store.get('wxSource') === 'auto' && s && typeof s.wx === 'string' && store.SCHEMA.wx.ok(s.wx)) next.wx = s.wx;
    store.patch(next);
  }

  A.derive = {
    daypartFor: daypartFor,
    wxForCode: wxForCode,
    wxForKind: wxForKind,
    recompute: recompute,

    /** Set a weather mode by hand: the mode and the manual source together. */
    setWx: function (wx) {
      return A.store.patch({ wx: wx, wxSource: 'manual' });
    },

    init: function () {
      recompute();
      A.store.on('dayMode', recompute);
      A.store.on('wxSource', recompute);
      A.clock.on('tick', function () {
        // The hour only matters in 'auto' mode without a snapshot; recompute is cheap and idempotent.
        if (A.store.get('dayMode') === 'auto') recompute();
      });
      if (A.data && A.data.weather) A.data.weather.subscribe(recompute);
    }
  };
})(window.AION);
