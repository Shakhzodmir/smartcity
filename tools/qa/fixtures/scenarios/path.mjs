/** A page whose path has a space and Korean letters, opened with a query and a hash. */
export default {
  name: 'path',
  url: 'tools/qa/fixtures/pages/space dir/한글 폴더/probe page.html?q=한글 검색&n=1#frag-1',
  async run(t) {
    await t.step('url pieces survive', async () => {
      const where = JSON.parse(await t.page.text('qa=where'));
      t.expectEqual([where.q, where.n, where.hash], ['한글 검색', '1', '#frag-1'], 'query and hash');
      t.expectMatch(where.path, 'space dir/한글 폴더/probe page.html', 'path');
      t.expectEqual(await t.page.title(), '경로 시험 페이지', 'Korean title');
    });
    await t.step('click works', async () => {
      await t.page.click('qa=ping');
      t.expectEqual(await t.page.title(), 'pong', 'title after click');
    });
  },
};
