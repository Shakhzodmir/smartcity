/**
 * Command line of run.mjs.
 */
import { QaError } from './util.mjs';

export const USAGE = `QA runner: opens a page in a real browser, runs a scenario, reports every problem.

Usage:
  node tools/qa/run.mjs <scenario.mjs ...> [options]

Options:
  --viewport <list>     kiosk,laptop,phone,tablet (see viewports.json) or WIDTHxHEIGHT[@dpr]; default: the scenario's own list, else kiosk
  --browser <name>      chrome | edge | both (default chrome)
  --url <url>           open this instead of the url of the scenarios (relative to the project folder, or absolute)
  --http                serve the project folder on 127.0.0.1 instead of opening file:/// URLs
  --out <dir>           folder for run folders (default .work/qa/runs); a run folder <yyyymmdd-hhmmss>-<rand> is created inside
  --headed              show the browser window (default: headless)
  --timeout <ms>        cut off one scenario run after this time, kill its browser (default 120000)
  --strict-controls     fail when a control was never exercised, has no data-qa, no accessible name, or a duplicate data-qa
  --allow-problem <re>  do not fail on problems whose "type: text (url)" matches this regex; repeatable; /re/flags is accepted
  --help                this text

Exit code: 0 everything passed, 1 a test failed or an unexpected problem was captured, 2 the tool itself could not run.`;

const VALUE_FLAGS = new Set(['viewport', 'browser', 'url', 'out', 'timeout', 'allow-problem']);
const BOOLEAN_FLAGS = new Set(['http', 'headed', 'strict-controls', 'help']);

/** Error for a wrong command line (exit code 2). */
export class UsageError extends QaError {
  constructor(message) {
    super(message, { code: 'usage' });
  }
}

/**
 * Parse process.argv.slice(2).
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const args = { scenarios: [], viewports: null, browser: 'chrome', url: null, http: false, out: null, headed: false, timeout: 120000, strictControls: false, allowProblems: [], help: false };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '-h') {
      args.help = true;
      continue;
    }
    if (!token.startsWith('--')) {
      args.scenarios.push(token);
      continue;
    }
    const eq = token.indexOf('=');
    const name = token.slice(2, eq >= 0 ? eq : undefined);
    if (BOOLEAN_FLAGS.has(name)) {
      if (eq >= 0) throw new UsageError(`--${name} does not take a value`);
      if (name === 'http') args.http = true;
      else if (name === 'headed') args.headed = true;
      else if (name === 'help') args.help = true;
      else args.strictControls = true;
      continue;
    }
    if (!VALUE_FLAGS.has(name)) throw new UsageError(`Unknown option --${name}`);
    const value = eq >= 0 ? token.slice(eq + 1) : argv[++i];
    if (value === undefined || (eq < 0 && value.startsWith('--'))) throw new UsageError(`--${name} needs a value`);
    if (name === 'viewport') args.viewports = [...(args.viewports || []), ...value.split(',').map((v) => v.trim()).filter(Boolean)];
    else if (name === 'browser') {
      if (!['chrome', 'edge', 'both'].includes(value)) throw new UsageError('--browser must be chrome, edge or both');
      args.browser = value;
    } else if (name === 'url') args.url = value;
    else if (name === 'out') args.out = value;
    else if (name === 'timeout') {
      args.timeout = Number(value);
      if (!Number.isFinite(args.timeout) || args.timeout < 1000) throw new UsageError('--timeout must be a number of milliseconds (at least 1000)');
    } else args.allowProblems.push(toRegExp(value));
  }
  return args;
}

/** "/text/i" or plain "text" -> RegExp (plain text is case-insensitive). */
export function toRegExp(value) {
  const m = /^\/(.+)\/([a-z]*)$/s.exec(value);
  try {
    return m ? new RegExp(m[1], m[2]) : new RegExp(value, 'i');
  } catch (err) {
    throw new UsageError(`Bad regular expression "${value}": ${err.message}`);
  }
}
