/**
 * Selftest part 3: whole-process behaviour. Eight runners at once, the watchdog that stops a
 * browser when its Node process is killed hard, the exit hooks (process.exit, uncaught errors,
 * unhandled rejections), and the watchdog itself not outliving the browser.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { resolveBrowser } from '../lib/launcher.mjs';
import { randomId, removeDirSync, sleep, stamp } from '../lib/util.mjs';
import { FIXTURES, PROFILES, SCENARIOS, isPidAlive, must, profilesOf, runCli, spawnedPids, validShots, waitUntil } from './harness.mjs';

const HOLD = path.join(FIXTURES, 'hold-browser.mjs');
const REAPER = path.join(FIXTURES, '..', 'reaper.mjs');

/**
 * Start fixtures/hold-browser.mjs; resolves when it has printed the browser pid and profile folder.
 * @returns {Promise<{child: import('node:child_process').ChildProcess, exited: Promise<{code: number | null}>, browserPid: number, profile: string, stderr: () => string}>}
 */
function startHolder(browser, mode) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [HOLD, browser, mode], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    spawnedPids.add(child.pid);
    let out = '';
    let err = '';
    const exited = new Promise((done) => child.once('close', (code) => done({ code })));
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`the helper did not report a browser within 60 s. stdout: ${out} stderr: ${err}`));
    }, 60000);
    exited.then(() => {
      clearTimeout(timer);
      reject(new Error(`the helper ended before it reported a browser. stdout: ${out} stderr: ${err}`)); // no effect after resolve()
    });
    child.stderr.on('data', (d) => { err += d; });
    child.stdout.on('data', (d) => {
      out += d;
      const m = /BROWSER_PID (\d+)\r?\nPROFILE (.+)\r?\n/.exec(out);
      if (m) {
        clearTimeout(timer);
        resolve({ child, exited, browserPid: Number(m[1]), profile: m[2].trim(), stderr: () => err });
      }
    });
  });
}

/**
 * Start a browser of our own, detached from this process (so the operating system does not end it together
 * with its parent), with a profile folder that follows the naming rule of the launcher.
 */
function startDetachedBrowser(browserName) {
  const profile = path.join(PROFILES, `${stamp()}-${process.pid}-${randomId(3)}`);
  mkdirSync(profile, { recursive: true });
  const child = spawn(resolveBrowser(browserName).exe, ['--headless=new', '--no-first-run', '--disable-extensions', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  let exited = false;
  child.once('exit', () => { exited = true; });
  return {
    pid: child.pid,
    profile,
    /** Last resort of the test itself: stop OUR browser by pid, only while Node has not seen it end. */
    stop() {
      if (!exited && child.pid) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 15000 });
      removeDirSync(profile, { attempts: 40, delayMs: 250 });
    },
  };
}

/** Command lines of the node processes that mention `text` (read only; used to find a leftover watchdog). */
function nodeProcessesMentioning(text) {
  if (process.platform !== 'win32') return [];
  const script = "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | ForEach-Object { $_.CommandLine }";
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  return out.split(/\r?\n/).filter((line) => line.includes(text));
}

export async function processTests({ results, browsers, out }) {
  const S = (name) => path.join(SCENARIOS, `${name}.mjs`);

  // ------------------------------------------------------------- eight runners at the same time
  const perBrowser = browsers.length === 2 ? 4 : 8;
  const jobs = [];
  for (const b of browsers) {
    for (let i = 0; i < perBrowser; i++) jobs.push({ browser: b, viewport: i % 2 ? 'phone' : 'tablet' });
  }
  const started = Date.now();
  const done = await Promise.all(jobs.map((j) => runCli([S('good'), '--viewport', j.viewport, '--strict-controls', '--browser', j.browser, '--out', out], { timeout: 420000 })));
  const seconds = Math.round((Date.now() - started) / 1000);
  jobs.forEach((job, i) => {
    const r = done[i];
    const run = r.report?.runs?.[0];
    const ok = r.code === 0 && run?.status === 'passed' && run.problems.length === 0;
    results.add('process', job.browser, `parallel runner ${i + 1}/${jobs.length} (${job.browser}, ${job.viewport}) passes with exit code 0`, ok,
      ok ? '' : `exit ${r.code}, status ${run?.status}: ${(run?.failures || []).join('; ')}\n${r.stdout.slice(-600)}${r.stderr.slice(-300)}`);
  });
  await results.check('process', 'both', `the ${jobs.length} parallel runners (${seconds} s) wrote separate run folders, with screenshots`, () => {
    const dirs = done.map((r) => r.reportDir);
    must(dirs.every(Boolean) && new Set(dirs).size === jobs.length, `run folders: ${dirs.join(', ')}`);
    done.forEach((r) => validShots(r.report.runs[0], r.reportDir));
  });
  await results.check('process', 'both', 'after the parallel runners no browser is alive and no profile folder is left', async () => {
    const pids = done.map((r) => r.report?.runs?.[0]?.browser?.pid).filter(Boolean);
    must(pids.length === jobs.length, `browser pids in the reports: ${pids.length}`);
    must(pids.every((pid) => !isPidAlive(pid)), `still alive: ${pids.filter(isPidAlive)}`);
    const own = new Set(done.map((r) => r.pid));
    const gone = await waitUntil(() => profilesOf(own).length === 0, 15000, 300);
    must(gone, `profile folders left: ${profilesOf(own).join(', ')}`);
  });

  // ------------------------------------------------------------- the watchdog and the exit hooks
  for (const b of browsers) {
    const group = (name, fn) => results.check('process', b, name, fn);

    await group('hard-killing the Node process that owns a browser: the browser does not outlive it, the profile is deleted, the watchdog ends', async () => {
      const h = await startHolder(b, 'hold');
      must(isPidAlive(h.browserPid) && existsSync(h.profile), 'the browser runs while its owner lives');
      h.child.kill('SIGKILL'); // TerminateProcess on this one process: no exit handler can run, its children are not touched
      await h.exited;
      const t0 = Date.now();
      const browserGone = await waitUntil(() => !isPidAlive(h.browserPid), 45000, 100);
      const browserMs = Date.now() - t0;
      must(browserGone, `45 s after its owner was killed the browser (pid ${h.browserPid}) is still alive`);
      const profileGone = await waitUntil(() => !existsSync(h.profile), 45000, 250);
      must(profileGone, `45 s after its owner was killed the profile folder still exists: ${h.profile}`);
      const watchdogGone = await waitUntil(() => nodeProcessesMentioning(path.basename(h.profile)).length === 0, 20000, 1000);
      must(watchdogGone, 'the watchdog process is still running after it had finished its work');
      return `browser gone after ${(browserMs / 1000).toFixed(1)} s, profile gone after ${((Date.now() - t0) / 1000).toFixed(1)} s`;
    });

    await group('watchdog alone: when its owner dies it stops a browser that nothing else would stop, and deletes the profile', async () => {
      const victim = startDetachedBrowser(b);
      const owner = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });
      spawnedPids.add(owner.pid);
      try {
        const reaper = spawn(process.execPath, [REAPER, String(owner.pid), String(victim.pid), victim.profile], { detached: true, stdio: 'ignore', windowsHide: true });
        reaper.unref();
        const up = await waitUntil(() => existsSync(path.join(victim.profile, 'DevToolsActivePort')), 30000, 200);
        must(up, 'the detached browser started');
        await sleep(2500); // the owner is alive: the watchdog must leave the browser alone
        must(isPidAlive(victim.pid), 'the watchdog did not touch the browser while its owner was alive');
        owner.kill('SIGKILL');
        const t0 = Date.now();
        const ok = await waitUntil(() => !isPidAlive(victim.pid) && !existsSync(victim.profile), 45000, 250);
        must(ok, `45 s after the owner died: browser alive ${isPidAlive(victim.pid)}, profile exists ${existsSync(victim.profile)}`);
        return `browser and profile gone ${((Date.now() - t0) / 1000).toFixed(1)} s after the owner died`;
      } finally {
        victim.stop();
        owner.kill('SIGKILL'); // a no-op when it is gone already
      }
    });

    await group('watchdog never stops a process whose command line does not name its profile folder (a recycled pid)', async () => {
      const bystander = startDetachedBrowser(b); // an innocent browser with its own profile
      const claimed = path.join(PROFILES, `${stamp()}-${process.pid}-${randomId(3)}`); // the folder the watchdog was told to guard
      mkdirSync(claimed, { recursive: true });
      const owner = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });
      spawnedPids.add(owner.pid);
      try {
        await waitUntil(() => existsSync(path.join(bystander.profile, 'DevToolsActivePort')), 30000, 200);
        const reaper = spawn(process.execPath, [REAPER, String(owner.pid), String(bystander.pid), claimed], { detached: true, stdio: 'ignore', windowsHide: true });
        reaper.unref();
        await sleep(1500);
        owner.kill('SIGKILL');
        const cleaned = await waitUntil(() => !existsSync(claimed), 45000, 250); // it finishes by deleting the folder it guards
        must(cleaned, 'the watchdog did its (empty) job and deleted the folder it was told to guard');
        must(isPidAlive(bystander.pid), 'the bystander browser was NOT stopped: its command line does not contain the guarded folder');
      } finally {
        bystander.stop();
        removeDirSync(claimed);
        owner.kill('SIGKILL'); // a no-op when it is gone already
      }
    });

    for (const [mode, expectedCode, stderrPattern] of [['exit', 3, null], ['throw', 1, /deliberate uncaught error/], ['reject', 1, /deliberate unhandled rejection/], ['close', 0, null]]) {
      await group(`exit hook, mode "${mode}": the browser is stopped by the owner itself and the profile is removed`, async () => {
        const h = await startHolder(b, mode);
        const { code } = await h.exited;
        const t0 = Date.now();
        must(code === expectedCode, `the helper exited with ${code}, expected ${expectedCode}. stderr: ${h.stderr().slice(-300)}`);
        if (stderrPattern) must(stderrPattern.test(h.stderr()), `stderr: ${h.stderr().slice(-300)}`);
        // The owner's own exit handler does this synchronously; the 1 s polling watchdog cannot be that fast.
        const dead = await waitUntil(() => !isPidAlive(h.browserPid), 1500, 50);
        must(dead, `the browser (pid ${h.browserPid}) was still alive ${Date.now() - t0} ms after its owner ended`);
        const clean = await waitUntil(() => !existsSync(h.profile), 20000, 250);
        must(clean, `the profile folder still exists: ${h.profile}`);
      });
    }
  }
}
