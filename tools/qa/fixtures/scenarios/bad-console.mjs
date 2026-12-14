/** A page that calls console.error on load and console.assert on a click. Must fail with both types. */
export default {
  name: 'bad-console',
  url: 'tools/qa/fixtures/pages/bad-console.html',
  async run(t) {
    await t.step('trigger the failed assertion', async () => {
      await t.page.click('qa=log-assert');
    });
  },
};
