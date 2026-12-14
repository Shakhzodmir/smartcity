/** console.warn only: recorded as a warning, never a failure. */
export default {
  name: 'warn',
  url: 'tools/qa/fixtures/pages/warn.html',
  async run(t) {
    await t.step('click', async () => {
      await t.page.click('qa=noop');
    });
  },
};
