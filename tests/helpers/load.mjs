/**
 * Loads the app's classic browser scripts into a Node `vm` sandbox, so the pure logic (store, i18n, rng, clock, derive,
 * registries ...) can be unit tested without a browser (docs/ARCHITECTURE.md section 4: pure logic must not touch `document`).
 *
 *   const sb = createSandbox({ files: ['namespace', 'store', 'i18n'] });   // names of js/core files, or project-relative paths
 *   sb.AION.store.set('lang', 'en');
 *
 * The sandbox has NO `document`: loading a file that touches it at load time fails loudly. It has `window` (the global object itself),
 * a capturing `console`, an in-memory `localStorage` and fake timers you drive by hand (`sb.timers.runPending()`).
 * Objects created inside the sandbox have the prototypes of the sandbox realm, so compare them with `plain(x)` (a JSON round trip).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** A localStorage stand-in. `failWrites` makes setItem throw like a full or blocked storage. */
export function memoryStorage(initial = {}, { failWrites = false } = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      if (failWrites) throw new Error('QuotaExceededError');
      data.set(k, String(v));
    },
    removeItem: (k) => { data.delete(k); },
    clear: () => data.clear(),
    get length() { return data.size; },
    key: (i) => [...data.keys()][i] ?? null,
    /** For assertions: everything stored, as a plain object. */
    dump: () => Object.fromEntries(data),
  };
}

/** Timers that only run when the test says so. */
function fakeTimers() {
  let seq = 0;
  const pending = new Map();
  return {
    setTimeout(fn, ms) {
      const id = ++seq;
      pending.set(id, { fn, ms });
      return id;
    },
    setInterval(fn, ms) {
      const id = ++seq;
      pending.set(id, { fn, ms, repeat: true });
      return id;
    },
    clearTimeout(id) { pending.delete(id); },
    pendingCount: () => pending.size,
    delays: () => [...pending.values()].map((t) => t.ms),
    /** Run every timer that is pending right now: one-shot timers are removed first (timers they schedule wait for the next call), intervals stay. Returns how many ran. */
    runPending() {
      const list = [...pending.entries()];
      for (const [id, t] of list) if (!t.repeat) pending.delete(id);
      for (const [, t] of list) t.fn();
      return list.length;
    },
  };
}

/** A JSON round trip: turns sandbox-realm objects into ones `assert.deepStrictEqual` accepts. */
export const plain = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

/** 'store' -> js/core/store.js; anything with a slash or a .js ending is taken as a project-relative path. */
export function resolveSpec(spec) {
  if (spec.includes('/') || spec.endsWith('.js')) return path.join(ROOT, ...spec.split('/'));
  return path.join(ROOT, 'js', 'core', `${spec}.js`);
}

/**
 * @param {{files?: string[], storage?: object, extra?: object}} [opts] extra: more globals for the sandbox
 */
export function createSandbox({ files = [], storage, extra = {} } = {}) {
  const timers = fakeTimers();
  const logs = { error: [], warn: [], log: [] };
  const sink = (list) => (...args) => { list.push(args.map(String).join(' ')); };
  const win = {
    console: { error: sink(logs.error), warn: sink(logs.warn), log: sink(logs.log), info: sink(logs.log), debug: sink(logs.log) },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    setInterval: timers.setInterval,
    clearInterval: timers.clearTimeout,
    localStorage: storage || memoryStorage(),
    ...extra,
  };
  win.window = win;
  const context = vm.createContext(win);

  const api = {
    window: win,
    context,
    timers,
    logs,
    /** Load one more script (see resolveSpec). Returns the sandbox for chaining. */
    load(spec) {
      const file = resolveSpec(spec);
      vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
      return api;
    },
    /** Run a piece of code in the sandbox and return its value. */
    run(code) { return vm.runInContext(code, context); },
    get AION() { return win.AION; },
    /** window.__AION: the QA hooks (errors, missingKeys, ...). */
    get qa() { return win.__AION; },
    /** Errors recorded by AION.report as {area, id, message, stack}. */
    get errors() { return plain(win.__AION.errors); },
  };
  for (const f of files) api.load(f);
  return api;
}

/** The first three core files every logic test needs. */
export const BASE = ['namespace', 'store', 'i18n'];

/** All the i18n bundles of the project (js/i18n/*.js), sorted, as project-relative paths. */
export function i18nFiles() {
  const dir = path.join(ROOT, 'js', 'i18n');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !f.startsWith('.') && !f.startsWith('_')).sort().map((f) => `js/i18n/${f}`);
}
