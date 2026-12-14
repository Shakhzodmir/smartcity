/**
 * Selftest part 2b: the page API used directly (cdp.mjs). Network stubbing, problem capture,
 * popups, geolocation, fake camera, very large messages, and the life cycle of a browser.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT, launch } from '../cdp.mjs';
import { startStaticServer } from '../lib/server.mjs';
import { pngInfo, sleep, withTimeout } from '../lib/util.mjs';
import { commandLineOf, fixture, freePort, isPidAlive, must, waitUntil, withPage } from './harness.mjs';
import { rejects } from './api-page-tests.mjs';

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

export async function apiNetworkTests({ results, browserName, work }) {
  const B = browserName;
  const check = (name, fn) => results.check('api', B, name, () => withTimeout(Promise.resolve().then(fn), 120000, `test did not finish within 120 s: ${name}`));
  let browser;
  try {
    browser = await launch({ browser: B });
  } catch (err) {
    results.add('api', B, 'launch the browser', false, err.message);
    return;
  }
  /** fetch() inside the page; never throws, returns what the page saw. */
  const get = (page, url, init = {}) => page.eval(async (u, i) => {
    const t0 = performance.now();
    try {
      const r = await fetch(u, i);
      return { status: r.status, text: await r.text(), type: r.headers.get('content-type'), x: r.headers.get('x-test'), ms: Math.round(performance.now() - t0) };
    } catch (e) {
      return { error: String((e && e.message) || e), ms: Math.round(performance.now() - t0) };
    }
  }, { args: [url, init] });

  try {
    await check('route(): status, headers, JSON / string / binary bodies, CORS from a file:// page, newest route wins, remove()', () => withPage(browser, {}, fixture('blank.html'), async (page) => {
      const api = 'https://api.aion-demo.test/v1/';
      const a = await page.route(`${api}*`, { status: 201, body: { a: 1 }, headers: { 'X-Test': 'yes' } });
      let r = await get(page, `${api}thing`);
      must(r.status === 201 && r.text === '{"a":1}' && /^application\/json/.test(r.type) && r.x === 'yes', `object body: ${JSON.stringify(r)}`);
      r = await get(page, `${api}thing`, { credentials: 'include' });
      must(r.status === 201, `fetch with credentials from origin null: ${JSON.stringify(r)}`);
      must(a.calls.length === 2 && a.calls[0].method === 'GET' && a.calls[0].url === `${api}thing`, `calls: ${JSON.stringify(a.calls)}`);
      const b = await page.route(`${api}*`, { body: 'plain text' });
      r = await get(page, `${api}thing`);
      must(r.text === 'plain text' && /^text\/plain/.test(r.type) && r.status === 200, `newest route wins, string body: ${JSON.stringify(r)}`);
      await b.remove();
      r = await get(page, `${api}thing`);
      must(r.status === 201, 'after remove() the older route answers again');
      const c = await page.route(/\/v1\/png$/, { body: PNG_1X1, headers: { 'Content-Type': 'image/png' } });
      const size = await page.eval(async (u) => (await (await fetch(u)).arrayBuffer()).byteLength, { args: [`${api}png`] });
      must(size === PNG_1X1.length, `binary body: ${size} bytes`);
      await c.remove();
      await a.remove();
      must(page.problems.length === 0 && page.notes.length === 0, `stubs are not problems: ${JSON.stringify(page.problems)}`);
    }));

    await check('route(): handler function (POST body, preflight), delayMs, block, abort reasons, failing handler', () => withPage(browser, {}, fixture('blank.html'), async (page) => {
      const api = 'https://api.aion-demo.test/v1/';
      const echo = await page.route(`${api}echo`, (req) => ({ status: 202, body: { method: req.method, got: req.json(), header: req.headers['X-Qa'] ?? req.headers['x-qa'] } }));
      let r = await get(page, `${api}echo`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Qa': 'on' }, body: JSON.stringify({ hello: '세계' }) });
      must(r.status === 202 && r.text === '{"method":"POST","got":{"hello":"세계"},"header":"on"}', `handler: ${JSON.stringify(r)}`);
      must(echo.preflights === 1 && echo.calls.length === 1 && echo.calls[0].postData === '{"hello":"세계"}', `preflights ${echo.preflights}, calls ${echo.calls.length}`);
      await echo.remove();

      const slow = await page.route(`${api}slow`, { body: 'late', delayMs: 400 });
      r = await get(page, `${api}slow`);
      must(r.text === 'late' && r.ms >= 350, `delayMs: ${JSON.stringify(r)}`);
      await slow.remove();

      const blocked = await page.route(`${api}blocked`, 'block');
      r = await get(page, `${api}blocked`);
      must(r.error && /Failed to fetch|NetworkError/i.test(r.error), `block: ${JSON.stringify(r)}`);
      await blocked.remove();
      const refused = await page.route(`${api}refused`, { abort: 'ConnectionRefused' });
      r = await get(page, `${api}refused`);
      must(r.error, `abort: ${JSON.stringify(r)}`);
      await refused.remove();
      must(page.problems.length === 0 && page.notes.length >= 2, `blocked requests are notes, not problems (${page.problems.length} problems, ${page.notes.length} notes)`);

      const broken = await page.route(`${api}broken`, () => { throw new Error('handler bug'); });
      r = await get(page, `${api}broken`);
      must(r.error, 'the request fails');
      must(page.problems.some((p) => p.type === 'harness' && /handler bug/.test(p.text)), `a failing handler is reported as "harness": ${JSON.stringify(page.problems)}`);
      await broken.remove();
    }));

    await check('route(): after remove() a request is real again, and a real failure is a problem', () => withPage(browser, {}, fixture('blank.html'), async (page) => {
      const port = await freePort();
      const url = `http://127.0.0.1:${port}/closed`;
      const stub = await page.route(url, { body: 'stubbed' });
      must((await get(page, url)).text === 'stubbed', 'stubbed');
      await stub.remove();
      must(!!(await get(page, url)).error, 'the real request is refused');
      await sleep(100);
      must(page.problems.length === 1 && page.problems[0].type === 'network' && /ERR_CONNECTION_REFUSED/.test(page.problems[0].text), `problems: ${JSON.stringify(page.problems)}`);
    }));

    await check('route() over --http style serving: stub a project file, continue to the real file, setOffline()', async () => {
      const server = await startStaticServer(PROJECT_ROOT);
      try {
        await withPage(browser, {}, `${server.origin}/tools/qa/fixtures/pages/blank.html`, async (page) => {
          const file = '/tools/qa/fixtures/pages/good.html';
          const stub = await page.route(`${server.origin}${file}`, { body: 'stubbed file' });
          must((await get(page, file)).text === 'stubbed file', 'a same-origin file can be stubbed');
          await stub.remove();
          const pass = await page.route(`${server.origin}${file}`, () => 'continue');
          const real = await get(page, file);
          must(real.status === 200 && real.text.includes('QA fixture: good page') && pass.calls.length === 1, `continue: ${JSON.stringify({ status: real.status, calls: pass.calls.length })}`);
          await pass.remove();
          await page.setOffline(true);
          const off = await get(page, file);
          must(!!off.error && page.problems.length === 0, `offline: ${JSON.stringify(off)} problems ${JSON.stringify(page.problems)}`);
          await page.setOffline(false);
          must((await get(page, file)).status === 200, 'online again');
        });
      } finally {
        await server.close();
      }
    });

    await check('problems: console formatting, the record shape, CSP, thrown values, late-handled rejections, eval errors', async () => {
      await withPage(browser, {}, fixture('blank.html'), async (page) => {
        const list = page.problems;
        page.setStep('shape');
        await page.eval(`console.error('count', 3, {a: 1, b: 'x'}, [1, 2, 3], null, undefined, new Error('boom')); 1`);
        await sleep(100);
        const p = page.problems.find((x) => x.type === 'console.error');
        must(/^count 3 \{a: 1, b: x\} \[1, 2, 3\] null undefined Error: boom/.test(p.text), `console.error text: ${p.text}`);
        must(p.step === 'shape' && /^\d{4}-\d\d-\d\dT/.test(p.time) && typeof p.url === 'string' && typeof p.line === 'number', `record shape: ${JSON.stringify(p)}`);
        must(list === page.problems, 'page.problems is the same array over time');
        page.problems.length = 0;

        await page.eval(`setTimeout(() => { Promise.reject('plain string'); }, 0); setTimeout(() => { throw 'thrown string'; }, 0); setTimeout(() => { throw {code: 5}; }, 0); 1`);
        await sleep(300);
        const texts = page.problems.map((x) => `${x.type}: ${x.text}`).sort();
        must(JSON.stringify(texts) === JSON.stringify(['exception: thrown string', 'exception: {code: 5}', 'unhandledrejection: Uncaught (in promise) plain string'].sort()), `thrown values: ${JSON.stringify(texts)}`);
        page.problems.length = 0;

        await page.eval('(() => { const p = Promise.reject(new Error("late")); setTimeout(() => p.catch(() => {}), 40); return 1; })()');
        await sleep(400);
        must(page.problems.length === 0, `a rejection that gets a handler later is not a problem: ${JSON.stringify(page.problems)}`);
        await page.eval('throw new Error("from eval")').catch(() => {});
        await sleep(100);
        must(page.problems.length === 0, 'an exception inside page.eval() is returned to the caller, not recorded as a problem');
      });
      await withPage(browser, {}, `data:text/html,${encodeURIComponent('<!doctype html><meta http-equiv="Content-Security-Policy" content="script-src \'none\'"><title>csp</title><script>window.ran = 1</script>')}`, async (page) => {
        await sleep(200);
        must(page.problems.some((p) => p.type === 'log.error' && /Content Security Policy/.test(p.text)), `CSP violation: ${JSON.stringify(page.problems)}`);
      });
    });

    await check('popups: window.open and target=_blank are recorded and closed', () => withPage(browser, {}, fixture('bad-popup.html'), async (page) => {
      await page.click('qa=open-window');
      await page.click('qa=blank-link');
      await waitUntil(() => page.problems.filter((p) => p.type === 'popup').length >= 2, 8000);
      must(page.problems.filter((p) => p.type === 'popup').length === 2, `popups: ${JSON.stringify(page.problems)}`);
      const open = await waitUntil(async () => {
        const { targetInfos } = await browser.conn.send('Target.getTargets');
        return targetInfos.filter((t) => t.type === 'page' && t.browserContextId === page.contextId).length === 1;
      }, 8000, 200);
      must(open, 'only the main page of the context is left; both new windows were closed');
    }));

    await check('setGeolocation(): the page sees the faked position', () => withPage(browser, {}, fixture('blank.html'), async (page) => {
      await page.setGeolocation({ latitude: 37.5665, longitude: 126.978 });
      const pos = await page.eval(`new Promise((res) => navigator.geolocation.getCurrentPosition((p) => res([p.coords.latitude, p.coords.longitude]), (e) => res('ERR ' + e.message), { timeout: 4000 }))`, { timeout: 8000 });
      must(JSON.stringify(pos) === '[37.5665,126.978]', `position ${JSON.stringify(pos)}`);
    }));

    await check('very large messages: a 5 MB eval result, a 3 MB argument, a screenshot of more than 4 MB', () => withPage(browser, { width: 1200, height: 900 }, null, async (page) => {
      must((await page.eval(`'x'.repeat(5000000)`)).length === 5000000, 'a 5 MB result arrives');
      must((await page.eval((s) => s.length, { args: ['y'.repeat(3000000)] })) === 3000000, 'a 3 MB argument is sent');
      const noise = '<!doctype html><body style="margin:0"><canvas id=c width=1600 height=1600></canvas><script>const x=document.getElementById("c").getContext("2d"),d=x.createImageData(1600,1600);for(let i=0;i<d.data.length;i++)d.data[i]=i%4===3?255:(Math.random()*256)|0;x.putImageData(d,0,0)</script>';
      await page.goto(`data:text/html,${encodeURIComponent(noise)}`);
      const file = path.join(work, `noise-${B}.png`);
      const shot = await page.screenshot(file, { fullPage: true });
      const info = pngInfo(readFileSync(file));
      must(shot.bytes > 4 * 1024 * 1024 && info.width === 1600 && info.height >= 1600 && info.width === shot.width, `${shot.bytes} bytes, ${shot.width}x${shot.height}`);
    }));

    await check('a browser killed from outside makes pending and later calls fail quickly instead of hanging', async () => {
      const doomed = await launch({ browser: B });
      try {
        const page = await doomed.newPage();
        await page.goto(fixture('blank.html'));
        const pending = page.eval('new Promise(() => {})', { timeout: 20000 }).then(() => 'resolved', (e) => e.message);
        await sleep(200);
        doomed.proc.killTreeSync();
        const t0 = Date.now();
        const message = await withTimeout(pending, 12000, 'the pending eval hung after the browser was killed');
        must(Date.now() - t0 < 10000 && /connection|closed|disconnect|crash/i.test(message), `pending call: ${message} after ${Date.now() - t0} ms`);
        await rejects(page.eval('1 + 1', { timeout: 5000 }), /connection|closed|disconnect|crash/i, 'call after the kill');
      } finally {
        await doomed.close();
      }
      must(!isPidAlive(doomed.pid) && !existsSync(doomed.proc.profileDir), 'process gone, profile removed');
    });

    await check('browser.close(): the process ends, the profile folder is removed, a second close() is harmless; kill() too', async () => {
      const first = await launch({ browser: B });
      const dir = first.proc.profileDir;
      must(existsSync(dir) && isPidAlive(first.pid), 'running with a profile');
      await first.newPage();
      await first.close();
      await first.close();
      must(!isPidAlive(first.pid) && !existsSync(dir), `after close: alive ${isPidAlive(first.pid)}, profile exists ${existsSync(dir)}`);
      const second = await launch({ browser: B });
      await second.kill();
      must(!isPidAlive(second.pid) && !existsSync(second.proc.profileDir), 'after kill()');
    });

    await check('three browsers started at once in one process get different profiles and all work', async () => {
      const all = await Promise.all([launch({ browser: B }), launch({ browser: B }), launch({ browser: B })]);
      try {
        const dirs = new Set(all.map((b) => b.proc.profileDir));
        must(dirs.size === 3 && new Set(all.map((b) => b.pid)).size === 3, 'three profiles, three processes');
        const titles = await Promise.all(all.map((b) => withPage(b, {}, fixture('blank.html'), (page) => page.title())));
        must(titles.every((t) => t === 'QA fixture: blank'), `titles ${titles}`);
      } finally {
        await Promise.all(all.map((b) => b.close()));
      }
      must(all.every((b) => !isPidAlive(b.pid) && !existsSync(b.proc.profileDir)), 'all closed and cleaned');
    });

    await check('launch(): extra args are merged, a missing executable and an unknown browser are clear errors', async () => {
      const custom = await launch({ browser: B, args: ['--disable-features=SomethingElse', '--lang=ko-KR', '--remote-debugging-port=9'] });
      try {
        const line = commandLineOf(custom.pid); // what the operating system says the browser was started with
        if (line) {
          const features = line.match(/--disable-features=\S+/g) || [];
          must(features.length === 1 && /Translate/.test(features[0]) && /SomethingElse/.test(features[0]), `one merged --disable-features: ${features}`);
          must(line.includes('--lang=ko-KR') && !line.includes('--remote-debugging-port=9') && line.includes('--remote-debugging-port=0'), 'extra args reach the browser; the port flag cannot be overridden');
          must(line.includes(custom.proc.profileDir), 'the profile is the fresh folder');
        }
        await withPage(custom, {}, fixture('blank.html'), async (page) => must((await page.title()) === 'QA fixture: blank', 'the browser with extra args works'));
      } finally {
        await custom.close();
      }
      await rejects(launch({ browser: 'C:/qa-does-not-exist/browser.exe' }), /Browser executable not found/, 'missing executable');
      await rejects(launch({ browser: 'netscape' }), /Browser executable not found/, 'unknown browser name');
    });

    await check('launch({fakeMedia: true}): getUserMedia() gives a camera and a microphone', async () => {
      const media = await launch({ browser: B, fakeMedia: true });
      try {
        await withPage(media, {}, fixture('blank.html'), async (page) => {
          const tracks = await page.eval(`navigator.mediaDevices.getUserMedia({ video: true, audio: true }).then((s) => s.getTracks().map((t) => t.kind + ':' + t.readyState).sort(), (e) => 'ERR ' + e.name)`, { timeout: 15000 });
          must(JSON.stringify(tracks) === '["audio:live","video:live"]', `tracks ${JSON.stringify(tracks)}`);
        });
      } finally {
        await media.close();
      }
    });
  } finally {
    await browser.close();
  }
}
