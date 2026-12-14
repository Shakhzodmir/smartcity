/**
 * One browser page in its own browser context (fresh storage), with problem capture.
 * Input methods (click, type, press, swipe, ...) live in input.mjs and are mixed in at the end.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { HELPERS_SOURCE } from './page-scripts.mjs';
import { Problems } from './problems.mjs';
import { Router } from './route.mjs';
import { inputMethods } from './input.mjs';
import { QaError, deferred, errorMessage, pngInfo, sleep, truncate, withTimeout } from './util.mjs';

/** True for a string that is a JS function, so waitFor() runs it instead of using it as a selector. */
const looksLikeFunction = (s) => typeof s === 'string' && /^\s*(async\s+)?(function\b|(\([^)]*\)|[\w$]+)\s*=>)/.test(s);
const TRANSIENT = /Execution context was destroyed|Cannot find context|Inspected target navigated or closed|context with specified id|Execution context is not available/i;

export class Page {
  /**
   * @param {{browser: import('../cdp.mjs').Browser, sessionId: string, targetId: string, contextId: string, options: object}} init
   */
  constructor({ browser, sessionId, targetId, contextId, options }) {
    this.browser = browser;
    this.conn = browser.conn;
    this.sessionId = sessionId;
    this.targetId = targetId;
    this.contextId = contextId;
    this.options = options;
    this.touch = !!(options.touch || options.mobile);
    /** Default timeout (ms) of waits and actions. */
    this.timeout = 15000;
    /** Default timeout (ms) of goto(). */
    this.navigationTimeout = 30000;
    /** Name of the step that is running now; stamped on every problem. */
    this.step = '';
    this.closed = false;
    this.crashed = false;
    this.offline = !!options.offline;
    /** data-qa ids of controls that real input has touched (click, tap, type, ...). */
    this.exercised = new Set();
    this.mouse = { x: 0, y: 0, buttons: 0 };
    this.popups = [];
    /** Called for every JS dialog; return {accept, promptText}. The default accepts. */
    this.dialogHandler = (d) => ({ accept: true, promptText: d.defaultPrompt });
    this.collector = new Problems({ getStep: () => this.step, isOffline: () => this.offline });
    this.router = new Router(this);
    this._url = 'about:blank';
    this._waiters = new Set();
    this._inflight = new Set();
    this._lastNetwork = Date.now();
    this._wire();
  }

  /** Every problem captured so far (see problems.mjs for the types). Same array object over time. */
  get problems() {
    return this.collector.list;
  }

  /** Deliberate events that were not counted (stubbed or blocked requests, offline failures). */
  get notes() {
    return this.collector.notes;
  }

  /** Set the step name that is stamped on new problems. */
  setStep(name) {
    this.step = name || '';
  }

  /** Current URL of the main frame. */
  url() {
    return this._url;
  }

  // ------------------------------------------------------------------ protocol plumbing

  /**
   * Send a DevTools command to this page. Errors name the page URL and the current step.
   * @param {string} method
   * @param {object} [params]
   * @param {{timeout?: number}} [opts]
   */
  async send(method, params = {}, { timeout = 30000 } = {}) {
    if (this.closed) throw new QaError(`${method}: the page was closed`, { code: 'closed' });
    if (this.crashed) throw new QaError(`${method}: the page crashed`, { code: 'closed' });
    try {
      return await this.conn.send(method, params, { sessionId: this.sessionId, timeout });
    } catch (err) {
      if (err instanceof QaError && !err.decorated) {
        err.message = `${err.message} [page ${this._url} | step "${this.step}"]`;
        err.decorated = true;
      }
      throw err;
    }
  }

  /** Build an error that names the operation, the selector, the page URL and the step. */
  fail(op, selector, detail) {
    const target = selector ? `(${JSON.stringify(truncate(selector, 120))})` : '()';
    const err = new QaError(`${op}${target} failed: ${detail} [page ${this._url} | step "${this.step}"]`, { code: 'action' });
    err.decorated = true;
    return err;
  }

  /** An error that goes away by itself while the page navigates. */
  isTransientPageError(err) {
    return err?.code !== 'closed' && TRANSIENT.test(errorMessage(err));
  }

  _wire() {
    const on = (method, fn) => this.conn.on(method, (params, sid) => { if (sid === this.sessionId) fn(params); });
    const c = this.collector;
    on('Runtime.consoleAPICalled', (p) => c.onConsole(p));
    on('Runtime.exceptionThrown', (p) => c.onException(p));
    on('Runtime.exceptionRevoked', (p) => c.onExceptionRevoked(p));
    on('Log.entryAdded', (p) => c.onLog(p.entry));
    on('Network.requestWillBeSent', (p) => {
      c.onRequestWillBeSent(p);
      if (p.type !== 'WebSocket' && p.type !== 'EventSource') this._inflight.add(p.requestId);
      this._lastNetwork = Date.now();
    });
    on('Network.responseReceived', (p) => c.onResponseReceived(p));
    on('Network.loadingFinished', (p) => {
      c.onLoadingFinished(p);
      this._requestDone(p.requestId);
    });
    on('Network.loadingFailed', (p) => {
      c.onLoadingFailed(p);
      this._requestDone(p.requestId);
    });
    on('Page.javascriptDialogOpening', (p) => this._onDialog(p));
    on('Inspector.targetCrashed', () => this._onCrash());
    on('Page.frameNavigated', (p) => {
      if (p.frame.parentId) return;
      this._url = p.frame.url + (p.frame.urlFragment || '');
      this._loaderId = p.frame.loaderId;
    });
    on('Page.navigatedWithinDocument', (p) => { this._url = p.url; });
  }

  _requestDone(id) {
    this._inflight.delete(id);
    this._lastNetwork = Date.now();
  }

  _onDialog(p) {
    this.collector.onDialog(p);
    let decision = { accept: true };
    try { decision = this.dialogHandler(p) || decision; } catch { /* keep the default */ }
    // Answer inside the event handler: the click or eval that opened the dialog cannot return before.
    this.send('Page.handleJavaScriptDialog', {
      accept: p.type === 'beforeunload' ? true : decision.accept !== false,
      promptText: decision.promptText ?? p.defaultPrompt ?? '',
    }, { timeout: 10000 }).catch(() => {});
  }

  _onCrash() {
    this.crashed = true;
    this.collector.onCrash();
    this.conn.rejectSession(this.sessionId, 'the page crashed');
    this._failWaiters(new QaError('the page crashed', { code: 'closed' }));
  }

  /** The browser reports a new window opened by this page (window.open, target=_blank). */
  async _onPopup(info) {
    await sleep(120); // the URL is empty until the first navigation commits
    let url = info.url;
    try { url = (await this.conn.send('Target.getTargetInfo', { targetId: info.targetId }, { timeout: 3000 })).targetInfo.url; } catch { /* keep */ }
    this.popups.push(url);
    this.collector.add({ type: 'popup', text: `a new window or tab was opened${url && url !== 'about:blank' ? `: ${url}` : ''}`, url: url || '' });
    this.conn.send('Target.closeTarget', { targetId: info.targetId }, { timeout: 5000 }).catch(() => {});
  }

  _failWaiters(err) {
    for (const w of this._waiters) w.reject(err);
    this._waiters.clear();
  }

  async _init() {
    const o = this.options;
    const portrait = o.height >= o.width;
    await Promise.all([
      this.send('Page.enable'),
      this.send('Runtime.enable'),
      this.send('Log.enable'),
      this.send('Network.enable'),
      this.send('Inspector.enable'),
      this.send('Page.setLifecycleEventsEnabled', { enabled: true }),
    ]);
    await Promise.all([
      this.send('Emulation.setDeviceMetricsOverride', {
        width: o.width,
        height: o.height,
        deviceScaleFactor: o.dpr,
        mobile: o.mobile,
        screenWidth: o.width,
        screenHeight: o.height,
        screenOrientation: { type: portrait ? 'portraitPrimary' : 'landscapePrimary', angle: portrait ? 0 : 90 },
      }),
      this.send('Emulation.setTouchEmulationEnabled', this.touch ? { enabled: true, maxTouchPoints: 5 } : { enabled: false }),
      this.send('Emulation.setFocusEmulationEnabled', { enabled: true }),
      this.send('Network.setCacheDisabled', { cacheDisabled: true }),
      this.send('Page.addScriptToEvaluateOnNewDocument', { source: HELPERS_SOURCE, runImmediately: true }),
      o.timezone && this.send('Emulation.setTimezoneOverride', { timezoneId: o.timezone }),
      o.locale && this.send('Emulation.setLocaleOverride', { locale: o.locale }),
      (o.userAgent || o.locale) && this.send('Emulation.setUserAgentOverride', {
        userAgent: o.userAgent || this.browser.userAgent,
        ...(o.locale ? { acceptLanguage: o.locale } : {}),
      }),
    ].filter(Boolean));
    await this.emulateMedia({ colorScheme: o.colorScheme, reducedMotion: o.reducedMotion });
    if (this.offline) await this.setOffline(true);
    await this._evaluate(HELPERS_SOURCE, 5000); // the current about:blank document
    await this.send('Page.bringToFront').catch(() => {});
    await this._waitInitialDocument();
  }

  /**
   * Let the initial about:blank finish loading before the first command of the test. On a busy computer
   * a Page.navigate that is sent while it is still pending may never be answered.
   */
  async _waitInitialDocument() {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const state = await this._evaluate('document.readyState', 5000).catch(() => 'complete');
      if (state === 'complete') return;
      await sleep(20);
    }
  }

  // ------------------------------------------------------------------ evaluation

  /**
   * Run JavaScript in the page and return the result by value (promises are awaited).
   * @param {string | Function} expr an expression, or a function (called with opts.args)
   * @param {{args?: any[], timeout?: number}} [opts]
   */
  async eval(expr, { args = [], timeout = this.timeout } = {}) {
    const expression = typeof expr === 'function' ? `(${expr.toString()})(...${JSON.stringify(args)})` : String(expr);
    return this._evaluate(expression, timeout, truncate(String(expr).replace(/\s+/g, ' '), 100));
  }

  async _evaluate(expression, timeout, label = 'expression') {
    let res;
    try {
      res = await this.send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
        userGesture: true,
        allowUnsafeEvalBlockedByCSP: true,
      }, { timeout });
    } catch (err) {
      if (err.code === 'timeout') this.send('Runtime.terminateExecution', {}, { timeout: 3000 }).catch(() => {});
      throw err.code === 'action' ? err : this.fail('eval', label, err.message.replace(/ \[page .*$/, ''));
    }
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw this.fail('eval', label, d.exception?.description || d.exception?.value || d.text);
    }
    return res.result.value;
  }

  /** Call a helper of window.__qa (see page-scripts.mjs) with a timeout. */
  async _callT(timeout, name, ...args) {
    const expression = `window.__qa.${name}(${args.map((a) => JSON.stringify(a)).join(',')})`;
    try {
      return await this._evaluate(expression, timeout, name);
    } catch (err) {
      if (!/__qa/.test(err.message)) throw err;
      await this._evaluate(HELPERS_SOURCE, 5000, 'install helpers'); // a document the injection missed
      return this._evaluate(expression, timeout, name);
    }
  }

  /** Call a helper of window.__qa with the default timeout. */
  call(name, ...args) {
    return this._callT(this.timeout, name, ...args);
  }

  // ------------------------------------------------------------------ navigation

  /** Wait for a lifecycle event ("load", "DOMContentLoaded", "networkIdle") of one loader. */
  _lifecycle(name, timeout, label) {
    const seen = new Set();
    let target = null;
    const d = deferred();
    const waiter = { reject: (e) => d.reject(e) };
    this._waiters.add(waiter);
    const check = () => { if (target !== null && seen.has(target)) d.resolve(); };
    const off = this.conn.on('Page.lifecycleEvent', (p, sid) => {
      if (sid === this.sessionId && p.name === name) { seen.add(p.loaderId); check(); }
    });
    const done = () => { off(); this._waiters.delete(waiter); };
    const promise = withTimeout(d.promise, timeout, `${label} timed out after ${timeout} ms`).finally(done);
    promise.catch(() => {});
    return { promise, setLoader: (id) => { target = id; check(); }, cancel: () => { done(); d.resolve(); } };
  }

  /**
   * Open a URL and wait for it to load.
   * @param {string} url
   * @param {{timeout?: number, waitUntil?: 'load' | 'domcontentloaded' | 'networkidle'}} [opts]
   */
  async goto(url, { timeout = this.navigationTimeout, waitUntil = 'load' } = {}) {
    const name = { load: 'load', domcontentloaded: 'DOMContentLoaded', networkidle: 'networkIdle' }[waitUntil];
    if (!name) throw this.fail('goto', url, `unknown waitUntil "${waitUntil}"`);
    const waiter = this._lifecycle(name, timeout, `goto("${url}") waiting for ${waitUntil}`);
    let nav;
    try {
      nav = await this._navigate(url, timeout);
    } catch (err) {
      waiter.cancel();
      throw this.fail('goto', url, err.message.replace(/ \[page .*$/, ''));
    }
    if (nav.errorText) {
      waiter.cancel();
      throw this.fail('goto', url, `the browser could not open it (${nav.errorText})`);
    }
    if (!nav.loaderId) {
      waiter.cancel(); // same-document navigation (only the #hash changed): no load event follows
      return;
    }
    waiter.setLoader(nav.loaderId);
    try {
      await waiter.promise;
    } catch (err) {
      throw this.fail('goto', url, err.message);
    }
    await this._callT(5000, 'fontsReady', 3000).catch(() => {});
  }

  /**
   * Page.navigate, sent once more when the browser does not answer it. On a computer that runs many
   * browsers at once an answer sometimes stays out for a long time; the second command goes through.
   * The retry is listed in the report (expected events), so it never goes unnoticed.
   */
  async _navigate(url, timeout) {
    const first = Math.min(timeout, 20000);
    try {
      return await this.send('Page.navigate', { url }, { timeout: first });
    } catch (err) {
      if (err.code !== 'timeout') throw err;
      this.collector.note('retry', `Page.navigate did not answer within ${first} ms; it was sent again`);
      return this.send('Page.navigate', { url }, { timeout });
    }
  }

  /** Wait until the document has finished loading (use after a click that navigates). */
  async waitForLoad({ timeout = this.navigationTimeout } = {}) {
    await this.waitFor('() => document.readyState === "complete"', { timeout });
    await this._callT(5000, 'fontsReady', 3000).catch(() => {});
  }

  /** Wait until no request has been in flight for `idleMs`. */
  async waitForNetworkIdle({ idleMs = 500, timeout = this.navigationTimeout } = {}) {
    const deadline = Date.now() + timeout;
    while (this._inflight.size || Date.now() - this._lastNetwork < idleMs) {
      if (Date.now() > deadline) throw this.fail('waitForNetworkIdle', '', `${this._inflight.size} request(s) still running after ${timeout} ms`);
      await sleep(50);
    }
  }

  /** Reload the page and wait for load. */
  async reload({ timeout = this.navigationTimeout } = {}) {
    const before = this._loaderId;
    const waiter = this._lifecycle('load', timeout, 'reload() waiting for load');
    try {
      await this.send('Page.reload', {}, { timeout });
      const deadline = Date.now() + timeout;
      while (this._loaderId === before) {
        if (Date.now() > deadline) throw new QaError('the browser did not start loading again');
        await sleep(20);
      }
    } catch (err) {
      waiter.cancel();
      throw this.fail('reload', '', err.message.replace(/ \[page .*$/, ''));
    }
    waiter.setLoader(this._loaderId);
    try {
      await waiter.promise;
    } catch (err) {
      throw this.fail('reload', '', err.message);
    }
    await this._callT(5000, 'fontsReady', 3000).catch(() => {});
  }

  /** Title of the document. */
  title() {
    return this.eval('document.title');
  }

  // ------------------------------------------------------------------ waiting and queries

  /**
   * Wait for an element or a condition.
   * `what` is a selector ("css", "qa=<data-qa>", "text=Open", "xpath=//a") or a function / function
   * string that returns something truthy.
   * With a selector: {visible: true} waits until it is visible, {visible: false} until it is hidden
   * or gone. Returns facts about the element (or the truthy value).
   * @param {string | Function} what
   * @param {{visible?: boolean, timeout?: number, interval?: number}} [opts]
   */
  async waitFor(what, { visible, timeout = this.timeout, interval = 50 } = {}) {
    const isFn = typeof what === 'function' || looksLikeFunction(what);
    const label = isFn ? truncate(String(what).replace(/\s+/g, ' '), 100) : what;
    const deadline = Date.now() + timeout;
    let last = 'not found';
    for (;;) {
      const left = Math.max(1000, deadline - Date.now());
      try {
        if (isFn) {
          const value = await this._evaluate(`(${what})()`, left, label);
          if (value) return value;
          last = 'the condition is not true yet';
        } else {
          const s = await this._callT(left, 'state', what);
          if (visible === false) {
            if (!s.visibleCount) return true;
            last = `still visible (${s.info.desc})`;
          } else if (visible === true) {
            if (s.visibleCount) return s.info;
            last = s.count ? `found ${s.count} but not visible (${s.info.desc})` : 'not found';
          } else if (s.count) {
            return s.info;
          } else {
            last = 'not found';
          }
        }
      } catch (err) {
        if (!this.isTransientPageError(err)) throw err;
        last = 'the page is navigating';
      }
      if (Date.now() >= deadline) throw this.fail('waitFor', label, `timed out after ${timeout} ms: ${last}`);
      await sleep(interval);
    }
  }

  /** True when at least one element matches. */
  async exists(selector) {
    return (await this.call('count', selector)) > 0;
  }

  /** Number of matching elements. */
  count(selector) {
    return this.call('count', selector);
  }

  /** True when the first matching element is visible. */
  async isVisible(selector) {
    return (await this.call('state', selector)).visibleCount > 0;
  }

  /** Text (innerText) of the first visible match, or null when nothing matches. */
  text(selector) {
    return this.call('text', selector);
  }

  /** Attribute of the first match, or null. */
  attr(selector, name) {
    return this.call('attr', selector, name);
  }

  /** Property of the first match, for example prop(sel, "value") or prop(sel, "checked"). */
  prop(selector, name) {
    return this.call('prop', selector, name);
  }

  /** Bounding box {x, y, width, height, top, left, right, bottom} in viewport pixels, or null. */
  rect(selector) {
    return this.call('rect', selector);
  }

  /** The focused element as {desc, qa, tag, editable}, or null. */
  focused() {
    return this.call('focused');
  }

  /**
   * Wait until no finite CSS animation or transition runs and two animation frames passed.
   * Infinite animations (spinners) are ignored.
   */
  async settle({ timeout = 5000 } = {}) {
    const r = await this._callT(timeout + 5000, 'settle', timeout);
    if (!r.ok) throw this.fail('settle', '', `animations still running after ${timeout} ms: ${r.running.join('; ')}`);
    return { ms: r.ms };
  }

  /** Count animation frames for `ms` milliseconds: {fps, frames, avgFrameMs, p95FrameMs, maxFrameMs, slowFrames}. */
  measureFps(ms = 1000) {
    return this._callT(ms + 5000, 'fps', ms);
  }

  // ------------------------------------------------------------------ screenshots

  /**
   * Save a PNG. Without options: the viewport. selector: that element. clip: {x, y, width, height}
   * in viewport pixels. fullPage: the whole scrollable page.
   * @returns {Promise<{path: string, width: number, height: number, bytes: number}>}
   */
  async screenshot(file, { selector, clip, fullPage = false, timeout = 20000 } = {}) {
    const params = { format: 'png', fromSurface: true };
    if (selector) {
      const r = await this.call('pageRect', selector);
      if (!r) throw this.fail('screenshot', selector, 'no element matches');
      params.clip = { x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.width) + 1, height: Math.ceil(r.height) + 1, scale: 1 };
      params.captureBeyondViewport = true;
    } else if (clip) {
      const [sx, sy] = await this.eval('[window.scrollX, window.scrollY]');
      params.clip = { x: clip.x + sx, y: clip.y + sy, width: clip.width, height: clip.height, scale: 1 };
      params.captureBeyondViewport = true;
    } else if (fullPage) {
      const m = await this.send('Page.getLayoutMetrics');
      const size = m.cssContentSize || m.contentSize;
      params.clip = { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 };
      params.captureBeyondViewport = true;
    }
    const { data } = await this.send('Page.captureScreenshot', params, { timeout });
    const buf = Buffer.from(data, 'base64');
    const abs = path.resolve(file);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, buf);
    return { path: abs, ...(pngInfo(buf) || { width: 0, height: 0 }), bytes: buf.length };
  }

  // ------------------------------------------------------------------ network and environment

  /**
   * Stub or block requests. See route.mjs. Call it before goto() to catch the first requests.
   * @param {string | RegExp | Function} pattern
   * @param {'block' | 'continue' | object | Function} handler
   */
  route(pattern, handler) {
    return this.router.add(pattern, handler);
  }

  /** Go offline or online (requests that fail while offline are not counted as problems). */
  async setOffline(offline) {
    this.offline = !!offline;
    await this.send('Network.emulateNetworkConditions', { offline: !!offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  }

  /** Switch prefers-color-scheme ('light' | 'dark') and prefers-reduced-motion ('reduce' | 'no-preference'). */
  async emulateMedia({ colorScheme, reducedMotion } = {}) {
    const features = [];
    if (colorScheme) features.push({ name: 'prefers-color-scheme', value: colorScheme });
    if (reducedMotion) features.push({ name: 'prefers-reduced-motion', value: reducedMotion === true ? 'reduce' : reducedMotion });
    if (features.length) await this.send('Emulation.setEmulatedMedia', { features });
  }

  /** Allow permissions (for example ['geolocation']) and optionally fake the position. */
  async setGeolocation({ latitude, longitude, accuracy = 10 }) {
    await this.conn.send('Browser.grantPermissions', { permissions: ['geolocation'], browserContextId: this.contextId }, { timeout: 5000 });
    await this.send('Emulation.setGeolocationOverride', { latitude, longitude, accuracy });
  }

  /** Replace the JS dialog policy: fn(dialog) returns {accept, promptText}. */
  onDialog(fn) {
    this.dialogHandler = fn;
  }

  /** Close the page and dispose its browser context (storage is gone). */
  async close() {
    if (this.closed) return;
    this.closed = true;
    this._failWaiters(new QaError('the page was closed', { code: 'closed' }));
    await this.conn.send('Target.closeTarget', { targetId: this.targetId }, { timeout: 5000 }).catch(() => {});
    await this.conn.send('Target.disposeBrowserContext', { browserContextId: this.contextId }, { timeout: 5000 }).catch(() => {});
    this.browser._forget(this);
  }
}

Object.assign(Page.prototype, inputMethods);
