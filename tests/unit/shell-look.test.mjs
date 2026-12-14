// The look decisions of the shell review (.work/status/core-review-shell-visual.json) that can be read from the source without a browser:
// the pixels and the geometry are measured by tests/e2e/shell.mjs (steps "tab ring", "header", "round buttons", the night step, shell-kit).
// This file only keeps the numbers from being edited back by accident.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSandbox, ROOT } from '../helpers/load.mjs';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The declarations of every rule whose selector list contains exactly `selector`, as one string. */
function rule(file, selector) {
  const css = noComments(read(file));
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    if (m[1].split(',').map((x) => x.replace(/\s+/g, ' ').trim()).includes(selector)) out.push(m[2].replace(/\s+/g, ' ').trim());
  }
  assert.ok(out.length > 0, `${file} has a rule for ${selector}`);
  return out.join(' ');
}

test('SV-03: the first tab is "Transport" in English (the Figma EASIER page), the Korean label is unchanged', () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n', 'js/i18n/shell.js'] });
  assert.equal(sb.AION.i18n.raw('en', 'tab.transit'), 'Transport');
  assert.equal(sb.AION.i18n.raw('ko', 'tab.transit'), '대중 교통');
  assert.deepEqual(['tab.weather', 'tab.news', 'tab.culture'].map((k) => sb.AION.i18n.raw('en', k)), ['Weather', 'News', 'Culture']);
});

test('SV-01: the ring of the active tab is drawn OUTSIDE the 326 x 216 frame (4 px, white), the inner line is gone', () => {
  const file = 'css/ui/tab-button.css';
  const base = rule(file, '.ui-tab-btn');
  assert.match(base, /width: 326px/);
  assert.match(base, /height: 216px/);
  // inactive: the 1 px hairline inside, an outer ring of 0 px (so that the change to the active state is animated)
  assert.match(base, /box-shadow: inset 0 0 0 1px var\(--c-line\), 0 0 0 0 var\(--c-white\)/);
  const active = rule(file, '.ui-tab-btn[aria-selected="true"]');
  assert.match(active, /box-shadow: inset 0 0 0 1px transparent, 0 0 0 4px var\(--c-white\)/);
  assert.doesNotMatch(active, /inset 0 0 0 4px/, 'no 4 px band inside the frame');
});

test('SV-04: the emoji icon of a tab is a flex box, so an overflowing glyph is centred on both sides', () => {
  const emoji = rule('css/ui/tab-button.css', '.ui-tab-btn__emoji');
  assert.match(emoji, /display: flex/);
  assert.match(emoji, /justify-content: center/);
  assert.doesNotMatch(emoji, /text-align/);
});

test('SV-05: the title and the clock centre their texts, also when a text is wider than its box', () => {
  const file = 'css/shell/chrome.css';
  const title = rule(file, '.sh-header__title');
  assert.match(title, /display: flex/);
  assert.match(title, /justify-content: center/);
  const clock = rule(file, '.sh-clock');
  assert.match(clock, /display: flex/);
  assert.match(clock, /flex-direction: column/);
  assert.match(clock, /align-items: center/);
});

test('SV-06: night is the day sky under one flat 50 % black layer; no night version of the glass', () => {
  const tokens = noComments(read('css/tokens.css'));
  assert.match(tokens, /--g-sky-night:\s*rgba\(0,\s*0,\s*0,\s*0\.5\)\s*;/);
  const night = tokens.match(/#stage\[data-day="night"\]\s*\{([^}]*)\}/);
  assert.ok(night, 'the night block of the tokens exists');
  const names = [...night[1].matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]).sort();
  assert.deepEqual(names, ['--c-toast', '--c-window'], 'only the window and toast fills have a night value, the glass has none');
  assert.equal(rule('css/shell/background.css', '.sh-bg__night').includes('var(--g-sky-night)'), true);
});

test('SV-07: the header weather icon has the Figma drop shadow (0 / 8.5 px, blur 14 px, black 23 %)', () => {
  assert.match(rule('css/shell/chrome.css', '.sh-city__icon'), /filter: drop-shadow\(0 8\.5px 14px rgba\(0, 0, 0, 0\.23\)\)/);
});

test('SV-08: the flag has a 1 px inner outline of 25 % black (the Figma 0.2 px stroke is under one pixel and was drawn black)', () => {
  const flag = rule('css/shell/topbuttons.css', '.sh-topbtn__flag');
  assert.match(flag, /outline: 1px solid #00000040/);
  assert.match(flag, /outline-offset: -1px/);
  assert.doesNotMatch(flag, /0\.2px/);
});

test('SV-09: the moon glyph is positioned like the Figma text box (centre 1802.4, 121.2 on the stage)', () => {
  const glyph = rule('css/shell/topbuttons.css', '.sh-topbtn--night .sh-topbtn__glyph');
  assert.match(glyph, /position: absolute/);
  assert.match(glyph, /left: 3\.67px/);
  assert.match(glyph, /top: 20\.22px/);
  assert.match(glyph, /transform: translateY\(-50%\)/);
});

test('SV-10: the rail buttons have a 2 px border', () => {
  assert.match(rule('css/ui/rail-button.css', '.ui-rail-btn'), /border: 2px solid var\(--c-line-faint\)/);
});

test('SV-11: the Korean city name has the leading space of the Figma text (9 px), the English one has none', () => {
  assert.match(rule('css/shell/chrome.css', '#stage[data-lang="ko"] .sh-city__name'), /text-indent: 9px/);
  assert.doesNotMatch(rule('css/shell/chrome.css', '.sh-city__name'), /text-indent/);
});

test('SV-12: ui.chip keeps its look for a chip built as before; the Figma box is a new prop and a new variant', () => {
  const css = noComments(read('css/ui/chip.css'));
  // the base chip is unchanged: padding 9px 20px, gap 12px, the temp variant has 25 px sides
  assert.match(rule('css/ui/chip.css', '.ui-chip'), /padding: 9px 20px/);
  assert.match(rule('css/ui/chip.css', '.ui-chip'), /gap: 12px/);
  assert.match(rule('css/ui/chip.css', '.ui-chip--temp'), /padding-left: 25px/);
  // the Figma numbers are behind .ui-chip--exact (the 1 px border counts as padding: 19 + 1 = 20, 24 + 1 = 25) and .ui-chip--arrival (6 + 1 = 7)
  assert.match(rule('css/ui/chip.css', '.ui-chip--exact'), /padding-left: 19px/);
  assert.match(rule('css/ui/chip.css', '.ui-chip--exact.ui-chip--temp'), /padding-left: 24px/);
  assert.match(rule('css/ui/chip.css', '.ui-chip--exact .ui-chip__icon--emoji'), /width: var\(--ui-chip-icon-w\)/);
  assert.match(rule('css/ui/chip.css', '.ui-chip--arrival'), /padding-left: 6px/);
  assert.ok(css.includes('--ui-chip-icon-w: 39px'), 'the temp chip icon box is 39 px');
  const js = read('js/ui/chip.js');
  assert.match(js, /p\.exact === true/, 'only exact: true switches the Figma box on');
  assert.match(js, /p\.variant === 'arrival'/);
  assert.ok(new RegExp(esc("'ui-chip--exact'")).test(js));
});
