// Every js/i18n/*.js bundle must define the SAME keys in ko and en (the app is bilingual), with the same {placeholders}.
// The test reads whatever bundles exist, so strings that other areas add later are checked too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, i18nFiles, plain } from '../helpers/load.mjs';

const files = i18nFiles();

function bundleOf(file) {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n', file] });
  const { i18n } = sb.AION;
  const out = { ko: {}, en: {} };
  for (const lang of ['ko', 'en']) for (const k of i18n.keys(lang)) out[lang][k] = i18n.raw(lang, k);
  return { bundle: out, errors: sb.errors };
}

const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('there is at least the shell bundle', () => {
  assert.ok(files.includes('js/i18n/shell.js'), files.join(', '));
});

for (const file of files) {
  test(`${file}: ko and en have identical keys`, () => {
    const { bundle, errors } = bundleOf(file);
    assert.deepEqual(errors, [], 'the file loaded without reported errors');
    const ko = Object.keys(bundle.ko).sort();
    const en = Object.keys(bundle.en).sort();
    assert.ok(ko.length > 0, 'the file defines strings');
    assert.deepEqual(ko.filter((k) => !(k in bundle.en)), [], 'keys only in ko');
    assert.deepEqual(en.filter((k) => !(k in bundle.ko)), [], 'keys only in en');
  });

  test(`${file}: no empty strings, same {placeholders} in both languages`, () => {
    const { bundle } = bundleOf(file);
    for (const k of Object.keys(bundle.ko)) {
      assert.ok(bundle.ko[k].trim() !== '', `ko "${k}" is empty`);
      assert.ok(String(bundle.en[k] ?? '').trim() !== '', `en "${k}" is empty`);
      assert.deepEqual(placeholders(bundle.ko[k]), placeholders(bundle.en[k]), `placeholders of "${k}" differ between ko and en`);
    }
  });
}

test('keys are not defined twice across bundles with different texts (a later file would silently override an earlier one)', () => {
  const seen = new Map();
  const clashes = [];
  for (const file of files) {
    const { bundle } = bundleOf(file);
    for (const lang of ['ko', 'en']) {
      for (const [k, v] of Object.entries(bundle[lang])) {
        const id = `${lang}:${k}`;
        if (seen.has(id) && seen.get(id).text !== v) clashes.push(`${id} in ${seen.get(id).file} and ${file}`);
        if (!seen.has(id)) seen.set(id, { file, text: v });
      }
    }
  }
  assert.deepEqual(plain(clashes), []);
});
