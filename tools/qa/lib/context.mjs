/**
 * The test context `t` that a scenario receives, and the bookkeeping behind it
 * (steps, screenshots, control coverage, allowed problems).
 */
import { isDeepStrictEqual, inspect } from 'node:util';
import path from 'node:path';
import { toRegExp } from './args.mjs';
import { QaError, errorMessage, slug, sleep, truncate, withTimeout } from './util.mjs';

/** A failed t.expect(). */
export class ExpectationError extends QaError {
  constructor(message) {
    super(message, { code: 'expect' });
    this.name = 'ExpectationError';
  }
}

/** Thrown by t.step() after a step failed and was recorded, to stop the scenario. */
export class StepFailed extends QaError {
  constructor(stepName, cause) {
    super(`step "${stepName}" failed: ${errorMessage(cause)}`, { code: 'step-failed', cause });
    this.name = 'StepFailed';
  }
}

/** The text that --allow-problem patterns are tested against. */
export function problemText(p) {
  return `${p.type}: ${p.text}${p.url ? ` (${p.url}${p.line ? `:${p.line}` : ''})` : ''}`;
}

const fmt = (v) => truncate(inspect(v, { depth: 4, breakLength: Infinity }), 300);

/**
 * @param {{page: import('./page.mjs').Page, scenario: object, viewport: object, browser: {name: string, version: string},
 *   url: string, runDir: string, id: string, allow: RegExp[]}} init
 * @returns {{t: object, state: object}} `t` goes to the scenario, `state` stays with the runner
 */
export function createContext({ page, scenario, viewport, browser, url, runDir, id, allow }) {
  const steps = [];
  const shots = [];
  const notes = [];
  const allowPatterns = [...allow];
  const expectedProblems = new Set();
  const explicitExercised = new Set();
  const usedLabels = new Map();
  const shotNames = new Map();
  let activeStep = null;
  let failures = 0;
  const cov = { seen: new Map(), unlabeled: new Map(), small: new Map(), unnamed: new Map(), duplicates: new Map(), disabled: new Map(), snapshots: 0 };

  /** Remember what a controls() snapshot found; the union over all snapshots is what counts. */
  function recordControls(list) {
    cov.snapshots++;
    const counts = new Map();
    for (const c of list) {
      const key = c.qa || c.selector;
      if (c.qa) counts.set(c.qa, (counts.get(c.qa) || 0) + 1);
      if (c.disabled) {
        if (c.qa) cov.disabled.set(c.qa, c);
        continue;
      }
      if (c.qa) cov.seen.set(c.qa, { ...c, step: cov.seen.get(c.qa)?.step ?? page.step });
      else cov.unlabeled.set(c.selector, { ...c, step: cov.unlabeled.get(c.selector)?.step ?? page.step });
      if (!c.ok44) cov.small.set(key, c);
      if (!c.name) cov.unnamed.set(key, c);
    }
    for (const [qa, n] of counts) if (n > 1) cov.duplicates.set(qa, Math.max(cov.duplicates.get(qa) || 0, n));
  }

  async function snapshotControls() {
    try {
      recordControls(await page._callT(3000, 'controls', {}));
    } catch { /* a page that is gone or busy has no controls to count */ }
  }

  async function shot(name, opts = {}) {
    const n = (shotNames.get(name) || 0) + 1;
    shotNames.set(name, n);
    const file = path.join(runDir, 'shots', `${id}--${slug(name)}${n > 1 ? `-${n}` : ''}.png`);
    const info = await page.screenshot(file, opts);
    const rel = path.relative(runDir, file).split(path.sep).join('/');
    shots.push({ name, file: rel, step: page.step, width: info.width, height: info.height });
    activeStep?.shots.push(rel);
    return info;
  }

  /** A screenshot that must never hide the real error: short timeout, no exception. */
  async function safeShot(name) {
    try {
      await withTimeout(shot(name, { timeout: 8000 }), 9000, 'screenshot timed out');
      return shots[shots.length - 1].file;
    } catch {
      return null;
    }
  }

  async function step(name, fn, opts = {}) {
    const parent = activeStep;
    const count = (usedLabels.get(name) || 0) + 1;
    usedLabels.set(name, count);
    const label = `${parent ? `${parent.label} > ` : ''}${name}${count > 1 ? ` #${count}` : ''}`;
    const rec = { name, label, ok: null, ms: 0, error: null, soft: !!opts.soft, shots: [], failureShot: null };
    steps.push(rec);
    activeStep = rec;
    const previousLabel = page.step;
    page.setStep(label);
    const started = performance.now();
    try {
      const run = Promise.resolve().then(fn);
      const value = await (opts.timeout ? withTimeout(run, opts.timeout, `step "${name}" timed out after ${opts.timeout} ms`) : run);
      rec.ok = true;
      return value;
    } catch (err) {
      rec.ok = false;
      rec.error = truncate(errorMessage(err), 1500);
      failures++;
      rec.failureShot = await safeShot(`failure-${failures}`);
      if (!opts.soft) throw new StepFailed(name, err);
      return undefined;
    } finally {
      rec.ms = Math.round(performance.now() - started);
      activeStep = parent;
      page.setStep(previousLabel);
      await snapshotControls();
    }
  }

  let lastSnapshot = 0;
  /** After an action the visible controls may differ (a dialog opened): look again, but not on every key press. */
  page.afterAction = async () => {
    if (Date.now() - lastSnapshot < 80) return;
    lastSnapshot = Date.now();
    await snapshotControls();
  };

  const t = {
    page,
    viewport,
    browser,
    url,
    runDir,
    scenario: scenario.name,

    /** Run one named unit of the test. A failure takes a screenshot and stops the scenario (soft: true keeps going). */
    step,

    /** Fail the step unless `condition` is truthy. */
    expect(condition, message = 'expectation failed') {
      if (!condition) throw new ExpectationError(message);
    },

    /** Fail the step unless `actual` deep-equals `expected`. */
    expectEqual(actual, expected, message = 'values differ') {
      if (!isDeepStrictEqual(actual, expected)) throw new ExpectationError(`${message}: expected ${fmt(expected)}, got ${fmt(actual)}`);
    },

    /** Fail the step unless `text` matches `pattern` (RegExp or substring). */
    expectMatch(text, pattern, message = 'text does not match') {
      const ok = pattern instanceof RegExp ? pattern.test(String(text)) : String(text).includes(String(pattern));
      if (!ok) throw new ExpectationError(`${message}: ${fmt(String(text))} does not match ${String(pattern)}`);
    },

    /** Save a screenshot into the run folder (shots/). */
    shot,

    /**
     * Every visible interactive element: {qa, tag, role, name, rect, ok44, disabled, source, selector}.
     * ok44 tells whether the box is at least 44x44 px.
     */
    async controls(opts = {}) {
      const list = await page.call('controls', opts);
      recordControls(list);
      return list;
    },

    /** Mark data-qa ids as covered although no click/tap/type touched them (shortcuts, swipes, ...). */
    exercise(...ids) {
      for (const id of ids.flat()) explicitExercised.add(String(id));
    },

    /** Do not fail on problems that match (RegExp or text). Matched against "type: text (url:line)". */
    allowProblem(pattern) {
      allowPatterns.push(pattern instanceof RegExp ? pattern : toRegExp(String(pattern)));
    },

    /**
     * Assert that a problem was captured (an error state that the test provoked on purpose) and
     * do not fail on it. Returns the matching problems.
     */
    expectProblem(pattern, { min = 1 } = {}) {
      const re = pattern instanceof RegExp ? pattern : toRegExp(String(pattern));
      const hits = page.problems.filter((p) => re.test(problemText(p)));
      if (hits.length < min) {
        const seen = page.problems.map((p) => `${p.type}: ${truncate(p.text, 80)}`).join(' | ') || 'none';
        throw new ExpectationError(`expected at least ${min} problem(s) matching ${re}, captured: ${seen}`);
      }
      hits.forEach((h) => expectedProblems.add(h));
      return hits;
    },

    /** Add a line to the report. */
    note(text) {
      notes.push({ step: page.step, text: String(text) });
    },

    sleep,
    /** tap() on touch viewports, click() otherwise. */
    activate: (selector, opts) => page.activate(selector, opts),
  };

  const state = {
    steps,
    shots,
    notes,
    shot,
    safeShot,
    snapshotControls,

    /** Problems with their allow status, for the report. */
    problems() {
      return page.problems.map((p) => {
        const text = problemText(p);
        const allowedBy = expectedProblems.has(p) ? 'expectProblem' : allowPatterns.some((re) => re.test(text)) ? 'allow-list' : null;
        return { type: p.type, text: p.text, url: p.url, line: p.line, time: p.time, step: p.step, allowed: allowedBy !== null, allowedBy };
      });
    },

    /** Control coverage summary. */
    controls() {
      const exercised = new Set([...page.exercised, ...explicitExercised]);
      const strip = (c) => ({ qa: c.qa, role: c.role, name: c.name, tag: c.tag, rect: c.rect, selector: c.selector, step: c.step });
      const disabledOnly = [...cov.disabled.keys()].filter((qa) => !cov.seen.has(qa));
      return {
        snapshots: cov.snapshots,
        seen: cov.seen.size,
        exercised: [...cov.seen.keys()].filter((qa) => exercised.has(qa)).length,
        uncovered: [...cov.seen.values()].filter((c) => !exercised.has(c.qa)).map(strip),
        unlabeled: [...cov.unlabeled.values()].map(strip),
        unnamed: [...cov.unnamed.values()].map(strip),
        small: [...cov.small.values()].map((c) => ({ ...strip(c), size: `${Math.round(c.rect.width)}x${Math.round(c.rect.height)}` })),
        duplicates: [...cov.duplicates].map(([qa, count]) => ({ qa, count })),
        disabledOnly,
      };
    },
  };

  return { t, state };
}
