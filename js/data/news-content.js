/**
 * News area, 1/2: the static tables of the simulated feed (pure data: no DOM, no timers).
 *
 * Nothing here is a real news item. The Figma frame shows real headlines, real bylines and photos of real people; the demo replaces
 * every one of them by clearly fictional text of the same length (the texts live in js/i18n/news.js under the keys named below)
 * and by vector art drawn for the demo (assets/news/nw-art-*.svg). The tab labels all of it "Demo".
 *
 *   AION.newsData.ARTICLES    the pool of six articles; the tab shows four at a time (see news.js: the refresh button slides the window)
 *   AION.newsData.SCHEDULE    four rows of "today's events"          AION.newsData.NOTICE   the emergency notice
 *   AION.newsData.QUOTES      {fx: [...], stock: [...]}; every quote has the Figma comp value (value, pct) and a plausible live start
 *   AION.newsData.HISTORY     dated sets of "today in history" facts; the one with id "1103" is the Figma comp
 *   AION.newsData.FIXTURE_HISTORY   id of the set that QA mode always shows (the comp)
 */
(function (A) {
  'use strict';

  var D = (A.newsData = A.newsData || {});

  /** Article ids are stable (they are in data-qa ids and aria ids). `art` names assets/news/nw-art-<art>.svg. */
  D.ARTICLES = [
    { id: 'a1', art: 'heritage' },
    { id: 'a2', art: 'market' },
    { id: 'a3', art: 'summit' },
    { id: 'a4', art: 'gallery' },
    { id: 'a5', art: 'transit' },
    { id: 'a6', art: 'city' }
  ];
  /** The tab shows this many cards (the Figma frame has four). */
  D.VISIBLE = 4;

  D.SCHEDULE = [
    { id: 's1', time: '10:00' },
    { id: 's2', time: '14:00' },
    { id: 's3', time: '16:00' },
    { id: 's4', time: '19:00' }
  ];

  D.NOTICE = { id: 'n1', art: 'notice', number: '112' };

  /**
   * value/pct = the numbers of the Figma comp (and of ?qa=1). `live` overrides value (and keeps pct) outside QA mode: the comp repeats the
   * KRW row for EUR (1,438.82), which is not a euro rate. digits = decimals shown; vol = typical size of one move (a fraction of the value).
   */
  D.QUOTES = {
    fx: [
      { id: 'krwusd', label: 'KRW to USD', value: 1438.82, pct: 0.21, digits: 2, vol: 0.0004 },
      { id: 'eurusd', label: 'EUR to USD', value: 1438.82, pct: -0.21, digits: 2, vol: 0.0004, live: { value: 1.1635, digits: 4 } },
      { id: 'krwjpy', label: 'KRW to JPY', value: 0.1062, pct: -0.03, digits: 4, vol: 0.0006 }
    ],
    stock: [
      { id: 'spx', label: 'SPX', value: 6791.69, pct: -0.79, digits: 2, vol: 0.0007 },
      { id: 'kosdaq', label: 'KOSDAQ (KQ11)', value: 883.08, pct: 1.27, digits: 2, vol: 0.0009 },
      { id: 'xauusd', label: 'XAUUSD', value: 4107.82, pct: -1.21, digits: 2, vol: 0.0008 }
    ]
  };

  /**
   * "Today in history": well-known facts that name nobody who is alive. Each set is one calendar date; `facts` = [{year, key}], the key is
   * an i18n key (news.h.<MMDD>.<year>). The order is the order of the Figma comp (not sorted by year).
   * The heading shows the date of the set (the demo has no table for all 366 days: the set nearest to the clock date is shown).
   */
  D.HISTORY = [
    { id: '1103', month: 11, day: 3, facts: [
      { year: 1935, key: 'news.h.1103.1935' },
      { year: 1906, key: 'news.h.1103.1906' },
      { year: 1957, key: 'news.h.1103.1957' },
      { year: 1969, key: 'news.h.1103.1969' },
      { year: 644, key: 'news.h.1103.644' },
      { year: 1534, key: 'news.h.1103.1534' },
      { year: 1992, key: 'news.h.1103.1992' }
    ] },
    { id: '1212', month: 12, day: 12, facts: [
      { year: 1901, key: 'news.h.1212.1901' },
      { year: 1948, key: 'news.h.1212.1948' },
      { year: 1963, key: 'news.h.1212.1963' },
      { year: 2015, key: 'news.h.1212.2015' }
    ] },
    { id: '0101', month: 1, day: 1, facts: [
      { year: 1801, key: 'news.h.0101.1801' },
      { year: 1863, key: 'news.h.0101.1863' },
      { year: 1896, key: 'news.h.0101.1896' },
      { year: 1999, key: 'news.h.0101.1999' }
    ] },
    { id: '0314', month: 3, day: 14, facts: [
      { year: 1794, key: 'news.h.0314.1794' },
      { year: 1879, key: 'news.h.0314.1879' },
      { year: 2018, key: 'news.h.0314.2018' }
    ] },
    { id: '0720', month: 7, day: 20, facts: [
      { year: 1871, key: 'news.h.0720.1871' },
      { year: 1969, key: 'news.h.0720.1969' },
      { year: 1976, key: 'news.h.0720.1976' }
    ] },
    { id: '0815', month: 8, day: 15, facts: [
      { year: 1914, key: 'news.h.0815.1914' },
      { year: 1945, key: 'news.h.0815.1945' },
      { year: 1947, key: 'news.h.0815.1947' },
      { year: 1948, key: 'news.h.0815.1948' },
      { year: 1969, key: 'news.h.0815.1969' }
    ] },
    { id: '1009', month: 10, day: 9, facts: [
      { year: 1446, key: 'news.h.1009.1446' },
      { year: 1874, key: 'news.h.1009.1874' },
      { year: 1962, key: 'news.h.1009.1962' }
    ] }
  ];
  D.FIXTURE_HISTORY = '1103';
})(window.AION);
