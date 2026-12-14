/**
 * Network stubbing with the DevTools "Fetch" domain.
 *
 *   await page.route('https://api.example.test/*', {status: 200, body: {temp: 21}});
 *   await page.route(/\/weather/, (req) => ({status: 500, delayMs: 300}));
 *   await page.route('analytics', 'block');
 *
 * Works for pages opened from file:// (origin "null"): permissive CORS headers are added to
 * every stubbed answer and CORS preflight requests (OPTIONS) are answered automatically.
 * Only http:// and https:// requests are intercepted. Chromium does not offer file:// subresources
 * (images, scripts, fetches of the page's own files) to DevTools, so a page opened from file:// can
 * stub its API calls but not its own files. Use run.mjs --http to serve the project over
 * 127.0.0.1 when the project's own files must be stubbed too.
 */
import { QaError, escapeRegExp, sleep } from './util.mjs';

const CORS_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD';
const ABORT_REASONS = new Set(['Failed', 'Aborted', 'TimedOut', 'AccessDenied', 'ConnectionClosed', 'ConnectionReset', 'ConnectionRefused', 'ConnectionAborted', 'ConnectionFailed', 'NameNotResolved', 'InternetDisconnected', 'AddressUnreachable', 'BlockedByClient', 'BlockedByResponse']);

/** Case-insensitive header lookup in a plain object. */
function header(headers, name) {
  const key = Object.keys(headers || {}).find((k) => k.toLowerCase() === name);
  return key ? headers[key] : undefined;
}

/**
 * Turn a route pattern into a test function over the request URL.
 * A string without * matches when the URL contains it; with * the whole URL must match.
 * @param {string | RegExp | ((url: string, request: object) => boolean)} pattern
 */
export function makeMatcher(pattern) {
  if (pattern instanceof RegExp) {
    return (url) => {
      pattern.lastIndex = 0;
      return pattern.test(url);
    };
  }
  if (typeof pattern === 'function') return pattern;
  if (typeof pattern === 'string' && pattern) {
    if (!pattern.includes('*')) return (url) => url.includes(pattern);
    const re = new RegExp(`^${pattern.split('*').map(escapeRegExp).join('.*')}$`, 's');
    return (url) => re.test(url);
  }
  throw new QaError('route(): the pattern must be a non-empty string, a RegExp or a function');
}

/** Permissive CORS headers for one request. */
export function corsHeaders(requestHeaders) {
  const origin = header(requestHeaders, 'origin');
  const out = {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': CORS_METHODS,
    'Access-Control-Allow-Headers': header(requestHeaders, 'access-control-request-headers') || '*',
    'Access-Control-Expose-Headers': '*',
    'Access-Control-Max-Age': '600',
    'Timing-Allow-Origin': '*',
  };
  if (origin) {
    out['Access-Control-Allow-Credentials'] = 'true';
    out.Vary = 'Origin';
  }
  return out;
}

/** The routes of one page. */
export class Router {
  /** @param {import('./page.mjs').Page} page */
  constructor(page) {
    this.page = page;
    this.routes = [];
    page.conn.on('Fetch.requestPaused', (params, sessionId) => {
      if (sessionId === page.sessionId) this.#handle(params).catch(() => { /* page closed meanwhile */ });
    });
  }

  /**
   * Add a route. The newest matching route wins.
   * @returns {Promise<{calls: object[], remove: () => Promise<void>}>} `calls` lists every request that matched
   */
  async add(pattern, spec) {
    if (spec === undefined) throw new QaError('route(pattern, handler): the second argument is missing');
    const route = { pattern, match: makeMatcher(pattern), spec, calls: [], preflights: 0 };
    this.routes.push(route);
    await this.#refresh();
    return {
      calls: route.calls,
      get preflights() { return route.preflights; },
      remove: async () => {
        this.routes = this.routes.filter((r) => r !== route);
        await this.#refresh();
      },
    };
  }

  async #refresh() {
    if (!this.routes.length) {
      await this.page.send('Fetch.disable').catch(() => {});
      return;
    }
    await this.page.send('Fetch.enable', { patterns: [{ urlPattern: 'http://*' }, { urlPattern: 'https://*' }] });
  }

  async #handle(params) {
    const { requestId, request, networkId, resourceType } = params;
    const route = [...this.routes].reverse().find((r) => {
      try { return r.match(request.url, request); } catch { return false; }
    });
    if (!route) return this.#send('Fetch.continueRequest', { requestId });

    const preflight = request.method === 'OPTIONS' && header(request.headers, 'access-control-request-method') !== undefined;
    if (preflight) {
      route.preflights++;
      const blocked = route.spec === 'block' || (route.spec && typeof route.spec === 'object' && route.spec.abort);
      if (blocked) {
        this.page.collector.markPreflight(request.url);
        return this.#abort(requestId, networkId, 'BlockedByClient');
      }
      this.page.collector.markExpected(networkId);
      this.page.collector.markPreflight(request.url);
      return this.#send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 204,
        responseHeaders: Object.entries(corsHeaders(request.headers)).map(([name, value]) => ({ name, value })),
      });
    }

    const req = {
      url: request.url,
      method: request.method,
      headers: request.headers,
      postData: request.postData,
      resourceType,
      json: () => JSON.parse(request.postData ?? 'null'),
    };
    route.calls.push({ url: req.url, method: req.method, headers: req.headers, postData: req.postData, resourceType, time: new Date().toISOString() });

    let answer = route.spec;
    try {
      if (typeof answer === 'function') answer = await answer(req);
    } catch (err) {
      this.page.collector.add({ type: 'harness', text: `route handler for ${String(route.pattern)} threw: ${err?.message || err}`, url: req.url });
      return this.#abort(requestId, networkId, 'Failed');
    }

    if (answer === undefined || answer === null || answer === 'continue') return this.#send('Fetch.continueRequest', { requestId });
    if (answer === 'block') return this.#abort(requestId, networkId, 'BlockedByClient');
    if (typeof answer === 'string') answer = { body: answer };
    if (answer.abort || answer.error) {
      const reason = ABORT_REASONS.has(answer.abort) ? answer.abort : ABORT_REASONS.has(answer.error) ? answer.error : 'Failed';
      return this.#abort(requestId, networkId, reason);
    }
    if (answer.delayMs) await sleep(answer.delayMs);
    this.page.collector.markExpected(networkId);
    try {
      await this.#fulfill(requestId, req, answer);
    } catch (err) {
      this.page.collector.add({ type: 'harness', text: `route answer for ${String(route.pattern)} was rejected by the browser: ${err?.message || err}`, url: req.url });
      await this.#abort(requestId, networkId, 'Failed');
    }
  }

  async #fulfill(requestId, req, answer) {
    const headers = corsHeaders(req.headers);
    let body = answer.json !== undefined ? answer.json : answer.body ?? '';
    let contentType;
    if (typeof body === 'string') {
      contentType = /^\s*[[{]/.test(body) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8';
    } else if (!Buffer.isBuffer(body) && !(body instanceof Uint8Array)) {
      body = JSON.stringify(body);
      contentType = 'application/json; charset=utf-8';
    }
    for (const [name, value] of Object.entries(answer.headers || {})) {
      for (const existing of Object.keys(headers)) if (existing.toLowerCase() === name.toLowerCase()) delete headers[existing];
      headers[name] = String(value);
    }
    if (contentType && header(headers, 'content-type') === undefined) headers['Content-Type'] = contentType;
    const data = Buffer.isBuffer(body) ? body : body instanceof Uint8Array ? Buffer.from(body) : Buffer.from(String(body), 'utf8');
    const message = {
      requestId,
      responseCode: answer.status ?? 200,
      responseHeaders: Object.entries(headers).map(([name, value]) => ({ name, value })),
    };
    if (data.length) message.body = data.toString('base64');
    await this.page.send('Fetch.fulfillRequest', message);
  }

  async #abort(requestId, networkId, errorReason) {
    this.page.collector.markExpected(networkId);
    return this.#send('Fetch.failRequest', { requestId, errorReason });
  }

  /** Send a Fetch command; the page may have closed in the meantime, which is fine. */
  async #send(method, params) {
    try {
      await this.page.send(method, params, { timeout: 10000 });
    } catch (err) {
      if (err.code !== 'closed') throw err;
    }
  }
}
