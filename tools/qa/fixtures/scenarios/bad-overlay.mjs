/** A click that waits for an overlay to go away, then a click on a button that stays covered. */
export default {
  name: 'bad-overlay',
  url: 'tools/qa/fixtures/pages/bad-overlay.html',
  async run(t) {
    await t.step('click waits until the overlay is gone', async () => {
      await t.page.click('qa=covered-late');
      t.expectEqual(await t.page.text('qa=clicked'), 'covered-late', 'the late button got the click');
    });
    await t.step('click on a covered button must fail', async () => {
      await t.page.click('qa=covered', { timeout: 1500 });
    });
  },
};
