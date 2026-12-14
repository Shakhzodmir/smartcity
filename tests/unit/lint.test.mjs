// Project rules that can be checked by reading the sources (docs/ARCHITECTURE.md sections 1, 4 and "definition of done"):
// every js file compiles, classic scripts only, no Math.random, no dynamic innerHTML, no eval, no Agency FB / Segoe UI in code.
// Comments are ignored (they may explain why a font is not used). All areas are scanned, so other agents' files are covered too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT } from '../helpers/load.mjs';

function walk(rel, ext, out = []) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return out;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const child = `${rel}/${e.name}`;
    if (e.isDirectory()) walk(child, ext, out);
    else if (e.name.endsWith(ext)) out.push(child);
  }
  return out;
}

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const JS = walk('js', '.js');
const CSS = walk('css', '.css');

/** Replace comments by blanks of the same shape, so reported line numbers stay right. */
function stripComments(text, { line = true } = {}) {
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  let out = text.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (!line) return out;
  out = out.split('\n').map((l) => {
    for (let i = 0; i < l.length - 1; i++) {
      if (l[i] !== '/' || l[i + 1] !== '/') continue;
      const before = l.slice(0, i);
      const quotes = (before.match(/(?<!\\)['"`]/g) || []).length;
      if (quotes % 2 === 0 && !/:\s*$/.test(before)) return before;
    }
    return l;
  }).join('\n');
  return out;
}

function findings(files, strip, pattern, { skip } = {}) {
  const out = [];
  for (const f of files) {
    const lines = strip(read(f)).split('\n');
    lines.forEach((l, i) => {
      if (pattern.test(l) && !(skip && skip(l, f))) out.push(`${f}:${i + 1}: ${l.trim().slice(0, 120)}`);
    });
  }
  return out;
}

test('there are sources to check', () => {
  assert.ok(JS.length > 10, `${JS.length} js files`);
  assert.ok(CSS.length > 5, `${CSS.length} css files`);
});

test('every js file compiles as a classic script (syntax check, nothing runs)', () => {
  const bad = [];
  for (const f of JS) {
    try {
      new vm.Script(read(f), { filename: f });
    } catch (err) {
      bad.push(`${f}: ${err.message}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('classic scripts only: no import/export statements, no dynamic import()', () => {
  const code = (t) => stripComments(t);
  assert.deepEqual(findings(JS, code, /^\s*(import\s*[\w{*'"]|export\s+(default|const|let|var|function|class|\{|\*))/), []);
  assert.deepEqual(findings(JS, code, /\bimport\s*\(/), []);
  for (const page of ['index.html', 'ui-kit.html']) assert.ok(!/type=["']module["']/.test(read(page)), page);
});

test('Math.random is not used anywhere (seeded AION.rng only)', () => {
  assert.deepEqual(findings(JS, (t) => stripComments(t), /Math\s*\.\s*random/), []);
});

test('no eval, no new Function, no document.write', () => {
  const code = (t) => stripComments(t);
  assert.deepEqual(findings(JS, code, /(^|[^\w.])eval\s*\(/), []);
  assert.deepEqual(findings(JS, code, /new\s+Function\s*\(/), []);
  assert.deepEqual(findings(JS, code, /document\s*\.\s*write(ln)?\s*\(/), []);
});

test('innerHTML / outerHTML / insertAdjacentHTML only get a plain string literal or an UPPER_CASE constant (static, trusted markup)', () => {
  const code = (t) => stripComments(t);
  const bad = findings(JS, code, /\.(innerHTML|outerHTML)\s*\+?=(?!=)/, {
    skip: (l, file) => {
      // AION.dom.svg(markup) is the one sanctioned entry for trusted static svg; the next test checks what its callers pass
      if (file === 'js/core/dom.js') return true;
      const rhs = l.split(/\.(?:innerHTML|outerHTML)\s*\+?=/)[1] || '';
      return /^\s*(['"`])[^'"`$\\]*\1\s*;?\s*$/.test(rhs) || /^\s*[A-Z][A-Z0-9_]*\s*;?\s*$/.test(rhs);
    },
  });
  assert.deepEqual(bad, []);
  assert.deepEqual(findings(JS, code, /\.insertAdjacentHTML\s*\(/), []);
});

test('AION.dom.svg( is only called with a string literal (without ${}) or an UPPER_CASE constant', () => {
  const callers = JS.filter((f) => f !== 'js/core/dom.js');
  const bad = findings(callers, (t) => stripComments(t), /\.svg\s*\(/, {
    skip: (l) => /\.svg\s*\(\s*((['"`])[^'"`$]*\2|[A-Z][A-Z0-9_]*)\s*[,)]/.test(l),
  });
  assert.deepEqual(bad, []);
});

test('the font stacks name neither "Agency FB" nor "Segoe UI" (visitors do not have them; the tests must see what visitors see)', () => {
  const css = (t) => stripComments(t, { line: false });
  assert.deepEqual(findings(CSS, css, /agency\s*fb|segoe\s*ui/i), []);
  assert.deepEqual(findings(JS, (t) => stripComments(t), /agency\s*fb|segoe\s*ui/i), []);
  assert.deepEqual(findings(['index.html', 'ui-kit.html'], (t) => t, /agency\s*fb|segoe\s*ui/i), []);
});

test('no invisible characters inside the sources (zero-width space, word joiner, bidi overrides, a BOM that is not the first character): write \\u200b and so on instead', () => {
  // a BOM at the very start of a file is harmless (PowerShell writes one) and allowed; anywhere else it is an invisible character
  const pattern = /[​⁠﻿‪-‮⁦-⁩]/;
  const bad = [];
  for (const f of [...JS, ...CSS, 'index.html', 'ui-kit.html']) {
    read(f).replace(/^﻿/, '').split('\n').forEach((l, i) => {
      if (pattern.test(l)) bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
});

test('css files have balanced braces', () => {
  const bad = [];
  for (const f of CSS) {
    const t = stripComments(read(f), { line: false }).replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');
    const open = (t.match(/\{/g) || []).length;
    const close = (t.match(/\}/g) || []).length;
    if (open !== close) bad.push(`${f}: ${open} "{" and ${close} "}"`);
  }
  assert.deepEqual(bad, []);
});

test('every js file starts a strict-mode function scope (no accidental globals)', () => {
  const bad = [];
  for (const f of JS) {
    const code = stripComments(read(f)).trimStart();
    if (!/^\(function\s*\(\w*\)\s*\{\s*['"]use strict['"]/.test(code)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});
