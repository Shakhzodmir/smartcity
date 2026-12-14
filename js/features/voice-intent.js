/**
 * AION.voiceIntent - the PURE intent parser of the AI voice screen (no DOM, no timers; tests/unit/voice-intent.test.mjs loads it in Node).
 *
 *   parse(text, lang) -> intent {type, raw, ...}     lang ('ko' | 'en') is the UI language; it only decides what a bare "language" toggles to.
 *   Both languages are understood whatever the UI language is (a tourist may speak Korean to an English screen).
 *
 *   type          fields
 *   route         destination: station id | null (a place we do not know), place: the words after "to" (for the "I do not know ..." message), fuzzy?: true
 *   next-bus      route?: '101' (the number that was said), metro?: true ("next train")
 *   weather       news          culture          emergency         settings         help         close
 *   open-tab      tab: 'transit' | 'weather' | 'news' | 'culture'
 *   language      lang: 'ko' | 'en'
 *   daynight      mode: 'day' | 'night' | 'auto'
 *   search        query: string (may be empty: the search window opens with an empty field)
 *   unknown       empty?: true (nothing was said)
 *
 * HOW IT DECIDES. The text is normalised (NFKC, lower case, punctuation and quotes dropped). Rules run in a fixed order and the first match wins:
 * close (short utterances only), emergency (strong words), language, daynight, route with a cue and a known station, next-bus, open-tab (tab word + cue),
 * search (explicit verb), weather, news, culture, settings, help, route without a station, a bare station name, a bare transport word,
 * then a fuzzy pass over single words (typos: "wether") and finally unknown.
 * Stations are matched exactly first (aliases in both languages, Hangul spaces optional, longest alias first) and fuzzily second (Levenshtein 1 on
 * Hangul jamo or Latin letters, same first letter), the fuzzy pass only when the sentence has a route cue or is one or two words long.
 */
(function (A) {
  'use strict';

  var HOME = 'seoul';

  // ---- normalisation --------------------------------------------------------------------------------------------------------------------------
  function norm(s) {
    var t = String(s === null || s === undefined ? '' : s);
    try { t = t.normalize('NFKC'); } catch (err) { /* very old engines: keep the text as it is */ }
    t = t.toLowerCase();
    t = t.replace(/[‘’“”"'`´]/g, '');
    t = t.replace(/[.,;:!?¿¡…~()\[\]{}<>\/\\|*#@^_=+。、！？-]/g, ' ');
    return t.replace(/\s+/g, ' ').trim();
  }

  function jamo(s) {
    try { return s.normalize('NFD'); } catch (err) { return s; }
  }

  /** Levenshtein distance; stops early (returns max + 1) when it is certainly above `max`. */
  function lev(a, b, max) {
    if (a === b) return 0;
    var la = a.length;
    var lb = b.length;
    if (Math.abs(la - lb) > max) return max + 1;
    var prev = [];
    var cur = [];
    var i;
    var j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur[0] = i;
      var best = cur[0];
      for (j = 1; j <= lb; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      var tmp = prev;
      prev = cur;
      cur = tmp;
    }
    return prev[lb];
  }

  function isLatin(s) { return /^[a-z0-9 ]+$/.test(s); }
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  // ---- phrase matching ------------------------------------------------------------------------------------------------------------------------
  // A phrase is compiled once. Latin phrases match whole words in the spaced text; Hangul phrases match in the text WITHOUT spaces (people and
  // recognisers space Korean freely: "다음 버스" / "다음버스").
  function compile(list) {
    return list.map(function (p) {
      var q = norm(p);
      if (isLatin(q)) return { latin: true, re: new RegExp('(^|[^a-z0-9])' + escapeRe(q).replace(/ /g, ' +') + '(?![a-z0-9])') };
      return { latin: false, text: q.replace(/ /g, '') };
    });
  }

  function makeText(raw) {
    var s = norm(raw);
    return { raw: String(raw === null || raw === undefined ? '' : raw).trim(), s: s, n: s.replace(/ /g, ''), words: s ? s.split(' ') : [] };
  }

  function anyOf(T, compiled) {
    for (var i = 0; i < compiled.length; i++) {
      var c = compiled[i];
      if (c.latin ? c.re.test(T.s) : T.n.indexOf(c.text) >= 0) return true;
    }
    return false;
  }

  // ---- the phrase lists -----------------------------------------------------------------------------------------------------------------------
  var L = {
    close: compile([
      '닫아', '닫기', '닫아줘', '그만', '종료', '끝내', '끝낼게', '나갈게', '나가기', '뒤로', '돌아가기', '취소',
      'close', 'close this', 'close voice', 'exit', 'quit', 'cancel', 'go back', 'back', 'stop', 'stop listening', 'never mind', 'nevermind', 'dismiss', 'leave', 'thats all'
    ]),
    emergency: compile([
      '긴급', '응급', '구급', '구조', '소방', '경찰', '신고', '불이야', '불났', '화재', '다쳤', '위급', '위험', '살려', '사고',
      'emergency', 'emergencies', 'urgent', 'sos', 'police', 'ambulance', 'paramedic', 'fire', 'injured', 'accident', 'danger', 'dangerous', 'robbery', 'help me'
    ]),
    help: compile([
      '도움말', '도움', '도와줘', '도와', '뭘 할 수', '뭐 할 수', '뭐를 할 수', '무엇을 할 수', '할 수 있는', '사용법', '사용 방법', '어떻게 써', '어떻게 사용', '명령어', '뭐라고 말', '뭐라고 하면', '헬프',
      'help', 'what can you do', 'what can i say', 'what can i ask', 'what can i do', 'commands', 'how do i use', 'how does this work', 'how to use', 'examples', 'instructions'
    ]),
    languageWord: compile(['언어', '랭귀지', 'language', 'languages']),
    toEnglish: compile(['영어', '영문', '잉글리시', 'english']),
    toKorean: compile(['한국어', '한글', '국어', '코리안', 'korean']),
    switchCue: compile([
      '로 바꿔', '으로 바꿔', '로 변경', '으로 변경', '로 전환', '으로 전환', '로 해줘', '로 해 줘', '로 해주세요', '로 설정', '로 보여', '로 말해', '로 알려', '로 써', '로 해',
      'switch', 'change', 'set', 'translate', 'speak', 'in english', 'in korean', 'to english', 'to korean', 'please', 'mode'
    ]),
    nightWord: compile(['야간', '밤', '어둡', '어두', '다크', '나이트', 'night', 'dark', 'darker', 'evening']),
    dayWord: compile(['주간', '낮', '밝게', '밝은', '밝아', '라이트', '데이', 'day', 'daytime', 'light', 'bright', 'brighter']),
    autoWord: compile(['자동', 'auto', 'automatic', 'automatically']),
    modeCue: compile(['모드', '테마', '바꿔', '전환', '변경', '켜', '으로 해', '로 해', 'mode', 'theme', 'switch', 'change', 'set', 'turn on', 'make it', 'make the screen', 'please']),
    adverbDark: compile(['어둡게', '어둡게 해', 'darker', 'make it dark', 'make it darker']),
    adverbLight: compile(['밝게', '밝게 해', 'brighter', 'make it bright', 'make it brighter', 'make it light']),
    nextBus: compile([
      '다음 버스', '버스 언제', '버스는 언제', '버스 도착', '버스 몇 분', '몇 분 후', '몇 분 뒤', '몇 분 남', '언제 와', '언제 오', '언제 도착', '도착 시간', '도착시간', '다음 열차', '다음 지하철', '다음 전철',
      '지하철 언제', '열차 언제', '전철 언제', '버스 시간', '배차', '막차', '첫차', '실시간 버스', '버스 정보', '버스 알려',
      'next bus', 'next buses', 'next train', 'next trains', 'next metro', 'next subway', 'bus arrival', 'bus arrivals', 'bus time', 'bus times', 'bus schedule',
      'when is the bus', 'when does the bus', 'when will the bus', 'when is the next', 'when does the next', 'when will the next', 'how long until', 'how long till',
      'how many minutes', 'arrival time', 'arrivals', 'bus info', 'bus information', 'live bus', 'train time', 'train times', 'when is the train', 'when does the train',
      'when will the train', 'departure time', 'when is my bus', 'when is bus', 'when does bus', 'when will bus'
    ]),
    metroWord: compile(['지하철', '열차', '전철', '메트로', 'metro', 'train', 'trains', 'subway']),
    busWord: compile(['버스', 'bus', 'buses']),
    weather: compile([
      '날씨', '기온', '온도', '몇 도', '비 와', '비가 와', '비 올', '비가 올', '눈 와', '눈이 와', '눈 올', '우산', '맑아', '맑은', '흐려', '흐린', '더워', '더운', '추워', '추운', '바람', '예보', '일기',
      'weather', 'temperature', 'forecast', 'rain', 'raining', 'rainy', 'snow', 'snowing', 'snowy', 'umbrella', 'how hot', 'how cold', 'is it cold', 'is it hot', 'sunny', 'cloudy', 'windy',
      'degrees', 'humid', 'humidity'
    ]),
    news: compile([
      '뉴스', '소식', '기사', '헤드라인', '속보', '신문', '오늘 무슨 일', '무슨 일이',
      'news', 'headline', 'headlines', 'top story', 'top stories', 'newspaper', 'whats happening', 'what is happening', 'whats going on', 'what happened'
    ]),
    culture: compile([
      '문화', '관광', '명소', '맛집', '식당', '카페', '볼거리', '구경', '여행', '궁궐', '경복궁', '놀거리', '먹거리', '레스토랑', '음식점', '전통', '한국 음식', '가볼 만', '데이트',
      'culture', 'cultural', 'tourism', 'tourist', 'tourists', 'sightseeing', 'sights', 'attraction', 'attractions', 'restaurant', 'restaurants', 'cafe', 'cafes', 'coffee shop',
      'palace', 'things to do', 'what to see', 'places to visit', 'landmark', 'landmarks', 'where to eat', 'local food', 'korean food'
    ]),
    settings: compile([
      '설정', '세팅', '환경설정', '글자 크기', '글씨 크기', '글자크기', '큰 글씨', '접근성',
      'settings', 'setting', 'preferences', 'text size', 'font size', 'bigger text', 'larger text', 'accessibility', 'options'
    ]),
    searchVerb: compile([
      '검색', '찾아줘', '찾아 줘', '찾아봐', '찾아 봐', '찾아주세요', '알아봐', 'search', 'search for', 'look up', 'lookup', 'find', 'google'
    ]),
    routeCue: compile([
      '어떻게 가', '어떻게 갈', '어떻게 가나', '가는 법', '가는 길', '가는 방법', '가려면', '가고 싶', '가고싶', '가야 해', '가야해', '가야 하', '가자', '길 찾', '길찾', '경로', '어디로 가', '까지 가', '까지 어떻게',
      '로 가는', '에 가고', '에 가려', '안내해', '데려다', '길 안내', '내비', '네비', '얼마나 걸려', '얼마나 걸리', '소요 시간', '걸리는 시간', '몇 분 걸려', '가는 버스', '가는 지하철', '가는 열차', '가는 전철',
      'how do i get to', 'how to get to', 'how can i get to', 'how do i go to', 'how to go to', 'how can i go to', 'directions to', 'directions', 'route to', 'route', 'navigate to', 'navigate', 'take me to',
      'way to', 'get to', 'go to', 'i want to go', 'i would like to go', 'i need to get to', 'i need to go', 'travel to', 'path to', 'how far is', 'how far', 'how long to', 'how long does it take', 'from here to', 'trip to'
    ]),
    routeStrong: compile(['길 찾', '길찾', '경로', 'directions', 'route']),
    tabCue: compile(['탭', '화면', '페이지', '열어', '열기', '이동', '넘어가', 'tab', 'screen', 'page', 'open', 'switch to', 'navigate to', 'go to', 'take me to'])
  };

  var TAB_WORDS = {
    transit: compile(['교통', '대중교통', '버스 탭', '지하철 탭', 'transit', 'transport', 'transportation', 'traffic']),
    weather: compile(['날씨', 'weather']),
    news: compile(['뉴스', 'news']),
    culture: compile(['문화', '관광', 'culture', 'tourism', 'sights'])
  };
  var TAB_ORDER = ['transit', 'weather', 'news', 'culture'];

  // ---- stations -------------------------------------------------------------------------------------------------------------------------------
  var ALIASES = {
    hongdae: ['홍대입구역', '홍대입구', '홍대역', '홍대앞', '홍대', '홍익대학교', '홍익대', 'hongdae station', 'hongdae entrance', 'hongik university station', 'hongik university', 'hongik univ', 'hongik', 'hongdae', 'hongdea', 'hong dae'],
    seoul: ['서울역', 'seoul station', 'seoul stn', 'seoul'],
    cityhall: ['서울시청', '시청역', '시청', 'seoul city hall', 'city hall station', 'city hall', 'cityhall'],
    sinchon: ['신촌역', '신촌', 'sinchon station', 'sinchon', 'shinchon'],
    hapjeong: ['합정역', '합정', 'hapjeong station', 'hapjeong'],
    dongdaemun: ['동대문역', '동대문', 'dongdaemun station', 'dongdaemun'],
    jamsil: ['잠실역', '잠실', 'jamsil station', 'jamsil'],
    gwanghwamun: ['광화문역', '광화문', '경복궁', 'gwanghwamun station', 'gwanghwamun', 'gyeongbokgung palace', 'gyeongbokgung'],
    myeongdong: ['명동역', '명동', 'myeongdong station', 'myeongdong', 'myungdong'],
    itaewon: ['이태원역', '이태원', 'itaewon station', 'itaewon'],
    gangnam: ['강남역', '강남', 'gangnam station', 'gangnam'],
    yeouido: ['여의도역', '여의도', 'yeouido station', 'yeouido', 'yeoido'],
    terminal: ['고속터미널역', '고속터미널', '고터', 'express bus terminal station', 'express bus terminal', 'bus terminal']
  };

  // one entry per alias, longest first, with the regular expression of the exact pass and the plain letters of the fuzzy pass
  var ALIAS_LIST = [];
  Object.keys(ALIASES).forEach(function (id) {
    ALIASES[id].forEach(function (raw) {
      var a = norm(raw);
      var latin = isLatin(a);
      var re;
      if (latin) {
        re = new RegExp('(^|[^a-z0-9])(' + escapeRe(a).replace(/ /g, ' +') + ')(?![a-z0-9])');
      } else {
        re = new RegExp('()(' + a.replace(/ /g, '').split('').map(escapeRe).join(' ?') + ')');
      }
      ALIAS_LIST.push({ id: id, alias: a, flat: a.replace(/ /g, ''), latin: latin, re: re });
    });
  });
  ALIAS_LIST.sort(function (x, y) { return y.flat.length - x.flat.length; });

  /** Exact matches of station aliases: [{id, at}] in order of appearance (a matched span cannot match again). */
  function exactStations(s) {
    var work = s;
    var hits = [];
    ALIAS_LIST.forEach(function (a) {
      var m = a.re.exec(work);
      var guard = 0;
      while (m && guard++ < 5) {
        var start = m.index + m[1].length;
        var len = m[2].length;
        hits.push({ id: a.id, at: start });
        work = work.slice(0, start) + new Array(len + 1).join('\u0001') + work.slice(start + len);
        m = a.re.exec(work);
      }
    });
    hits.sort(function (p, q) { return p.at - q.at; });
    return hits;
  }

  function fuzzyLimit(len) { return len <= 7 ? 1 : 2; }

  /** The fuzzy pass: one typo (a jamo or a letter), same first letter. Returns a station id or null. */
  function fuzzyStation(T, strict) {
    var best = null;
    var bestD = 99;
    function consider(cand, hangul) {
      if (!cand) return;
      var c = hangul ? jamo(cand) : cand;
      ALIAS_LIST.forEach(function (a) {
        if (a.latin === hangul) return;
        if (hangul && !/[가-힣]/.test(cand)) return;
        var target = hangul ? jamo(a.flat) : a.flat;
        if (target.length < 4) return;
        if (c.charAt(0) !== target.charAt(0)) return;
        var d = lev(c, target, fuzzyLimit(target.length));
        if (d <= fuzzyLimit(target.length) && d < bestD) {
          best = a.id;
          bestD = d;
        }
      });
    }
    T.words.forEach(function (w, i) {
      if (/[가-힣]/.test(w)) {
        // Hangul: the word and its shorter prefixes (particles stick to the name: 홍데역으로 -> 홍데역)
        for (var k = w.length; k >= 2; k--) consider(w.slice(0, k), true);
      } else if (w.length >= 4) {
        // without a route cue a short word is too risky to guess from ("soul music" is not Seoul Station)
        if (!strict || w.length >= 5) consider(w, false);
        if (i + 1 < T.words.length) consider(w + T.words[i + 1], false);
      }
    });
    return best;
  }

  /** The station the sentence is about: {id, fuzzy?} or null. Several stations: the one that is not the kiosk's own, the last one said. */
  function findStation(T, allowFuzzy, strict) {
    var hits = exactStations(T.s);
    if (hits.length) {
      var others = hits.filter(function (h) { return h.id !== HOME; });
      var pick = others.length ? others[others.length - 1] : hits[hits.length - 1];
      return { id: pick.id };
    }
    if (allowFuzzy) {
      var id = fuzzyStation(T, strict);
      if (id) return { id: id, fuzzy: true };
    }
    return null;
  }

  // ---- extraction helpers ---------------------------------------------------------------------------------------------------------------------
  function busNumber(T) {
    var m = /(?:^|[^0-9])(\d{2,4})\s*(?:번|bus)/.exec(T.s) || /\bbus\s*(?:number\s*)?(\d{2,4})\b/.exec(T.s) || /버스\s*(\d{2,4})/.exec(T.s);
    return m ? m[1] : null;
  }

  function placeAfterCue(T) {
    var m = /(?:get to|go to|way to|route to|directions to|take me to|navigate to|travel to|path to|trip to|how far is|how long to|from here to)\s+(?:the\s+)?(.+)$/.exec(T.s);
    if (m) return m[1].trim().slice(0, 40);
    var k = /^(.+?)\s*(?:으로|로|까지|에\s*가|어떻게|가는|가고|가려|데려|안내)/.exec(T.s);
    return k ? k[1].trim().slice(0, 40) : '';
  }

  function stripWords(s, list) {
    var out = ' ' + s + ' ';
    list.forEach(function (w) { out = out.split(' ' + w + ' ').join(' '); });
    return out.replace(/\s+/g, ' ').trim();
  }

  function searchQuery(T) {
    var q = T.s;
    // longest cue first, plain replace (Hangul cues stick to the words, Latin ones are words)
    var koCues = ['검색해 주세요', '검색해주세요', '검색해줘', '검색해 줘', '검색해', '검색', '찾아주세요', '찾아봐줘', '찾아 봐', '찾아봐', '찾아줘', '찾아 줘', '알아봐줘', '알아봐', '찾아'];
    koCues.forEach(function (c) { q = q.split(c).join(' '); });
    q = q.replace(/\s+/g, ' ').trim();
    q = stripWords(q, ['search', 'for', 'look', 'up', 'lookup', 'find', 'me', 'google', 'please', 'a', 'the', 'about', 'on', '좀', '줘', '해줘', '해', '주세요']);
    q = q.replace(/(에\s*대해서?|에\s*대한|을|를)$/, '').trim();
    return q.slice(0, 60);
  }

  // ---- the fuzzy keyword pass (typos in single words) -----------------------------------------------------------------------------------------
  var FUZZY_WORDS = {
    weather: { type: 'weather' }, forecast: { type: 'weather' }, temperature: { type: 'weather' },
    headlines: { type: 'news' }, headline: { type: 'news' },
    emergency: { type: 'emergency' }, ambulance: { type: 'emergency' },
    settings: { type: 'settings' }, preferences: { type: 'settings' },
    culture: { type: 'culture' }, restaurant: { type: 'culture' }, restaurants: { type: 'culture' }, sightseeing: { type: 'culture' },
    english: { type: 'language', lang: 'en' }, korean: { type: 'language', lang: 'ko' },
    directions: { type: 'route' }
  };

  function fuzzyKeyword(T) {
    var keys = Object.keys(FUZZY_WORDS);
    for (var i = 0; i < T.words.length; i++) {
      var w = T.words[i];
      if (w.length < 5 || !/^[a-z]+$/.test(w)) continue;
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (w.charAt(0) !== key.charAt(0)) continue;
        if (lev(w, key, 1) === 1) return FUZZY_WORDS[key];
      }
    }
    return null;
  }

  // ---- the parser -----------------------------------------------------------------------------------------------------------------------------
  function make(type, T, extra) {
    var out = { type: type, raw: T.raw };
    if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = extra[k];
    return out;
  }

  function emergencyStrong(T) {
    if (anyOf(T, L.emergency)) {
      // "help me" is only an emergency as a whole; "fire" and "danger" etc. are plain words
      return true;
    }
    // the public numbers, unless a bus is being talked about (a bus 112)
    if (/(^|[^0-9])(119|112|110)(?![0-9])/.test(T.s) && !anyOf(T, L.busWord) && !/번/.test(T.s)) return true;
    return false;
  }

  function targetLanguage(T) {
    var en = anyOf(T, L.toEnglish);
    var ko = anyOf(T, L.toKorean);
    if (en && !ko) return 'en';
    if (ko && !en) return 'ko';
    return null;
  }

  function tabWord(T) {
    for (var i = 0; i < TAB_ORDER.length; i++) if (anyOf(T, TAB_WORDS[TAB_ORDER[i]])) return TAB_ORDER[i];
    return null;
  }

  function parse(text, lang) {
    var T = makeText(text);
    if (!T.s) return make('unknown', T, { empty: true });
    var ui = lang === 'en' ? 'en' : 'ko';
    var short = T.words.length <= 4;

    // 1. close, only as a short utterance ("stop" is also a word of "bus stop")
    if (short && anyOf(T, L.close) && !/bus stop/.test(T.s) && !anyOf(T, L.routeCue) && !anyOf(T, L.nextBus) && !tabWord(T)) return make('close', T);

    // 2. emergency (strong words)
    if (emergencyStrong(T)) return make('emergency', T);

    // 3. language: "language" alone toggles, a language word needs a switch cue or must be (almost) alone
    var target = targetLanguage(T);
    if (anyOf(T, L.languageWord) && !target) return make('language', T, { lang: ui === 'ko' ? 'en' : 'ko' });
    if (target && (anyOf(T, L.switchCue) || T.words.length <= 2) && !anyOf(T, L.culture) && !anyOf(T, L.routeCue)) return make('language', T, { lang: target });
    if (anyOf(T, L.languageWord) && target) return make('language', T, { lang: target });

    // 4. day / night
    var night = anyOf(T, L.nightWord);
    var day = anyOf(T, L.dayWord);
    var auto = anyOf(T, L.autoWord);
    if (anyOf(T, L.adverbDark)) return make('daynight', T, { mode: 'night' });
    if (anyOf(T, L.adverbLight)) return make('daynight', T, { mode: 'day' });
    if (auto && anyOf(T, L.modeCue) && !anyOf(T, L.weather)) return make('daynight', T, { mode: 'auto' });
    if ((night || day) && anyOf(T, L.modeCue) && !anyOf(T, L.weather) && !anyOf(T, L.nextBus) && !anyOf(T, L.routeCue)) return make('daynight', T, { mode: night && !day ? 'night' : day && !night ? 'day' : night ? 'night' : 'day' });

    // 5. route with a cue and a known station ("how do I get to Hongdae", "홍대 어떻게 가요")
    var cue = anyOf(T, L.routeCue);
    var station = findStation(T, cue || T.words.length <= 2, !cue);
    var nextBusPhrase = anyOf(T, L.nextBus);
    if (cue && station && !nextBusPhrase && !(tabWord(T) && anyOf(T, L.tabCue) && !anyOf(T, L.routeStrong))) {
      var fz = station.fuzzy ? { fuzzy: true } : {};
      fz.destination = station.id;
      fz.place = placeAfterCue(T);
      return make('route', T, fz);
    }

    // 6. next bus / next train
    if (nextBusPhrase) {
      var nb = {};
      var num = busNumber(T);
      if (num) nb.route = num;
      if (anyOf(T, L.metroWord) && !anyOf(T, L.busWord)) nb.metro = true;
      return make('next-bus', T, nb);
    }

    // 7. open a tab: a tab word and a cue ("open the weather tab", "뉴스 탭 열어줘"); transit also by itself
    var tab = tabWord(T);
    if (tab && (anyOf(T, L.tabCue) || (tab === 'transit' && T.words.length <= 4))) return make('open-tab', T, { tab: tab });

    // 8. search with an explicit verb (not when it is a route question)
    if (anyOf(T, L.searchVerb) && !cue) return make('search', T, { query: searchQuery(T) });

    // 9. information intents
    if (anyOf(T, L.weather)) return make('weather', T);
    if (anyOf(T, L.news)) return make('news', T);
    if (anyOf(T, L.culture)) return make('culture', T);
    if (anyOf(T, L.settings)) return make('settings', T);
    if (anyOf(T, L.help)) return make('help', T);

    // 10. a route question without a station we know
    if (cue) return make('route', T, { destination: null, place: placeAfterCue(T) });
    // 11. a bare station name ("홍대", "Hongdae Station")
    if (station && T.words.length <= 3) {
      var bare = { destination: station.id, place: '' };
      if (station.fuzzy) bare.fuzzy = true;
      return make('route', T, bare);
    }
    // 12. a bare transport word
    if (T.words.length <= 3 && (anyOf(T, L.busWord) || anyOf(T, L.metroWord))) {
      var tw = {};
      var n2 = busNumber(T);
      if (n2) tw.route = n2;
      if (anyOf(T, L.metroWord) && !anyOf(T, L.busWord)) tw.metro = true;
      return make('next-bus', T, tw);
    }

    // 13. typos in single words
    var fz2 = fuzzyKeyword(T);
    if (fz2) {
      if (fz2.type === 'language') return make('language', T, { lang: fz2.lang });
      if (fz2.type === 'route') return make('route', T, { destination: null, place: '' });
      return make(fz2.type, T);
    }
    return make('unknown', T);
  }

  A.voiceIntent = {
    parse: parse,
    norm: norm,
    lev: lev,
    findStation: function (text) {
      var r = findStation(makeText(text), true);
      return r ? r.id : null;
    },
    stationAliases: function (id) { return (ALIASES[id] || []).slice(); },
    stationIds: function () { return Object.keys(ALIASES); },
    TYPES: ['route', 'next-bus', 'weather', 'news', 'culture', 'open-tab', 'language', 'daynight', 'search', 'emergency', 'settings', 'help', 'close', 'unknown']
  };
})(window.AION);
