// The texts the weather area needs exist in both languages: every WMO code, the kinds of the weather icon, the moon, UV, air and wind words,
// and every key the tab asks for through AION.i18n.t (found by reading the sources, so a typo in a key fails here and not on the kiosk).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSandbox, ROOT } from '../helpers/load.mjs';

const WMO_CODES = [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 97, 99];
const FILES = ['namespace', 'store', 'i18n', 'js/i18n/shell.js', 'js/i18n/weather.js', 'js/data/weather.js'];
const sb = createSandbox({ files: FILES });
const { i18n, data } = sb.AION;

test('every WMO code has a condition text in both languages', () => {
  for (const lang of ['ko', 'en']) {
    for (const code of WMO_CODES) {
      const s = i18n.raw(lang, `weather.cond.${code}`);
      assert.ok(typeof s === 'string' && s.length > 0, `${lang} weather.cond.${code}`);
    }
    assert.ok(i18n.raw(lang, 'weather.cond.unknown'));
  }
  assert.equal(i18n.raw('ko', 'weather.cond.3'), '흐림', 'the Figma wording');
  assert.equal(i18n.raw('en', 'weather.cond.3'), 'Cloudy', 'the Figma wording (CLOUDLY is a typo of it)');
  assert.equal(new Set(WMO_CODES.map((c) => i18n.raw('ko', `weather.cond.${c}`))).size, WMO_CODES.length, 'the Korean condition texts are all different');
  assert.equal(new Set(WMO_CODES.map((c) => i18n.raw('en', `weather.cond.${c}`))).size, WMO_CODES.length, 'the English condition texts are all different');
});

test('every icon kind has a short word (wx.kind.*) in both languages - the three old kinds come from the shell bundle', () => {
  for (const lang of ['ko', 'en']) for (const kind of data.weatherKinds) assert.ok(i18n.raw(lang, `wx.kind.${kind}`), `${lang} wx.kind.${kind}`);
  assert.equal(i18n.raw('ko', 'wx.kind.clear'), '맑음');
  assert.equal(i18n.raw('en', 'wx.kind.cloudy'), 'Cloudy');
});

test('moon names, UV levels, air levels and wind directions exist in both languages', () => {
  for (const lang of ['ko', 'en']) {
    for (const n of data.moonNames) assert.ok(i18n.raw(lang, `weather.moon.${n}`), `${lang} moon ${n}`);
    for (const l of ['none', 'low', 'moderate', 'high', 'veryHigh', 'extreme']) assert.ok(i18n.raw(lang, `weather.uv.${l}`), `${lang} uv ${l}`);
    for (const l of ['none', 'good', 'moderate', 'bad', 'veryBad']) assert.ok(i18n.raw(lang, `weather.air.${l}`), `${lang} air ${l}`);
    for (const d of ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']) assert.ok(i18n.raw(lang, `weather.wind.dir.${d}`), `${lang} wind ${d}`);
  }
  // the English UV word follows the Figma page: UV INDEX MEDIUM
  assert.equal(i18n.raw('en', 'weather.uv.moderate'), 'Medium');
  assert.equal(i18n.raw('ko', 'weather.uv.moderate'), '보통');
});

test('the Figma wording is kept and the Figma typos are not: WEEKLY, WEDNESDAY, CLOUDY, 22°C, SUNSET 17:47', () => {
  assert.equal(i18n.raw('ko', 'weather.hourly.title'), '시간대 예보');
  assert.equal(i18n.raw('ko', 'weather.weekly.title'), '주간 예보');
  assert.equal(i18n.raw('en', 'weather.weekly.title').toLowerCase(), 'weekly forecast');
  assert.equal(i18n.raw('en', 'weather.hourly.title').toLowerCase(), 'hourly forecast');
  assert.equal(i18n.raw('ko', 'weather.feels'), '체감 온도 {temp}');
  assert.equal(i18n.raw('en', 'weather.feels'), 'Feels like {temp}');
  assert.equal(i18n.raw('en', 'weather.moon.toFull'), 'Next full Moon');
  assert.equal(i18n.raw('ko', 'weather.moon.toFull'), '보름달까지');
  assert.equal(i18n.raw('ko', 'weather.moon.waxingCrescent'), '초승달');
  assert.equal(i18n.raw('en', 'weather.moon.waxingCrescent'), 'Waxing crescent');
  const all = [];
  for (const lang of ['ko', 'en']) for (const k of i18n.keys(lang)) if (k.startsWith('weather.') || k.startsWith('wx.')) all.push(i18n.raw(lang, k));
  for (const s of all) {
    assert.ok(!/WEAKLY|WENDSDAY|CLOUDLY/i.test(s), s);
    assert.ok(!/° C/.test(s), `a space between ° and C: ${s}`);
  }
});

/** The keys the weather sources ask for with literal strings: t('weather.x'), tr('...'), key: '...', data-i18n, labelKey. */
function weatherSources() {
  const files = [];
  const add = (dir, re) => {
    const abs = path.join(ROOT, dir);
    if (!fs.existsSync(abs)) return;
    for (const f of fs.readdirSync(abs)) if (re.test(f)) files.push(path.join(abs, f));
  };
  add('js/tabs', /^weather.*\.js$/);
  add('js/ui', /^wx-.*\.js$/);
  add('js/ui', /^weather-icon\.js$/);
  add('js/data', /^weather\.js$/);
  return files;
}

// The forms in which a key reaches a translator: t('k'), A.i18n.t('k'), i18n.has('k'), labelKey/titleKey: 'k', 'data-i18n': 'k' and
// 'data-i18n-attr': 'attr:k'. Everything else that looks like a key (data-qa ids, registry names such as 'wx.panel') is not a text.
const CALL = /(?:\bt|\.t|\.has|\.raw)\(\s*(?:'[a-z]+',\s*)?['"`]((?:weather|wx)\.[A-Za-z0-9_.-]+)['"`]/g;
const PROP = /(?:labelKey|titleKey|'data-i18n'|"data-i18n")\s*:\s*['"`]((?:weather|wx)\.[A-Za-z0-9_.-]+)['"`]/g;
const ATTR = /'data-i18n-attr'\s*:\s*['"`][^'"`]*?:((?:weather|wx)\.[A-Za-z0-9_.-]+)/g;
const PREFIX = /['"`]((?:weather|wx)\.[A-Za-z0-9_.-]*\.)['"`]\s*\+/g;

test('every literal i18n key used by the weather sources exists in both languages', () => {
  const missing = [];
  let seen = 0;
  for (const file of weatherSources()) {
    const src = fs.readFileSync(file, 'utf8');
    const name = path.basename(file);
    for (const re of [CALL, PROP, ATTR]) {
      for (const m of src.matchAll(re)) {
        if (m[1].endsWith('.')) continue; // the front part of a key that is completed at run time: handled by the prefix check below
        seen += 1;
        for (const lang of ['ko', 'en']) if (!i18n.raw(lang, m[1])) missing.push(`${name}: ${lang} ${m[1]}`);
      }
    }
    for (const m of src.matchAll(PREFIX)) {
      if (/\bqa:\s*$/.test(src.slice(Math.max(0, m.index - 8), m.index))) continue; // qa: 'weather.tile.' + id is a data-qa id, not a text
      for (const lang of ['ko', 'en']) if (!i18n.keys(lang).some((k) => k.startsWith(m[1]))) missing.push(`${name}: ${lang} no key starts with ${m[1]}`);
    }
  }
  assert.ok(seen >= 40, `the scan found only ${seen} literal keys - the expressions no longer match the way the sources ask for texts`);
  assert.deepEqual([...new Set(missing)], []);
});
