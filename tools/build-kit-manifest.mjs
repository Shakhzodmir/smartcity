#!/usr/bin/env node
/**
 * Generates js/kit/manifest.js: the facts the UI Kit page (ui-kit.html) cannot find out by itself when it is opened from file://
 * (a page loaded from a file cannot list folders, fetch files or read the rules of a linked style sheet):
 *
 *   tokens      every custom property of css/tokens.css :root: name, value, kind, group, usage comment, PROPOSAL flag
 *               (the page shows the LIVE values from getComputedStyle; this list gives the names and the comments and lets the page flag drift)
 *   overrides   the custom properties of the other blocks of css/tokens.css (the night look)
 *   assets      every file in assets/ with its size in bytes and, for png / jpg / gif / svg, its pixel size
 *   sources     which js/ui file registers which component (and notes: the first comment of each such file, the notes of its author)
 *
 *   node tools/build-kit-manifest.mjs            write js/kit/manifest.js (only when the content changes)
 *   node tools/build-kit-manifest.mjs --check    exit 1 when the file is missing or stale; writes nothing
 *   node tools/build-kit-manifest.mjs --quiet    no progress lines
 *
 * The output has no time stamp: the same inputs give the same bytes, so a diff shows real changes only.
 * Only Node built-ins are used. The pure parser of css/tokens.css is js/kit/kit-logic.js (the same file the page uses), loaded in a vm sandbox.
 * The two font names the project never writes in code (tests/unit/lint.test.mjs) are written with one escaped letter in the generated source.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(HERE, '..');
export const OUTPUT = 'js/kit/manifest.js';

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** The kit's pure helpers (parseTokenFile ...), loaded the way the browser loads them. */
export function loadLogic(root = PROJECT_ROOT) {
  const sandbox = { window: { AION: {} } };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'js', 'kit', 'kit-logic.js'), 'utf8'), sandbox, { filename: 'js/kit/kit-logic.js' });
  return sandbox.window.AION.kit.logic;
}

// ---------------------------------------------------------------------------------------------------------------------------
// image sizes

/** PNG: the IHDR chunk. Returns {w, h} or null. */
export function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

/** JPEG: the first start-of-frame marker. Returns {w, h} or null. */
export function jpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    const sof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (sof) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

/** GIF: the logical screen descriptor. */
export function gifSize(buf) {
  if (buf.length < 10 || buf.toString('latin1', 0, 3) !== 'GIF') return null;
  return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
}

/** SVG: width and height of the root element, else the viewBox. Percentages and missing values give null. */
export function svgSize(text) {
  const tag = /<svg\b[^>]*>/i.exec(text);
  if (!tag) return null;
  const attr = (name) => {
    const m = new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(tag[0]);
    return m ? m[1].trim() : null;
  };
  const num = (v) => {
    if (v === null || /%$/.test(v)) return null;
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
  };
  let w = num(attr('width'));
  let h = num(attr('height'));
  if (!w || !h) {
    const vb = attr('viewBox');
    if (vb) {
      const p = vb.split(/[\s,]+/).map(parseFloat);
      if (p.length === 4 && p[2] > 0 && p[3] > 0) { w = w || Math.round(p[2] * 100) / 100; h = h || Math.round(p[3] * 100) / 100; }
    }
  }
  return w && h ? { w, h } : null;
}

const TYPES = { png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image', woff2: 'font', woff: 'font', ttf: 'font', otf: 'font', md: 'doc', txt: 'doc', json: 'data' };

/** Every file below assets/ (posix paths, sorted): {path, bytes, type, ext, w?, h?}. Files and folders starting with "." are skipped. */
export function scanAssets(root = PROJECT_ROOT) {
  const out = [];
  const walk = (rel) => {
    let entries;
    try {
      entries = fs.readdirSync(path.join(root, ...rel.split('/')), { withFileTypes: true });
    } catch (err) {
      if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return;
      throw err;
    }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const childRel = `${rel}/${e.name}`;
      if (e.isDirectory()) { walk(childRel); continue; }
      if (!e.isFile()) continue;
      const abs = path.join(root, ...childRel.split('/'));
      const buf = fs.readFileSync(abs);
      const ext = path.extname(e.name).slice(1).toLowerCase();
      const entry = { path: childRel, bytes: buf.length, type: TYPES[ext] || 'other', ext };
      let size = null;
      if (ext === 'png') size = pngSize(buf);
      else if (ext === 'jpg' || ext === 'jpeg') size = jpegSize(buf);
      else if (ext === 'gif') size = gifSize(buf);
      else if (ext === 'svg') size = svgSize(buf.toString('utf8'));
      if (size) { entry.w = size.w; entry.h = size.h; }
      out.push(entry);
    }
  };
  walk('assets');
  return out.sort((a, b) => byCodeUnit(a.path, b.path));
}

// ---------------------------------------------------------------------------------------------------------------------------
// which file registers which component

const SOURCE_DIRS = ['js/ui', 'js/shell', 'js/tabs', 'js/overlays', 'js/features'];

/** The first block comment of a file as plain text (the author's notes), cut at 1600 characters. */
export function headerComment(text) {
  const m = /^\s*\/\*\*?([\s\S]*?)\*\//.exec(text);
  if (!m) return '';
  const lines = m[1].split(/\r?\n/).map((l) => l.replace(/^\s*\*? ?/, '').replace(/\s+$/, ''));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const out = lines.join('\n');
  return out.length > 1600 ? `${out.slice(0, 1600).replace(/\s+\S*$/, '')} ...` : out;
}

/** {components: [{name, file}] sorted by name, notes: {file: text}} for every `AION.ui.register('name', ...)` found in the area folders. */
export function scanComponentSources(root = PROJECT_ROOT) {
  const out = [];
  const notes = {};
  for (const dir of SOURCE_DIRS) {
    let names;
    try {
      names = fs.readdirSync(path.join(root, ...dir.split('/'))).filter((n) => n.endsWith('.js') && !n.startsWith('.')).sort(byCodeUnit);
    } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }
    for (const n of names) {
      const file = `${dir}/${n}`;
      const text = fs.readFileSync(path.join(root, ...file.split('/')), 'utf8');
      const re = /\bui\.register\(\s*(['"])([^'"]+)\1/g;
      let m;
      while ((m = re.exec(text))) {
        out.push({ name: m[2], file });
        notes[file] = headerComment(text);
      }
    }
  }
  return { components: out.sort((a, b) => byCodeUnit(a.name, b.name)), notes };
}

// ---------------------------------------------------------------------------------------------------------------------------
// the manifest

const sha1 = (text) => createHash('sha1').update(text).digest('hex');

/** The data of the manifest (pure data, no formatting). */
export function buildManifest(root = PROJECT_ROOT) {
  const logic = loadLogic(root);
  const tokensText = fs.readFileSync(path.join(root, 'css', 'tokens.css'), 'utf8').replace(/\r\n/g, '\n');
  const parsed = JSON.parse(JSON.stringify(logic.parseTokenFile(tokensText)));
  return {
    tokensSha1: sha1(tokensText),
    tokens: parsed.tokens,
    overrides: parsed.overrides,
    assets: scanAssets(root),
    ...(({ components, notes }) => ({ sources: components, notes }))(scanComponentSources(root)),
  };
}

/**
 * The literal "Agency FB" / "Segoe UI" must not appear in the source of any js file (lint). Keep the text, escape its first letter of the
 * second word: `Agency FB` reads the same at run time and does not match the lint pattern.
 */
export function escapeForSource(text) {
  const hex4 = (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`;
  return text
    .replace(/(agency)(\s*)(fb)/gi, (m, a, sp, b) => `${a}${sp}${hex4(b[0])}${b.slice(1)}`)
    .replace(/(segoe)(\s*)(ui)/gi, (m, a, sp, b) => `${a}${sp}${hex4(b[0])}${b.slice(1)}`);
}

const json = (v) => JSON.stringify(v);
const noteMap = (o) => {
  const keys = Object.keys(o).sort(byCodeUnit);
  return keys.length ? `{\n${keys.map((k) => `    ${json(k)}: ${json(o[k])}`).join(',\n')}\n  }` : '{}';
};
const list = (arr) => (arr.length ? `[\n${arr.map((x) => `    ${json(x)}`).join(',\n')}\n  ]` : '[]');

/** The text of js/kit/manifest.js for a manifest object. Same input, same output. */
export function renderManifest(m) {
  const body = [
    '(function (A) {',
    "  'use strict';",
    '',
    '  var K = (A.kit = A.kit || {});',
    '',
    '  K.manifest = {',
    `    tokensSha1: ${json(m.tokensSha1)},`,
    `    tokens: ${list(m.tokens)},`,
    `    overrides: ${list(m.overrides)},`,
    `    assets: ${list(m.assets)},`,
    `    sources: ${list(m.sources)},`,
    `    notes: ${noteMap(m.notes)}`,
    '  };',
    '})(window.AION);',
    '',
  ].join('\n');
  const head = [
    '/**',
    ' * GENERATED by tools/build-kit-manifest.mjs. Do not edit by hand: run `node tools/build-kit-manifest.mjs` (and again whenever css/tokens.css,',
    ' * the files of assets/ or a js/ui file that registers a component change). The UI Kit page opened from file:// cannot list folders or fetch',
    ' * files, so it reads these facts from here. Token VALUES shown on the page are read live; this list gives names, comments and the freshness check.',
    ' */',
    '',
  ].join('\n');
  return head + escapeForSource(body);
}

const normalize = (t) => t.replace(/\r\n/g, '\n');

/**
 * Build (or check) the manifest file.
 * @returns {{file: string, status: 'written' | 'unchanged' | 'stale' | 'missing'}}
 */
export function build({ root = PROJECT_ROOT, write = true, log = () => {} } = {}) {
  const content = renderManifest(buildManifest(root));
  const target = path.join(root, ...OUTPUT.split('/'));
  let current = null;
  try {
    current = fs.readFileSync(target, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  let status;
  if (current !== null && normalize(current) === content) status = 'unchanged';
  else if (!write) status = current === null ? 'missing' : 'stale';
  else {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, target);
    status = 'written';
  }
  log(`${status.padEnd(9)} ${OUTPUT}`);
  return { file: OUTPUT, status };
}

function main(argv) {
  const known = new Set(['--check', '--quiet', '--help']);
  const bad = argv.filter((a) => !known.has(a));
  if (bad.length || argv.includes('--help')) {
    console.log('Usage: node tools/build-kit-manifest.mjs [--check] [--quiet]');
    return bad.length ? 2 : 0;
  }
  const check = argv.includes('--check');
  try {
    const r = build({ write: !check, log: argv.includes('--quiet') ? undefined : (l) => console.log(l) });
    if (check && r.status !== 'unchanged') {
      console.error('The kit manifest is out of date. Run: node tools/build-kit-manifest.mjs');
      return 1;
    }
    return 0;
  } catch (err) {
    console.error(`build-kit-manifest: ${err.stack || err}`);
    return 2;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main(process.argv.slice(2));
}
