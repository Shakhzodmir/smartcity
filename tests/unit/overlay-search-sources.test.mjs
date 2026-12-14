// Search window, the sources: the adapters turn the REAL data providers (transit, metro, culture, news, weather) and the emergency lines into docs.
// The providers are loaded as they are in the browser; fakes are used only to show that a missing or broken provider costs nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain, i18nFiles } from '../helpers/load.mjs';

const FILES = [
  'namespace', 'dom', 'store', 'i18n', 'clock', 'rng', 'registries', ...i18nFiles(),
  'js/data/transit-model.js', 'js/data/transit-providers.js', 'js/data/culture-logic.js', 'js/data/culture.js',
  'js/data/news-content.js', 'js/data/news.js', 'js/data/weather-fixture.js', 'js/data/weather.js',
  'js/overlays/search-index.js', 'js/overlays/emergency-data.js', 'js/overlays/search-sources.js',
];
const fresh = () => createSandbox({ files: FILES });

const GROUPS = ['transit', 'metro', 'places', 'news', 'weather', 'emergency'];

function setup() {
  const sb = fresh();
  const A = sb.AION;
  const docs = A.searchSources.collect();
  const index = A.searchIndex.create(docs);
  const top = (q, lang = 'en') => {
    const r = index.query(q, { lang });
    return r.groups.flatMap((g) => g.results.map((x) => x.id));
  };
  return { sb, A, docs, index, top };
}

test('every group has docs, ids are unique, both languages are filled for every title', () => {
  const { sb, docs } = setup();
  assert.deepEqual(sb.errors, [], 'loading the providers and the adapters reports nothing');
  assert.ok(docs.length > 60, `${docs.length} docs`);
  assert.deepEqual([...new Set(docs.map((d) => d.group))].sort(), [...GROUPS].sort());
  const ids = docs.map((d) => d.id);
  assert.equal(new Set(ids).size, ids.length, 'unique ids');
  for (const d of docs) {
    assert.ok(GROUPS.includes(d.group), d.id);
    assert.ok(d.title && d.title.ko && d.title.en, `${d.id}: a title in both languages (${JSON.stringify(plain(d.title))})`);
    assert.ok(d.kind && d.icon, `${d.id}: kind and icon`);
    assert.ok(d.target && (d.target.overlay || (d.target.select && d.target.select.length)), `${d.id}: a target`);
    if (!d.target.overlay) assert.ok(d.tab, `${d.id}: a tab`);
  }
});

test('the kinds of the docs all have a name in both languages (search.kind.<kind>) and so do the groups', () => {
  const { A, docs } = setup();
  for (const k of new Set(docs.map((d) => d.kind))) {
    for (const lang of ['ko', 'en']) assert.ok(A.i18n.raw(lang, `search.kind.${k}`), `search.kind.${k} (${lang})`);
  }
  for (const g of GROUPS) for (const lang of ['ko', 'en']) assert.ok(A.i18n.raw(lang, `search.group.${g}`), `search.group.${g} (${lang})`);
});

test('bus routes and stops: by number, by stop name, in both languages', () => {
  const { top } = setup();
  assert.equal(top('42')[0], 'bus:42');
  assert.equal(top('route 85')[0], 'bus:85');
  assert.ok(top('market st').includes('stop:42:2'));
  assert.equal(top('market st')[0], 'stop:42:2');
  assert.equal(top('마켓 거리', 'ko')[0], 'stop:42:2', 'Korean name');
  assert.equal(top('마켓', 'ko')[0], 'stop:42:2', 'half of the name');
  assert.ok(top('ㅁㅋ', 'ko').includes('stop:42:2'), 'initial consonants');
  assert.ok(top('riverside', 'en').includes('stop:101:4'));
  assert.ok(top('route 17').some((id) => id.startsWith('notice:b')), 'the announcements are found');
});

test('metro lines and stations', () => {
  const { top } = setup();
  assert.equal(top('line 2')[0], 'line:2');
  assert.equal(top('2 호선', 'ko')[0], 'line:2');
  assert.equal(top('city hall')[0], 'station:1:1');
  assert.equal(top('시청', 'ko')[0], 'station:1:1');
  assert.ok(top('subway').includes('line:1'));
  assert.ok(top('지하철', 'ko').includes('line:3'));
});

test('places: the palace (both languages), tips, restaurants, cafes, and what is only in their texts', () => {
  const { top, docs } = setup();
  assert.equal(top('경복궁', 'ko')[0], 'sight:palace');
  assert.equal(top('gyeongbokgung')[0], 'sight:palace');
  assert.ok(top('gwanghwamun').includes('sight:palace'), 'found through its facts');
  assert.equal(top('samgyetang')[0], 'place:eats2');
  assert.equal(top('솔향 삼계탕', 'ko')[0], 'place:eats2');
  assert.equal(top('Solhyang Samgyetang')[0], 'place:eats2', 'what the culture tab sends as the query of its route button');
  assert.equal(top('cafe haruon')[0], 'place:cafe2');
  assert.ok(top('hanbok').includes('tips'));
  assert.ok(top('coffee').some((id) => id.startsWith('place:cafe')));
  const eats = docs.find((d) => d.id === 'place:eats1');
  assert.equal(eats.kind, 'eats');
  assert.deepEqual(plain(eats.target), { select: ['culture.place.eats1'], open: ['culture.place.eats1.more'] });
});

test('news: headlines, events, markets and today in history', () => {
  const { top, docs } = setup();
  assert.ok(top('hanok').some((id) => id.startsWith('news:')), 'a headline word');
  assert.ok(top('한옥', 'ko').some((id) => id.startsWith('news:')));
  assert.ok(top('briefing').includes('schedule:s1'));
  assert.ok(top('kosdaq').includes('market:kosdaq'));
  assert.ok(top('marconi').some((id) => id.startsWith('history:')), 'an event of today in history');
  const art = docs.find((d) => d.id.startsWith('news:'));
  assert.ok(art.target.select[0].startsWith('news.card.') && art.target.open[0].startsWith('news.more.'));
});

test('weather facts: the labels in both languages and the values of the snapshot', () => {
  const { top, docs } = setup();
  assert.equal(top('humidity')[0], 'wx:humidity');
  assert.equal(top('습도', 'ko')[0], 'wx:humidity');
  assert.ok(top('umbrella').includes('wx:umbrella') || top('chance of rain').includes('wx:umbrella'));
  assert.ok(top('sunset').includes('wx:sunset'));
  assert.ok(top('pressure').includes('wx:pressure'));
  assert.ok(top('hourly').includes('wx:hourly'));
  const hum = docs.find((d) => d.id === 'wx:humidity');
  assert.match(hum.text.en, /^\d+%$/);
  const now = docs.find((d) => d.id === 'wx:now');
  assert.match(now.text.en, /°C/);
  assert.deepEqual(plain(hum.target), { select: ['weather.tile.humidity'] });
});

test('emergency: the lines of the window, the public numbers only', () => {
  const { top, docs, A } = setup();
  assert.equal(top('119')[0], 'em:rescue');
  assert.ok(top('112').includes('em:police'));
  assert.ok(top('ambulance').includes('em:rescue'));
  assert.ok(top('구급차', 'ko').includes('em:rescue'));
  assert.ok(top('police').includes('em:police'));
  assert.ok(top('pharmacy').includes('em:pharmacy'));
  assert.ok(top('hospital').includes('em:hospital'));
  const em = docs.filter((d) => d.group === 'emergency');
  assert.equal(em.length, 7);
  for (const d of em) {
    assert.equal(d.target.overlay.id, 'emergency');
    assert.ok(A.emergencyData.find(d.target.overlay.args.line), `${d.id} leads to a line of the window`);
    for (const lang of ['ko', 'en']) {
      const text = `${d.title[lang]} ${d.text[lang]} ${d.keywords[lang]}`;
      for (const number of text.match(/\d{3,}/g) || []) assert.ok(A.emergencyData.PUBLIC.includes(number), `${d.id} (${lang}) shows ${number}, which is not a public line`);
    }
  }
});

test('a missing, empty or broken provider costs only its own docs', () => {
  const { A } = setup();
  const full = A.searchSources.collect().length;
  delete A.data.weather;
  const without = A.searchSources.collect();
  assert.ok(without.length < full && without.length > full - 20);
  assert.ok(!without.some((d) => d.group === 'weather'));
  A.data.news = { get() { throw new Error('boom'); } };
  const broken = A.searchSources.collect();
  assert.ok(!broken.some((d) => d.group === 'news'));
  assert.ok(broken.some((d) => d.group === 'transit'));
  A.data.culture = { get() { return undefined; } };
  assert.ok(!A.searchSources.collect().some((d) => d.group === 'places'));
  assert.ok(A.searchSources.collect().some((d) => d.group === 'emergency'), 'the emergency lines never depend on a provider');
});

test('register(): a tab owner can add an adapter or replace a built-in one; a broken one is isolated', () => {
  const { A, sb } = setup();
  A.searchSources.register('extra', () => [{ id: 'x:1', group: 'places', kind: 'sight', icon: '⭐', title: { ko: '별', en: 'Star' }, tab: 'culture', target: { select: ['culture.star'] } }]);
  assert.ok(A.searchSources.collect().some((d) => d.id === 'x:1'));
  A.searchSources.register('weather', () => []);
  assert.ok(!A.searchSources.collect().some((d) => d.group === 'weather'), 'the built-in adapter was replaced');
  A.searchSources.register('bad', () => { throw new Error('nope'); });
  A.searchSources.register('worse', () => 'not a list');
  A.searchSources.register('dups', () => [{ id: 'bus:42', group: 'transit', title: { ko: 'x', en: 'x' } }, null, { id: 5 }]);
  const docs = A.searchSources.collect();
  assert.equal(docs.filter((d) => d.id === 'bus:42').length, 1, 'the first doc of an id wins');
  assert.ok(sb.errors.some((e) => e.area === 'search' && e.id === 'source:bad'), 'the failure is reported');
  assert.deepEqual(plain(A.searchSources.names()), ['transit', 'metro', 'culture', 'news', 'weather', 'emergency', 'extra', 'bad', 'worse', 'dups']);
});
