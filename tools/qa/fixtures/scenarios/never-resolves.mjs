/** The scenario itself never finishes (a forgotten await). --timeout must cut it off. */
export default {
  name: 'never-resolves',
  url: 'tools/qa/fixtures/pages/warn.html',
  async run(t) {
    await t.step('wait for ever', () => new Promise(() => {}));
  },
};
