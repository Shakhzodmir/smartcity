/**
 * The working fixture page: every feature of the page API is used here, on a mouse viewport
 * and on a touch viewport. Run with --strict-controls: every control must be covered.
 */
export default {
  name: 'good',
  url: 'tools/qa/fixtures/pages/good.html?qa=1',
  viewports: ['kiosk', 'phone'],

  /** Stub the weather API before the page loads. */
  async setup(t) {
    t.weather = await t.page.route('https://api.aion-demo.test/*', { status: 200, body: { city: 'Seoul', temp: 21 } });
  },

  async run(t) {
    const { page } = t;
    const touch = t.viewport.touch;

    await t.step('page is ready', async () => {
      t.expectEqual(await page.eval('window.__AION.ready'), true, '__AION.ready');
      t.expectEqual(await page.eval('window.__AION.qa'), true, 'qa mode on');
      t.expectEqual(await page.text('qa=title'), 'Fixture app', 'title text');
      await page.settle(); // the title fades in
    });

    await t.step('language switch', async () => {
      await page.activate('qa=lang-ko');
      t.expectEqual(await page.eval('document.documentElement.lang'), 'ko', 'lang attribute');
      t.expectEqual(await page.text('qa=open-dialog'), '대화상자 열기', 'Korean label');
      await page.activate('qa=lang-ru');
      t.expectEqual(await page.text('qa=open-dialog'), 'Открыть диалог', 'Russian label');
      await page.press('l', { modifiers: ['Alt'] }); // shortcut: next language (ru -> en)
      t.expectEqual(await page.eval('window.__AION.state().lang'), 'en', 'Alt+L cycles the language');
      await page.activate('qa=lang-en');
      t.expectEqual(await page.text('qa=open-dialog'), 'Open dialog', 'English label');
    });

    await t.step('dialog moves focus in, traps it, and gives it back', async () => {
      await page.activate('qa=open-dialog');
      await page.waitFor('qa=dialog', { visible: true });
      await page.settle(); // the dialog fades in
      t.expectEqual((await page.focused()).qa, 'dialog-name', 'focus is inside the dialog');
      await page.press('Tab');
      t.expectEqual((await page.focused()).qa, 'dialog-save', 'Tab goes to Save');
      await page.press('Tab');
      t.expectEqual((await page.focused()).qa, 'dialog-close', 'Tab goes to Close');
      await page.press('Tab');
      t.expectEqual((await page.focused()).qa, 'dialog-name', 'Tab wraps inside the dialog');
      await page.press('Tab', { modifiers: ['Shift'] });
      t.expectEqual((await page.focused()).qa, 'dialog-close', 'Shift+Tab wraps backwards');
      await page.press('Escape');
      await page.waitFor('qa=dialog', { visible: false });
      t.expectEqual((await page.focused())?.qa, 'open-dialog', 'focus returns to the opener');
    });

    await t.step('dialog saves a Korean name', async () => {
      await page.activate('qa=open-dialog');
      await page.waitFor('qa=dialog', { visible: true });
      await page.type('qa=dialog-name', '홍길동');
      await page.activate('qa=dialog-save');
      await page.waitFor('qa=dialog', { visible: false });
      t.expectEqual(await page.text('qa=greeting'), 'Hello, 홍길동', 'greeting');
      await page.activate('qa=open-dialog');
      await page.waitFor('qa=dialog', { visible: true });
      await page.activate('qa=dialog-close');
      await page.waitFor('qa=dialog', { visible: false });
    });

    await t.step('text input: ASCII, Korean, shortcuts', async () => {
      await page.type('qa=search', 'seo');
      t.expectEqual(await page.text('qa=search-echo'), 'Found 1 for "seo"', 'ASCII search');
      await page.type('qa=search', '서울', { clear: true });
      t.expectEqual(await page.text('qa=search-echo'), 'Found 2 for "서울"', 'Korean search');
      await page.press('Escape');
      await page.press('k', { modifiers: ['Control'] });
      t.expectEqual((await page.focused()).qa, 'search', 'Ctrl+K focuses the search field');
      t.expectEqual(await page.text('qa=shortcut-log'), 'ctrl+k', 'shortcut log');
      await page.press('Control+Shift+P');
      t.expectEqual(await page.text('qa=shortcut-log'), 'ctrl+shift+p', 'chord in one string');
      await page.press('F2');
      t.expectEqual(await page.text('qa=shortcut-log'), 'F2', 'function key');
    });

    await t.step('hover shows a tooltip', async () => {
      t.expectEqual(await page.isVisible('qa=tooltip'), false, 'tooltip starts hidden');
      await page.hover('qa=hover-card');
      await page.waitFor('qa=tooltip', { visible: true });
      await page.hover('qa=title');
      await page.waitFor('qa=tooltip', { visible: false });
      t.exercise('hover-card'); // hovering is all this control does
    });

    await t.step('tap on touch, click with a mouse', async () => {
      await page.activate('qa=tap-pad');
      t.expectEqual(await page.text('qa=tap-info'), `taps 1 (${touch ? 'touch' : 'mouse'})`, 'pointer type');
      if (touch) {
        await page.tap('qa=tap-pad');
        t.expectEqual(await page.text('qa=tap-info'), 'taps 2 (touch)', 'second tap');
      } else {
        await page.dblclick('qa=tap-pad');
        t.expectEqual(await page.text('qa=tap-info'), 'taps 3 (mouse)', 'double click is two clicks');
      }
    });

    await t.step('mouse wheel', async () => {
      await page.wheel('qa=wheel-box', { dy: 120 });
      t.expectEqual(await page.text('qa=wheel-value'), '120', 'wheel delta');
    });

    await t.step('swipe the carousel, by touch or by mouse drag', async () => {
      await page.swipe({ from: { selector: 'qa=carousel', dx: 100 }, to: { selector: 'qa=carousel', dx: -100 } });
      t.expectEqual(await page.text('qa=carousel-index'), '2 / 3', 'swipe left goes to slide 2');
      await page.swipe({ from: { selector: 'qa=carousel', dx: -100 }, to: { selector: 'qa=carousel', dx: 100 } });
      t.expectEqual(await page.text('qa=carousel-index'), '1 / 3', 'swipe right goes back');
      await page.focus('qa=carousel');
      await page.press('ArrowRight');
      t.expectEqual(await page.text('qa=carousel-index'), '2 / 3', 'arrow key');
    });

    await t.step('drag the level handle with the mouse', async () => {
      const track = await page.rect('qa=drag-track');
      await page.drag('qa=drag-handle', [track.x + track.width * 0.75, track.y + track.height / 2], { steps: 10 });
      const level = await page.eval('window.__AION.state().level');
      t.expect(level > 60 && level < 90, `level ends near 75, got ${level}`);
    });

    await t.step('animations settle, spinner is ignored', async () => {
      await page.activate('qa=toggle-panel');
      const t0 = Date.now();
      const settled = await page.settle();
      t.expect(await page.eval('document.querySelector("[data-qa=panel]").classList.contains("open")'), 'panel is open');
      t.expect(settled.ms >= 0 && Date.now() - t0 < 4000, 'settle returns although the spinner never stops (qa mode pauses it; settle ignores infinite ones anyway)');
      const fps = await page.measureFps(400);
      t.expect(fps.frames > 3, `frames were counted: ${JSON.stringify(fps)}`);
    });

    await t.step('stubbed fetch: 200, delayed, 500, blocked, offline', async () => {
      await page.activate('qa=load-weather');
      await page.waitFor('() => document.querySelector("[data-qa=weather]").textContent === "Seoul 21\\u00B0C"');
      t.expectEqual(t.weather.calls.length, 1, 'the stub was called once');

      const slow = await page.route('https://api.aion-demo.test/*', { status: 200, body: { city: 'Busan', temp: 19 }, delayMs: 400 });
      await page.activate('qa=load-weather');
      t.expectEqual(await page.text('qa=weather'), 'Loading...', 'loading state while the stub waits');
      await page.waitFor('() => document.querySelector("[data-qa=weather]").textContent === "Busan 19\\u00B0C"');
      await slow.remove();

      const broken = await page.route('https://api.aion-demo.test/*', { status: 500, body: 'boom' });
      await page.activate('qa=load-weather');
      await page.waitFor('qa=weather-error', { visible: true });
      t.expectEqual(await page.text('qa=weather-error'), 'Weather unavailable', 'graceful error text');
      await broken.remove();

      const blocked = await page.route('https://api.aion-demo.test/*', 'block');
      await page.activate('qa=load-weather');
      await page.waitFor('qa=weather-error', { visible: true });
      await blocked.remove();

      await t.weather.remove(); // offline: nothing may answer the request
      await page.setOffline(true);
      await page.activate('qa=load-weather');
      await page.waitFor('qa=weather-error', { visible: true });
      await page.setOffline(false);
      t.expectEqual(page.problems.length, 0, 'nothing of this counts as a problem');
      t.expect(page.notes.length >= 3, `the deliberate failures are listed as notes (${page.notes.length})`);
    });

    await t.step('?qa=1 freezes the clock and randomness', async () => {
      t.expectEqual(await page.text('qa=clock'), '09:30', 'frozen clock');
      await page.eval('window.__AION.tick(60000)');
      t.expectEqual(await page.text('qa=clock'), '09:31', 'clock moves only with tick()');
      await page.activate('qa=lucky');
      const first = await page.text('qa=lucky-value');
      await page.reload();
      await page.activate('qa=lucky');
      t.expectEqual(await page.text('qa=lucky-value'), first, 'the same number after a reload');
    });

    await t.step('screenshots: viewport, element, full page', async () => {
      const dpr = t.viewport.dpr;
      const view = await t.shot('viewport');
      t.expectEqual([view.width, view.height], [t.viewport.width * dpr, t.viewport.height * dpr], 'viewport size in device pixels');
      const rect = await page.rect('qa=carousel');
      const el = await t.shot('carousel', { selector: 'qa=carousel' });
      t.expect(Math.abs(el.width - rect.width * dpr) <= 2 * dpr + 1 && Math.abs(el.height - rect.height * dpr) <= 2 * dpr + 1, `element shot ${el.width}x${el.height} matches ${rect.width}x${rect.height} x${dpr}`);
      const full = await t.shot('full', { fullPage: true });
      t.expect(full.height >= view.height, 'full page is at least as tall as the viewport');
      const clip = await t.shot('clip', { clip: { x: 0, y: 0, width: 100, height: 50 } });
      t.expectEqual([clip.width, clip.height], [100 * dpr, 50 * dpr], 'clip size');
    });

    await t.step('reset and the controls list', async () => {
      await page.activate('qa=reset');
      t.expectEqual(await page.text('qa=greeting'), '', 'greeting cleared');
      const list = await t.controls();
      t.expectEqual(list.length, 14, 'controls visible with the dialog closed');
      t.expect(list.every((c) => c.qa), 'every control has a data-qa id');
      const open = list.find((c) => c.qa === 'open-dialog');
      t.expectEqual([open.role, open.name, open.ok44], ['button', 'Open dialog', true], 'open-dialog facts');
    });
  },
};
