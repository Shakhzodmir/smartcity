/**
 * report.json and report.md of one invocation of run.mjs.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NON_FAILING_TYPES } from './problems.mjs';
import { truncate } from './util.mjs';

/** Problems that make a run fail. */
export const isFailingProblem = (p) => !p.allowed && !NON_FAILING_TYPES.has(p.type);

/** Counts for the top of the report. */
export function summarize(runs) {
  const count = (status) => runs.filter((r) => r.status === status).length;
  return {
    runs: runs.length,
    passed: count('passed'),
    failed: count('failed'),
    timeout: count('timeout'),
    error: count('error'),
    unexpectedProblems: runs.reduce((n, r) => n + r.problems.filter(isFailingProblem).length, 0),
    warnings: runs.reduce((n, r) => n + r.problems.filter((p) => p.type === 'warning').length, 0),
    uncoveredControls: runs.reduce((n, r) => n + (r.controls?.uncovered?.length || 0), 0),
  };
}

/** Exit code: 0 all passed, 1 a test failed, 2 the harness could not run something. */
export function exitCodeFor(runs) {
  if (runs.some((r) => r.status === 'error')) return 2;
  if (runs.some((r) => r.status !== 'passed')) return 1;
  return 0;
}

const cell = (text, n = 140) => truncate(String(text ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|'), n);
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
const verdict = (status) => ({ passed: 'PASS', failed: 'FAIL', timeout: 'TIMEOUT', error: 'ERROR' }[status] || status);

/** @param {object} report */
export function toMarkdown(report) {
  const s = report.summary;
  const out = [];
  out.push(`# QA report ${path.basename(report.runDir)}`, '');
  out.push(`**${report.exitCode === 0 ? 'PASS' : 'NOT OK'}** (exit code ${report.exitCode}): ${s.runs} run(s), ${s.passed} passed, ${s.failed} failed, ${s.timeout} timed out, ${s.error} harness error(s). ` +
    `Unexpected problems: ${s.unexpectedProblems}. Warnings: ${s.warnings}. Uncovered controls: ${s.uncoveredControls}. Time: ${seconds(report.durationMs)}.`, '');
  out.push(`Command: \`${report.command}\``, `Node ${report.node}, ${report.platform}. Mode: ${report.mode}.`, '');
  out.push('| # | scenario | viewport | browser | result | time | steps ok | problems | uncovered |', '|---|---|---|---|---|---|---|---|---|');
  report.runs.forEach((r, i) => {
    const okSteps = r.steps.filter((x) => x.ok).length;
    out.push(`| ${i + 1} | ${cell(r.scenario)} | ${r.viewport.name} | ${r.browser.name} | **${verdict(r.status)}** | ${seconds(r.durationMs)} | ${okSteps}/${r.steps.length} | ${r.problems.filter(isFailingProblem).length} | ${r.controls?.uncovered?.length ?? 0} |`);
  });
  out.push('');
  report.runs.forEach((r, i) => {
    out.push(`## ${i + 1}. ${cell(r.scenario)} | ${r.viewport.name} ${r.viewport.width}x${r.viewport.height} | ${r.browser.name}: ${verdict(r.status)}`, '');
    out.push(`- URL: \`${r.url}\``, `- Browser: ${r.browser.version || r.browser.name}${r.browser.pid ? ` (pid ${r.browser.pid})` : ''}`);
    if (r.error) out.push(`- **Error:** ${cell(r.error, 600)}`);
    for (const f of r.failures) out.push(`- **Why it failed:** ${cell(f, 400)}`);
    out.push('');
    if (r.steps.length) {
      out.push('| step | result | ms | problems | screenshots |', '|---|---|---|---|---|');
      for (const st of r.steps) {
        const shots = st.shots.map((f) => `[${path.basename(f)}](${f})`).join(' ');
        out.push(`| ${cell(st.label, 80)} | ${st.ok ? 'ok' : `**FAIL** ${cell(st.error, 200)}`} | ${st.ms} | ${st.problemCount} | ${shots} |`);
      }
      out.push('');
    }
    const bad = r.problems.filter(isFailingProblem);
    const allowed = r.problems.filter((p) => p.allowed);
    const warnings = r.problems.filter((p) => p.type === 'warning');
    if (bad.length) {
      out.push(`**Unexpected problems (${bad.length})**`, '', '| type | step | text | where |', '|---|---|---|---|');
      for (const p of bad) out.push(`| ${p.type} | ${cell(p.step, 40)} | ${cell(p.text, 220)} | ${cell(p.url ? `${p.url}${p.line ? `:${p.line}` : ''}` : '', 100)} |`);
      out.push('');
    }
    if (allowed.length) {
      out.push(`Allowed problems (${allowed.length}): ${allowed.map((p) => `${p.type} "${cell(p.text, 60)}" (${p.allowedBy})`).join('; ')}`, '');
    }
    if (warnings.length) out.push(`Warnings (${warnings.length}): ${warnings.slice(0, 8).map((p) => cell(p.text, 100)).join(' | ')}`, '');
    if (r.expectedEvents.length) {
      out.push(`Deliberate events, not counted (${r.expectedEvents.length}): ${r.expectedEvents.slice(0, 8).map((e) => `${e.kind}: ${cell(e.text, 90)}`).join(' | ')}`, '');
    }
    const c = r.controls;
    if (c) {
      out.push(`Controls: ${c.seen} seen with a data-qa id, ${c.exercised} exercised, ${c.uncovered.length} never exercised.`);
      if (c.uncovered.length) out.push(`- Never exercised: ${c.uncovered.map((x) => `\`${x.qa}\` (${x.role}: ${cell(x.name, 30)})`).join(', ')}`);
      if (c.unlabeled.length) out.push(`- No data-qa: ${c.unlabeled.map((x) => `\`${x.selector}\` (${x.role}: ${cell(x.name, 30)})`).join(', ')}`);
      if (c.unnamed.length) out.push(`- No accessible name: ${c.unnamed.map((x) => `\`${x.qa || x.selector}\``).join(', ')}`);
      if (c.duplicates.length) out.push(`- Same data-qa on several controls: ${c.duplicates.map((x) => `\`${x.qa}\` x${x.count}`).join(', ')}`);
      if (c.small.length) out.push(`- Smaller than 44x44 px: ${c.small.map((x) => `\`${x.qa || x.selector}\` ${x.size}`).join(', ')}`);
      if (c.disabledOnly.length) out.push(`- Only ever seen disabled: ${c.disabledOnly.map((x) => `\`${x}\``).join(', ')}`);
      out.push('');
    }
    if (r.notes.length) out.push(`Notes: ${r.notes.map((n) => cell(n.text, 160)).join(' | ')}`, '');
  });
  return `${out.join('\n')}\n`;
}

/** Write report.json and report.md into the run folder. */
export async function writeReport(report) {
  await mkdir(report.runDir, { recursive: true });
  await writeFile(path.join(report.runDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(path.join(report.runDir, 'report.md'), toMarkdown(report));
}
