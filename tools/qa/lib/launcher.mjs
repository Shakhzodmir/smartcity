/**
 * Start and stop a browser process.
 *
 * Safety rules of this file:
 *  - a browser is only ever stopped by the PID that this tool received from spawn();
 *  - the kill is only sent while Node has not yet seen the "exit" event of that child
 *    (afterwards the PID could belong to someone else);
 *  - no function here selects processes by name or pattern.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireSlot } from './slots.mjs';
import { QaError, randomId, removeDirSync, sleep, stamp, truncate } from './util.mjs';

/** Folder that contains tools/ (the git clone). */
export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
/** Browser profiles live here (git-ignored). */
export const DEFAULT_PROFILES_DIR = path.join(PROJECT_ROOT, '.work', 'qa', 'profiles');
/** Lock files of the machine-wide browser limit live here (git-ignored); see lib/slots.mjs. */
export const SLOTS_DIR = path.join(PROJECT_ROOT, '.work', 'qa', 'slots');
const REAPER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'reaper.mjs');

const CANDIDATES = {
  chrome: [
    process.env.QA_CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
  ],
  edge: [
    process.env.QA_EDGE,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ],
};

/**
 * Find the executable of a browser.
 * @param {string} spec 'chrome', 'edge' or a path to an executable
 * @returns {{name: string, exe: string}}
 */
export function resolveBrowser(spec) {
  const key = String(spec || 'chrome').toLowerCase();
  if (CANDIDATES[key]) {
    const exe = CANDIDATES[key].find((p) => p && existsSync(p));
    if (!exe) {
      throw new QaError(`Browser "${key}" was not found. Looked in: ${CANDIDATES[key].filter(Boolean).join(', ')}. Set QA_${key.toUpperCase()} to the executable path.`, { code: 'no-browser' });
    }
    return { name: key, exe: path.resolve(exe) };
  }
  if (!existsSync(spec)) throw new QaError(`Browser executable not found: ${spec}`, { code: 'no-browser' });
  const base = path.basename(spec).toLowerCase();
  return { name: base.includes('msedge') ? 'edge' : base.includes('chrome') ? 'chrome' : 'custom', exe: path.resolve(spec) };
}

const BASE_FLAGS = [
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--disable-sync',
  '--disable-component-update',
  '--disable-background-networking',
  '--mute-audio',
  '--hide-scrollbars',
  '--force-color-profile=srgb',
  '--force-device-scale-factor=1',
  // A script that calls window.open() must create a window we can see and report.
  '--disable-popup-blocking',
];

/**
 * Build the command line. Several --disable-features flags are merged into one,
 * because the browser only honours the last one.
 * @param {{headless: boolean, fakeMedia: boolean, extra: string[], profileDir: string}} o
 */
export function buildArgs({ headless, fakeMedia, extra, profileDir }) {
  const features = new Set(['Translate']);
  const rest = [];
  for (const arg of extra) {
    const m = /^--disable-features=(.*)$/.exec(arg);
    if (m) {
      m[1].split(',').filter(Boolean).forEach((f) => features.add(f));
    } else if (!/^--(remote-debugging-(port|pipe)|user-data-dir)\b/.test(arg)) {
      rest.push(arg);
    }
  }
  const args = [...BASE_FLAGS, `--disable-features=${[...features].join(',')}`];
  if (headless) args.unshift('--headless=new');
  if (fakeMedia) args.push('--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream');
  args.push('--remote-debugging-port=0', `--user-data-dir=${profileDir}`, ...rest, 'about:blank');
  return args;
}

/** @type {Set<BrowserProcess>} browsers that must be stopped when this Node process ends */
const live = new Set();
let guardInstalled = false;

/** Make sure no browser outlives this Node process (exit, Ctrl+C, SIGTERM, uncaught error). */
function installExitGuard() {
  if (guardInstalled) return;
  guardInstalled = true;
  // 'exit' is also emitted after an uncaught exception, so one handler covers errors too.
  process.on('exit', () => {
    for (const proc of live) {
      proc.killTreeSync();
      proc.removeProfileSync();
    }
  });
  // A signal handler replaces the default action, so it must end the process itself.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
    process.on(signal, () => process.exit(130));
  }
}

/** One running browser process and its profile folder. */
export class BrowserProcess {
  #exited = false;
  #stderr = '';
  #spawnError = null;

  /**
   * @param {import('node:child_process').ChildProcess} child
   * @param {{exe: string, name: string, profileDir: string}} info
   */
  constructor(child, { exe, name, profileDir }) {
    this.child = child;
    this.exe = exe;
    this.name = name;
    this.profileDir = profileDir;
    this.pid = child.pid;
    this.exitInfo = null;
    this.profileRemoveError = null;
    /** The machine-wide browser slot of this process (set right after the constructor); given back when the browser ends. */
    this.slot = null;
    this.exited = new Promise((resolve) => {
      child.once('exit', (code, signal) => {
        this.#exited = true;
        this.exitInfo = { code, signal };
        live.delete(this);
        this.slot?.release();
        resolve(this.exitInfo);
      });
    });
    child.once('error', (err) => {
      this.#spawnError = err;
      this.#exited = true;
      live.delete(this);
      this.slot?.release();
    });
    child.stderr?.on('data', (chunk) => {
      this.#stderr = (this.#stderr + chunk).slice(-4000);
    });
  }

  /** True once Node has seen the browser process end. */
  hasExited() {
    return this.#exited;
  }

  /** Last lines the browser wrote to stderr. */
  stderrTail() {
    return this.#stderr.trim();
  }

  /** Stop the browser and everything it started. Synchronous, so it is safe in 'exit' handlers. */
  killTreeSync() {
    if (this.#exited || !this.pid) return;
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(this.pid), '/T', '/F'], { windowsHide: true, timeout: 15000, stdio: 'ignore' });
    } else {
      try { process.kill(this.pid, 'SIGKILL'); } catch { /* already gone */ }
    }
  }

  /** Stop the browser by PID and wait until Node sees it end. */
  async kill() {
    if (this.#exited) return;
    this.killTreeSync();
    await Promise.race([this.exited, sleep(5000)]);
  }

  /** Delete the profile folder (retries for up to 10 s: the browser may hold files for a moment after it ended). */
  async removeProfile() {
    for (let attempt = 0; attempt < 40; attempt++) {
      try {
        await rm(this.profileDir, { recursive: true, force: true });
      } catch (err) {
        this.profileRemoveError = err;
      }
      if (!existsSync(this.profileDir)) {
        this.profileRemoveError = null;
        return;
      }
      await sleep(250);
    }
  }

  /** For exit handlers: waits at most about 2 s for the browser to let go of its files; the watchdog finishes the job otherwise. */
  removeProfileSync() {
    removeDirSync(this.profileDir, { attempts: 10, delayMs: 200 });
  }

  /** Wait for the DevToolsActivePort file and return the browser WebSocket URL. */
  async waitForEndpoint(timeout) {
    const file = path.join(this.profileDir, 'DevToolsActivePort');
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (this.#spawnError) {
        throw new QaError(`Could not start ${this.exe}: ${this.#spawnError.message}`, { code: 'launch' });
      }
      if (this.#exited) {
        throw new QaError(`${this.name} exited while starting (exit code ${this.exitInfo?.code}). ${truncate(this.stderrTail(), 600)}`, { code: 'launch' });
      }
      if (existsSync(file)) {
        const lines = readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
        if (lines.length >= 2 && /^\d+$/.test(lines[0])) return `ws://127.0.0.1:${lines[0]}${lines[1]}`;
      }
      await sleep(25);
    }
    throw new QaError(`${this.name} did not write DevToolsActivePort within ${timeout} ms (profile ${this.profileDir}). ${truncate(this.stderrTail(), 600)}`, { code: 'launch' });
  }

  /**
   * Start the detached watchdog that stops this browser if the Node process is killed hard
   * (for example by a tool timeout) and so cannot run its own exit handlers.
   */
  startReaper() {
    if (!existsSync(REAPER)) return;
    try {
      const reaper = spawn(process.execPath, [REAPER, String(process.pid), String(this.pid), this.profileDir], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      reaper.on('error', () => { /* the watchdog is a backstop only */ });
      reaper.unref();
    } catch { /* the watchdog is a backstop only */ }
  }
}

/**
 * Start a browser with a fresh profile and wait until DevTools is reachable.
 * @param {{exe: string, name: string, headless?: boolean, fakeMedia?: boolean, args?: string[], profilesDir?: string, timeout?: number}} o
 * @returns {Promise<{proc: BrowserProcess, wsUrl: string}>}
 */
export async function startBrowserProcess({ exe, name, headless = true, fakeMedia = false, args = [], profilesDir = DEFAULT_PROFILES_DIR, timeout = 30000 }) {
  installExitGuard();
  // Wait for a free slot first: only a few browsers may run at the same time on this computer (see lib/slots.mjs).
  const slot = await acquireSlot({ dir: SLOTS_DIR });
  const profileDir = path.resolve(profilesDir, `${stamp()}-${process.pid}-${randomId(3)}`);
  let child;
  try {
    mkdirSync(profileDir, { recursive: true });
    child = spawn(exe, buildArgs({ headless, fakeMedia, extra: args, profileDir }), {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });
  } catch (err) {
    slot?.release();
    throw err;
  }
  const proc = new BrowserProcess(child, { exe, name, profileDir });
  proc.slot = slot;
  live.add(proc);
  try {
    const wsUrl = await proc.waitForEndpoint(timeout);
    proc.startReaper();
    return { proc, wsUrl };
  } catch (err) {
    await proc.kill();
    await proc.removeProfile();
    throw err;
  }
}
