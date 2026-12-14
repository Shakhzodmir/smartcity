/**
 * Chrome DevTools Protocol client and page API for browser tests. No dependencies.
 *
 *   import { launch } from './cdp.mjs';
 *   const browser = await launch({ browser: 'chrome' });      // or 'edge'
 *   const page = await browser.newPage({ width: 1080, height: 1920 });
 *   await page.goto('file:///C:/path/index.html?qa=1');
 *   await page.click('qa=open-dialog');
 *   console.log(page.problems);                               // everything that went wrong
 *   await browser.close();
 *
 * The full API is described in tools/qa/README.md. The code is split over lib/:
 * connection (protocol), launcher (process), page + input + route + problems (the page API).
 */
import { Connection } from './lib/connection.mjs';
import { DEFAULT_PROFILES_DIR, PROJECT_ROOT, resolveBrowser, startBrowserProcess } from './lib/launcher.mjs';
import { Page } from './lib/page.mjs';
import { QaError, sleep } from './lib/util.mjs';

export { Page, QaError, PROJECT_ROOT, DEFAULT_PROFILES_DIR };
export { NON_FAILING_TYPES } from './lib/problems.mjs';

/** A running browser with a fresh profile. Create it with launch(). */
export class Browser {
  /** @type {Map<string, Page>} pages by browser context id */
  #pages = new Map();
  #closing = null;

  constructor({ conn, proc, name, headless, product, userAgent }) {
    this.conn = conn;
    this.proc = proc;
    /** 'chrome', 'edge' or 'custom'. */
    this.name = name;
    this.headless = headless;
    /** For example "Chrome/159.0.8154.58". */
    this.version = product;
    this.userAgent = userAgent;
    conn.on('Target.targetCreated', ({ targetInfo }) => {
      if (targetInfo.type !== 'page') return;
      const page = this.#pages.get(targetInfo.browserContextId);
      // A page target of one of our contexts that is not the main page is a popup.
      if (page && targetInfo.targetId !== page.targetId) page._onPopup(targetInfo);
    });
    conn.on('Target.targetCrashed', ({ targetId }) => {
      for (const page of this.#pages.values()) if (page.targetId === targetId && !page.crashed) page._onCrash();
    });
    conn.on('Target.detachedFromTarget', ({ sessionId }) => {
      for (const page of this.#pages.values()) {
        if (page.sessionId === sessionId && !page.closed && !page.crashed) page._failWaiters(new QaError('the page went away (target detached)', { code: 'closed' }));
      }
    });
  }

  /** Process id of the browser. */
  get pid() {
    return this.proc.pid;
  }

  /** Pages that are open now. */
  get pages() {
    return [...this.#pages.values()];
  }

  /**
   * Open a page in a fresh browser context (cookies, localStorage and cache are never shared).
   * @param {{width?: number, height?: number, dpr?: number, mobile?: boolean, touch?: boolean,
   *   locale?: string, timezone?: string, colorScheme?: 'light' | 'dark', reducedMotion?: boolean | 'reduce' | 'no-preference',
   *   offline?: boolean, userAgent?: string}} [opts]
   * @returns {Promise<Page>}
   */
  async newPage(opts = {}) {
    const options = { width: 1280, height: 800, dpr: 1, mobile: false, touch: false, offline: false, ...opts };
    const { browserContextId } = await this.conn.send('Target.createBrowserContext', { disposeOnDetach: false }, { timeout: 15000 });
    let page;
    try {
      const target = { url: 'about:blank', browserContextId, width: options.width, height: options.height };
      if (!this.headless) target.newWindow = true;
      const { targetId } = await this.conn.send('Target.createTarget', target, { timeout: 15000 });
      const { sessionId } = await this.conn.send('Target.attachToTarget', { targetId, flatten: true }, { timeout: 15000 });
      page = new Page({ browser: this, sessionId, targetId, contextId: browserContextId, options });
      this.#pages.set(browserContextId, page);
      await page._init();
      return page;
    } catch (err) {
      if (page) await page.close().catch(() => {});
      else await this.conn.send('Target.disposeBrowserContext', { browserContextId }, { timeout: 5000 }).catch(() => {});
      throw err;
    }
  }

  /** @internal */
  _forget(page) {
    this.#pages.delete(page.contextId);
  }

  /**
   * Close the browser: Browser.close, then a kill by PID as a backstop, then delete the profile.
   * Safe to call more than once.
   */
  close() {
    this.#closing ??= (async () => {
      if (!this.conn.closed) await this.conn.send('Browser.close', {}, { timeout: 3000 }).catch(() => {});
      await Promise.race([this.proc.exited, sleep(4000)]);
      if (!this.proc.hasExited()) await this.proc.kill(); // backstop: taskkill /PID <pid> /T /F
      this.conn.close();
      await this.proc.removeProfile();
    })();
    return this.#closing;
  }

  /** Stop the browser at once (used when a page hangs). Cleans up like close(). */
  async kill() {
    await this.proc.kill();
    this.conn.close();
    await this.proc.removeProfile();
    this.#closing ??= Promise.resolve();
  }
}

/**
 * Start a browser with a fresh profile and connect to it.
 * @param {{browser?: 'chrome' | 'edge' | string, headless?: boolean, fakeMedia?: boolean,
 *   args?: string[], profilesDir?: string, timeout?: number}} [opts]
 *   `browser` may be 'chrome', 'edge' or the path of an executable. Extra `args` are added to the
 *   command line. Profiles are created in .work/qa/profiles/ unless `profilesDir` says otherwise.
 * @returns {Promise<Browser>}
 */
export async function launch({ browser = 'chrome', headless = true, fakeMedia = false, args = [], profilesDir, timeout = 30000 } = {}) {
  const { name, exe } = resolveBrowser(browser);
  const { proc, wsUrl } = await startBrowserProcess({ exe, name, headless, fakeMedia, args, profilesDir, timeout });
  let conn;
  try {
    conn = await Connection.connect(wsUrl, { timeout: 15000 });
    const version = await conn.send('Browser.getVersion', {}, { timeout: 10000 });
    await conn.send('Target.setDiscoverTargets', { discover: true }, { timeout: 10000 });
    return new Browser({ conn, proc, name, headless, product: version.product, userAgent: version.userAgent });
  } catch (err) {
    conn?.close();
    await proc.kill();
    await proc.removeProfile();
    throw err;
  }
}
