/**
 * A machine-wide limit on how many browsers this tool keeps open at the same time.
 *
 * Why: several agents (and the person who owns the computer) share one machine. A headless browser that renders the
 * 1920 x 3414 kiosk page needs hundreds of MB, so a dozen of them at once make the whole computer crawl.
 * Every browser that starts through tools/qa first takes a "slot": a lock file in .work/qa/slots/.
 * When every slot is taken, or the computer is short of free memory, the start waits for its turn.
 *
 * Settings (environment variables):
 *   QA_MAX_BROWSERS  number of slots, default 3; 0 switches the limit off
 *   QA_MIN_FREE_MB   do not start a browser while less memory than this is free, default 1200
 *   QA_SLOT_WAIT_MS  longest wait for a slot, default 1200000 (20 minutes); after that the browser starts anyway
 *
 * A slot whose owner (a Node process) is gone is taken over. A slot is released when the browser ends and when
 * the Node process exits. Nothing here selects or stops processes: it only creates and removes its own lock files.
 */
import { closeSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sleep } from './util.mjs';

/** Lock files this process holds right now (removed again when the process exits). */
const held = new Set();
let guardInstalled = false;

function installGuard() {
  if (guardInstalled) return;
  guardInstalled = true;
  process.on('exit', () => {
    for (const file of held) {
      try { unlinkSync(file); } catch { /* already gone */ }
    }
  });
}

function envInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM'; // the process exists, it just belongs to someone else
  }
}

/** Create the lock file; false when somebody else holds it. */
function tryCreate(file) {
  let fd;
  try {
    fd = openSync(file, 'wx');
  } catch (err) {
    if (err.code === 'EEXIST') return false;
    throw err;
  }
  try {
    writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }));
  } finally {
    closeSync(fd);
  }
  return true;
}

/** Is the lock file left over (owner gone, never filled in, or held for absurdly long)? */
function isStale(file, maxHoldMs) {
  let text;
  let age;
  try {
    text = readFileSync(file, 'utf8');
    age = Date.now() - statSync(file).mtimeMs;
  } catch {
    return false; // gone or just replaced: not ours to judge
  }
  let info = null;
  try { info = JSON.parse(text); } catch { /* half written */ }
  if (!info) return age > 10000;
  if (!pidAlive(info.pid)) return true;
  return age > maxHoldMs;
}

/** Remove a stale lock file and take its place. */
function takeOver(file, maxHoldMs) {
  if (!isStale(file, maxHoldMs)) return false;
  try { unlinkSync(file); } catch { /* somebody else took it over first */ }
  return tryCreate(file);
}

/**
 * Wait for a free slot and take it.
 * @param {{dir: string, max?: number, minFreeMb?: number, waitMs?: number, maxHoldMs?: number, freeMb?: () => number, log?: (s: string) => void}} o
 * @returns {Promise<{file: string, release: () => void} | null>} null when the limit is off or the wait ran out
 */
export async function acquireSlot({
  dir,
  max = envInt('QA_MAX_BROWSERS', 3),
  minFreeMb = envInt('QA_MIN_FREE_MB', 1200),
  waitMs = envInt('QA_SLOT_WAIT_MS', 1200000),
  maxHoldMs = 40 * 60000,
  freeMb = () => os.freemem() / 1048576,
  log = (s) => console.error(s),
} = {}) {
  if (!(max > 0)) return null;
  installGuard();
  mkdirSync(dir, { recursive: true });
  const deadline = Date.now() + waitMs;
  let told = false;
  for (let attempt = 0; ; attempt++) {
    const free = freeMb();
    if (free >= minFreeMb) {
      for (let i = 0; i < max; i++) {
        const file = path.join(dir, `slot-${i}.lock`);
        if (tryCreate(file) || takeOver(file, maxHoldMs)) {
          held.add(file);
          return {
            file,
            release() {
              if (!held.delete(file)) return;
              try {
                const info = JSON.parse(readFileSync(file, 'utf8'));
                if (info.pid === process.pid) unlinkSync(file);
              } catch { /* already gone */ }
            },
          };
        }
      }
    }
    if (Date.now() >= deadline) {
      log(`[qa] no free browser slot after ${Math.round(waitMs / 1000)} s: starting anyway`);
      return null;
    }
    if (!told && attempt >= 8) {
      told = true;
      log(`[qa] waiting for a free browser slot (${max} at most at a time, ${Math.round(free)} MB free memory, ${minFreeMb} MB needed): other test runs are using the computer`);
    }
    await sleep(300 + (process.pid % 7) * 90 + Math.min(attempt, 10) * 60);
  }
}
