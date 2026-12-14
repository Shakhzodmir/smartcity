/**
 * Selftest part 2a: the page API used directly (cdp.mjs) in one browser. Queries and selectors,
 * emulation, input, dialogs, settle(), error messages, evaluation limits.
 */
import path from 'node:path';
import { PROJECT_ROOT, launch } from '../cdp.mjs';
import { startStaticServer } from '../lib/server.mjs';
import { withTimeout } from '../lib/util.mjs';
import { fixture, freePort, isPidAlive, must, withPage } from './harness.mjs';

/** The promise must reject with a message that matches `pattern`; returns the error. */
export async function rejects(promise, pattern, what) {
  try {
    await promise;
  } catch (err) {
    must(pattern.test(err.message), `${what}: wrong message: ${err.message}`);
    return err;
  }
  throw new Error(`${what}: did not fail`);
}

export async function apiPageTests({ results, browserName, work }) {
  const B = browserName;
  let browser;
  try {
    browser = await launch({ browser: B });
  } catch (err) {
    results.add('api', B, 'launch the browser', false, err.message);
    return;
  }
  const check = (name, fn) => results.check('api', B, name, () => withTimeout(Promise.resolve().then(fn), 90000, `test did not finish within 90 s: ${name}`));
  const mouse = { width: 1280, height: 900 };

  try {
    await check('launch(): version, pid and a fresh profile folder inside .work/qa/profiles', async () => {
      must(browser.name === B && /^(Chrome|Edg)\/\d+\./.test(browser.version), `name ${browser.name}, version ${browser.version}`);
      must(isPidAlive(browser.pid) && /Mozilla\/5\.0/.test(browser.userAgent), 'pid and user agent');
      const dir = browser.proc.profileDir;
      must(/[\\/]\.work[\\/]qa[\\/]profiles[\\/]\d{8}-\d{6}-\d+-[0-9a-f]{6}$/.test(dir), `profile ${dir}`);
    });

    await check('queries: eval forms, text, attr, prop, rect, exists, isVisible, focused', () => withPage(browser, mouse, fixture('good.html?qa=1'), async (page) => {
      must((await page.title()) === 'QA fixture: good page' && page.url().endsWith('/good.html?qa=1'), `title/url: ${page.url()}`);
      must((await page.eval('1 + 1')) === 2 && (await page.eval(() => document.title)) === 'QA fixture: good page', 'eval of an expression and of a function');
      must((await page.eval((a, b) => a + b, { args: [2, 3] })) === 5 && (await page.eval('Promise.resolve(7)')) === 7, 'eval with args, and awaited promises');
      must((await page.text('qa=title')) === 'Fixture app' && (await page.text('qa=nope')) === null, 'text');
      must((await page.attr('qa=lang-ko', 'data-lang')) === 'ko' && (await page.attr('qa=lang-ko', 'nope')) === null, 'attr');
      must((await page.prop('qa=search', 'type')) === 'search', 'prop');
      const r = await page.rect('qa=title');
      must(r.width > 0 && r.height > 0 && 'x' in r && 'y' in r && (await page.rect('qa=nope')) === null, `rect ${JSON.stringify(r)}`);
      must((await page.exists('qa=title')) && !(await page.exists('qa=nope')), 'exists');
      await page.settle(); // the title fades in; an element at opacity 0 is not visible
      must((await page.isVisible('qa=title')) && !(await page.isVisible('qa=dialog')) && (await page.count('qa=dialog')) === 1, 'isVisible: a hidden element exists but is not visible');
      await page.focus('qa=search');
      const f = await page.focused();
      must(f.qa === 'search' && f.editable === true, `focused ${JSON.stringify(f)}`);
    }));

    await check('selectors: css, qa=, css=, text= (substring, exact, case-insensitive), xpath=', () => withPage(browser, mouse, fixture('good.html?qa=1'), async (page) => {
      const n = (sel) => page.count(sel);
      must((await n('[data-qa=reset]')) === 1 && (await n('qa=reset')) === 1 && (await n('css=button[data-qa=reset]')) === 1, 'css, qa= and css=');
      must((await n('css=button[data-lang]')) === 3 && (await n('xpath=//button[@data-qa="reset"]')) === 1 && (await n('xpath=//button[@data-lang]')) === 3, 'xpath');
      must((await n('text=Open dialog')) === 1 && (await n('text="Open dialog"')) === 1 && (await n('text=open DIALOG')) === 1, 'text= forms');
      must((await n('text="Open"')) === 0 && (await n('text=No such words anywhere')) === 0, 'exact text does not match a part; unknown text is 0');
      must((await page.text('text=Fixture')) === 'Fixture app', 'text= finds the innermost element');
      await rejects(page.count(''), /selector must be a non-empty string/, 'empty selector');
      await rejects(page.count('xpath=//['), /count\(\)? ?failed|failed:.*(xpath|expression|invalid)/i, 'broken xpath');
    }));

    await check('waitFor(): selector, function, function string, visible true/false, clear timeout messages', () => withPage(browser, mouse, fixture('good.html?qa=1'), async (page) => {
      must((await page.waitFor('qa=title')).desc, 'selector returns facts about the element');
      must(await page.waitFor(() => document.readyState === 'complete'), 'function');
      must(await page.waitFor('() => document.title.length > 3'), 'function string');
      must((await page.waitFor('qa=dialog', { visible: false })) === true, 'hidden elements satisfy visible:false at once');
      await rejects(page.waitFor('qa=dialog', { visible: true, timeout: 400 }), /waitFor\("qa=dialog"\) failed: timed out after 400 ms: found 1 but not visible/, 'visible:true on a hidden element');
      await rejects(page.waitFor('qa=missing', { timeout: 300 }), /waitFor\("qa=missing"\) failed: timed out after 300 ms: not found/, 'missing element');
      await rejects(page.waitFor('() => false', { timeout: 300 }), /timed out after 300 ms: the condition is not true yet/, 'false condition');
      page.timeout = 350;
      const t0 = Date.now();
      await rejects(page.click('qa=nope'), /waited 350 ms/, 'page.timeout is the default');
      must(Date.now() - t0 < 3000, 'the default timeout was honoured');
    }));

    await check('every page has its own storage: localStorage and cookies are never shared (file:// and http://)', async () => {
      const server = await startStaticServer(PROJECT_ROOT);
      try {
        for (const [kind, url] of [['file', fixture('storage.html')], ['http', `${server.origin}/tools/qa/fixtures/pages/storage.html`]]) {
          const cookies = kind === 'http'; // Chrome keeps no cookies for file:// pages
          const a = await browser.newPage();
          const b = await browser.newPage();
          try {
            await a.goto(url);
            await b.goto(url);
            await a.click('qa=store');
            must((await a.text('qa=stored')) === 'secret' && (!cookies || (await a.eval('document.cookie')) === 'qa=1'), `${kind}: page A stored its values (cookie "${await a.eval('document.cookie')}")`);
            await b.reload();
            must((await b.text('qa=stored')) === 'null' && (await b.eval('document.cookie')) === '', `${kind}: page B sees "${await b.text('qa=stored')}" / "${await b.eval('document.cookie')}"`);
            await a.reload();
            must((await a.text('qa=stored')) === 'secret', `${kind}: page A keeps its storage over a reload`);
          } finally {
            await a.close();
            await b.close();
          }
          await withPage(browser, {}, url, async (c) => must((await c.text('qa=stored')) === 'null', `${kind}: a page opened after A was closed starts clean`));
        }
      } finally {
        await server.close();
      }
    });

    await check('emulation: locale, time zone, colour scheme and reduced motion (and switching them later)', () => withPage(browser, { locale: 'ko-KR', timezone: 'Asia/Seoul', colorScheme: 'dark', reducedMotion: true }, fixture('blank.html'), async (page) => {
      const facts = () => page.eval(() => ({
        language: navigator.language,
        languages: navigator.languages,
        intl: Intl.DateTimeFormat().resolvedOptions().locale,
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        hour: new Date(Date.UTC(2026, 0, 15, 0, 30)).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        dark: matchMedia('(prefers-color-scheme: dark)').matches,
        reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
      }));
      const f = await facts();
      must(f.language === 'ko-KR' && f.languages[0] === 'ko-KR' && f.intl === 'ko-KR', `locale: ${JSON.stringify(f)}`);
      must(f.zone === 'Asia/Seoul' && f.hour === '09:30', `time zone: ${JSON.stringify(f)}`);
      must(f.dark === true && f.reduce === true, `media: ${JSON.stringify(f)}`);
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
      const g = await facts();
      must(g.dark === false && g.reduce === false, `after emulateMedia: ${JSON.stringify(g)}`);
    }));

    await check('emulation: phone (width, dpr 3, mobile, touch) versus desktop; tap and touch swipe need touch', async () => {
      const probe = () => ({
        w: innerWidth, h: innerHeight, dpr: devicePixelRatio, points: navigator.maxTouchPoints, coarse: matchMedia('(pointer: coarse)').matches,
        fine: matchMedia('(pointer: fine)').matches, touchEvents: 'ontouchstart' in window,
      });
      await withPage(browser, { width: 390, height: 844, dpr: 3, mobile: true, touch: true }, fixture('good.html'), async (page) => {
        const f = await page.eval(probe);
        must(f.w === 390 && f.h === 844 && f.dpr === 3 && f.points > 0 && f.coarse && f.touchEvents, `phone: ${JSON.stringify(f)}`);
        const shot = await page.screenshot(path.join(work, `phone-${B}.png`));
        must(shot.width === 1170 && shot.height === 2532, `phone screenshot ${shot.width}x${shot.height}`);
      });
      await withPage(browser, { width: 1000, height: 700 }, fixture('blank.html'), async (page) => {
        const f = await page.eval(probe);
        must(f.w === 1000 && f.h === 700 && f.dpr === 1 && f.points === 0 && f.fine && !f.touchEvents, `desktop: ${JSON.stringify(f)}`);
        await rejects(page.tap('qa=noop'), /no touch support/, 'tap on a mouse page');
        await rejects(page.swipe({ from: [10, 10], to: [50, 50], touch: true }), /touch swipe needs a touch page/, 'touch swipe on a mouse page');
      });
    });

    await check('emulation: userAgent override', () => withPage(browser, { userAgent: 'QA-Agent/1.0 (selftest)' }, fixture('blank.html'), async (page) => {
      must((await page.eval('navigator.userAgent')) === 'QA-Agent/1.0 (selftest)', await page.eval('navigator.userAgent'));
    }));

    await check('settle(): ignores an endless spinner, waits for finite animations, names a long one', () => withPage(browser, mouse, fixture('good.html'), async (page) => {
      const endless = await page.eval('document.getAnimations().filter((a) => a.effect.getComputedTiming().iterations === Infinity && a.playState === "running").length');
      must(endless >= 1, 'without ?qa=1 the spinner keeps running');
      const t0 = Date.now();
      await page.settle();
      must(Date.now() - t0 < 3000, `settle took ${Date.now() - t0} ms although only the spinner runs`);
      await page.eval(`(() => {
        const s = document.createElement('style');
        s.textContent = '@keyframes qa-slow { to { opacity: .5; } } #slow { animation: qa-slow 30s; }';
        document.head.append(s);
        const d = document.createElement('div');
        d.id = 'slow';
        d.textContent = 'slow';
        document.body.append(d);
      })()`);
      await rejects(page.settle({ timeout: 700 }), /animations still running after 700 ms: .*qa-slow/, 'a long finite animation');
    }));

    await check('errors name the operation, selector, page URL and step', () => withPage(browser, mouse, fixture('controls.html'), async (page) => {
      page.setStep('my step');
      const e = await rejects(page.click('qa=nope', { timeout: 300 }), /click\("qa=nope"\) failed: no element matches \(waited 300 ms\)/, 'missing element');
      must(e.message.includes('controls.html') && e.message.includes('step "my step"'), `URL and step: ${e.message}`);
      await rejects(page.click('qa=disabled-one', { timeout: 300 }), /click\("qa=disabled-one"\) failed: <button[^>]*> is disabled/, 'disabled button');
      await rejects(page.click('qa=hidden-one', { timeout: 300 }), /is not visible/, 'hidden button');
      await rejects(page.type('qa=nope', 'x', { timeout: 300 }), /type\("qa=nope"\) failed: no element matches/, 'type into nothing');
      await rejects(page.hover('qa=nope', { timeout: 300 }), /hover\("qa=nope"\) failed/, 'hover over nothing');
      await rejects(page.press('NoSuchKey'), /Unknown key "NoSuchKey"/, 'unknown key');
      await rejects(page.eval('throw new Error("deliberate")'), /eval\(.*\) failed: Error: deliberate/, 'eval that throws');
      await rejects(page.eval('this is not javascript'), /SyntaxError/, 'eval with a syntax error');
      await rejects(page.screenshot(path.join(work, 'none.png'), { selector: 'qa=nope' }), /screenshot\("qa=nope"\) failed: no element matches/, 'screenshot of nothing');
      await rejects(page.goto('file:///C:/qa-does-not-exist/nothing.html'), /goto\("file:\/\/\/C:\/qa-does-not-exist\/nothing\.html"\) failed: the browser could not open it \(net::ERR_FILE_NOT_FOUND\)/, 'goto a missing file');
      const port = await freePort();
      await rejects(page.goto(`http://127.0.0.1:${port}/`), /goto\(.*\) failed: the browser could not open it \(net::ERR_CONNECTION_REFUSED\)/, 'goto a closed port');
      must((await page.eval('1 + 1')) === 2, 'the page is still usable after failed navigations');
    }));

    await check('eval(): an endless loop and a never-resolving promise are cut off; the page stays usable', () => withPage(browser, mouse, fixture('blank.html'), async (page) => {
      const t0 = Date.now();
      await rejects(page.eval('while (true) {}', { timeout: 600 }), /timed out after 600 ms/, 'endless loop');
      must(Date.now() - t0 < 4000, `took ${Date.now() - t0} ms`);
      must((await page.eval('1 + 1', { timeout: 5000 })) === 2, 'the page answers after the loop was terminated');
      await rejects(page.eval('new Promise(() => {})', { timeout: 400 }), /timed out after 400 ms/, 'pending promise');
      must((await page.eval('2 + 2')) === 4, 'the page answers after the pending promise');
    }));

    await check('dialogs: recorded and answered inside the event; onDialog() changes the answer', () => withPage(browser, {}, fixture('bad-alert.html'), async (page) => {
      const dialogs = () => page.problems.filter((p) => p.type === 'dialog');
      must(dialogs().length === 1 && /^alert: deliberate alert on load/.test(dialogs()[0].text), `alert on load: ${JSON.stringify(dialogs())}`);
      await page.click('qa=ask');
      must((await page.text('qa=answer')) === 'confirm=true prompt=anon', 'the default accepts and keeps the default prompt text');
      page.onDialog((d) => ({ accept: d.type !== 'confirm', promptText: 'Kim' }));
      await page.click('qa=ask');
      must((await page.text('qa=answer')) === 'confirm=false prompt=Kim', `custom policy: ${await page.text('qa=answer')}`);
      page.onDialog(() => ({ accept: false }));
      await page.click('qa=ask');
      must((await page.text('qa=answer')) === 'confirm=false prompt=null', `dismiss all: ${await page.text('qa=answer')}`);
      must(dialogs().length === 7, `7 dialogs recorded, got ${dialogs().length}`);
    }));

    await check('beforeunload: accepted and recorded, goto() and reload() never hang', () => withPage(browser, {}, fixture('unload.html'), async (page) => {
      const unloads = () => page.problems.filter((p) => p.type === 'dialog' && /^beforeunload/.test(p.text)).length;
      await page.click('qa=touch-me'); // the browser shows the dialog only after a user gesture
      const t0 = Date.now();
      await page.goto(fixture('blank.html'), { timeout: 10000 });
      must(Date.now() - t0 < 8000 && unloads() === 1, `goto: ${Date.now() - t0} ms, ${unloads()} dialog(s)`);
      await page.goto(fixture('unload.html'));
      await page.click('qa=touch-me');
      await page.reload({ timeout: 10000 });
      must(unloads() === 2, `reload: ${unloads()} dialog(s) in total`);
    }));

    await check('drag: HTML5 drag and drop, a mouse drag of a slider, a mouse swipe', async () => {
      await withPage(browser, {}, fixture('dnd.html'), async (page) => {
        await page.drag('qa=dnd-source', 'qa=dnd-target', { html5: true });
        must((await page.text('qa=dnd-log')) === 'dragstart | drop:payload', `log: ${await page.text('qa=dnd-log')}`);
      });
      await withPage(browser, mouse, fixture('good.html?qa=1'), async (page) => {
        const track = await page.rect('qa=drag-track');
        await page.drag('qa=drag-handle', [track.x + track.width * 0.5, track.y + track.height / 2], { steps: 6 });
        const level = await page.eval('window.__AION.state().level');
        must(level > 40 && level < 60, `slider level ${level}`);
        await page.swipe({ from: { selector: 'qa=carousel', dx: 100 }, to: { selector: 'qa=carousel', dx: -100 }, touch: false });
        must((await page.text('qa=carousel-index')) === '2 / 3', 'mouse swipe moved the carousel');
      });
    });

    await check('type() and press(): ASCII, Korean, emoji, newline, clear, enter, chords, editing keys', async () => {
      await withPage(browser, mouse, fixture('controls.html'), async (page) => {
        await page.type('qa=input-one', 'Hello, 세계 😀!');
        must((await page.prop('qa=input-one', 'value')) === 'Hello, 세계 😀!', `typed: ${await page.prop('qa=input-one', 'value')}`);
        await page.press('Backspace');
        must((await page.prop('qa=input-one', 'value')) === 'Hello, 세계 😀', 'Backspace');
        await page.type('qa=input-one', 'ABC', { clear: true });
        must((await page.prop('qa=input-one', 'value')) === 'ABC', 'clear:true replaces the content');
        await page.press('Control+a');
        await page.press('Backspace');
        must((await page.prop('qa=input-one', 'value')) === '', 'Control+A then Backspace empties the field');
        await page.type('qa=input-one', 'xyz');
        await page.press('Home');
        await page.press('Shift+End');
        await page.press('Delete');
        must((await page.prop('qa=input-one', 'value')) === '', 'Home, Shift+End, Delete');
        await page.type('qa=area-one', 'line1\nline2');
        must((await page.prop('qa=area-one', 'value')) === 'line1\nline2', 'a newline in a textarea');
      });
      const inline = `data:text/html,${encodeURIComponent('<!doctype html><input id=i><script>i.addEventListener("keydown", (e) => { document.title = e.key; })</script>')}`;
      await withPage(browser, mouse, inline, async (page) => {
        await page.type('#i', 'x', { enter: true });
        must((await page.title()) === 'Enter' && (await page.prop('#i', 'value')) === 'x', `title ${await page.title()}`);
      });
    });

    await check('two pages of one browser keep their own size, pixel ratio and state, and run at the same time', async () => {
      const url = fixture('storage.html');
      const [a, b] = await Promise.all([browser.newPage({ width: 500, height: 400 }), browser.newPage({ width: 900, height: 700, dpr: 2 })]);
      try {
        await Promise.all([a.goto(url), b.goto(url)]);
        const sizes = await Promise.all([a.eval('[innerWidth, innerHeight, devicePixelRatio]'), b.eval('[innerWidth, innerHeight, devicePixelRatio]')]);
        must(JSON.stringify(sizes) === '[[500,400,1],[900,700,2]]', JSON.stringify(sizes));
        await Promise.all([a.click('qa=store'), b.text('qa=stored')]); // two pages work at the same time
        must((await a.text('qa=stored')) === 'secret' && (await b.text('qa=stored')) === 'null', 'only page A stored something');
      } finally {
        await Promise.all([a.close(), b.close()]);
      }
    });

    await check('reload(), waitForLoad(), waitForNetworkIdle() and a #hash-only goto()', () => withPage(browser, mouse, fixture('good.html?qa=1'), async (page) => {
      await page.eval('window.marker = 1');
      await page.reload();
      must((await page.eval('window.marker')) === undefined && page.url().endsWith('/good.html?qa=1'), `after reload: ${page.url()}`);
      await page.waitForNetworkIdle({ idleMs: 200, timeout: 5000 });
      await page.waitForLoad();
      await page.goto(`${fixture('good.html?qa=1')}#section`);
      await page.waitFor(() => location.hash === '#section');
      must(page.url().endsWith('#section') && (await page.eval('window.__AION.ready')) === true, `hash goto: ${page.url()}`);
    }));

    await check('page.close(): the context is disposed, later calls fail clearly, closing twice is fine', async () => {
      const page = await browser.newPage();
      await page.goto(fixture('blank.html'));
      const before = browser.pages.length;
      await page.close();
      await page.close();
      must(browser.pages.length === before - 1, 'the browser forgot the page');
      await rejects(page.eval('1'), /the page was closed/, 'eval after close');
      const { targetInfos } = await browser.conn.send('Target.getTargets');
      must(!targetInfos.some((t) => t.browserContextId === page.contextId), 'no target of that context is left');
      const { browserContextIds } = await browser.conn.send('Target.getBrowserContexts');
      must(!browserContextIds.includes(page.contextId), 'the browser context was disposed');
    });
  } finally {
    await browser.close();
  }
}
