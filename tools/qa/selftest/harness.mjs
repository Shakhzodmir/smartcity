/**
 * Helpers of the selftest: result bookkeeping, running run.mjs as a child process, small utilities.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROJECT_ROOT } from '../cdp.mjs';
import { buildUrl } from '../lib/urls.mjs';
import { pngInfo, sleep } from '../lib/util.mjs';

export { PROJECT_ROOT };
export const RUN_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'run.mjs');
export const SCENARIOS = path.join(PROJECT_ROOT, 'tools', 'qa', 'fixtures', 'scenarios');
export const PROFILES = path.join(PROJECT_ROOT, '.work', 'qa', 'profiles');
export const FIXTURES = path.join(PROJECT_ROOT, 'tools', 'qa', 'fixtures');

/** file:// URL of a fixture page, e.g. fixture('good.html?qa=1'). */
export const fixture = (name) => buildUrl(`tools/qa/fixtures/pages/${name}`, { root: PROJECT_ROOT });

/** Process ids of every helper process the selftest started (their profile folders carry the pid). */
export const spawnedPids = new Set([process.pid]);

/** Collects pass/fail rows. `browser` is 'chrome', 'edge' or 'both' (not tied to one browser). */
export class Results {
  rows = [];

  add(group, browser, name, ok, detail = '') {
    this.rows.push({ group, browser, name, ok, detail });
    const note = ok ? (detail ? ` (${detail})` : '') : `\n         ${String(detail).split('\n').join('\n         ')}`;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} [${browser}] ${group}: ${name}${note}`);
  }

  /** Run `fn`; it passes when it does not throw. A string that `fn` returns is shown as a note (a duration, for example). */
  async check(group, browser, name, fn) {
    try {
      const note = await fn();
      this.add(group, browser, name, true, typeof note === 'string' ? note : '');
    } catch (err) {
      this.add(group, browser, name, false, err?.message || String(err));
    }
  }

  passed(browser) {
    return this.rows.filter((r) => r.browser === browser || r.browser === 'both').every((r) => r.ok);
  }

  count(browser) {
    const rows = this.rows.filter((r) => r.browser === browser || r.browser === 'both');
    return { total: rows.length, failed: rows.filter((r) => !r.ok).length };
  }
}

/** Throw unless `cond` is truthy. */
export function must(cond, message) {
  if (!cond) throw new Error(message);
}

export function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/** Poll until `fn()` is truthy or `timeout` ms passed. */
export async function waitUntil(fn, timeout, step = 100) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(step);
  }
  return !!(await fn());
}

/**
 * Run `node tools/qa/run.mjs ...args` and parse its report.
 * @returns {Promise<{code: number, stdout: string, stderr: string, report: any, reportDir: string | null, pid: number, ms: number}>}
 */
export function runCli(args, { timeout = 300000, cwd = PROJECT_ROOT } = {}) {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [RUN_JS, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    spawnedPids.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    const timer = setTimeout(() => child.kill(), timeout);
    child.on('close', (code) => {
      clearTimeout(timer);
      const m = /^JSON:\s+(.+)$/m.exec(stdout);
      let report = null;
      let reportDir = null;
      if (m && existsSync(m[1].trim())) {
        report = JSON.parse(readFileSync(m[1].trim(), 'utf8'));
        reportDir = path.dirname(m[1].trim());
      }
      resolve({ code, stdout, stderr, report, reportDir, pid: child.pid, ms: Date.now() - started });
    });
  });
}

/** Every file of `shots` of a run exists and is a PNG. */
export function validShots(run, reportDir) {
  for (const s of run.shots) {
    const file = path.join(reportDir, s.file);
    must(existsSync(file), `screenshot missing: ${s.file}`);
    const info = pngInfo(readFileSync(file));
    must(info && info.width > 0 && info.height > 0, `screenshot is not a PNG: ${s.file}`);
  }
}

/** The problems of a run that count as failures. */
export const failing = (run) => run.problems.filter((p) => !p.allowed && p.type !== 'warning');
export const types = (run) => [...new Set(failing(run).map((p) => p.type))].sort();

/** Open a page, run `fn(page)`, always close the page. `url` may be null (stay on about:blank). */
export async function withPage(browser, options, url, fn) {
  const page = await browser.newPage(options);
  try {
    if (url) await page.goto(url);
    return await fn(page);
  } finally {
    await page.close().catch(() => {});
  }
}

/** A local TCP port that nothing listens on right now. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** Profile folders (in .work/qa/profiles) that belong to a process the selftest started. */
export function profilesOf(pids = spawnedPids) {
  if (!existsSync(PROFILES)) return [];
  return readdirSync(PROFILES).filter((name) => {
    const m = /^\d{8}-\d{6}-(\d+)-[0-9a-f]{6}$/.exec(name);
    return m && pids.has(Number(m[1]));
  });
}

/** Command line of a running process (Windows: read through CIM, read only). Empty string when unknown. */
export function commandLineOf(pid) {
  if (process.platform !== 'win32') return '';
  const script = `(Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}').CommandLine`;
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: 60000 }).trim();
}
