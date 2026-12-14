/**
 * TEMPLATE for a scenario of the AION demo. Copy this file (for example to tools/qa/scenarios/home.mjs),
 * rename it, change the ids to the data-qa ids that really exist, and run it:
 *
 *   node tools/qa/run.mjs tools/qa/scenarios/home.mjs --viewport kiosk,phone --browser both --strict-controls
 *
 * The ids below ("language-ko", "stop-search", ...) are examples, not a promise that they exist.
 * Rules of thumb (the details are in tools/qa/README.md):
 *   - one t.step() per thing a user does; a step that throws is shown with a screenshot;
 *   - act with real input (page.activate / type / press / swipe), look with page.text / page.eval;
 *   - use window.__AION only to wait ("ready") and to read state, not to do the thing under test;
 *   - page.activate() taps on touch viewports and clicks on the others, so one scenario fits all.
 */
export default {
  name: 'template',
  url: 'index.html?qa=1', // relative to the project folder; --url replaces it
  viewports: ['kiosk', 'phone'], // used when --viewport is not given
  // page: { locale: 'ko-KR', timezone: 'Asia/Seoul' }, // options of browser.newPage()

  /** Runs before the page is opened: stub the network here, so the first requests are caught. */
  async setup(t) {
    t.weather = await t.page.route('https://api.aion-demo.test/*', { body: { city: 'Seoul', temp: 21 } });
  },

  async run(t) {
    const { page } = t;

    await t.step('the app is ready', async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready, { timeout: 10000 });
      await page.settle(); // wait for the one-shot animations of the first screen
      await t.shot('home');
    });

    await t.step('every language can be selected', async () => {
      for (const lang of ['ko', 'en', 'ru']) {
        await page.activate(`qa=language-${lang}`);
        await page.settle();
        t.expectEqual(await page.attr('html', 'lang'), lang, `the lang attribute after choosing ${lang}`);
      }
    });

    await t.step('search finds a stop', async () => {
      await page.type('qa=stop-search', 'Seoul', { enter: true });
      await page.waitFor('qa=stop-result', { visible: true });
      t.expect((await page.count('qa=stop-result')) > 0, 'at least one result');
    });

    await t.step('the error state is graceful', async () => {
      await t.weather.remove();
      const down = await page.route('https://api.aion-demo.test/*', { status: 500, body: 'down' });
      await page.activate('qa=refresh');
      await page.waitFor('qa=weather-error', { visible: true });
      await down.remove();
      // The 500 above was asked for by this test, so it is not a problem. A real 500 would be.
    });

    // Anything the page printed with console.error, every exception, failed request, alert() and
    // popup is checked automatically after the run. Nothing to write here.
  },
};
