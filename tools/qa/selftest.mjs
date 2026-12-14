#!/usr/bin/env node
/**
 * Selftest of the QA tools. Runs them against the fixture pages in Chrome and Edge:
 * working pages must pass, every deliberately broken page must be reported as a failure with the
 * right problem type, and no browser process or profile folder may be left behind.
 *
 *   node tools/qa/selftest.mjs                          everything, both browsers
 *   node tools/qa/selftest.mjs --browser chrome         one browser
 *   node tools/qa/selftest.mjs --group unit,api         only some groups: unit, api, cli, process
 *
 * Exit code 0 when everything passed, 1 otherwise. Output goes to .work/qa/selftest/<run>/.
 */
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT } from './cdp.mjs';
import { Results, profilesOf, waitUntil } from './selftest/harness.mjs';
import { apiNetworkTests } from './selftest/api-network-tests.mjs';
import { apiPageTests } from './selftest/api-page-tests.mjs';
import { cliTests } from './selftest/cli-tests.mjs';
import { processTests } from './selftest/process-tests.mjs';
import { unitTests } from './selftest/unit-tests.mjs';
import { randomId, stamp } from './lib/util.mjs';

const GROUPS = ['unit', 'api', 'cli', 'process'];
const USAGE = `Usage: node tools/qa/selftest.mjs [--browser chrome|edge|both] [--group unit,api,cli,process] [--max-minutes N]`;

/** Old selftest folders (screenshots add up): keep the newest ones and everything younger than an hour. */
function pruneOldWorkFolders(root, keep = 6) {
  try {
    const dirs = readdirSync(root).filter((n) => /^\d{8}-\d{6}-[0-9a-f]{6}$/.test(n)).sort().reverse();
    for (const name of dirs.slice(keep)) {
      const dir = path.join(root, name);
      if (Date.now() - statSync(dir).mtimeMs > 3600000) rmSync(dir, { recursive: true, force: true });
    }
  } catch { /* housekeeping only */ }
}

function parse(argv) {
  const opts = { browsers: ['chrome', 'edge'], groups: GROUPS, maxMinutes: 40 };
  for (let i = 0; i < argv.length; i++) {
    const [name, inline] = argv[i].split('=');
    const value = () => inline ?? argv[++i];
    if (name === '--browser') {
      const v = value();
      if (!['chrome', 'edge', 'both'].includes(v)) throw new Error(`--browser must be chrome, edge or both\n${USAGE}`);
      opts.browsers = v === 'both' ? ['chrome', 'edge'] : [v];
    } else if (name === '--group') {
      opts.groups = String(value()).split(',').filter(Boolean);
      const bad = opts.groups.filter((g) => !GROUPS.includes(g));
      if (bad.length) throw new Error(`Unknown group ${bad.join(', ')}\n${USAGE}`);
    } else if (name === '--max-minutes') {
      opts.maxMinutes = Number(value());
    } else if (name === '--help' || name === '-h') {
      console.log(USAGE);
      process.exit(0);
    } else {
      throw new Error(`Unknown option ${argv[i]}\n${USAGE}`);
    }
  }
  return opts;
}

async function main() {
  const opts = parse(process.argv.slice(2));
  const started = Date.now();
  const workRoot = path.join(PROJECT_ROOT, '.work', 'qa', 'selftest');
  const work = path.join(workRoot, `${stamp()}-${randomId(3)}`);
  mkdirSync(work, { recursive: true });
  pruneOldWorkFolders(workRoot);
  const out = path.join(work, 'runs');
  const results = new Results();
  console.log(`QA selftest: browsers ${opts.browsers.join('+')}, groups ${opts.groups.join(',')}, work folder ${work}\n`);

  const watchdog = setTimeout(() => {
    console.error(`\nSelftest cut off after ${opts.maxMinutes} minutes.`);
    process.exit(1); // the exit guard of the launcher stops every browser this process started
  }, opts.maxMinutes * 60000);

  const timed = async (group, fn) => {
    if (!opts.groups.includes(group)) return;
    const t0 = Date.now();
    console.log(`--- ${group} ---`);
    try {
      await fn();
    } catch (err) {
      results.add(group, 'both', 'the group itself crashed', false, err?.stack || String(err));
    }
    console.log(`--- ${group} done in ${((Date.now() - t0) / 1000).toFixed(1)} s ---\n`);
  };

  await timed('unit', () => unitTests({ results, work }));
  await timed('api', async () => {
    for (const browser of opts.browsers) {
      await apiPageTests({ results, browserName: browser, work });
      await apiNetworkTests({ results, browserName: browser, work });
    }
  });
  await timed('cli', () => cliTests({ results, out, browser: opts.browsers.length === 2 ? 'both' : opts.browsers[0] }));
  await timed('process', () => processTests({ results, browsers: opts.browsers, work, out }));

  // Nothing of ours may be left: every profile folder of a process we started is gone.
  if (opts.groups.length === GROUPS.length) {
    await results.check('leftovers', 'both', 'no profile folder of this selftest is left behind', async () => {
      const gone = await waitUntil(() => profilesOf().length === 0, 20000, 500);
      if (!gone) throw new Error(`left behind: ${profilesOf().join(', ')}`);
    });
  }
  clearTimeout(watchdog);

  const complete = opts.groups.length === GROUPS.length;
  const summary = { startedAt: new Date(started).toISOString(), seconds: Math.round((Date.now() - started) / 1000), groups: opts.groups, complete, browsers: {} };
  console.log('===== Result =====');
  for (const b of ['chrome', 'edge']) {
    if (!opts.browsers.includes(b)) continue;
    const { total, failed } = results.count(b);
    summary.browsers[b] = { passed: failed === 0, checks: total, failed };
    console.log(`${b}: ${failed === 0 ? 'PASSED' : 'FAILED'} (${total - failed}/${total} checks ok${failed ? `, ${failed} failed` : ''})`);
  }
  const failedRows = results.rows.filter((r) => !r.ok);
  if (failedRows.length) {
    console.log(`\nFailed checks (${failedRows.length}):`);
    for (const r of failedRows) console.log(` - [${r.browser}] ${r.group}: ${r.name}\n     ${String(r.detail).split('\n').slice(0, 6).join('\n     ')}`);
  }
  console.log(`\n${complete ? 'Complete run' : `PARTIAL run (groups: ${opts.groups.join(', ')})`}, ${summary.seconds} s. Results: ${path.join(work, 'results.json')}`);
  writeFileSync(path.join(work, 'results.json'), `${JSON.stringify({ summary, rows: results.rows }, null, 2)}\n`);
  return failedRows.length === 0 ? 0 : 1;
}

main().then(
  (code) => process.stdout.write('', () => process.exit(code)),
  (err) => {
    console.error(`Selftest error: ${err?.stack || err}`);
    process.exit(2);
  },
);
