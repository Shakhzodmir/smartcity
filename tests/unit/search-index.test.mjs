// The pure search logic of the search window (js/overlays/search-index.js): normalisation, Hangul handling, matching, ranking, grouping.
// The fixtures are the tests' own (small, both languages); nothing here depends on what the data areas provide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

function load() {
  const sb = createSandbox({ files: ['namespace', 'js/overlays/search-index.js'] });
  return { sb, S: sb.AION.searchIndex };
}

const DOCS = [
  { id: 'bus:42', group: 'transit', title: { ko: '고속버스 노선 42', en: 'Express Route 42' }, text: { ko: '다운타운 → 공항 터미널 1', en: 'Downtown → Airport Terminal 1' }, keywords: ['bus 버스'] },
  { id: 'stop:42:2', group: 'transit', title: { ko: '마켓 거리', en: 'Market St' }, text: { ko: '고속버스 노선 42 · 3번째 정류장', en: 'Express Route 42 · Stop 3' } },
  { id: 'stop:85:2', group: 'transit', title: { ko: '시티센터', en: 'City Center' }, text: { ko: '마을버스 노선 85', en: 'Village Bus Route 85' } },
  { id: 'metro:1', group: 'metro', title: { ko: '1 호선', en: 'LINE 1' }, text: { ko: '센트럴 - 이스트 루프', en: 'Central - East Loop' }, keywords: 'metro subway 지하철' },
  { id: 'station:1:1', group: 'metro', title: { ko: '시청', en: 'City Hall' }, text: { ko: '1 호선 · 2번째 역', en: 'LINE 1 · Station 2' } },
  { id: 'place:eats1', group: 'places', title: { ko: '샘플 바비큐', en: 'Sample BBQ' }, text: { ko: '숯불 갈비', en: 'Charcoal ribs' }, keywords: { ko: '식당 맛집', en: 'restaurant' } },
  { id: 'place:palace', group: 'places', title: { ko: '경복궁', en: 'Gyeongbokgung Palace' }, text: { ko: '주변 문화 명소', en: 'Cultural places nearby' } },
  { id: 'news:a1', group: 'news', title: { ko: '시장 전통 축제 개막', en: 'Heritage market festival opens' }, text: { ko: '이번 주말', en: 'This weekend' } },
  { id: 'wx:humidity', group: 'weather', title: { ko: '습도', en: 'Humidity' }, text: '62%' },
  { id: 'wx:wind', group: 'weather', title: { ko: '바람', en: 'Wind' }, text: '3.2 m/s' },
  { id: 'em:119', group: 'emergency', title: '119', text: { ko: '긴급 구조 서비스', en: 'Emergency Services' }, keywords: 'ambulance fire' },
];

// the logic runs in a sandbox (another realm): copy the ids into an array of this realm, or deepEqual would refuse them
function ids(res) { const out = []; for (const g of res.groups) for (const r of g.results) out.push(r.id); return out; }

test('the module loads without touching the document and registers AION.searchIndex', () => {
  const { sb, S } = load();
  assert.deepEqual(sb.errors, []);
  assert.equal(typeof S.create, 'function');
  assert.deepEqual(plain(S.GROUP_ORDER), ['transit', 'metro', 'places', 'news', 'weather', 'emergency']);
});

test('normalize: case, accents, punctuation, full-width letters, Hangul stays composed', () => {
  const { S } = load();
  assert.equal(S.normalize('  Market   St. '), 'market st');
  assert.equal(S.normalize('Café-Bar!'), 'cafe bar');
  assert.equal(S.normalize('４２번 버스'), '42번 버스');
  assert.equal(S.normalize('마켓 거리 → 공항'), '마켓 거리 공항');
  assert.equal(S.normalize('10:00 · m/s'), '10 00 m s');
  assert.equal(S.normalize(''), '');
  assert.equal(S.normalize(null), '');
  assert.equal(S.normalize('마켓'), '마켓', 'decomposed jamo typed in a row are composed again');
  assert.equal(S.normalize('마켓'), '마켓');
  assert.deepEqual(plain(S.tokens('Express  Route-42')), ['express', 'route', '42']);
});

test('the letters of the Hangul keyboard are kept as they are (normalisation must not turn them into conjoining jamo)', () => {
  const { S } = load();
  assert.equal(S.normalize('ㅁㅋ'), 'ㅁㅋ');
  assert.equal(S.choseong('마켓 거리'), 'ㅁㅋ ㄱㄹ');
  assert.equal(S.choseong('Market 42'), 'Market 42');
});

test('jamo splits syllables (and compound vowels and finals) so that a half typed syllable is a prefix', () => {
  const { S } = load();
  assert.equal(S.jamo('마켓').length, 5);
  assert.ok(S.jamo('마켓').startsWith(S.jamo('마케')));
  assert.ok(S.jamo('의료').startsWith(S.jamo('으')), 'compound vowel: ㅢ = ㅡ + ㅣ');
  assert.ok(S.jamo('말거').startsWith(S.jamo('말')));
  assert.equal(S.jamo('abc 12'), 'abc 12');
  // "맠" is what the keyboard shows after ㅁ ㅏ ㅋ on the way to 마케: the last letter, given back as an initial consonant, is a prefix
  const alt = S.jamoAlt('맠');
  assert.ok(alt && S.jamo('마케').startsWith(alt), 'the alternative form of a half typed syllable');
  assert.equal(S.jamoAlt('마케'), '', 'no final consonant at the end: no alternative');
  assert.equal(S.jamoAlt('market'), '');
});

test('a query word has to match in every position: all words must be found (AND)', () => {
  const { S } = load();
  const idx = S.create(DOCS);
  assert.equal(idx.size, DOCS.length);
  assert.deepEqual(ids(idx.query('route 42', { lang: 'en' })).slice(0, 2), ['bus:42', 'stop:42:2']);
  assert.deepEqual(ids(idx.query('route 85', { lang: 'en' })), ['stop:85:2']);
  assert.equal(idx.query('route 999', { lang: 'en' }).total, 0);
  assert.equal(idx.query('', { lang: 'en' }).total, 0);
  assert.equal(idx.query('   ', { lang: 'en' }).total, 0);
  assert.equal(idx.query('...', { lang: 'en' }).total, 0);
});

test('whole word beats word start beats inside a word', () => {
  const { S } = load();
  const idx = S.create([
    { id: 'inside', group: 'places', title: 'Airport' },
    { id: 'start', group: 'places', title: 'Portland Road' },
    { id: 'whole-later', group: 'places', title: 'Road Port' },
    { id: 'whole-first', group: 'places', title: 'Port Road' },
    { id: 'whole-only', group: 'places', title: 'Port' },
  ]);
  const got = ids(idx.query('port', { lang: 'en' }));
  assert.deepEqual(got.slice(0, 2), ['whole-only', 'whole-first'], 'the title that is the query beats the title that starts with it');
  assert.ok(got.indexOf('whole-later') < got.indexOf('start'), 'a whole word beats the start of a longer word');
  assert.ok(got.indexOf('start') < got.indexOf('inside'), 'the start of a word beats the middle of a word');
  assert.equal(got.length, 5);
});

test('the title beats the secondary text and the keywords', () => {
  const { S } = load();
  const idx = S.create([
    { id: 'kw', group: 'places', title: 'Bridge', keywords: 'station' },
    { id: 'text', group: 'places', title: 'Garden', text: 'near the station' },
    { id: 'title', group: 'places', title: 'Station' },
  ]);
  assert.deepEqual(ids(idx.query('station', { lang: 'en' })), ['title', 'text', 'kw']);
});

test('the same query finds the item in both languages; the current language ranks a little higher', () => {
  const { S } = load();
  const idx = S.create(DOCS);
  assert.deepEqual(ids(idx.query('palace', { lang: 'ko' })), ['place:palace'], 'an English word finds the place while the screen is Korean');
  assert.deepEqual(ids(idx.query('경복궁', { lang: 'en' })), ['place:palace'], 'and the other way round');
  const ko = idx.query('humidity', { lang: 'ko' }).groups[0].results[0];
  const en = idx.query('humidity', { lang: 'en' }).groups[0].results[0];
  assert.equal(ko.id, 'wx:humidity');
  assert.ok(en.score > ko.score, `${en.score} > ${ko.score}`);
  assert.equal(ko.title, '습도');
  assert.equal(en.title, 'Humidity');
});

test('Korean: a half typed syllable and a half typed word find the item', () => {
  const { S } = load();
  const idx = S.create(DOCS);
  assert.deepEqual(ids(idx.query('마케', { lang: 'ko' })), ['stop:42:2'], 'a syllable short of the end');
  assert.deepEqual(ids(idx.query('맠', { lang: 'ko' })), ['stop:42:2'], 'the keyboard shows 맠 after ㅁ ㅏ ㅋ');
  assert.deepEqual(ids(idx.query('마켓', { lang: 'ko' })), ['stop:42:2']);
  assert.deepEqual(ids(idx.query('마켓 거', { lang: 'ko' })), ['stop:42:2'], 'two words, the second one started');
  assert.equal(idx.query('마켙', { lang: 'ko' }).total, 0);
  assert.ok(ids(idx.query('시', { lang: 'ko' })).includes('station:1:1'), 'one syllable is enough');
  assert.ok(ids(idx.query('시', { lang: 'ko' })).includes('stop:85:2'), 'it also starts 시티센터');
});

test('Korean: initial consonants (a bonus) match the first letters of the syllables, also across words', () => {
  const { S } = load();
  const idx = S.create(DOCS);
  assert.deepEqual(ids(idx.query('ㅁㅋ', { lang: 'ko' })), ['stop:42:2']);
  assert.deepEqual(ids(idx.query('ㄱㅂㄱ', { lang: 'ko' })), ['place:palace']);
  assert.ok(ids(idx.query('ㅅㅊ', { lang: 'ko' })).includes('station:1:1'), '시청');
  assert.equal(idx.query('ㅍㅍ', { lang: 'ko' }).total, 0);
});

test('keywords and the secondary text are searched too; numbers match whole numbers best', () => {
  const { S } = load();
  const idx = S.create(DOCS);
  assert.ok(ids(idx.query('subway', { lang: 'en' })).includes('metro:1'), 'keywords');
  assert.ok(ids(idx.query('지하철', { lang: 'ko' })).includes('metro:1'), 'keywords in Korean');
  assert.ok(ids(idx.query('charcoal', { lang: 'en' })).includes('place:eats1'), 'secondary text');
  assert.ok(ids(idx.query('ambulance', { lang: 'en' })).includes('em:119'));
  assert.equal(ids(idx.query('119', { lang: 'en' }))[0], 'em:119');
  const one = idx.query('1', { lang: 'en' });
  assert.ok(ids(one).includes('metro:1'));
  assert.ok(ids(one).indexOf('metro:1') < ids(one).indexOf('bus:42') || !ids(one).includes('bus:42'), 'the whole number 1 before anything that merely contains it');
});

test('results are grouped; the group with the best result comes first, ties keep the fixed group order', () => {
  const { S } = load();
  const idx = S.create(DOCS);
  const r = idx.query('c', { lang: 'en' });
  assert.ok(r.groups.length > 1, 'a one letter query reaches several groups');
  for (let i = 1; i < r.groups.length; i++) assert.ok(r.groups[i - 1].best >= r.groups[i].best, 'ordered by the best result of each group');
  assert.equal(r.total, r.groups.reduce((n, g) => n + g.results.length, 0));
  for (const g of r.groups) {
    assert.equal(g.best, g.results[0].score);
    assert.ok(g.found >= g.results.length);
    for (const x of g.results) assert.equal(x.group, g.group);
    for (let i = 1; i < g.results.length; i++) assert.ok(g.results[i - 1].score >= g.results[i].score);
  }
  // two groups with equal scores: the fixed order decides
  const tie = S.create([{ id: 'w', group: 'weather', title: 'Same' }, { id: 't', group: 'transit', title: 'Same' }, { id: 'n', group: 'news', title: 'Same' }]);
  assert.deepEqual(plain(tie.query('same', { lang: 'en' }).groups.map((g) => g.group)), ['transit', 'news', 'weather']);
  // the group with the better result wins over the fixed order
  const win = S.create([{ id: 't', group: 'transit', title: 'Road to the Port' }, { id: 'w', group: 'weather', title: 'Port' }]);
  assert.deepEqual(plain(win.query('port', { lang: 'en' }).groups.map((g) => g.group)), ['weather', 'transit']);
});

test('limits: per group and in total', () => {
  const { S } = load();
  const many = [];
  for (let i = 0; i < 20; i++) many.push({ id: `a${i}`, group: 'transit', title: `Stop ${i}` });
  for (let i = 0; i < 20; i++) many.push({ id: `b${i}`, group: 'places', title: `Stop place ${i}` });
  const idx = S.create(many);
  const r = idx.query('stop', { lang: 'en', perGroup: 5, maxTotal: 7 });
  assert.equal(r.total, 7);
  assert.deepEqual(plain(r.groups.map((g) => g.results.length)).sort(), [2, 5]);
  assert.equal(idx.query('stop', { lang: 'en' }).total, 16, 'default: 8 per group');
});

test('a doc without id or group is ignored; the doc object is returned as given (extra fields survive)', () => {
  const { S } = load();
  const idx = S.create([{ id: 'x', group: 'news', title: 'Alpha', tab: 'news', target: { qa: ['news.card.a1'] } }, { title: 'No id' }, null, { id: 'y', title: 'No group' }]);
  assert.equal(idx.size, 1);
  const hit = idx.query('alpha', { lang: 'en' }).groups[0].results[0];
  assert.equal(hit.doc.tab, 'news');
  assert.deepEqual(plain(hit.doc.target), { qa: ['news.card.a1'] });
  assert.equal(hit.title, 'Alpha');
});

test('a boost raises the score of a doc', () => {
  const { S } = load();
  const idx = S.create([{ id: 'a', group: 'news', title: 'Festival one' }, { id: 'b', group: 'news', title: 'Festival two', boost: 2 }]);
  assert.deepEqual(ids(idx.query('festival', { lang: 'en' })), ['b', 'a']);
});

test('highlight: the words of the query are marked in the text, case does not matter', () => {
  const { S } = load();
  assert.deepEqual(plain(S.highlight('Express Route 42', 'route 42')), [{ text: 'Express ', hit: false }, { text: 'Route', hit: true }, { text: ' ', hit: false }, { text: '42', hit: true }]);
  assert.deepEqual(plain(S.highlight('Market St', 'MARKET')), [{ text: 'Market', hit: true }, { text: ' St', hit: false }]);
  assert.deepEqual(plain(S.highlight('마켓 거리', '마켓')), [{ text: '마켓', hit: true }, { text: ' 거리', hit: false }]);
  assert.deepEqual(plain(S.highlight('Plain', 'zzz')), [{ text: 'Plain', hit: false }]);
  assert.deepEqual(plain(S.highlight('', 'x')), []);
  assert.deepEqual(plain(S.highlight('abcabc', 'abc')), [{ text: 'abc', hit: true }, { text: 'abc', hit: false }].slice(0, 1).concat([{ text: 'abc', hit: false }]));
});

test('suggest: one title per group, in group order, in the asked language (these always find something)', () => {
  const { S } = load();
  const s = S.suggest(DOCS, 'en', 4);
  assert.deepEqual(plain(s.map((x) => x.group)), ['transit', 'metro', 'places', 'news']);
  assert.equal(s[0].title, 'Express Route 42');
  assert.equal(S.suggest(DOCS, 'ko', 2)[1].title, '1 호선');
  const idx = S.create(DOCS);
  for (const x of S.suggest(DOCS, 'en', 6)) assert.ok(idx.query(x.title, { lang: 'en' }).total > 0, `"${x.title}" finds something`);
});

test('performance sanity: a few hundred docs are searched in well under a frame budget', () => {
  const { S } = load();
  const many = [];
  for (let i = 0; i < 600; i++) many.push({ id: `d${i}`, group: S.GROUP_ORDER[i % 6], title: { ko: `정류장 ${i}번`, en: `Stop number ${i}` }, text: { ko: '노선 안내', en: 'Route information' } });
  const idx = S.create(many);
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 20; i++) idx.query('stop 1', { lang: 'en' });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 20;
  assert.ok(ms < 40, `${ms.toFixed(1)} ms per query on 600 docs`);
});
