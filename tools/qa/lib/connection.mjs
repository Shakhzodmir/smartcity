/**
 * Minimal Chrome DevTools Protocol client (see ws.mjs for the WebSocket it uses).
 * Every command has a timeout. When the socket closes, every waiting command is rejected.
 */
import { appendFileSync } from 'node:fs';
import { QaError } from './util.mjs';
import { MiniWebSocket } from './ws.mjs';

/** TEMP: set QA_CDP_TRACE=<file prefix> to log every protocol message (time, direction, first 400 chars). */
function trace(direction, text) {
  const prefix = process.env.QA_CDP_TRACE;
  if (prefix) appendFileSync(`${prefix}.${process.pid}.log`, `${Date.now()} ${direction} ${String(text).slice(0, 400)}\n`);
}

/**
 * @typedef {(params: any, sessionId?: string) => void} EventHandler
 */

export class Connection {
  #ws;
  #nextId = 0;
  /** @type {Map<number, {resolve: Function, reject: Function, timer: any, method: string, sessionId?: string}>} */
  #pending = new Map();
  /** @type {Map<string, Set<EventHandler>>} */
  #handlers = new Map();
  /** Set once the socket is gone. */
  closed = false;
  /** Why the socket is gone (empty while open). */
  closeReason = '';
  /** Errors thrown by event handlers (a bug in the tools, never in the page). */
  handlerErrors = [];

  /**
   * Open a WebSocket to a DevTools endpoint.
   * @param {string} url ws://127.0.0.1:port/devtools/browser/<id>
   * @param {{timeout?: number}} [opts]
   * @returns {Promise<Connection>}
   */
  static async connect(url, { timeout = 15000 } = {}) {
    return new Connection(await MiniWebSocket.connect(url, { timeout }));
  }

  /** @param {MiniWebSocket} ws an already open socket */
  constructor(ws) {
    this.#ws = ws;
    ws.onmessage = (text) => this.#onMessage(text);
    ws.onclose = (reason) => this.#onClosed(reason);
  }

  /**
   * Send a command and wait for its answer.
   * @param {string} method e.g. "Page.navigate"
   * @param {object} [params]
   * @param {{sessionId?: string, timeout?: number}} [opts]
   * @returns {Promise<any>} the "result" object of the answer
   */
  send(method, params = {}, { sessionId, timeout = 30000 } = {}) {
    if (this.closed) {
      return Promise.reject(new QaError(`${method}: ${this.closeReason}`, { code: 'closed' }));
    }
    const id = ++this.#nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new QaError(`${method} timed out after ${timeout} ms (the browser did not answer)`, { code: 'timeout' }));
      }, timeout);
      this.#pending.set(id, { resolve, reject, timer, method, sessionId });
      const message = JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params });
      try {
        trace('>', message);
        this.#ws.send(message);
      } catch (err) {
        clearTimeout(timer);
        this.#pending.delete(id);
        reject(new QaError(`${method}: could not send (${err.message})`, { code: 'closed' }));
      }
    });
  }

  /**
   * Listen for a protocol event. Use '*' to see every event.
   * @param {string} method e.g. "Page.loadEventFired"
   * @param {EventHandler} fn called with (params, sessionId)
   * @returns {() => void} unsubscribe
   */
  on(method, fn) {
    let set = this.#handlers.get(method);
    if (!set) this.#handlers.set(method, (set = new Set()));
    set.add(fn);
    return () => set.delete(fn);
  }

  /**
   * Reject every command that waits on one session (the page crashed or went away).
   * @param {string} sessionId
   * @param {string} reason
   */
  rejectSession(sessionId, reason) {
    for (const [id, p] of this.#pending) {
      if (p.sessionId !== sessionId) continue;
      clearTimeout(p.timer);
      this.#pending.delete(id);
      p.reject(new QaError(`${p.method}: ${reason}`, { code: 'closed' }));
    }
  }

  /** Close the socket. Commands that still wait are rejected. */
  close() {
    this.#ws.close();
    this.#onClosed('the DevTools connection was closed by the test tool');
  }

  #onMessage(data) {
    trace('<', data);
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (msg.id !== undefined) {
      const p = this.#pending.get(msg.id);
      if (!p) return;
      clearTimeout(p.timer);
      this.#pending.delete(msg.id);
      if (msg.error) {
        p.reject(new QaError(`${p.method}: ${msg.error.message}${msg.error.data ? ` (${msg.error.data})` : ''}`, { code: 'protocol' }));
      } else {
        p.resolve(msg.result);
      }
      return;
    }
    if (!msg.method) return;
    for (const key of [msg.method, '*']) {
      const set = this.#handlers.get(key);
      if (!set) continue;
      for (const fn of [...set]) {
        try {
          fn(msg.params, msg.sessionId);
        } catch (err) {
          this.handlerErrors.push(err);
          process.stderr.write(`[qa] internal error in a ${msg.method} handler: ${err?.stack || err}\n`);
        }
      }
    }
  }

  #onClosed(reason) {
    if (this.closed) return;
    this.closed = true;
    this.closeReason = reason;
    for (const [id, p] of this.#pending) {
      clearTimeout(p.timer);
      this.#pending.delete(id);
      p.reject(new QaError(`${p.method}: ${reason}`, { code: 'closed' }));
    }
    for (const fn of this.#handlers.get('connection.closed') ?? []) {
      try { fn({ reason }); } catch { /* ignore */ }
    }
  }
}
