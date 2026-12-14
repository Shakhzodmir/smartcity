// The pure intent parser of the AI voice screen (js/features/voice-intent.js): Korean and English phrases, fuzzy station names, near misses, empty input,
// and the six example chips of the screen (they must do what they say in both languages).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const sb = createSandbox({ files: ['namespace', 'store', 'i18n', 'js/i18n/voice.js', 'js/features/voice-planner.js', 'js/features/voice-intent.js'] });
const I = sb.AION.voiceIntent;
const parse = (text, lang = 'ko') => plain(I.parse(text, lang));

// [phrase, expected fields (subset of the intent), UI language]
const TABLE = [
  // ---- route, Korean ----
  ['홍대역 어떻게 가나요?', { type: 'route', destination: 'hongdae' }],
  ['홍대입구역 가는 길 알려줘', { type: 'route', destination: 'hongdae' }],
  ['홍대 가고 싶어요', { type: 'route', destination: 'hongdae' }],
  ['강남역까지 얼마나 걸려요?', { type: 'route', destination: 'gangnam' }],
  ['신촌 가는 방법', { type: 'route', destination: 'sinchon' }],
  ['서울역에서 홍대까지 어떻게 가요', { type: 'route', destination: 'hongdae' }],
  ['경복궁 어떻게 가요', { type: 'route', destination: 'gwanghwamun' }],
  ['시청역 가는 지하철', { type: 'route', destination: 'cityhall' }],
  ['잠실역으로 가려면 어떻게 해야 하나요', { type: 'route', destination: 'jamsil' }],
  ['이태원 길 안내해줘', { type: 'route', destination: 'itaewon' }],
  ['홍대 가는 버스', { type: 'route', destination: 'hongdae' }],
  ['홍대', { type: 'route', destination: 'hongdae' }],
  ['서울역', { type: 'route', destination: 'seoul' }],
  ['홍 대 입 구 역 어떻게 가나요', { type: 'route', destination: 'hongdae' }],
  // ---- route, English ----
  ['How do I get to Hongdae Station?', { type: 'route', destination: 'hongdae' }],
  ['directions to Gangnam', { type: 'route', destination: 'gangnam' }],
  ['take me to City Hall', { type: 'route', destination: 'cityhall' }],
  ["I want to go to Itaewon", { type: 'route', destination: 'itaewon' }],
  ['how long to Jamsil', { type: 'route', destination: 'jamsil' }],
  ['navigate to Myeongdong station', { type: 'route', destination: 'myeongdong' }],
  ['how far is Sinchon', { type: 'route', destination: 'sinchon' }],
  ['take me to the Express Bus Terminal', { type: 'route', destination: 'terminal' }],
  ['gyeongbokgung palace directions', { type: 'route', destination: 'gwanghwamun' }],
  ['Hongdae', { type: 'route', destination: 'hongdae' }],
  ['bus to Hongdae', { type: 'route', destination: 'hongdae' }],
  ['how do i get to HONGDAE STATION??', { type: 'route', destination: 'hongdae' }],
  ['  how do i get to "hongdae"  ', { type: 'route', destination: 'hongdae' }],
  // ---- route with a place we do not know, and fuzzy station names ----
  ['how do i get to honolulu', { type: 'route', destination: null, place: 'honolulu' }],
  ['부산 어떻게 가요', { type: 'route', destination: null }],
  ['길 찾아줘', { type: 'route', destination: null }],
  ['홍데역 어떻게 가요', { type: 'route', destination: 'hongdae', fuzzy: true }],
  ['how do i get to hondae', { type: 'route', destination: 'hongdae', fuzzy: true }],
  ['directions to gangnum', { type: 'route', destination: 'gangnam', fuzzy: true }],
  ['신춘 가는 길', { type: 'route', destination: 'sinchon', fuzzy: true }],
  // ---- next bus ----
  ['다음 버스 언제 와요?', { type: 'next-bus' }],
  ['101번 버스 언제 와요', { type: 'next-bus', route: '101' }],
  ['when is the next bus', { type: 'next-bus' }],
  ['when will bus 85 arrive', { type: 'next-bus', route: '85' }],
  ['다음 지하철 언제 와요', { type: 'next-bus', metro: true }],
  ['next train', { type: 'next-bus', metro: true }],
  ['how long until the next bus', { type: 'next-bus' }],
  ['버스', { type: 'next-bus' }],
  // ---- weather, news, culture ----
  ['날씨 어때요?', { type: 'weather' }],
  ['오늘 비 와요?', { type: 'weather' }],
  ['What is the weather like?', { type: 'weather' }],
  ["what's the weather in Seoul", { type: 'weather' }],
  ['do I need an umbrella', { type: 'weather' }],
  ['how cold is it', { type: 'weather' }],
  ['홍대 날씨', { type: 'weather' }],
  ['뉴스 보여줘', { type: 'news' }],
  ['show me the news', { type: 'news' }],
  ['any headlines?', { type: 'news' }],
  ['오늘 소식 알려줘', { type: 'news' }],
  ['관광 명소 추천해줘', { type: 'culture' }],
  ['where to eat nearby', { type: 'culture' }],
  ['show me restaurants', { type: 'culture' }],
  // ---- open a tab ----
  ['open the weather tab', { type: 'open-tab', tab: 'weather' }],
  ['날씨 탭 열어줘', { type: 'open-tab', tab: 'weather' }],
  ['뉴스 탭으로 이동', { type: 'open-tab', tab: 'news' }],
  ['go to the culture tab', { type: 'open-tab', tab: 'culture' }],
  ['교통 정보 보여줘', { type: 'open-tab', tab: 'transit' }],
  ['show me the transit tab', { type: 'open-tab', tab: 'transit' }],
  // ---- language ----
  ['영어로 바꿔줘', { type: 'language', lang: 'en' }],
  ['한국어로 바꿔줘', { type: 'language', lang: 'ko' }, 'en'],
  ['Switch to Korean', { type: 'language', lang: 'ko' }],
  ['change the language to English', { type: 'language', lang: 'en' }],
  ['English please', { type: 'language', lang: 'en' }],
  ['speak korean', { type: 'language', lang: 'ko' }],
  ['language', { type: 'language', lang: 'en' }, 'ko'],
  ['언어', { type: 'language', lang: 'ko' }, 'en'],
  // ---- day and night ----
  ['야간 모드로 바꿔줘', { type: 'daynight', mode: 'night' }],
  ['주간 모드', { type: 'daynight', mode: 'day' }],
  ['night mode', { type: 'daynight', mode: 'night' }],
  ['switch to day mode', { type: 'daynight', mode: 'day' }],
  ['make it darker', { type: 'daynight', mode: 'night' }],
  ['자동 모드', { type: 'daynight', mode: 'auto' }],
  // ---- search ----
  ['search for ramen', { type: 'search', query: 'ramen' }],
  ['맛집 검색해줘', { type: 'search', query: '맛집' }],
  ['find me a pharmacy', { type: 'search', query: 'pharmacy' }],
  ['search', { type: 'search', query: '' }],
  ['검색', { type: 'search', query: '' }],
  // ---- emergency, settings, help, close ----
  ['긴급 정보', { type: 'emergency' }],
  ['Emergency information', { type: 'emergency' }],
  ['call the police', { type: 'emergency' }],
  ['119', { type: 'emergency' }],
  ['응급 상황이에요', { type: 'emergency' }],
  ['help me', { type: 'emergency' }],
  ['설정 열어줘', { type: 'settings' }],
  ['open settings', { type: 'settings' }],
  ['글자 크기 키워줘', { type: 'settings' }],
  ['도움말', { type: 'help' }],
  ['help', { type: 'help' }],
  ['what can I say', { type: 'help' }],
  ['뭘 할 수 있어?', { type: 'help' }],
  ['닫아줘', { type: 'close' }],
  ['close', { type: 'close' }],
  ['go back', { type: 'close' }],
  ['그만', { type: 'close' }],
  ['never mind', { type: 'close' }],
  ['stop', { type: 'close' }],
  // ---- near misses: they look like something else but are not ----
  ['bus stop', { type: 'next-bus' }],
  ['bus 112', { type: 'next-bus', route: '112' }],
  ['soul music', { type: 'unknown' }],
  ['firefox', { type: 'unknown' }],
  ['trainer', { type: 'unknown' }],
  ['how do I get to the weather tab', { type: 'open-tab', tab: 'weather' }],
  ['Korean food', { type: 'culture' }],
  ['seoul weather', { type: 'weather' }],
  ['wether today', { type: 'weather' }],
  ['emergancy', { type: 'emergency' }],
  // ---- unknown and empty ----
  ['', { type: 'unknown', empty: true }],
  ['   ', { type: 'unknown', empty: true }],
  ['?!...', { type: 'unknown', empty: true }],
  ['tell me a joke', { type: 'unknown' }],
  ['play some music', { type: 'unknown' }],
  ['배고파요', { type: 'unknown' }],
  ['hello', { type: 'unknown' }],
  ['고마워요', { type: 'unknown' }],
  ['asdf qwer', { type: 'unknown' }],
];

test(`the table has at least 40 phrases (${TABLE.length}) in both languages`, () => {
  assert.ok(TABLE.length >= 40);
  assert.ok(TABLE.filter(([p]) => /[가-힣]/.test(p)).length >= 20, 'Korean phrases');
  assert.ok(TABLE.filter(([p]) => /^[\x20-\x7e]+$/.test(p)).length >= 20, 'English phrases');
});

for (const [phrase, expected, lang] of TABLE) {
  test(`"${phrase}" -> ${JSON.stringify(expected)}`, () => {
    const got = parse(phrase, lang);
    for (const [k, v] of Object.entries(expected)) assert.deepEqual(got[k], v, `${k} of ${JSON.stringify(got)}`);
    assert.equal(typeof got.raw, 'string');
  });
}

test('every intent has a type from the documented list, and the raw text is kept (trimmed)', () => {
  for (const [phrase] of TABLE) {
    const got = parse(phrase);
    assert.ok(I.TYPES.includes(got.type), `${phrase} -> ${got.type}`);
    assert.equal(got.raw, phrase.trim());
  }
  assert.deepEqual(I.TYPES.length, 14);
});

test('input that is not a string does not throw: null, undefined, numbers, objects', () => {
  for (const x of [null, undefined, 0, 42, {}, [], true]) {
    const got = parse(x);
    assert.ok(I.TYPES.includes(got.type));
  }
  assert.equal(parse(null).empty, true);
  assert.equal(parse(undefined).empty, true);
});

test('a very long text and odd characters are fine', () => {
  const long = '홍대역 어떻게 가나요 '.repeat(500);
  assert.equal(parse(long).type, 'route');
  assert.equal(parse('​​').type, 'unknown');
  assert.equal(parse('홍대역\u0000 어떻게 가나요').destination, 'hongdae');
});

test('full-width letters and mixed case are normalised (NFKC, lower case)', () => {
  assert.equal(parse('ＨＯＮＧＤＡＥ ＳＴＡＴＩＯＮ').destination, 'hongdae');
  assert.equal(parse('WEATHER').type, 'weather');
});

test('stations: exact names in both languages, fuzzy names need at most one typo and the same first letter', () => {
  assert.equal(I.findStation('홍대입구'), 'hongdae');
  assert.equal(I.findStation('Hongik University Station'), 'hongdae');
  assert.equal(I.findStation('seoul city hall'), 'cityhall', 'the longer alias wins over "seoul"');
  assert.equal(I.findStation('서울시청'), 'cityhall');
  assert.equal(I.findStation('고터'), 'terminal');
  assert.equal(I.findStation('nowhere'), null);
  assert.equal(I.findStation('공대'), null, 'a different first letter is a different place');
  assert.ok(I.lev('hongdae', 'hondae', 2) === 1);
  assert.equal(I.lev('abc', 'xyz', 1) > 1, true);
  for (const id of I.stationIds()) assert.ok(I.stationAliases(id).length >= 4, `${id} has aliases`);
});

test('every station of the planner has aliases (the parser and the planner know the same places)', () => {
  const planner = sb.AION.voicePlanner.stationIds().sort();
  assert.deepEqual(plain(I.stationIds()).sort(), plain(planner));
  for (const id of planner) {
    const aliases = I.stationAliases(id);
    assert.ok(aliases.some((a) => /[가-힣]/.test(a)), `${id}: a Korean alias`);
    assert.ok(aliases.some((a) => /^[a-z ]+$/.test(a)), `${id}: an English alias`);
    // and every alias finds its own station when it is said alone (longer aliases of other stations may win a few: that would be a clash)
    for (const a of aliases) assert.equal(I.findStation(a), id, `alias "${a}" of ${id}`);
  }
});

test('the six example chips of the screen do what they say, in Korean and in English', () => {
  const expected = [
    { type: 'route', destination: 'hongdae' }, { type: 'next-bus' }, { type: 'weather' }, { type: 'news' }, { type: 'language' }, { type: 'emergency' },
  ];
  for (const lang of ['ko', 'en']) {
    sb.AION.store.set('lang', lang);
    expected.forEach((want, i) => {
      const text = sb.AION.i18n.t(`voice.chip.${i + 1}`);
      const got = parse(text, lang);
      for (const [k, v] of Object.entries(want)) assert.deepEqual(got[k], v, `${lang} chip ${i + 1} "${text}" -> ${JSON.stringify(got)}`);
      if (want.type === 'language') assert.equal(got.lang, lang === 'ko' ? 'en' : 'ko', 'the language chip switches to the OTHER language');
    });
  }
  sb.AION.store.set('lang', 'ko');
});

test('the presenter phrases are understood too', () => {
  for (const lang of ['ko', 'en']) {
    sb.AION.store.set('lang', lang);
    const types = [1, 2, 3].map((n) => parse(sb.AION.i18n.t(`voice.presenter.say.${n}`), lang));
    assert.deepEqual(types.map((x) => x.type), ['route', 'route', 'next-bus']);
    assert.equal(types[1].destination, 'gangnam');
  }
  sb.AION.store.set('lang', 'ko');
});
