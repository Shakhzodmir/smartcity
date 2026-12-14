/** alert on load, confirm and prompt on a click. Every dialog is recorded and closed; the page never blocks. */
export default {
  name: 'bad-alert',
  url: 'tools/qa/fixtures/pages/bad-alert.html',
  async run(t) {
    await t.step('ask', async () => {
      await t.page.click('qa=ask');
      t.expectEqual(await t.page.text('qa=answer'), 'confirm=true prompt=anon', 'the page went on after the dialogs');
    });
  },
};
