/**
 * CULTURE tab: pure logic (no DOM, no timers, no network), so the unit tests can load it in Node.
 *
 *   AION.cuLogic.QUOTE_EVERY_MS            20000 (PROPOSAL: the Figma frame has no timer)
 *   parseTime('11:30') -> 690              minutes from midnight, null when malformed
 *   clockText(1350) -> '22:30'             24 h text of a minute count
 *   formatHours({open, close}, lang)       the hours as the design prints them: ko '11:30 오전 – 10:00 오후', en '11:30 AM – 10:00 PM'
 *   openStatus(hours, parts)               {state: 'open'|'closed'|'closedToday', untilMin?, opensMin?}  parts = AION.clock.parts() ({hour, minute, weekday})
 *   nextIndex(index, count)                the quote after `index`, wrapping
 *   stepQuote(state, nowMs, count, everyMs) -> {index, lastMs, changed}   the 20 s rule: one step per call, however long the pause was
 */
(function (A) {
  'use strict';

  var QUOTE_EVERY_MS = 20000;

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /** 'HH:MM' -> minutes from midnight; '24:00' is allowed (end of day). null when malformed. */
  function parseTime(s) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(s));
    if (!m) return null;
    var h = Number(m[1]);
    var min = Number(m[2]);
    if (min > 59 || h > 24 || (h === 24 && min !== 0)) return null;
    return h * 60 + min;
  }

  /** Minutes from midnight -> 'HH:MM' (24 h clock, wraps around midnight). */
  function clockText(mins) {
    var m = ((Math.round(mins) % 1440) + 1440) % 1440;
    return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  }

  /** One time in the 12 h style of the Figma texts: '11:30 오전' / '11:30 AM' (two-digit hour, as in "07:00 AM"). */
  function clock12(mins, lang) {
    var m = ((Math.round(mins) % 1440) + 1440) % 1440;
    var h24 = Math.floor(m / 60);
    var h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    var pm = h24 >= 12;
    var base = pad(h12) + ':' + pad(m % 60);
    if (lang === 'ko') return base + ' ' + (pm ? '오후' : '오전');
    return base + ' ' + (pm ? 'PM' : 'AM');
  }

  /** The hours of a place as text: ko '11:30 오전 – 10:00 오후', en '11:30 AM – 10:00 PM'. null when the hours are malformed. */
  function formatHours(hours, lang) {
    var open = hours ? parseTime(hours.open) : null;
    var close = hours ? parseTime(hours.close) : null;
    if (open === null || close === null) return null;
    return clock12(open, lang) + ' – ' + clock12(close, lang);
  }

  /**
   * Is the place open at the given time of day and weekday?
   * hours: {open: 'HH:MM', close: 'HH:MM', closedDays?: [weekday numbers, 0 = Sunday]}; parts: {hour, minute, weekday}.
   * A close time that is not later than the open time means "open past midnight" (the closed days are not applied to the part after midnight).
   */
  function openStatus(hours, parts) {
    var open = parseTime(hours && hours.open);
    var close = parseTime(hours && hours.close);
    if (open === null || close === null || !parts) return { state: 'closed' };
    var now = Number(parts.hour) * 60 + Number(parts.minute);
    var closedDays = (hours && hours.closedDays) || [];
    if (closedDays.indexOf(parts.weekday) >= 0) return { state: 'closedToday' };
    if (close > open) {
      if (now >= open && now < close) return { state: 'open', untilMin: close };
      if (now < open) return { state: 'closed', opensMin: open };
      return { state: 'closed' };
    }
    if (now >= open) return { state: 'open', untilMin: close };
    if (now < close) return { state: 'open', untilMin: close };
    return { state: 'closed', opensMin: open };
  }

  function nextIndex(index, count) {
    if (!(count > 0)) return 0;
    return ((Number(index) || 0) + 1) % count;
  }

  /**
   * The quote timer as a pure step. state: {index, lastMs}. When `everyMs` or more have passed since lastMs the quote advances ONCE
   * (a clock that jumped by a minute does not skip quotes) and the window restarts at nowMs. A clock that went backwards only restarts the window.
   */
  function stepQuote(state, nowMs, count, everyMs) {
    var every = everyMs > 0 ? everyMs : QUOTE_EVERY_MS;
    var index = state && state.index > 0 ? state.index : 0;
    var last = state && typeof state.lastMs === 'number' ? state.lastMs : nowMs;
    if (!(count > 0)) return { index: 0, lastMs: nowMs, changed: false };
    if (nowMs < last) return { index: index % count, lastMs: nowMs, changed: false };
    if (nowMs - last >= every) return { index: nextIndex(index, count), lastMs: nowMs, changed: true };
    return { index: index % count, lastMs: last, changed: false };
  }

  A.cuLogic = {
    QUOTE_EVERY_MS: QUOTE_EVERY_MS,
    parseTime: parseTime,
    clockText: clockText,
    clock12: clock12,
    formatHours: formatHours,
    openStatus: openStatus,
    nextIndex: nextIndex,
    stepQuote: stepQuote
  };
})(window.AION);
