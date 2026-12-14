/** An uncaught exception on load and an unhandled promise rejection on a click. */
export default {
  name: 'bad-throw',
  url: 'tools/qa/fixtures/pages/bad-throw.html',
  async run(t) {
    await t.step('reject a promise', async () => {
      await t.page.click('qa=reject');
      await t.sleep(150); // let the browser report the rejection
    });
  },
};
