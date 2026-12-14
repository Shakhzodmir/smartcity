/** The page runs while(true). Only --timeout can end this run, and it must kill the browser. */
export default {
  name: 'bad-hang',
  url: 'tools/qa/fixtures/pages/bad-hang.html',
  async run(t) {
    await t.step('hang the page', async () => {
      await t.page.click('qa=hang');
    });
  },
};
