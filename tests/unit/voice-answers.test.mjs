// The texts of the AI voice screen (js/features/voice-view.js and voice-answers.js) with the real strings (js/i18n/voice.js): the cards, the bar, the
// times row and the spoken answers equal the Figma texts (except the two corrected numbers), and no key is missing and no {placeholder} is left over
// for any journey of the planner, in both languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const sb = createSandbox({
  files: ['namespace', 'store', 'i18n', 'js/i18n/voice.js', 'js/features/voice-planner.js', 'js/features/voice-intent.js', 'js/features/voice-view.js', 'js/features/voice-answers.js'],
});
const { AION } = sb;
AION.store.set('qa', true); // QA mode lists every missing i18n key in __AION.missingKeys (sb.qa)
const P = AION.voicePlanner;
const V = AION.voiceView;
const R = AION.voiceAnswers;
const t = (k, v) => AION.i18n.t(k, v);
const ANCHOR = Date.parse('2025-12-12T14:30:00+09:00');
const plan = (to = 'hongdae', now = ANCHOR, opts) => P.plan('seoul', to, now, opts);
const inLang = (lang, fn) => {
  AION.store.set('lang', lang);
  try { return fn(); } finally { AION.store.set('lang', 'ko'); }
};

test('Korean answer of the example = the Figma text with the corrected total (16 instead of 15 minutes)', () => {
  const text = inLang('ko', () => R.route(t, 'ko', plan(), 0));
  assert.equal(text, '가장 빠른 경로 선호도를 기반으로 지하철 2호선을 추천합니다. 3번 승강장으로 걸어가세요. 다음 열차는 14시 34분에 2분 후 도착합니다. 3개 역을 이동하여 홍대입구역에 하차하세요. 총 소요 시간은 16분이며, 14시 46분에 도착합니다.');
});

test('English answer of the example = the Figma text with the corrected total', () => {
  const text = inLang('en', () => R.route(t, 'en', plan(), 0));
  assert.equal(text, 'Based on your fastest route preference, I recommend Metro Line 2. Walk to Platform 3, the next train arrives in 2 minutes at 14:34. Ride for 3 stops to Hongdae Station. Your total journey is 16 minutes, arriving at 14:46.');
});

test('sentences(): five in Korean, four in English, "8.2 km" and "14:34" stay in one piece', () => {
  const ko = inLang('ko', () => R.sentences(R.route(t, 'ko', plan(), 0)));
  const en = inLang('en', () => R.sentences(R.route(t, 'en', plan(), 0)));
  assert.equal(ko.length, 5);
  assert.equal(en.length, 4);
  assert.equal(en[1], 'Walk to Platform 3, the next train arrives in 2 minutes at 14:34.');
  assert.deepEqual(plain(R.sentences('Costs 8.2 km. Next? Yes!')), ['Costs 8.2 km.', 'Next?', 'Yes!']);
  assert.deepEqual(plain(R.sentences('"끝났어요." 다음')), ['"끝났어요."', '다음']);
  assert.deepEqual(plain(R.sentences('')), []);
  assert.deepEqual(plain(R.sentences('no full stop')), ['no full stop']);
});

test('card 1 (metro) in Korean equals the Figma card', () => {
  const c = inLang('ko', () => plain(V.card(t, 'ko', plan(), 0)));
  assert.equal(c.recommended, true);
  assert.equal(c.icon, 'metro');
  assert.equal(c.title, '지하철 2호선');
  assert.equal(c.duration, '16 분');
  assert.deepEqual(c.steps.map((s) => [s.title, s.badge && s.badge.text, s.d1, s.d2]), [
    ['지하철 2호선 탑승', '2 호선', '방향: 홍대입구', '3번 승강장 • 다음 열차: 2분'],
    ['3개 역 이동', null, '서울역 → 시청 → 신촌 → 홍대입구', '소요 시간: 11분'],
    ['홍대역 하차', null, '9번 출구: 쇼핑가', '5번 출구: 홍익대학교'],
  ]);
  assert.equal(c.steps[0].badge.tone, 'green');
  assert.deepEqual(c.stats.map((s) => [s.label, s.value]), [['거리', '8.2 km'], ['요금', '₩1,400'], ['정거장', '3']]);
});

test('card 1 in English equals the Figma card', () => {
  const c = inLang('en', () => plain(V.card(t, 'en', plan(), 0)));
  assert.equal(c.title, 'Metro Line 2');
  assert.equal(c.duration, '16 minutes');
  assert.deepEqual(c.steps.map((s) => [s.title, s.badge && s.badge.text, s.d1, s.d2]), [
    ['Board Metro Line 2', 'LINE 2', 'Direction: Hongdae', 'Platform 3 • Next train: 2 min'],
    ['Ride for 3 stops', null, 'Seoul Station → City Hall → Sinchon → Hongdae', 'Travel time: 11 minutes'],
    ['Exit at Hongdae', null, 'Exit 9: Shopping area', 'Exit 5: Hongik University'],
  ]);
  assert.deepEqual(c.stats.map((s) => [s.label, s.value]), [['DISTANCE', '8.2 km'], ['COST', '₩1,400'], ['STOPS', '3']]);
});

test('card 2 (bus + transfer) in Korean and English equals the Figma card', () => {
  const ko = inLang('ko', () => plain(V.card(t, 'ko', plan(), 1)));
  assert.equal(ko.icon, 'bus');
  assert.equal(ko.recommended, false);
  assert.deepEqual([ko.title, ko.duration], ['버스 + 환승', '28 분']);
  assert.deepEqual(ko.steps.map((s) => [s.title, s.badge && s.badge.text, s.d1, s.d2]), [
    ['101 번 버스 탑승', '101 버스', '일반버스', '4번 승강장 • 도착: 5분'],
    ['시청에서 환승', null, '2호선까지 200m 도보', '환승 시간: 3분'],
    ['지하철로 홍대입구', '2 호선', '2개 역', '소요 시간: 8분'],
  ]);
  assert.deepEqual(ko.stats.map((s) => s.value), ['9.1 km', '₩1,500', '8']);
  const en = inLang('en', () => plain(V.card(t, 'en', plan(), 1)));
  assert.deepEqual([en.title, en.duration], ['Bus + Transfer', '28 minutes']);
  assert.deepEqual(en.steps.map((s) => [s.title, s.badge && s.badge.text, s.d1, s.d2]), [
    ['Take Bus 101', 'Bus 101', 'Regular bus', 'Platform 4 • Arrives: 5 min'],
    ['Transfer at City Hall', null, 'Walk 200m to Metro Line 2', 'Transfer time: 3 minutes'],
    ['Metro to Hongdae', 'LINE 2', '2 stops', 'Travel time: 8 minutes'],
  ]);
});

test('card 3 (direct bus) equals the Figma card; its first step names bus 271 (the design says 101 by a copy slip)', () => {
  const ko = inLang('ko', () => plain(V.card(t, 'ko', plan(), 2)));
  assert.deepEqual([ko.title, ko.duration], ['직행 271번 버스', '35 분']);
  assert.deepEqual(ko.steps.map((s) => [s.title, s.badge && s.badge.text, s.d1, s.d2]), [
    ['271 번 버스 탑승', '271 버스', '직행버스', '4번 승강장 • 도착: 5분'],
    ['홍대입구까지 이동', null, '직행 경로, 환승 없음', '약 12개 정거장, 30분'],
    ['홍대입구역 하차', null, '정문에서 하차', '9번 출구 근처'],
  ]);
  assert.deepEqual(ko.stats.map((s) => s.value), ['11.5 km', '₩1,300', '12']);
  const en = inLang('en', () => plain(V.card(t, 'en', plan(), 2)));
  assert.deepEqual([en.title, en.duration], ['Direct Bus 271', '35 minutes']);
  assert.deepEqual(en.steps.map((s) => [s.title, s.d1, s.d2]), [
    ['Take Bus 271', 'Direct bus', 'Platform 4 • Arrives: 5 min'],
    ['Ride to Hongdae', 'Direct route, no transfers', 'Approx. 12 stops, 30 minutes'],
    ['Exit at Hongdae Stn', 'Get off at main entrance', 'Near Exit 9 area'],
  ]);
});

test('the bar and the times row of the example (Korean and English)', () => {
  const ko = inLang('ko', () => plain(V.journey(t, 'ko', plan(), 0)));
  assert.deepEqual(ko.bar.map((b) => b.icon + ' ' + b.text), ['🚶 2분', '⏳ 2분', '🚇 지하철 11분', '🚶 1분']);
  assert.deepEqual(ko.marks.map((m) => [m.time, m.caption]), [['14:30', '출발'], ['14:32', '3번 승강장'], ['14:34', '열차 탑승'], ['14:46', '도착']]);
  assert.deepEqual([ko.total.value, ko.total.label], ['16 분', '총 소요 시간']);
  const en = inLang('en', () => plain(V.journey(t, 'en', plan(), 0)));
  assert.deepEqual(en.bar.map((b) => b.icon + ' ' + b.text), ['🚶 2min', '⏳ 2min', '🚇 Metro 11min', '🚶 1min']);
  assert.deepEqual(en.marks.map((m) => [m.time, m.caption]), [['14:30', 'Start'], ['14:32', 'Platform 3'], ['14:34', 'Board Train'], ['14:46', 'Arrive']]);
  assert.deepEqual([en.total.value, en.total.label], ['16 MINUTES', 'Total Journey time']);
});

test('a bar segment of 0 minutes is left out (the direct bus stops at the entrance: no last walk)', () => {
  const j = inLang('ko', () => plain(V.journey(t, 'ko', plan(), 2)));
  assert.deepEqual(j.bar.map((b) => b.kind), ['walk', 'wait', 'ride']);
  assert.equal(j.bar[2].text, '버스 30분');
});

test('the answer of another card says how much slower it is than the fastest', () => {
  const en = inLang('en', () => R.route(t, 'en', plan(), 1));
  assert.match(en, /^You chose Bus \+ Transfer\. It takes 12 minutes longer than the fastest route\. Take Bus 101 at Platform 4, it arrives in 5 minutes at 14:35\. Transfer at City Hall to Metro Line 2\. Ride for 2 stops to Hongdae Station\. Your total journey is 28 minutes, arriving at 14:58\.$/);
  const ko = inLang('ko', () => R.route(t, 'ko', plan(), 2));
  assert.match(ko, /^선택한 경로는 직행 271번 버스입니다\. 가장 빠른 경로보다 19분 더 걸립니다\. 4번 승강장에서 271번 버스를 타세요\./);
  assert.match(ko, /환승 없이 30분 동안 12개 정거장을 이동하여 홍대입구역에 하차하세요\. 총 소요 시간은 35분이며, 15시 5분에 도착합니다\.$/);
});

test('singular and zero units read well', () => {
  inLang('en', () => {
    assert.equal(V.unit(t, 'min', 1), '1 minute');
    assert.equal(V.unit(t, 'min', 0), 'less than a minute');
    assert.equal(V.unit(t, 'min', 7), '7 minutes');
    assert.equal(V.unit(t, 'stops', 1), '1 stop');
    assert.equal(V.eta(t, 150), '2 min 30 s');
    assert.equal(V.eta(t, 50), '50 s');
    assert.equal(V.eta(t, 120), '2 minutes');
    assert.equal(V.clock('en', '9:05'), '09:05');
  });
  inLang('ko', () => {
    assert.equal(V.eta(t, 150), '2분 30초');
    assert.equal(V.clock('ko', '14:00'), '14시');
    assert.equal(V.clock('ko', '09:05'), '9시 5분');
    assert.equal(V.money(t, 1400), '₩1,400');
    assert.equal(V.money(t, 999), '₩999');
  });
});

test('here and unknown places have answers (with a list of places we can guide to)', () => {
  inLang('en', () => {
    assert.equal(R.route(t, 'en', P.plan('seoul', 'seoul', ANCHOR), 0), 'You are already at Seoul Station. Please tell me another destination.');
    assert.match(R.noPlace(t, 'Honolulu'), /^Sorry, I could not find "Honolulu" on the demo map\. I can guide you to: Hongdae Station, Gangnam Station, City Hall Station/);
    assert.match(R.noPlace(t, ''), /^Where would you like to go\?/);
  });
  inLang('ko', () => {
    assert.match(R.noPlace(t, '부산'), /^죄송해요, "부산"은\(는\) 데모 노선도에서 찾지 못했어요\./);
  });
});

test('info answers: weather, buses, metro, news and the actions', () => {
  const data = {
    weather: { tempC: 22.4, feelsC: 21.6, kind: 'partly' },
    buses: [{ id: '42', etaSec: 150 }, { id: '85', etaSec: 50 }, { id: '101', etaSec: 150 }],
    metro: [{ id: '1', etaSec: 56 }, { id: '2', etaSec: 300 }],
    headline: 'City opens a new park',
  };
  inLang('en', () => {
    assert.equal(R.info(t, 'en', { type: 'weather' }, data), 'Right now in Seoul it is partly cloudy, 22 degrees, feels like 22.');
    assert.equal(R.info(t, 'en', { type: 'next-bus' }, data), 'The next buses: Bus 42 in 2 min 30 s, Bus 85 in 50 s, Bus 101 in 2 min 30 s.');
    assert.equal(R.info(t, 'en', { type: 'next-bus', route: '85' }, data), 'Bus 85 arrives in 50 s.');
    assert.equal(R.info(t, 'en', { type: 'next-bus', route: '271' }, data), 'I have no data for bus 271 yet. Buses coming now: Bus 42 in 2 min 30 s, Bus 85 in 50 s, Bus 101 in 2 min 30 s.');
    assert.equal(R.info(t, 'en', { type: 'next-bus', metro: true }, data), 'The next trains: Line 1 in 56 s, Line 2 in 5 minutes.');
    assert.equal(R.info(t, 'en', { type: 'news' }, data), 'Top story: City opens a new park');
    assert.equal(R.info(t, 'en', { type: 'open-tab', tab: 'news' }, data), 'Opened the News tab.');
    assert.equal(R.info(t, 'en', { type: 'language', lang: 'ko' }, data), 'Language switched to Korean.');
    assert.equal(R.info(t, 'en', { type: 'daynight', mode: 'night' }, data), 'Switched the screen to night mode.');
    assert.equal(R.info(t, 'en', { type: 'search', query: 'ramen' }, data), 'Opened the search window for "ramen".');
    assert.equal(R.info(t, 'en', { type: 'search', query: '' }, data), 'Opened the search window.');
    assert.match(R.info(t, 'en', { type: 'emergency' }, data), /119.*112/);
    assert.match(R.info(t, 'en', { type: 'unknown' }, data), /^Sorry, I did not understand that\./);
    assert.equal(R.info(t, 'en', { type: 'weather' }, {}), 'I cannot get this information right now.', 'no data: a kind message, not an exception');
    assert.equal(R.info(t, 'en', { type: 'news' }, null), 'I cannot get this information right now.');
    assert.equal(R.info(t, 'en', { type: 'next-bus' }, {}), 'I cannot get this information right now.');
  });
  inLang('ko', () => {
    assert.equal(R.info(t, 'ko', { type: 'weather' }, data), '지금 서울의 날씨는 구름 조금, 기온은 22도, 체감 온도는 22도입니다.');
    assert.equal(R.info(t, 'ko', { type: 'next-bus', route: '101' }, data), '101번 버스는 2분 30초 후 도착합니다.');
    assert.equal(R.info(t, 'ko', { type: 'open-tab', tab: 'culture' }, data), '문화 탭을 열었어요.');
    assert.equal(R.info(t, 'ko', { type: 'language', lang: 'en' }, data), '언어를 영어로 바꿨어요.');
  });
  inLang('en', () => {
    assert.equal(R.info(t, 'en', { type: 'weather' }, { weather: { tempC: 3, kind: 'unheard-of' } }), 'Right now in Seoul it is cloudy, 3 degrees, feels like 3.', 'an unknown kind falls back to cloudy');
  });
});

test('EVERY journey in both languages: no missing key, no {placeholder} left, every text is non-empty', () => {
  const ids = P.stationIds();
  const bad = [];
  const seenKeys = [];
  for (const lang of ['ko', 'en']) {
    inLang(lang, () => {
      for (const to of ids) {
        for (const now of [ANCHOR, Date.parse('2025-12-12T23:58:00+09:00')]) {
          const pl = P.plan('seoul', to, now);
          if (pl.here) {
            seenKeys.push(R.route(t, lang, pl, 0));
            continue;
          }
          pl.options.forEach((opt, i) => {
            const card = V.card(t, lang, pl, i);
            const jr = V.journey(t, lang, pl, i);
            const texts = [card.title, card.duration, jr.total.value, jr.total.label, R.route(t, lang, pl, i)];
            card.steps.forEach((s) => texts.push(s.title, s.d1, s.d2, s.badge ? s.badge.text : 'x'));
            card.stats.forEach((s) => texts.push(s.label, s.value));
            jr.bar.forEach((b) => texts.push(b.text));
            jr.marks.forEach((m) => texts.push(m.time, m.caption));
            texts.forEach((x) => { if (typeof x !== 'string' || !x.trim() || /voice\.|\{\w+\}/.test(x) || /undefined|NaN|null/.test(x)) bad.push(`${lang} ${to} #${i}: ${JSON.stringify(x)}`); });
          });
        }
      }
    });
  }
  assert.deepEqual(bad, []);
  assert.deepEqual(plain(sb.qa.missingKeys), [], 'no key was missing');
});
