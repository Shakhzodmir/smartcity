/**
 * Collects everything that goes wrong on one page.
 *
 * A problem is {type, text, url, line, time, step}. Types:
 *   console.error, console.assert, exception, unhandledrejection, network (request failed),
 *   http (status 400 or higher), log.error (browser log, e.g. CSP), dialog, popup, crash,
 *   harness (a bug in a route handler of the test), and warning (console.warn / browser
 *   warnings: recorded, but never a failure).
 *
 * Requests that the test itself stubbed or blocked with route(), and requests that fail
 * while page.setOffline(true) is active, are deliberate. They are kept in `notes`, not in
 * `list`, so a test of an error state does not fail by itself.
 */
import { truncate } from './util.mjs';

/** Problem types that never fail a run. */
export const NON_FAILING_TYPES = new Set(['warning']);

/** Text of one console argument (RemoteObject). */
function formatArg(a) {
  if (a.type === 'undefined') return 'undefined';
  if (a.value !== undefined) return typeof a.value === 'string' ? a.value : JSON.stringify(a.value);
  if (a.unserializableValue !== undefined) return a.unserializableValue;
  if (a.type === 'object' && a.preview && a.subtype !== 'error') {
    const props = (a.preview.properties || []).map((p) => (a.subtype === 'array' ? p.value : `${p.name}: ${p.value}`));
    const open = a.subtype === 'array' ? '[' : '{';
    const close = a.subtype === 'array' ? ']' : '}';
    return `${open}${props.join(', ')}${a.preview.overflow ? ', …' : ''}${close}`;
  }
  return a.description ?? `[${a.type}]`;
}

export class Problems {
  /** @type {Array<{type: string, text: string, url: string, line?: number, time: string, step: string, requestId?: string, exceptionId?: number}>} */
  list = [];
  /** Deliberate events that were not counted as problems. */
  notes = [];
  #requests = new Map();
  #expectedIds = new Set();

  /** @param {{getStep: () => string, isOffline: () => boolean}} hooks */
  constructor({ getStep, isOffline }) {
    this.getStep = getStep;
    this.isOffline = isOffline;
  }

  /** Record a problem. Returns the record, or null when it duplicates an earlier one. */
  add({ type, text, url = '', line, requestId, exceptionId }) {
    const resource = (p) => (requestId && p.requestId === requestId) || (url && p.url === url);
    if (type === 'log.error' && /Failed to load resource/.test(text)) {
      // The browser repeats every failed request as a log line. Keep only the request record.
      if (this.list.some((p) => (p.type === 'http' || p.type === 'network') && resource(p))) return null;
    } else if (type === 'log.error' && requestId) {
      const owner = this.list.find((p) => (p.type === 'http' || p.type === 'network') && p.requestId === requestId);
      if (owner) {
        owner.text = truncate(`${owner.text} | ${text}`, 900);
        return null;
      }
    }
    if (type === 'http' || type === 'network') {
      this.#removeWhere((p) => p.type === 'log.error' && /Failed to load resource/.test(p.text) && resource(p));
    }
    const rec = { type, text: truncate(text, 900), url, line, time: new Date().toISOString(), step: this.getStep(), requestId, exceptionId };
    this.list.push(rec);
    return rec;
  }

  /** Remove records in place (page.problems keeps the same array object). */
  #removeWhere(test) {
    for (let i = this.list.length - 1; i >= 0; i--) if (test(this.list[i])) this.list.splice(i, 1);
  }

  /** Keep a deliberate event in the report without failing the run. */
  note(kind, text) {
    this.notes.push({ kind, text: truncate(text, 400), time: new Date().toISOString(), step: this.getStep() });
  }

  /** The test answered this request itself (route stub or block): its outcome is deliberate. */
  markExpected(networkId) {
    if (networkId) this.#expectedIds.add(networkId);
  }

  /**
   * The test answered or blocked the CORS preflight of `url`. The request that caused the preflight
   * has an id of its own and never reaches the route, so it is deliberate as well (while it runs).
   */
  markPreflight(url) {
    for (const [id, req] of this.#requests) if (req.url === url && req.method !== 'OPTIONS' && !req.finished) this.#expectedIds.add(id);
  }

  #isExpected(requestId) {
    return !!requestId && this.#expectedIds.has(requestId);
  }

  // ---- event handlers (wired by Page) ----

  onConsole(p) {
    if (p.type !== 'error' && p.type !== 'assert' && p.type !== 'warning') return;
    const text = (p.args || []).map(formatArg).join(' ');
    const frame = p.stackTrace?.callFrames?.[0];
    const type = p.type === 'error' ? 'console.error' : p.type === 'assert' ? 'console.assert' : 'warning';
    this.add({
      type,
      text: p.type === 'assert' ? `Assertion failed: ${text}`.trim() : text,
      url: frame?.url || '',
      line: frame ? frame.lineNumber + 1 : undefined,
    });
  }

  onException(p) {
    const d = p.exceptionDetails;
    const exc = d.exception;
    const rejection = /\(in promise\)/.test(d.text || '');
    // An Error has a description with its stack; anything else that was thrown (a string, {code: 5}) is shown like a console argument.
    const reason = (exc && (exc.subtype === 'error' ? exc.description : formatArg(exc))) || d.text || 'unknown error';
    this.add({
      type: rejection ? 'unhandledrejection' : 'exception',
      text: rejection && !/^Uncaught/.test(reason) ? `Uncaught (in promise) ${reason}` : reason,
      url: d.url || d.stackTrace?.callFrames?.[0]?.url || '',
      line: typeof d.lineNumber === 'number' ? d.lineNumber + 1 : undefined,
      exceptionId: d.exceptionId,
    });
  }

  /** A rejection that got a handler later is not a problem any more. */
  onExceptionRevoked(p) {
    this.#removeWhere((rec) => rec.exceptionId === p.exceptionId);
  }

  onLog(entry) {
    if (entry.level !== 'error' && entry.level !== 'warning') return;
    const { source, text, url, lineNumber, networkRequestId } = entry;
    if (entry.level === 'warning') {
      this.add({ type: 'warning', text: `[${source}] ${text}`, url: url || '', line: lineNumber, requestId: networkRequestId });
      return;
    }
    if (this.#isExpected(networkRequestId) || (this.isOffline() && /ERR_INTERNET_DISCONNECTED/.test(text))) {
      this.note('expected-log', text);
      return;
    }
    this.add({ type: 'log.error', text: `[${source}] ${text}`, url: url || '', line: lineNumber, requestId: networkRequestId });
  }

  onRequestWillBeSent(p) {
    this.#requests.set(p.requestId, { url: p.request.url, method: p.request.method, resourceType: p.type });
  }

  onResponseReceived(p) {
    const { status, statusText, url } = p.response;
    if (status < 400) return;
    const method = this.#requests.get(p.requestId)?.method || 'GET';
    if (this.#isExpected(p.requestId)) {
      this.note('expected-http', `${status} ${method} ${url}`);
      return;
    }
    this.add({ type: 'http', text: `${status} ${statusText || ''} ${method} ${url}`.replace(/\s+/g, ' ').trim(), url, requestId: p.requestId });
  }

  onLoadingFinished(p) {
    const req = this.#requests.get(p.requestId);
    if (req) req.finished = true;
  }

  onLoadingFailed(p) {
    const req = this.#requests.get(p.requestId) || {};
    req.finished = true;
    if (p.canceled && !p.blockedReason && !p.corsErrorStatus) return; // the page aborted it itself
    const reason = [p.errorText, p.blockedReason && `blocked: ${p.blockedReason}`, p.corsErrorStatus && `CORS: ${p.corsErrorStatus.corsError}`].filter(Boolean).join(', ');
    const text = `${reason} ${req.method || ''} ${req.url || ''}`.replace(/\s+/g, ' ').trim();
    if (this.#isExpected(p.requestId) || (this.isOffline() && /ERR_INTERNET_DISCONNECTED/.test(p.errorText || ''))) {
      this.note('expected-network', text);
      return;
    }
    this.add({ type: 'network', text, url: req.url || '', requestId: p.requestId });
  }

  onDialog(p) {
    this.add({ type: 'dialog', text: `${p.type}: ${p.message}`, url: p.url || '' });
  }

  onCrash() {
    this.add({ type: 'crash', text: 'The page (renderer process) crashed' });
  }
}
