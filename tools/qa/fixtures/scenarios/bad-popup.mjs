/** window.open() and a target=_blank link: both are reported and the new windows are closed. */
export default {
  name: 'bad-popup',
  url: 'tools/qa/fixtures/pages/bad-popup.html',
  async run(t) {
    await t.step('open windows', async () => {
      await t.page.click('qa=open-window');
      await t.page.click('qa=blank-link');
      await t.sleep(400);
    });
  },
};
