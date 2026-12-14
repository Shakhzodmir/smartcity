/** A missing image (always) and a missing JSON file (fetch). file:// -> "network", --http -> "http" 404. */
export default {
  name: 'bad-404',
  url: 'tools/qa/fixtures/pages/bad-404.html',
  async run(t) {
    await t.step('fetch a missing file', async () => {
      await t.page.click('qa=fetch-missing');
      await t.page.waitFor('() => document.querySelector("[data-qa=result]").textContent !== ""');
    });
  },
};
