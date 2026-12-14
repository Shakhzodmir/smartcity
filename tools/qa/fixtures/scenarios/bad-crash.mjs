/** The renderer process dies. Reported as a "crash" problem; later calls fail fast instead of hanging. */
export default {
  name: 'bad-crash',
  url: 'tools/qa/fixtures/pages/warn.html',
  async run(t) {
    await t.step('kill the renderer', async () => {
      await t.page.goto('chrome://kill', { timeout: 8000 }).catch(() => {});
      await t.sleep(300);
    });
    await t.step('the next call fails quickly', async () => {
      await t.page.eval('1 + 1');
    });
  },
};
