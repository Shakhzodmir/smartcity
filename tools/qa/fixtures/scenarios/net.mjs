import net from 'node:net';

/** A local TCP port that nothing listens on right now. */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/**
 * Error states on purpose: stubbed 500, blocked request, offline, a POST with a CORS preflight
 * from a file:// page, and one real failure (closed local port) that the test expects.
 */
export default {
  name: 'net',
  url: 'tools/qa/fixtures/pages/net.html',
  async run(t) {
    const { page } = t;
    await t.step('stub: 200 JSON', async () => {
      const ok = await page.route('https://api.aion-demo.test/v1/data', { body: { fine: true } });
      await page.click('qa=call-api');
      await page.waitFor('() => document.querySelector("[data-qa=result]").textContent.startsWith("ok")');
      t.expectEqual(await page.text('qa=result'), 'ok {"fine":true}', 'answer');
      await ok.remove();
    });
    await t.step('stub: 500 is a deliberate error state', async () => {
      const broken = await page.route('https://api.aion-demo.test/v1/data', { status: 500, body: { error: 'x' } });
      await page.click('qa=call-api');
      await page.waitFor('() => document.querySelector("[data-qa=result]").textContent === "error 500"');
      await broken.remove();
    });
    await t.step('stub: block', async () => {
      const blocked = await page.route('https://api.aion-demo.test/v1/data', 'block');
      await page.click('qa=call-api');
      await page.waitFor('() => document.querySelector("[data-qa=result]").textContent === "failed"');
      await blocked.remove();
    });
    await t.step('POST with a preflight, handler sees the Korean body', async () => {
      const save = await page.route('https://api.aion-demo.test/v1/save', (req) => ({ body: { got: req.json(), method: req.method } }));
      await page.click('qa=post-json');
      await page.waitFor('() => document.querySelector("[data-qa=result]").textContent.startsWith("ok")');
      t.expectEqual(await page.text('qa=result'), 'ok {"got":{"hello":"세계"},"method":"POST"}', 'echoed body');
      t.expect(save.preflights >= 1, `the OPTIONS preflight was answered (${save.preflights})`);
      t.expectEqual(save.calls.length, 1, 'one real call');
      await save.remove();
    });
    await t.step('offline', async () => {
      await page.setOffline(true);
      await page.click('qa=call-api');
      await page.waitFor('() => document.querySelector("[data-qa=result]").textContent === "failed"');
      await page.setOffline(false);
    });
    await t.step('a real failure that the test expects', async () => {
      await page.eval(`window.refusedUrl = "http://127.0.0.1:${await freePort()}/closed"`);
      await page.click('qa=call-refused');
      await page.waitFor('() => document.querySelector("[data-qa=result]").textContent === "failed"');
      t.expectProblem(/ERR_CONNECTION_REFUSED/);
    });
  },
};
