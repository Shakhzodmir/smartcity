/**
 * Small shared helpers: timing, errors, ids, PNG header parsing.
 * No state lives in this module.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';

/** Resolve after `ms` milliseconds. */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Error type thrown by the QA tools. `code` is a short machine-readable reason. */
export class QaError extends Error {
  /**
   * @param {string} message
   * @param {{code?: string, cause?: unknown}} [opts]
   */
  constructor(message, opts = {}) {
    super(message, opts.cause ? { cause: opts.cause } : undefined);
    this.name = 'QaError';
    this.code = opts.code || 'qa';
  }
}

/**
 * Reject with a QaError when `promise` takes longer than `ms`.
 * A non-finite or non-positive `ms` disables the timeout.
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @param {string | (() => string)} message text (or lazy text) of the timeout error
 * @returns {Promise<T>}
 */
export function withTimeout(promise, ms, message) {
  if (!Number.isFinite(ms) || ms <= 0) return promise;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const text = typeof message === 'function' ? message() : message;
      reject(new QaError(text, { code: 'timeout' }));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * A promise with its resolve/reject exposed.
 * @template T
 * @returns {{promise: Promise<T>, resolve: (v: T) => void, reject: (e: unknown) => void}}
 */
export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Message text of anything that was thrown. */
export function errorMessage(err) {
  if (err && typeof err === 'object' && 'message' in err) return String(err.message);
  return String(err);
}

/** Shorten a string to `n` characters, marking the cut. */
export function truncate(str, n = 300) {
  const s = String(str ?? '');
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** Local timestamp as yyyymmdd-hhmmss. */
export function stamp(date = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

/** Random lowercase hex string of `bytes * 2` characters. */
export function randomId(bytes = 3) {
  return randomBytes(bytes).toString('hex');
}

/** Make a string safe to use as one file-name segment (letters of any script are kept). */
export function slug(text) {
  return String(text).replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '') || 'x';
}

/**
 * Read width and height from a PNG buffer.
 * @param {Buffer} buf
 * @returns {{width: number, height: number} | null} null when the buffer is not a PNG
 */
export function pngInfo(buf) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!buf || buf.length < 24 || signature.some((b, i) => buf[i] !== b)) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Escape a string for use inside a RegExp. */
export function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Block this thread for `ms` milliseconds (for code that must stay synchronous, such as exit handlers). */
export function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Delete a folder, trying again while the browser that was using it lets go of its files.
 * (fs.rmSync is given maxRetries too, but gave up at the first "permission denied" on Windows.)
 * @returns {boolean} true when the folder is gone
 */
export function removeDirSync(dir, { attempts = 20, delayMs = 250 } = {}) {
  for (let i = 0; i < attempts; i++) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch { /* locked for a moment: try again */ }
    if (!existsSync(dir)) return true;
    sleepSync(delayMs);
  }
  return !existsSync(dir);
}
