/** Failed expectations: a soft step lets the run go on, a hard step stops it. */
export default {
  name: 'bad-step',
  url: 'tools/qa/fixtures/pages/warn.html',
  async run(t) {
    await t.step('soft failure', async () => {
      t.expectEqual({ a: 1, b: [2, 3] }, { a: 1, b: [2, 4] }, 'deep compare');
    }, { soft: true });
    await t.step('this step still runs', async () => {
      t.expect(true, 'fine');
    });
    await t.step('hard failure', async () => {
      t.expect(false, 'deliberate expectation failure');
    });
    await t.step('never reached', async () => {
      throw new Error('the scenario must stop after a hard failure');
    });
  },
};
