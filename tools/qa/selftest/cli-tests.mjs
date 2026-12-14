/**
 * Selftest part 1: drive run.mjs as a child process (exit codes and report.json are its real
 * interface) against the fixture pages. Working pages must pass, every broken page must be
 * reported with the right problem type.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { SCENARIOS, failing, isPidAlive, must, runCli, types, validShots } from './harness.mjs';

const tail = (text, n = 1200) => text.slice(-n);

export async function cliTests({ results, out, browser }) {
  const S = (name) => path.join(SCENARIOS, `${name}.mjs`);
  const pageUrl = (name) => `tools/qa/fixtures/pages/${name}.html`;

  /**
   * One invocation of run.mjs. `verify(run, result)` is called for every run (browser x viewport).
   */
  async function invoke(label, args, expectExit, verify, { raw = false, timeout } = {}) {
    const r = await runCli(raw ? args : [...args, '--browser', browser, '--out', out], { timeout });
    results.add('cli', 'both', `${label}: exit code ${expectExit}`, r.code === expectExit, r.code === expectExit ? '' : `got ${r.code}\n${tail(r.stdout)}\n${tail(r.stderr)}`);
    if (raw) return r;
    if (!r.report) {
      results.add('cli', 'both', `${label}: report.json written`, false, `${tail(r.stdout)}\n${tail(r.stderr)}`);
      return r;
    }
    results.add('cli', 'both', `${label}: report.md written`, existsSync(path.join(r.reportDir, 'report.md')));
    const browsersSeen = new Set(r.report.runs.map((x) => x.browser.name));
    const expectBrowsers = browser === 'both' ? ['chrome', 'edge'] : [browser];
    results.add('cli', 'both', `${label}: ran in ${expectBrowsers.join('+')}`, expectBrowsers.every((b) => browsersSeen.has(b)), [...browsersSeen].join(','));
    for (const run of r.report.runs) {
      const name = `${label} [${run.viewport.name}${run.scenario ? `, ${run.scenario}` : ''}]`;
      await results.check('cli', run.browser.name, name, () => {
        must(!isPidAlive(run.browser.pid), `browser pid ${run.browser.pid} is still alive after the run`);
        if (verify) verify(run, r);
      });
    }
    return r;
  }

  const passedClean = (run, r, steps) => {
    must(run.status === 'passed', `status ${run.status}: ${run.failures.join('; ')} ${run.error || ''}`);
    must(run.steps.every((s) => s.ok), 'every step is ok');
    if (steps) must(run.steps.length === steps, `expected ${steps} steps, got ${run.steps.length}`);
    must(run.problems.length === 0, `problems: ${run.problems.map((p) => `${p.type}: ${p.text}`).join(' | ')}`);
    validShots(run, r.reportDir);
  };

  // ---------------------------------------------------------------- working pages must pass
  await invoke('good page (file://, strict controls)', [S('good'), '--viewport', 'kiosk,phone', '--strict-controls'], 0, (run, r) => {
    passedClean(run, r, 16);
    must(run.controls.uncovered.length === 0 && run.controls.seen === 17, `controls seen ${run.controls.seen}, uncovered ${run.controls.uncovered.map((c) => c.qa)}`);
    must(run.expectedEvents.length >= 3, 'deliberate failures are listed as expected events');
    must(run.shots.some((s) => s.name === 'final') && run.shots.some((s) => s.name === 'full'), 'final and full-page screenshots exist');
  });
  await invoke('good page (--http)', [S('good'), '--viewport', 'tablet', '--strict-controls', '--http'], 0, (run, r) => {
    passedClean(run, r, 16);
    must(run.url.startsWith('http://127.0.0.1:'), `url ${run.url}`);
  });
  await invoke('path with space, Korean letters, query and hash (file://)', [S('path')], 0, (run, r) => {
    passedClean(run, r, 3);
    must(/space%20dir\/%ED%95%9C%EA%B8%80%20%ED%8F%B4%EB%8D%94\/probe%20page\.html\?q=.*&n=1#frag-1$/.test(run.url), `url ${run.url}`);
  });
  await invoke('path with space, Korean letters, query and hash (--http)', [S('path'), '--http'], 0, (run, r) => {
    passedClean(run, r, 3);
    must(/^http:\/\/127\.0\.0\.1:\d+\/tools\/qa\/fixtures\/pages\/space%20dir\/%ED%95%9C/.test(run.url) && run.url.endsWith('#frag-1'), `url ${run.url}`);
  });
  await invoke('error states on purpose (stub 500, block, offline, expected refusal) pass', [S('net')], 0, (run, r) => {
    must(run.status === 'passed' && run.steps.length === 7 && run.steps.every((s) => s.ok), `status ${run.status}, steps ${run.steps.map((s) => `${s.name}:${s.ok}`)}`);
    must(failing(run).length === 0, `unexpected problems: ${failing(run).map((p) => `${p.type}: ${p.text}`).join(' | ')}`);
    const expected = run.problems.filter((p) => p.allowedBy === 'expectProblem');
    must(expected.length >= 1 && expected.every((p) => /ERR_CONNECTION_REFUSED/.test(p.text)), `expectProblem hits: ${JSON.stringify(run.problems.map((p) => [p.type, p.allowedBy]))}`);
    must(run.expectedEvents.length >= 3, `deliberate stubs and blocks are listed as expected events (${run.expectedEvents.length})`);
    validShots(run, r.reportDir);
  });
  await invoke('warnings never fail a run', [S('warn')], 0, (run) => {
    must(run.status === 'passed', `status ${run.status}`);
    must(run.problems.some((p) => p.type === 'warning' && /deliberate warning/.test(p.text)), 'warning is recorded');
    must(failing(run).length === 0, 'no failing problem');
  });

  // ---------------------------------------------------------------- broken pages must fail, with the right type
  await invoke('console.error and console.assert', [S('bad-console')], 1, (run) => {
    must(run.status === 'failed', `status ${run.status}`);
    must(types(run).join() === 'console.assert,console.error', `types ${types(run)}`);
    const e = run.problems.find((p) => p.type === 'console.error');
    must(/deliberate console\.error on load \{code: 42\}/.test(e.text) && /bad-console\.html$/.test(e.url) && e.line === 8 && e.step === 'open' && e.time, `error record ${JSON.stringify(e)}`);
    must(run.problems.some((p) => p.type === 'warning'), 'the console.warn is recorded as a warning');
  });
  await invoke('uncaught exception and unhandled rejection', [S('bad-throw')], 1, (run) => {
    must(types(run).join() === 'exception,unhandledrejection', `types ${types(run)}`);
    must(run.problems.some((p) => p.type === 'exception' && /deliberate uncaught exception/.test(p.text)), 'exception text');
    must(run.problems.some((p) => p.type === 'unhandledrejection' && /deliberate unhandled rejection/.test(p.text)), 'rejection text');
  });
  await invoke('404 image and blocked fetch under file:// are failed requests', [S('bad-404')], 1, (run) => {
    const net = run.problems.filter((p) => p.type === 'network');
    must(net.some((p) => /ERR_FILE_NOT_FOUND/.test(p.text) && /does-not-exist\.png/.test(p.text)), `network problems: ${net.map((p) => p.text)}`);
    must(!run.problems.some((p) => p.type === 'http'), 'file:// has no HTTP status');
  });
  await invoke('404 image and file over --http are HTTP 404', [S('bad-404'), '--http'], 1, (run) => {
    const http = run.problems.filter((p) => p.type === 'http');
    must(http.length === 2 && http.every((p) => /^404 /.test(p.text)), `http problems: ${http.map((p) => p.text)}`);
    must(!run.problems.some((p) => p.type === 'network' || p.type === 'log.error'), `no duplicates: ${types(run)}`);
  });
  await invoke('alert, confirm and prompt are recorded and closed', [S('bad-alert')], 1, (run) => {
    const dialogs = run.problems.filter((p) => p.type === 'dialog').map((p) => p.text.split(':')[0]);
    must(dialogs.join() === 'alert,confirm,prompt', `dialogs ${dialogs}`);
    must(run.steps.every((s) => s.ok), 'the page was never blocked: every step passed');
  });
  await invoke('popups are recorded', [S('bad-popup')], 1, (run) => {
    const popups = run.problems.filter((p) => p.type === 'popup');
    must(popups.length === 2, `popups ${popups.length}`);
    must(popups.some((p) => /good\.html/.test(p.text)), 'the url of the target=_blank window is named');
  });
  await invoke('a covered button names the blocker', [S('bad-overlay')], 1, (run) => {
    const failed = run.steps.find((s) => !s.ok);
    must(failed && /click\("qa=covered"\) failed: obscured by <div#shield\.cover>/.test(failed.error), `error: ${failed?.error}`);
    must(/bad-overlay\.html/.test(failed.error) && /step "click on a covered button must fail"/.test(failed.error), 'the error names the URL and the step');
    must(run.steps.find((s) => s.name === 'click waits until the overlay is gone').ok, 'a click that has to wait for an overlay succeeds');
  });
  await invoke('soft and hard step failures', [S('bad-step')], 1, (run, r) => {
    const ok = run.steps.map((s) => `${s.name}:${s.ok}`).join('|');
    must(ok === 'open:true|soft failure:false|this step still runs:true|hard failure:false', ok);
    must(!run.steps.some((s) => s.name === 'never reached'), 'the scenario stops after a hard failure');
    must(run.shots.filter((s) => /^failure-/.test(s.name)).length === 2, 'a failure screenshot per failed step');
    validShots(run, r.reportDir);
  });
  await invoke('renderer crash', [S('bad-crash')], 1, (run) => {
    must(run.problems.some((p) => p.type === 'crash'), `types ${types(run)}`);
    must(/crashed/.test(run.error || ''), `error ${run.error}`);
  });

  // ---------------------------------------------------------------- hangs are cut off, the next scenario still runs
  const hang = await invoke('hung page and never-resolving scenario are cut off by --timeout', [S('bad-hang'), S('never-resolves'), S('warn'), '--timeout', '6000'], 1, null, { timeout: 120000 });
  if (hang.report) {
    const by = (name) => hang.report.runs.filter((x) => x.scenario === name);
    for (const name of ['bad-hang', 'never-resolves']) {
      for (const run of by(name)) {
        await results.check('cli', run.browser.name, `${name}: status timeout with a clear message`, () => {
          must(run.status === 'timeout', `status ${run.status}`);
          must(/cut off after 6000 ms \(--timeout\) while in step/.test(run.error), `error: ${run.error}`);
          must(run.durationMs < 20000, `took ${run.durationMs} ms`);
        });
      }
    }
    for (const run of by('warn')) await results.check('cli', run.browser.name, 'the scenario after a timeout still runs and passes', () => must(run.status === 'passed', run.status));
  }

  // ---------------------------------------------------------------- options and exit codes
  await invoke('--allow-problem lets deliberate problems pass', [S('bad-console'), '--allow-problem', 'deliberate console\\.error', '--allow-problem', '/failed assertion/i'], 0, (run) => {
    must(run.status === 'passed', `status ${run.status}`);
    must(run.problems.filter((p) => p.allowed && p.allowedBy === 'allow-list').length === 2, 'both are listed as allowed');
  });
  await invoke('--allow-problem that matches nothing does not hide problems', [S('bad-console'), '--allow-problem', 'nothing like this'], 1, (run) => must(failing(run).length === 2, 'still two failing problems'));
  await invoke('--url replaces the url of the scenario', [S('warn'), '--url', pageUrl('bad-console')], 1, (run) => must(types(run).includes('console.error'), `types ${types(run)}`));
  await invoke('a custom viewport', [S('warn'), '--viewport', '800x600@2+touch'], 0, (run) => {
    must(run.viewport.width === 800 && run.viewport.height === 600 && run.viewport.dpr === 2 && run.viewport.touch === true, JSON.stringify(run.viewport));
    const shot = run.shots.find((s) => s.name === 'final');
    must(shot.width === 1600 && shot.height === 1200, `final shot ${shot.width}x${shot.height}`);
  });
  await invoke('--strict-controls fails on controls that were not exercised', [S('controls'), '--strict-controls'], 1, (run) => {
    must(run.status === 'failed', `status ${run.status}`);
    const why = run.failures.join(' ');
    must(/never exercised/.test(why) && /without data-qa/.test(why) && /accessible name/.test(why) && /duplicate data-qa/.test(why), why);
  });
  await invoke('without --strict-controls the same findings are only reported', [S('controls')], 0, (run) => {
    must(run.status === 'passed', `status ${run.status}`);
    const c = run.controls;
    must(c.uncovered.length > 5 && c.unlabeled.length >= 2 && c.unnamed.some((x) => x.qa === 'icon-no-name') && c.duplicates.some((d) => d.qa === 'dup' && d.count === 2) && c.small.some((x) => x.qa === 'tiny') && c.disabledOnly.includes('disabled-one'), JSON.stringify(c).slice(0, 600));
    must(!c.uncovered.some((x) => x.qa === 'named-ok'), 'the clicked control is covered');
  });

  // ---------------------------------------------------------------- the tool refuses bad input (exit code 2)
  const bad = path.join(out, 'bad-syntax.mjs');
  mkdirSync(out, { recursive: true });
  writeFileSync(bad, 'export default { name: "x", url: "a.html", async run(t) { this is not javascript } };\n');
  const noRun = path.join(out, 'no-run.mjs');
  writeFileSync(noRun, 'export default { name: "no run", url: "a.html" };\n');
  const exit2 = [
    ['a missing scenario file', [path.join(out, 'does-not-exist.mjs'), '--out', out], /not found/i],
    ['a scenario with a syntax error', [bad, '--out', out], /Could not load scenario/],
    ['a scenario without run()', [noRun, '--out', out], /"run" must be/],
    ['an unknown option', [S('warn'), '--frobnicate'], /Unknown option/],
    ['a bad --browser', [S('warn'), '--browser', 'safari'], /--browser must be/],
    ['a bad --timeout', [S('warn'), '--timeout', 'soon'], /--timeout must be/],
    ['an unknown viewport', [S('warn'), '--viewport', 'nonsense', '--out', out], /Unknown viewport/],
    ['no scenario at all', [], /no scenario file/],
    ['a bad --allow-problem regex', [S('warn'), '--allow-problem', '/(/'], /Bad regular expression/],
  ];
  for (const [label, args, pattern] of exit2) {
    const r = await runCli(args, { timeout: 60000 });
    const ok = r.code === 2 && pattern.test(r.stderr + r.stdout);
    results.add('cli', 'both', `exit code 2 for ${label}`, ok, ok ? '' : `code ${r.code}: ${tail(r.stderr + r.stdout, 400)}`);
  }
  const help = await runCli(['--help']);
  results.add('cli', 'both', '--help prints the usage and exits 0', help.code === 0 && /Usage:/.test(help.stdout), `code ${help.code}`);
  const lastReport = hang.reportDir ? JSON.parse(readFileSync(path.join(hang.reportDir, 'report.json'), 'utf8')) : null;
  results.add('cli', 'both', 'the report folder is <out>/<yyyymmdd-hhmmss>-<rand>', !!lastReport && path.dirname(lastReport.runDir) === path.resolve(out) && /^\d{8}-\d{6}-[0-9a-f]{6}$/.test(path.basename(lastReport.runDir)), lastReport?.runDir);
}
