#!/usr/bin/env node
/**
 * QA runner. Opens scenarios in a real browser (Chrome and/or Edge), runs them on one or more
 * viewports, and writes a report of every step, problem and control that was never exercised.
 *
 *   node tools/qa/run.mjs tools/qa/scenarios/demo.mjs --viewport kiosk,phone --browser both
 *
 * Run `node tools/qa/run.mjs --help` for the options. Exit code: 0 passed, 1 a test failed or an
 * unexpected problem was captured, 2 the tool itself could not run.
 */
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROJECT_ROOT, launch } from './cdp.mjs';
import { USAGE, UsageError, parseArgs, toRegExp } from './lib/args.mjs';
import { StepFailed, createContext } from './lib/context.mjs';
import { exitCodeFor, isFailingProblem, summarize, writeReport } from './lib/report.mjs';
import { startStaticServer } from './lib/server.mjs';
import { buildUrl } from './lib/urls.mjs';
import { QaError, errorMessage, randomId, slug, sleep, stamp, truncate } from './lib/util.mjs';
import { loadViewports, resolveViewport } from './lib/viewports.mjs';

/** Wait this long after run() returns so that late errors (timers, pending requests) are still caught. */
const GRACE_MS = 300;

/** Import scenario modules. Each exports default {name, url, viewports?, setup?, run(t)}. */
async function loadScenarios(files) {
  const scenarios = [];
  for (const file of files) {
    const abs = path.resolve(file);
    if (!existsSync(abs)) throw new UsageError(`Scenario file not found: ${file}`);
    let mod;
    try {
      mod = await import(pathToFileURL(abs).href);
    } catch (err) {
      throw new QaError(`Could not load scenario ${file}: ${err.message}`, { code: 'scenario-load' });
    }
    const list = [].concat(mod.default ?? []);
    if (!list.length) throw new QaError(`Scenario ${file} must export default {name, url, run(t)}`, { code: 'scenario-load' });
    for (const s of list) {
      if (typeof s?.run !== 'function') throw new QaError(`Scenario ${file}: "run" must be an async function run(t)`, { code: 'scenario-load' });
      if (s.open !== false && typeof s.url !== 'string') throw new QaError(`Scenario ${file}: "url" is missing (or set open: false)`, { code: 'scenario-load' });
      scenarios.push({ ...s, name: s.name || path.basename(file, path.extname(file)), file: abs });
    }
  }
  return scenarios;
}

/** Run one scenario on one viewport in one browser. Never throws: problems end up in the result. */
async function runOne({ scenario, viewport, browserName, args, runDir, origin }) {
  const id = `${slug(scenario.name)}__${slug(viewport.name)}__${browserName}`;
  const started = Date.now();
  const url = scenario.open === false ? null : buildUrl(args.url ?? scenario.url, { root: PROJECT_ROOT, origin });
  const result = {
    id,
    scenario: scenario.name,
    scenarioFile: path.relative(PROJECT_ROOT, scenario.file).split(path.sep).join('/'),
    url: url ?? '(the scenario opens its own pages)',
    viewport,
    browser: { name: browserName },
    status: 'error',
    startedAt: new Date(started).toISOString(),
    durationMs: 0,
    error: null,
    failures: [],
    steps: [],
    problems: [],
    expectedEvents: [],
    notes: [],
    shots: [],
    controls: null,
  };

  let browser;
  try {
    browser = await launch({ browser: browserName, headless: !args.headed });
  } catch (err) {
    result.error = `Could not start ${browserName}: ${errorMessage(err)}`;
    result.durationMs = Date.now() - started;
    return result;
  }
  result.browser = { name: browserName, version: browser.version, pid: browser.pid };

  let page = null;
  let ctx = null;
  let timedOut = false;
  let timer;
  let failure = null;
  try {
    const work = (async () => {
      page = await browser.newPage({ width: viewport.width, height: viewport.height, dpr: viewport.dpr, mobile: viewport.mobile, touch: viewport.touch, ...scenario.page });
      if (scenario.timeout) page.timeout = scenario.timeout;
      ctx = createContext({ page, scenario, viewport, browser: { name: browserName, version: browser.version }, url, runDir, id, allow: [...args.allowProblems, ...(scenario.allowProblems || []).map((p) => (p instanceof RegExp ? p : toRegExp(String(p))))] });
      if (scenario.setup) await scenario.setup(ctx.t);
      if (url) await ctx.t.step('open', () => page.goto(url));
      await scenario.run(ctx.t);
      page.setStep('(after the run)');
      await sleep(GRACE_MS);
    })();
    work.catch(() => {}); // after a cut-off the browser is killed and this promise rejects later
    const guard = new Promise((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        reject(new QaError(`cut off after ${args.timeout} ms (--timeout) while in step "${page?.step || '(starting)'}"; the browser was killed`, { code: 'run-timeout' }));
      }, args.timeout);
    });
    guard.catch(() => {});
    await Promise.race([work, guard]);
  } catch (err) {
    failure = err;
  } finally {
    clearTimeout(timer);
  }

  try {
    if (ctx && !timedOut) {
      if (!page.closed && !page.crashed) {
        await ctx.state.snapshotControls();
        await ctx.state.safeShot('final');
      }
    }
    compose(result, { ctx, page, failure, timedOut, args });
  } catch (err) {
    result.status = 'error';
    result.error = `Could not build the result: ${errorMessage(err)}`;
  } finally {
    if (timedOut) await browser.kill();
    else await browser.close().catch(() => browser.kill());
  }
  result.durationMs = Date.now() - started;
  return result;
}

/** Fill the result from what the context and the page recorded. */
function compose(result, { ctx, page, failure, timedOut, args }) {
  const state = ctx?.state;
  const problems = state ? state.problems() : [];
  const steps = (state?.steps ?? []).map((s) => ({ name: s.name, label: s.label, ok: s.ok === null ? false : s.ok, ms: s.ms, error: s.ok === null ? 'still running when the run was cut off' : s.error, soft: s.soft, shots: s.shots, problemCount: problems.filter((p) => p.step === s.label).length }));
  const failures = [];
  const realFailure = failure && !(failure instanceof StepFailed) ? failure : null;
  const failedSteps = steps.filter((s) => !s.ok);

  if (timedOut) failures.push(errorMessage(failure));
  else if (realFailure) {
    // An error outside any step (setup, the run() body itself): show it as its own step.
    steps.push({ name: '(scenario)', label: '(scenario)', ok: false, ms: 0, error: errorMessage(realFailure), soft: false, shots: [], problemCount: 0 });
    failures.push(`the scenario threw: ${errorMessage(realFailure)}`);
  }
  for (const s of failedSteps) if (!timedOut) failures.push(`step "${s.label}" failed: ${s.error}`);
  const bad = problems.filter(isFailingProblem);
  if (bad.length) {
    const kinds = [...new Set(bad.map((p) => p.type))].join(', ');
    failures.push(`${bad.length} unexpected problem(s) captured (${kinds})`);
  }

  const controls = state ? state.controls() : null;
  if (args.strictControls && controls) {
    if (controls.uncovered.length) failures.push(`--strict-controls: never exercised: ${controls.uncovered.map((c) => c.qa).join(', ')}`);
    if (controls.unlabeled.length) failures.push(`--strict-controls: controls without data-qa: ${controls.unlabeled.map((c) => c.selector).join(', ')}`);
    if (controls.unnamed.length) failures.push(`--strict-controls: controls without an accessible name: ${controls.unnamed.map((c) => c.qa || c.selector).join(', ')}`);
    if (controls.duplicates.length) failures.push(`--strict-controls: duplicate data-qa: ${controls.duplicates.map((c) => c.qa).join(', ')}`);
  }

  result.steps = steps;
  result.problems = problems;
  result.expectedEvents = page ? page.notes : [];
  result.notes = state?.notes ?? [];
  result.shots = state?.shots ?? [];
  result.controls = controls;
  result.failures = failures;
  result.error = timedOut ? errorMessage(failure) : failedSteps[0]?.error ?? (realFailure ? errorMessage(failure) : null);
  result.status = timedOut ? 'timeout' : failures.length ? 'failed' : 'passed';
}

/** One progress line per run (plus the reasons when it did not pass). */
function printRun(r) {
  const label = { passed: 'PASS   ', failed: 'FAIL   ', timeout: 'TIMEOUT', error: 'ERROR  ' }[r.status];
  const bad = r.problems.filter(isFailingProblem).length;
  console.log(`${label} ${r.scenario} | ${r.viewport.name} | ${r.browser.name} | ${(r.durationMs / 1000).toFixed(1)} s | steps ${r.steps.filter((s) => s.ok).length}/${r.steps.length} | problems ${bad}${r.controls?.uncovered.length ? ` | never exercised ${r.controls.uncovered.length}` : ''}`);
  if (r.status === 'passed') return;
  if (r.error) console.log(`        error: ${truncate(r.error, 400)}`);
  for (const f of r.failures.slice(0, 6)) console.log(`        - ${truncate(f, 300)}`);
  for (const p of r.problems.filter(isFailingProblem).slice(0, 6)) console.log(`        problem [${p.type}] ${truncate(p.text.replace(/\s+/g, ' '), 200)}${p.url ? ` (${p.url}${p.line ? `:${p.line}` : ''})` : ''} in step "${p.step}"`);
}

/**
 * Run the CLI. Returns the exit code.
 * @param {string[]} argv arguments after "node run.mjs"
 */
export async function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (err) {
    console.error(`Error: ${err.message}\n\n${USAGE}`);
    return 2;
  }
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  if (!args.scenarios.length) {
    console.error(`Error: no scenario file given.\n\n${USAGE}`);
    return 2;
  }

  const started = Date.now();
  let server = null;
  try {
    const presets = loadViewports();
    const scenarios = await loadScenarios(args.scenarios);
    const runDir = path.resolve(args.out ?? path.join(PROJECT_ROOT, '.work', 'qa', 'runs'), `${stamp()}-${randomId(3)}`);
    await mkdir(path.join(runDir, 'shots'), { recursive: true });
    if (args.http) server = await startStaticServer(PROJECT_ROOT);
    const browsers = args.browser === 'both' ? ['chrome', 'edge'] : [args.browser];

    const matrix = [];
    for (const scenario of scenarios) {
      for (const name of args.viewports ?? scenario.viewports ?? ['kiosk']) {
        const viewport = resolveViewport(name, presets);
        for (const browserName of browsers) matrix.push({ scenario, viewport, browserName });
      }
    }
    console.log(`QA run: ${matrix.length} run(s), ${args.http ? `http ${server.origin}` : 'file:// URLs'}, timeout ${args.timeout} ms per run`);

    const runs = [];
    for (const item of matrix) {
      const result = await runOne({ ...item, args, runDir, origin: server?.origin ?? null });
      runs.push(result);
      printRun(result);
    }

    const report = {
      schema: 1,
      runDir,
      command: `node tools/qa/run.mjs ${argv.join(' ')}`,
      node: process.version,
      platform: `${process.platform} ${process.arch}`,
      mode: args.http ? `http ${server.origin}` : 'file',
      startedAt: new Date(started).toISOString(),
      durationMs: Date.now() - started,
      summary: summarize(runs),
      exitCode: exitCodeFor(runs),
      runs,
    };
    await writeReport(report);
    const s = report.summary;
    console.log(`\n${s.passed}/${s.runs} passed, ${s.failed} failed, ${s.timeout} timed out, ${s.error} harness error(s); unexpected problems ${s.unexpectedProblems}, warnings ${s.warnings}, controls never exercised ${s.uncoveredControls}`);
    console.log(`Report: ${path.join(runDir, 'report.md')}`);
    console.log(`JSON:   ${path.join(runDir, 'report.json')}`);
    return report.exitCode;
  } catch (err) {
    console.error(`QA harness error: ${errorMessage(err)}`);
    return 2;
  } finally {
    await server?.close();
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main(process.argv.slice(2)).then(
    (code) => process.stdout.write('', () => process.exit(code)),
    (err) => {
      console.error(`QA harness error: ${err?.stack || err}`);
      process.exit(2);
    },
  );
}
