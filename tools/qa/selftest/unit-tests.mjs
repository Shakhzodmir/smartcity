/**
 * Selftest part 0: pieces that need no browser (URL building, static server, command line,
 * key parsing, route matching, viewports, PNG parsing, the watchdog's refusal of bad input).
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROJECT_ROOT, must } from './harness.mjs';
import { parseArgs, toRegExp, UsageError } from '../lib/args.mjs';
import { keyInfo, parseCombo } from '../lib/input.mjs';
import { buildArgs, resolveBrowser } from '../lib/launcher.mjs';
import { acquireSlot } from '../lib/slots.mjs';
import { corsHeaders, makeMatcher } from '../lib/route.mjs';
import { exitCodeFor } from '../lib/report.mjs';
import { startStaticServer } from '../lib/server.mjs';
import { buildUrl } from '../lib/urls.mjs';
import { QaError, pngInfo, removeDirSync, sleep, slug, stamp, truncate, withTimeout } from '../lib/util.mjs';
import { loadViewports, resolveViewport } from '../lib/viewports.mjs';

/** GET/HEAD/POST with a raw path (the client must not normalise it). */
function request(origin, rawPath, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(origin);
    const req = http.request({ host: u.hostname, port: u.port, path: rawPath, method, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.setTimeout(10000, () => req.destroy(new Error('request timed out')));
    req.end();
  });
}

const throwsWith = (fn, pattern, what) => {
  try {
    fn();
  } catch (err) {
    must(pattern.test(err.message), `${what}: wrong message "${err.message}"`);
    return err;
  }
  throw new Error(`${what}: did not throw`);
};

export async function unitTests({ results, work }) {
  const check = (name, fn) => results.check('unit', 'both', name, fn);
  const file = (rel) => pathToFileURL(path.join(PROJECT_ROOT, rel)).href;

  // ---------------------------------------------------------------- URLs
  await check('buildUrl: project-relative path becomes a file URL, query and hash survive', () => {
    must(buildUrl('index.html?qa=1#top', { root: PROJECT_ROOT }) === `${file('index.html')}?qa=1#top`, buildUrl('index.html?qa=1#top', { root: PROJECT_ROOT }));
    must(buildUrl('/tools/qa/a.html', { root: PROJECT_ROOT }) === file('tools/qa/a.html'), 'a leading slash is relative to the project');
  });
  await check('buildUrl: spaces and Korean letters are percent-encoded (file and http)', () => {
    const spec = 'docs/한글 폴더/a b.html?x=1 2#frag';
    const f = buildUrl(spec, { root: PROJECT_ROOT });
    must(f.endsWith('/docs/%ED%95%9C%EA%B8%80%20%ED%8F%B4%EB%8D%94/a%20b.html?x=1%202#frag'), f);
    const h = buildUrl(spec, { root: PROJECT_ROOT, origin: 'http://127.0.0.1:1234' });
    must(h === 'http://127.0.0.1:1234/docs/%ED%95%9C%EA%B8%80%20%ED%8F%B4%EB%8D%94/a%20b.html?x=1%202#frag', h);
  });
  await check('buildUrl: absolute URLs are not touched; empty and outside-project specs are refused', () => {
    for (const u of ['https://example.test/x?y#z', 'about:blank', 'data:text/html,hi', 'file:///C:/x/y.html', 'chrome://version']) must(buildUrl(u, { root: PROJECT_ROOT }) === u, u);
    throwsWith(() => buildUrl('  ', { root: PROJECT_ROOT }), /no url/i, 'empty url');
    throwsWith(() => buildUrl('C:\\Windows\\x.html', { root: PROJECT_ROOT, origin: 'http://127.0.0.1:1' }), /outside the project folder/, 'outside the project over http');
    must(/^file:\/\/\/C:\/Windows\/x\.html$/i.test(buildUrl('C:\\Windows\\x.html', { root: PROJECT_ROOT })), 'a drive path is fine as a file URL');
  });

  // ---------------------------------------------------------------- static server
  const site = mkdtempSync(path.join(work, 'site-'));
  mkdirSync(path.join(site, 'sub dir', '한글'), { recursive: true });
  mkdirSync(path.join(site, '.hidden'), { recursive: true });
  writeFileSync(path.join(site, 'index.html'), '<!doctype html><title>index</title>');
  writeFileSync(path.join(site, 'sub dir', '한글', 'page.json'), '{"ok":true}');
  writeFileSync(path.join(site, 'digits.txt'), '0123456789');
  writeFileSync(path.join(site, '.hidden', 'secret.txt'), 'dot-folder secret');
  writeFileSync(path.join(work, 'outside.txt'), 'outside of the served folder');
  const server = await startStaticServer(site);
  try {
    await check('static server: directory index, MIME types, no-store, Korean and spaced paths', async () => {
      const root = await request(server.origin, '/');
      must(root.status === 200 && /^text\/html/.test(root.headers['content-type']) && root.headers['cache-control'] === 'no-store', `root: ${root.status} ${root.headers['content-type']}`);
      const kr = await request(server.origin, `/${encodeURIComponent('sub dir')}/${encodeURIComponent('한글')}/page.json`);
      must(kr.status === 200 && /^application\/json/.test(kr.headers['content-type']) && kr.body.toString() === '{"ok":true}', `korean path: ${kr.status}`);
    });
    await check('static server: 404, favicon 204, POST 405, HEAD without body', async () => {
      must((await request(server.origin, '/nope.html')).status === 404, '404');
      must((await request(server.origin, '/favicon.ico')).status === 204, 'favicon');
      must((await request(server.origin, '/digits.txt', { method: 'POST' })).status === 405, 'POST');
      const head = await request(server.origin, '/digits.txt', { method: 'HEAD' });
      must(head.status === 200 && head.body.length === 0 && head.headers['content-length'] === '10', `HEAD: ${head.status} len ${head.headers['content-length']}`);
    });
    await check('static server: never serves dot-folders or anything outside the folder', async () => {
      for (const p of ['/.hidden/secret.txt', '/%2ehidden/secret.txt', '/../outside.txt', '/%2e%2e/outside.txt', '/..%2foutside.txt', '/sub%20dir/..%5c..%5coutside.txt', '/%00', '/.git/config']) {
        const r = await request(server.origin, p);
        must(r.status !== 200 && !/dot-folder secret|outside of the served folder/.test(r.body.toString()), `${p} answered ${r.status}: ${r.body.toString().slice(0, 80)}`);
      }
    });
    await check('static server: Range requests (206, suffix, 416)', async () => {
      const a = await request(server.origin, '/digits.txt', { headers: { Range: 'bytes=2-4' } });
      must(a.status === 206 && a.body.toString() === '234' && a.headers['content-range'] === 'bytes 2-4/10', `2-4: ${a.status} ${a.body}`);
      const b = await request(server.origin, '/digits.txt', { headers: { Range: 'bytes=-3' } });
      must(b.status === 206 && b.body.toString() === '789', `suffix: ${b.status} ${b.body}`);
      must((await request(server.origin, '/digits.txt', { headers: { Range: 'bytes=99-' } })).status === 416, '416');
    });
  } finally {
    // A client that keeps its connection open (HTTP keep-alive) must not keep the server alive.
    const idle = net.connect(server.port, '127.0.0.1');
    await new Promise((resolve) => {
      idle.once('data', resolve);
      idle.write('GET /digits.txt HTTP/1.1\r\nHost: x\r\n\r\n');
    });
    const t0 = Date.now();
    await withTimeout(server.close(), 5000, 'server.close() hung');
    idle.destroy();
    await check('static server: close() is quick and the port is really closed', async () => {
      must(Date.now() - t0 < 3000, `close took ${Date.now() - t0} ms`);
      const err = await request(server.origin, '/').then(() => null, (e) => e);
      must(err && /ECONNREFUSED/.test(err.code || err.message), `still reachable: ${err}`);
    });
  }
  rmSync(site, { recursive: true, force: true });

  // ---------------------------------------------------------------- command line
  await check('parseArgs: defaults and every option', () => {
    const d = parseArgs(['a.mjs']);
    must(d.browser === 'chrome' && d.timeout === 120000 && !d.http && !d.headed && !d.strictControls && d.viewports === null && d.scenarios[0] === 'a.mjs', JSON.stringify(d));
    const a = parseArgs(['a.mjs', 'b.mjs', '--viewport', 'kiosk,phone', '--viewport=800x600@2', '--browser', 'both', '--url', 'x.html', '--http', '--out', 'o', '--headed', '--timeout=5000', '--strict-controls', '--allow-problem', 'foo', '--allow-problem=/b.r/i']);
    must(a.scenarios.length === 2 && a.viewports.join() === 'kiosk,phone,800x600@2' && a.browser === 'both' && a.url === 'x.html' && a.http && a.out === 'o' && a.headed && a.timeout === 5000 && a.strictControls, JSON.stringify(a));
    must(a.allowProblems.length === 2 && a.allowProblems[0].test('A FOO b') && a.allowProblems[1].test('B-R') && !a.allowProblems[1].test('bxxr'), 'allow-problem patterns');
    must(parseArgs(['-h']).help && parseArgs(['--help']).help, 'help flags');
  });
  await check('parseArgs: wrong command lines are UsageErrors', () => {
    for (const [argv, re] of [[['--nope'], /Unknown option/], [['--browser', 'safari'], /must be chrome/], [['--timeout', '10'], /at least 1000/], [['--timeout'], /needs a value/], [['--viewport', '--http'], /needs a value/], [['--http=1'], /does not take a value/], [['--allow-problem', '/(/'], /Bad regular expression/]]) {
      const err = throwsWith(() => parseArgs(argv), re, argv.join(' '));
      must(err instanceof UsageError, `${argv.join(' ')}: not a UsageError`);
    }
    must(toRegExp('/a.c/s').flags === 's' && toRegExp('plain').flags === 'i', 'toRegExp flags');
  });

  // ---------------------------------------------------------------- keys and routes
  await check('parseCombo and keyInfo', () => {
    must(JSON.stringify(parseCombo('Control+Shift+P')) === '{"modifiers":["Control","Shift"],"key":"P"}', 'chord');
    must(parseCombo('Control++').key === '+' && parseCombo('+').key === '+' && parseCombo('ctrl+k').modifiers[0] === 'Control', 'plus key and aliases');
    must(JSON.stringify(parseCombo('k', ['Alt'])) === '{"modifiers":["Alt"],"key":"k"}', 'extra modifiers');
    throwsWith(() => parseCombo('Foo+k'), /Unknown key "Foo"/, 'unknown modifier');
    throwsWith(() => parseCombo('k+k'), /not a modifier key/, 'a letter as modifier');
    throwsWith(() => keyInfo('NoSuchKey'), /Unknown key "NoSuchKey"/, 'unknown key');
    must(keyInfo('esc').key === 'Escape' && keyInfo('?').shift === true && keyInfo('A').shift === true && keyInfo('a').shift === false && keyInfo('F5').vk === 116 && keyInfo('é').text === 'é', 'key facts');
  });
  await check('route matcher and CORS headers', () => {
    must(makeMatcher('https://x.test/*')('https://x.test/a/b') && !makeMatcher('https://x.test/*')('https://y.test/a'), 'glob');
    must(makeMatcher('weather')('https://x.test/v1/weather?c=1') && !makeMatcher('weather')('https://x.test/other'), 'substring');
    must(makeMatcher(/\/v\d+\//)('https://x.test/v2/a') && makeMatcher((u) => u.endsWith('.json'))('a.json'), 'regex and function');
    throwsWith(() => makeMatcher(''), /non-empty string/, 'empty pattern');
    const credentialed = corsHeaders({ Origin: 'null', 'Access-Control-Request-Headers': 'x-qa' });
    must(credentialed['Access-Control-Allow-Origin'] === 'null' && credentialed['Access-Control-Allow-Credentials'] === 'true' && credentialed['Access-Control-Allow-Headers'] === 'x-qa', JSON.stringify(credentialed));
    const plain = corsHeaders({});
    must(plain['Access-Control-Allow-Origin'] === '*' && !('Access-Control-Allow-Credentials' in plain), JSON.stringify(plain));
  });

  await check('browser command line: one merged --disable-features, no port or profile override, fakeMedia flags, headless', () => {
    const args = buildArgs({ headless: true, fakeMedia: true, extra: ['--disable-features=A,B', '--disable-features=C', '--remote-debugging-port=9', '--user-data-dir=X', '--foo'], profileDir: 'P' });
    const features = args.filter((a) => a.startsWith('--disable-features='));
    must(features.length === 1 && features[0] === '--disable-features=Translate,A,B,C', features.join());
    must(args.includes('--remote-debugging-port=0') && !args.includes('--remote-debugging-port=9') && args.filter((a) => a.startsWith('--user-data-dir=')).join() === '--user-data-dir=P', 'port and profile cannot be overridden');
    must(args[0] === '--headless=new' && args.includes('--foo') && args.includes('--use-fake-ui-for-media-stream') && args.at(-1) === 'about:blank', 'headless, extra, fake media, start page');
    must(!buildArgs({ headless: false, fakeMedia: false, extra: [], profileDir: 'P' }).some((a) => a.startsWith('--headless') || a.includes('fake')), 'headed without fake media');
    must(resolveBrowser('chrome').name === 'chrome' && resolveBrowser('edge').name === 'edge', 'both browsers are found on this computer');
    throwsWith(() => resolveBrowser('netscape'), /Browser executable not found/, 'unknown browser');
  });

  // ---------------------------------------------------------------- viewports, util, report
  await check('viewports: presets and custom sizes', () => {
    const presets = loadViewports();
    for (const name of ['kiosk', 'laptop', 'phone', 'tablet']) must(presets[name]?.width > 0 && presets[name].height > 0, `preset ${name}`);
    must(presets.phone.touch && presets.phone.mobile && presets.phone.dpr === 3 && !('_note' in presets), 'phone preset, _note ignored');
    const c = resolveViewport('800x600@2+touch', presets);
    must(JSON.stringify([c.width, c.height, c.dpr, c.touch, c.mobile]) === '[800,600,2,true,false]', JSON.stringify(c));
    must(resolveViewport('390x844@3+mobile+touch', presets).mobile === true && resolveViewport('100x200', presets).dpr === 1, 'mobile flag, default dpr');
    throwsWith(() => resolveViewport('huge', presets), /Unknown viewport "huge"/, 'unknown viewport');
  });
  await check('util: pngInfo, slug, stamp, truncate, withTimeout', async () => {
    const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
    const header = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), u32(13), Buffer.from('IHDR'), u32(3), u32(4)]);
    must(JSON.stringify(pngInfo(header)) === '{"width":3,"height":4}', `png header: ${JSON.stringify(pngInfo(header))}`);
    must(pngInfo(Buffer.from('not a png at all, not at all')) === null && pngInfo(null) === null, 'non-PNG data');
    must(slug('한글 폴더/a b?') === '한글-폴더-a-b' && slug('///') === 'x', `slug: ${slug('한글 폴더/a b?')}`);
    must(/^\d{8}-\d{6}$/.test(stamp()) && truncate('abcdef', 4) === 'abc…' && truncate('abc', 4) === 'abc', 'stamp and truncate');
    const err = await withTimeout(new Promise(() => {}), 50, 'too slow').catch((e) => e);
    must(err instanceof QaError && err.code === 'timeout' && err.message === 'too slow', 'withTimeout');
    must((await withTimeout(Promise.resolve(7), 50, 'x')) === 7 && (await withTimeout(Promise.resolve(8), 0, 'x')) === 8, 'withTimeout passes values and can be disabled');
  });
  await check('removeDirSync keeps trying while a process still uses the folder, and succeeds when it lets go', async () => {
    const plain = mkdtempSync(path.join(work, 'plain-'));
    mkdirSync(path.join(plain, 'a', 'b'), { recursive: true });
    writeFileSync(path.join(plain, 'a', 'b', 'f.txt'), 'x');
    must(removeDirSync(plain) === true && !existsSync(plain) && removeDirSync(plain) === true, 'a plain folder, and one that is gone already');
    const busy = mkdtempSync(path.join(work, 'busy-'));
    writeFileSync(path.join(busy, 'f.txt'), 'x');
    // A process whose working directory is the folder: Windows refuses to delete it until that process ends (1.5 s).
    const holder = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 1500)'], { cwd: busy, stdio: 'ignore', windowsHide: true });
    await sleep(400);
    const t0 = Date.now();
    const gone = removeDirSync(busy, { attempts: 60, delayMs: 100 });
    const ms = Date.now() - t0;
    holder.kill();
    must(gone && !existsSync(busy), `folder still there after ${ms} ms`);
    must(process.platform !== 'win32' || ms >= 300, `on Windows the removal had to wait for the process (took ${ms} ms)`);
  });
  await check('exit codes: 0 passed, 1 failed or timeout, 2 harness error', () => {
    const run = (status) => ({ status });
    must(exitCodeFor([run('passed'), run('passed')]) === 0 && exitCodeFor([run('passed'), run('failed')]) === 1 && exitCodeFor([run('timeout')]) === 1 && exitCodeFor([run('failed'), run('error')]) === 2, 'mapping');
  });

  // ---------------------------------------------------------------- the machine-wide browser limit (lib/slots.mjs)
  await check('slots: at most `max` at a time, the next one waits and gets a slot when one is given back', async () => {
    const dir = mkdtempSync(path.join(work, 'slots-'));
    const quiet = { dir, max: 2, minFreeMb: 0, freeMb: () => 1e9, log: () => {} };
    const a = await acquireSlot({ ...quiet, waitMs: 2000 });
    const b = await acquireSlot({ ...quiet, waitMs: 2000 });
    must(a && b && a.file !== b.file, 'the first two slots are different files');
    const none = await acquireSlot({ ...quiet, waitMs: 700 });
    must(none === null, 'the third start has to give up after its wait (and then start anyway)');
    a.release();
    const c = await acquireSlot({ ...quiet, waitMs: 2000 });
    must(c && c.file === a.file, 'the released slot is used again');
    b.release();
    c.release();
    must(!existsSync(a.file) && !existsSync(b.file), 'released slots leave no lock file behind');
  });
  await check('slots: a lock whose owner process is gone is taken over; max 0 switches the limit off', async () => {
    const dir = mkdtempSync(path.join(work, 'slots-'));
    const quiet = { dir, max: 1, minFreeMb: 0, freeMb: () => 1e9, log: () => {} };
    // A throw-away process that has ended: its PID is certainly not alive any more.
    const dead = spawnSync(process.execPath, ['-e', '0'], { windowsHide: true });
    writeFileSync(path.join(dir, 'slot-0.lock'), JSON.stringify({ pid: dead.pid, at: Date.now() }));
    const s = await acquireSlot({ ...quiet, waitMs: 1000 });
    must(s, 'a stale lock must be taken over, not waited for');
    s.release();
    must((await acquireSlot({ ...quiet, max: 0 })) === null, 'max 0 means no limit and no lock');
  });
  await check('slots: no browser starts while the computer is short of memory (and it starts when memory is back)', async () => {
    const dir = mkdtempSync(path.join(work, 'slots-'));
    let free = 100;
    const t0 = Date.now();
    setTimeout(() => { free = 5000; }, 800);
    const s = await acquireSlot({ dir, max: 3, minFreeMb: 1200, waitMs: 5000, freeMb: () => free, log: () => {} });
    must(s && Date.now() - t0 >= 700, `waited ${Date.now() - t0} ms for the memory to come back`);
    s.release();
    const low = await acquireSlot({ dir, max: 3, minFreeMb: 1200, waitMs: 500, freeMb: () => 100, log: () => {} });
    must(low === null, 'when the memory never comes back the wait ends (the browser then starts anyway)');
  });

  // ---------------------------------------------------------------- the watchdog must refuse to act on anything unexpected
  await check('reaper refuses a profile folder name it did not generate (exit 2, kills nothing)', () => {
    const reaper = path.join(PROJECT_ROOT, 'tools', 'qa', 'reaper.mjs');
    // The "browser" it is told about is this very process: it must survive, because the folder name is wrong.
    for (const bad of [path.join(work, 'not-a-profile'), 'C:/Windows', '', path.join(work, '20261211-120000-1-zzzzzz')]) {
      const r = spawnSync(process.execPath, [reaper, String(process.pid), String(process.pid), bad], { timeout: 20000, windowsHide: true });
      must(r.status === 2, `reaper with profile "${bad}" exited with ${r.status}`);
    }
    const none = spawnSync(process.execPath, [reaper], { timeout: 20000, windowsHide: true });
    must(none.status === 2, `reaper without arguments exited with ${none.status}`);
  });
}
