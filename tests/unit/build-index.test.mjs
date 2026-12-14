// tools/build-index.mjs: file order, the two pages, atomic writes, --check, concurrency.
// Synthetic project trees live in .work/scratch/ (git-ignored); the real index.html is only ever READ here.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../helpers/load.mjs';
import {
  BOOT, BuildError, CORE_ORDER, CSS_HEAD, PAGES, build, collect, listFiles, renderPage, writeAtomic,
} from '../../tools/build-index.mjs';

const SCRATCH = path.join(ROOT, '.work', 'scratch', `unit-build-${process.pid}-${randomBytes(3).toString('hex')}`);
fs.mkdirSync(SCRATCH, { recursive: true });
after(() => fs.rmSync(SCRATCH, { recursive: true, force: true }));

let seq = 0;
/** A minimal project tree: every required file, plus the given extra files (relative posix paths -> content). */
function makeTree(extra = {}) {
  const root = path.join(SCRATCH, `t${++seq}`);
  const files = {
    ...Object.fromEntries(CSS_HEAD.map((f) => [f, '/* css */'])),
    ...Object.fromEntries(CORE_ORDER.map((n) => [`js/core/${n}.js`, '// core'])),
    [BOOT]: '// boot',
    ...extra,
  };
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return root;
}

const tmpLeftovers = (root) => fs.readdirSync(root).filter((f) => f.endsWith('.tmp'));

test('core order: the fixed list comes first, in order, and nothing is listed twice', () => {
  const root = makeTree();
  const { js, css } = collect(root);
  assert.deepEqual(js.slice(0, CORE_ORDER.length), CORE_ORDER.map((n) => `js/core/${n}.js`));
  assert.equal(js.at(-1), BOOT);
  assert.equal(new Set(js).size, js.length);
  assert.deepEqual(css, CSS_HEAD);
});

test('the fixed core list has the namespace first and the QA hooks last', () => {
  assert.equal(CORE_ORDER[0], 'namespace');
  assert.equal(CORE_ORDER.at(-1), 'qa');
  assert.ok(CORE_ORDER.indexOf('dom') < CORE_ORDER.indexOf('registries'), 'registries uses dom at load time');
  assert.ok(CORE_ORDER.indexOf('store') < CORE_ORDER.indexOf('i18n'));
});

test('directories load in the documented order; css and js are independent', () => {
  const root = makeTree({
    'css/features/f.css': '', 'css/overlays/o.css': '', 'css/tabs/t.css': '', 'css/shell/s.css': '', 'css/ui/u.css': '',
    'js/features/f.js': '', 'js/overlays/o.js': '', 'js/tabs/t.js': '', 'js/shell/s.js': '', 'js/ui/u.js': '', 'js/data/d.js': '', 'js/i18n/i.js': '',
  });
  const { css, js } = collect(root);
  assert.deepEqual(css, [...CSS_HEAD, 'css/ui/u.css', 'css/shell/s.css', 'css/tabs/t.css', 'css/overlays/o.css', 'css/features/f.css']);
  assert.deepEqual(js.slice(CORE_ORDER.length), ['js/i18n/i.js', 'js/data/d.js', 'js/ui/u.js', 'js/shell/s.js', 'js/tabs/t.js', 'js/overlays/o.js', 'js/features/f.js', BOOT]);
});

test('files inside a directory are sorted by code unit (not by locale), sub-folders included; names starting with . or _ are skipped', () => {
  const root = makeTree({
    'js/tabs/beta.js': '', 'js/tabs/Zeta.js': '', 'js/tabs/alpha.js': '', 'js/tabs/_skip.js': '', 'js/tabs/.hidden.js': '',
    'js/tabs/weather/z.js': '', 'js/tabs/weather/a.js': '', 'js/tabs/_drafts/x.js': '', 'js/tabs/note.txt': '',
  });
  const tabs = collect(root).js.filter((f) => f.startsWith('js/tabs/'));
  // 'Zeta' comes before 'alpha' by code unit; a locale sort would put it after (names differ by more than case: Windows file names are case-insensitive)
  assert.deepEqual(tabs, ['js/tabs/Zeta.js', 'js/tabs/alpha.js', 'js/tabs/beta.js', 'js/tabs/weather/a.js', 'js/tabs/weather/z.js']);
});

test('the kit folders are only for ui-kit.html and come just before boot', () => {
  const root = makeTree({ 'css/kit/k.css': '', 'js/kit/k.js': '', 'js/features/f.js': '' });
  const demo = collect(root);
  const kit = collect(root, { kit: true });
  assert.ok(!demo.css.includes('css/kit/k.css') && !demo.js.includes('js/kit/k.js'));
  assert.equal(kit.css.at(-1), 'css/kit/k.css');
  assert.deepEqual(kit.js.slice(-3), ['js/features/f.js', 'js/kit/k.js', BOOT]);
});

test('a core file that is not in the fixed list is still loaded, after the listed ones', () => {
  const root = makeTree({ 'js/core/zz-extra.js': '' });
  const js = collect(root).js;
  assert.equal(js[CORE_ORDER.length], 'js/core/zz-extra.js');
});

test('a missing required file is a BuildError that names the file', () => {
  const noBase = makeTree();
  fs.rmSync(path.join(noBase, 'css', 'base.css'));
  assert.throws(() => collect(noBase), (e) => e instanceof BuildError && /css\/base\.css/.test(e.message));
  const noCore = makeTree();
  fs.rmSync(path.join(noCore, 'js', 'core', 'store.js'));
  assert.throws(() => collect(noCore), (e) => e instanceof BuildError && /js\/core\/store\.js/.test(e.message));
  const noBoot = makeTree();
  fs.rmSync(path.join(noBoot, 'js', 'boot.js'));
  assert.throws(() => collect(noBoot), (e) => e instanceof BuildError && /js\/boot\.js/.test(e.message));
});

test('listFiles on a folder that does not exist is an empty list', () => {
  assert.deepEqual(listFiles(makeTree(), 'js/nope', '.js'), []);
});

test('renderPage: relative URLs only, files in the given order, demo skeleton, kit placeholder', () => {
  const files = { css: ['css/tokens.css', 'css/ui/a.css'], js: ['js/core/namespace.js', 'js/boot.js'] };
  const demo = renderPage('demo', files);
  const kit = renderPage('kit', files);
  for (const page of [demo, kit]) {
    assert.match(page, /^<!DOCTYPE html>/);
    assert.ok(!/(src|href)="(\/|[a-z]+:)(?!,)/i.test(page.replace('href="data:,"', '')), 'no absolute or rooted URLs');
    assert.ok(page.indexOf('css/tokens.css') < page.indexOf('css/ui/a.css'));
    assert.ok(page.indexOf('js/core/namespace.js') < page.indexOf('js/boot.js'));
    assert.match(page, /<link rel="icon" href="data:,">/, 'no /favicon.ico request');
    assert.match(page, /GENERATED by tools\/build-index\.mjs/);
  }
  assert.match(demo, /<body data-page="demo">/);
  assert.match(demo, /<div id="viewport"[^>]*>\s*<div id="stage-wrap"[^>]*>\s*<div id="stage"/);
  assert.match(kit, /<body data-page="kit">/);
  assert.match(kit, /id="kit-root"/);
  assert.ok(!kit.includes('id="stage"'));
  assert.equal(renderPage('demo', files), demo, 'pure: the same input gives the same text');
});

test('renderPage escapes quotes and angle brackets in file names', () => {
  const page = renderPage('demo', { css: ['css/a"b.css'], js: ['js/<x>.js'] });
  assert.ok(page.includes('href="css/a&quot;b.css"'));
  assert.ok(page.includes('src="js/&lt;x>.js"'));
});

test('build writes both pages once, then reports them unchanged and does not touch them', () => {
  const root = makeTree();
  const first = build({ root });
  assert.deepEqual(first.map((r) => r.status), ['written', 'written']);
  assert.deepEqual(first.map((r) => r.file), PAGES.map((p) => p.file));
  const before = PAGES.map((p) => fs.statSync(path.join(root, p.file)).mtimeMs);
  const second = build({ root });
  assert.deepEqual(second.map((r) => r.status), ['unchanged', 'unchanged']);
  const after = PAGES.map((p) => fs.statSync(path.join(root, p.file)).mtimeMs);
  assert.deepEqual(after, before, 'an unchanged page is not rewritten (no needless reload for the open browsers)');
  assert.deepEqual(tmpLeftovers(root), []);
  assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /js\/core\/namespace\.js/);
});

test('build picks up a new file and updates the pages', () => {
  const root = makeTree();
  build({ root });
  fs.mkdirSync(path.join(root, 'js', 'tabs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'js', 'tabs', 'weather.js'), '');
  const results = build({ root });
  assert.deepEqual(results.map((r) => r.status), ['written', 'written']);
  assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /<script src="js\/tabs\/weather\.js"><\/script>/);
});

test('check mode (write:false) says missing or stale and writes nothing; CRLF line endings count as unchanged', () => {
  const root = makeTree();
  assert.deepEqual(build({ root, write: false }).map((r) => r.status), ['missing', 'missing']);
  assert.ok(!fs.existsSync(path.join(root, 'index.html')));
  build({ root });
  assert.deepEqual(build({ root, write: false }).map((r) => r.status), ['unchanged', 'unchanged']);
  const file = path.join(root, 'index.html');
  const text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, text.replace(/\n/g, '\r\n'));
  assert.equal(build({ root, write: false })[0].status, 'unchanged', 'git on Windows may check the file out with CRLF');
  fs.writeFileSync(file, `${text}<!-- hand edit -->\n`);
  const stale = build({ root, write: false });
  assert.equal(stale[0].status, 'stale');
  assert.ok(fs.readFileSync(file, 'utf8').endsWith('<!-- hand edit -->\n'), 'check mode did not overwrite');
});

test('writeAtomic replaces a file without leaving temp files', () => {
  const root = makeTree();
  const target = path.join(root, 'out.html');
  writeAtomic(target, 'one');
  writeAtomic(target, 'two');
  assert.equal(fs.readFileSync(target, 'utf8'), 'two');
  assert.deepEqual(tmpLeftovers(root), []);
});

test('several processes building at once leave complete pages and no temp files (other agents run the tool at the same time)', async () => {
  const root = makeTree({ 'js/tabs/a.js': '', 'js/tabs/b.js': '' });
  const toolUrl = pathToFileURL(path.join(ROOT, 'tools', 'build-index.mjs')).href;
  const script = `
    import { build } from ${JSON.stringify(toolUrl)};
    for (let i = 0; i < 6; i++) build({ root: ${JSON.stringify(root)} });
  `;
  const run = () => new Promise((resolve) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => resolve({ code, err }));
  });
  const results = await Promise.all(Array.from({ length: 6 }, run));
  for (const r of results) assert.equal(r.code, 0, r.err);
  const expected = PAGES.map((p) => renderPage(p.kind, collect(root, { kit: p.kind === 'kit' })));
  PAGES.forEach((p, i) => assert.equal(fs.readFileSync(path.join(root, p.file), 'utf8'), expected[i], p.file));
  assert.deepEqual(tmpLeftovers(root), []);
});

test('the real index.html and ui-kit.html are up to date (fix: run `node tools/build-index.mjs`)', () => {
  const results = build({ root: ROOT, write: false });
  assert.deepEqual(results.map((r) => `${r.file}: ${r.status}`), PAGES.map((p) => `${p.file}: unchanged`));
});

test('the real index.html lists every css and js file of the project that the convention loads, and each one exists', () => {
  const { css, js } = collect(ROOT);
  for (const f of [...css, ...js]) assert.ok(fs.existsSync(path.join(ROOT, ...f.split('/'))), f);
  const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const f of css) assert.ok(page.includes(`href="${f}"`), f);
  for (const f of js) assert.ok(page.includes(`src="${f}"`), f);
});
