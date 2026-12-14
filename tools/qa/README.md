# tools/qa - browser test driver for the AION demo

A small test driver that opens a page in a **real Chrome or Edge** (headless by default), uses it
with **real mouse, touch and keyboard events**, and reports everything that goes wrong:
`console.error`, uncaught exceptions, failed requests, HTTP errors, `alert()` dialogs, popups,
crashes, controls that no test ever touched, steps that failed (with a screenshot).

* No dependencies: plain Node.js ES modules (Node 20 or newer; written and tested with Node 24) and the
  Chrome / Edge that are already installed. Nothing to `npm install`.
* It talks to the browser through the Chrome DevTools Protocol with a WebSocket client of its own
  (`lib/ws.mjs`; the built-in `WebSocket` of Node breaks on messages over 4 MiB, a full-page PNG is more).
* Windows is the tested platform. The code avoids Windows-only calls where it can, but only Windows was run.
* Everything it writes goes to `.work/qa/` (git-ignored): run reports, screenshots, throw-away browser profiles.

Contents: [quick start](#quick-start) - [command line](#command-line-runmjs) - [writing a scenario](#writing-a-scenario) -
[the page API](#the-page-api-cdpmjs) - [what is reported](#what-is-reported-and-what-is-not) -
[control coverage](#control-coverage) - [conventions for the demo](#conventions-for-the-demo-recommended) -
[using the driver without the runner](#using-the-driver-without-the-runner) -
[troubleshooting](#troubleshooting) - [known limits](#known-limits) - [self-test](#self-test)

## Quick start

```bash
# one scenario, Chrome, the viewports the scenario asks for
node tools/qa/run.mjs tools/qa/scenarios/home.mjs

# both browsers, three screen sizes, fail on controls nobody exercised
node tools/qa/run.mjs tools/qa/scenarios/home.mjs --browser both --viewport kiosk,phone,tablet --strict-controls

# serve the project on 127.0.0.1 instead of opening file:/// URLs (needed for cookies, fetch of local files, service workers)
node tools/qa/run.mjs tools/qa/scenarios/home.mjs --http

# a custom screen: WIDTHxHEIGHT[@dpr][+mobile][+touch]
node tools/qa/run.mjs tools/qa/scenarios/home.mjs --viewport 1920x3414+touch
```

The last lines of the output name the report:

```
PASS    home | kiosk | chrome | 6.2 s | steps 5/5 | problems 0
2/2 passed, 0 failed, 0 timed out, 0 harness error(s); unexpected problems 0, warnings 0, controls never exercised 0
Report: ...\.work\qa\runs\20261211-153012-a1b2c3\report.md
JSON:   ...\.work\qa\runs\20261211-153012-a1b2c3\report.json
```

Start a new scenario from [`scenarios/_template.mjs`](scenarios/_template.mjs). The folder `fixtures/` holds the
pages and scenarios that the self-test uses; they are good examples of every feature
(`fixtures/scenarios/good.mjs` uses almost the whole API).

Folder layout:

| Path | What it is |
|---|---|
| `run.mjs` | the runner (command line) |
| `cdp.mjs` | the driver: `launch()`, `Browser`, `Page` (use it directly if you do not want the runner) |
| `viewports.json` | the viewport presets (`kiosk`, `laptop`, `phone`, `tablet`); edit the kiosk size here |
| `lib/` | the parts: `ws` + `connection` (protocol), `launcher` (processes), `page` + `input` + `route` + `problems` + `page-scripts` (page API), `context` + `report` (the `t` object and the reports), `args`, `urls`, `server`, `viewports`, `util` |
| `reaper.mjs` | watchdog that stops a browser if its Node process was killed hard (see [troubleshooting](#a-browser-or-a-profile-folder-is-left-behind)) |
| `scenarios/` | your scenarios (`_template.mjs` to start from) |
| `fixtures/`, `selftest.mjs`, `selftest/` | test pages, broken pages and the self-test of the tool |

Other files in this folder (`diff.py`, `test_diff.py`) belong to a different tool and are not described here.

## Command line (`run.mjs`)

```
node tools/qa/run.mjs <scenario.mjs ...> [options]
```

| Option | Meaning |
|---|---|
| `--viewport <list>` | comma separated: `kiosk`, `laptop`, `phone`, `tablet` (from `viewports.json`) or `WIDTHxHEIGHT[@dpr][+mobile][+touch]`. May be repeated. Default: the `viewports` of the scenario, else `kiosk`. |
| `--browser <name>` | `chrome` (default), `edge` or `both`. |
| `--url <url>` | open this instead of the `url` of the scenarios. Relative to the project folder, or absolute. |
| `--http` | serve the project folder on `127.0.0.1` (random port, no caching) and open `http://` URLs instead of `file:///` URLs. |
| `--out <dir>` | where run folders are created (default `.work/qa/runs`). Every invocation makes its own `<yyyymmdd-hhmmss>-<rand>` folder inside. |
| `--headed` | show the browser window. Implemented, **not exercised by the self-test** (it needs a desktop). |
| `--timeout <ms>` | cut off **one** scenario run after this time and kill its browser (default 120000, minimum 1000). The run gets the status `timeout`; the next scenario still runs. |
| `--strict-controls` | fail runs that leave controls never exercised, without `data-qa`, without an accessible name, or with a duplicate `data-qa` (see [control coverage](#control-coverage)). |
| `--allow-problem <re>` | do not fail on problems whose text `type: text (url:line)` matches. Plain text is a case-insensitive regex; `/re/flags` is accepted. May be repeated. |
| `--help` | usage |

Scenarios are run one after the other: scenario x viewport x browser. Each run gets **its own browser process
with a fresh profile**, so nothing leaks between runs.

**Exit code:** `0` everything passed; `1` a step failed, an unexpected problem was captured, a run was cut off by
`--timeout`, or `--strict-controls` found something; `2` the tool itself could not run (bad command line, scenario
file missing or not loadable, browser did not start, harness error).

Eight instances may run at the same time (the self-test does it): every instance has its own run folder, browser
profile and DevTools port.

**Machine-wide browser limit.** Several people and agents share one computer, and a browser that renders the
1920 x 3414 kiosk page needs hundreds of MB. So every browser started through this tool (the runner, `launch()`)
first takes a *slot*: a lock file in `.work/qa/slots/` (`lib/slots.mjs`). By default at most **3** browsers are open at the same time on
the whole machine, and none is started while less than 1200 MB of memory is free; a start that has to wait prints one
line (`[qa] waiting for a free browser slot ...`) and goes on when a slot is free. A slot whose Node process died is taken over.
Settings: `QA_MAX_BROWSERS` (slots; `0` = no limit), `QA_MIN_FREE_MB`, `QA_SLOT_WAIT_MS` (longest wait, default 20 minutes; after that the browser starts anyway).
Consequence for you: run one scenario at a time, do not start a second runner "to be faster", and do not raise the limit.

**Keep `--timeout` below the timeout of whatever starts the command.** If a tool kills the Node process hard,
the browser is stopped by the watchdog a few seconds later, but the run has no report.

### Output

```
.work/qa/runs/20261211-153012-a1b2c3/
  report.json      everything, machine readable (schema below)
  report.md        the same for people: a table of runs, then per run the steps, problems, controls
  shots/           <scenario>__<viewport>__<browser>--<name>.png  (a "final" shot of every run, "failure-N" shots of failed steps)
```

`report.json` (`schema: 1`):

```
{ schema, runDir, command, node, platform, mode, startedAt, durationMs, exitCode,
  summary: { runs, passed, failed, timeout, error, unexpectedProblems, warnings, uncoveredControls },
  runs: [ {
    id, scenario, scenarioFile, url, viewport: {name,width,height,dpr,mobile,touch}, browser: {name,version,pid},
    status: 'passed' | 'failed' | 'timeout' | 'error', startedAt, durationMs, error, failures: [text],
    steps:    [ {name, label, ok, ms, error, soft, shots: [file], problemCount} ],
    problems: [ {type, text, url, line, time, step, allowed, allowedBy} ],   // allowedBy: 'allow-list' | 'expectProblem' | null
    expectedEvents: [ {kind, text, time, step} ],                            // stubbed / blocked / offline requests: deliberate, not counted
    notes:    [ {step, text} ],                                              // t.note()
    shots:    [ {name, file, step, width, height} ],                         // file is relative to the run folder
    controls: { snapshots, seen, exercised, uncovered, unlabeled, unnamed, small, duplicates, disabledOnly }
  } ] }
```

A run is `passed` only if no step failed, no problem outside the allow-lists was captured (warnings never count),
the scenario did not throw, and (with `--strict-controls`) coverage is complete. `error` means the tool failed
for that run (for example the browser could not start).

## Writing a scenario

A scenario is an ES module whose default export is an object (or an array of objects):

```js
export default {
  name: 'home',                       // shown in the report (default: the file name)
  url: 'index.html?qa=1',             // relative to the project folder, or absolute; "open: false" when run() opens its own pages
  viewports: ['kiosk', 'phone'],      // used when --viewport is not given
  page: { locale: 'ko-KR' },          // extra options for browser.newPage(): locale, timezone, colorScheme, reducedMotion, userAgent, offline
  timeout: 15000,                     // default timeout (ms) of waits and actions of the page; not the run cut-off
  allowProblems: [/favicon/i],        // problems that must not fail the run (RegExp or text)
  async setup(t) {},                  // before the page is opened: stub requests here, so the first ones are caught
  async run(t) {},                    // the test
};
```

The runner opens `url` as step `open`, then calls `run(t)`. After `run()` returns it waits 300 ms for late errors,
takes a `final` screenshot and checks the problem list.

### The `t` object

| Member | What it does |
|---|---|
| `t.page` | the [page API](#the-page-api-cdpmjs) |
| `t.viewport`, `t.browser`, `t.url`, `t.runDir`, `t.scenario` | facts about this run (`t.viewport.touch`, `.width`, `.dpr`, ...) |
| `await t.step(name, fn, {soft, timeout})` | one named unit of the test. An exception in `fn` fails the step, takes a `failure-N` screenshot and **stops the scenario**; with `soft: true` the scenario goes on. Problems captured while it runs are stamped with the step name. Steps may be nested (`parent > child`). `timeout` (ms) fails the step if `fn` takes longer. |
| `t.expect(cond, message)` | fail unless `cond` is truthy |
| `t.expectEqual(actual, expected, message)` | fail unless deep-equal (`util.isDeepStrictEqual`); the message shows both values |
| `t.expectMatch(text, regexOrSubstring, message)` | fail unless the text matches |
| `await t.shot(name, {selector, clip, fullPage})` | save a PNG into `shots/` of the run folder; returns `{path, width, height, bytes}` |
| `await t.controls()` | every visible interactive element `{qa, tag, role, name, rect, ok44, disabled, source, selector}` |
| `t.exercise(...ids)` | mark `data-qa` ids as covered although no click/tap/type touched them (hover-only, shortcuts, swipes...) |
| `t.expectProblem(pattern, {min = 1})` | assert that the page produced a problem on purpose (a real error state) and do not fail on it. Throws when fewer than `min` match. Returns the matches. |
| `t.allowProblem(pattern)` | do not fail on matching problems (RegExp or text) |
| `t.note(text)` | add a line to the report |
| `t.activate(selector, opts)` | `tap` on touch viewports, `click` on the others |
| `t.sleep(ms)` | wait (prefer `page.waitFor`) |

`allowProblem`, `expectProblem` and `--allow-problem` all match against the text
`type: text (url:line)`, for example `console.error: Failed to load config (file:///.../app.js:12)`.

## The page API (`cdp.mjs`)

Every call that can wait has a timeout (default `page.timeout` = 15000 ms; navigation `page.navigationTimeout` =
30000 ms) and fails with a message that names **the operation, the selector, the page URL and the current step**:

```
click("qa=covered") failed: obscured by <div#shield.cover> at 540,96 (target <button[data-qa=covered]>) (waited 1500 ms) [page file:///.../bad-overlay.html | step "click on a covered button must fail"]
```

### Selectors

| Form | Matches |
|---|---|
| `button.primary`, `#id`, `[data-x]` | CSS (also `css=...`) |
| `qa=<id>` | `[data-qa="<id>"]` (the preferred way) |
| `text=Open` | the innermost elements whose text (or `aria-label`) contains the text, case-insensitive |
| `text="Open dialog"` | exact (whole text), case-insensitive |
| `xpath=//button[@data-qa="reset"]` | XPath |

Queries use the first **visible** match (a hidden element is used only if nothing visible matches). Shadow DOM is not
searched by selectors (clicks do hit-test through open shadow roots). Only the main frame is searched (no iframes).

### Launching

```js
import { launch } from './tools/qa/cdp.mjs';
const browser = await launch({ browser: 'chrome' });   // 'chrome' | 'edge' | path of an executable
//   headless: true (default), fakeMedia: false, args: [], profilesDir, timeout: 30000
const page = await browser.newPage({ width: 390, height: 844, dpr: 3, mobile: true, touch: true });
//   width 1280, height 800, dpr 1, mobile false, touch false, locale, timezone, colorScheme, reducedMotion, offline, userAgent
await browser.close();                                  // Browser.close, then taskkill by PID if needed, then deletes the profile
```

* Each `newPage()` is a **new browser context**: cookies, localStorage, IndexedDB and cache are never shared between pages.
* `locale: 'ko-KR'` changes `navigator.language`, the `Accept-Language` header and `Intl`; `timezone: 'Asia/Seoul'` changes dates;
  `colorScheme: 'dark'`, `reducedMotion: true` set the media features. **Without `locale` / `timezone` the page gets the settings of the
  computer** (on this machine the browser language is Korean): a test that depends on the language or the date format must set them.
* `mobile: true` uses mobile layout rules (the page needs `<meta name="viewport" content="width=device-width">`, as on a real phone).
* `fakeMedia: true` gives the page a fake camera and microphone and auto-accepts the permission prompt.
* Chrome is found in `C:/Program Files/Google/Chrome/Application/chrome.exe`, Edge in `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`
  (other usual places too). Set the environment variables `QA_CHROME` / `QA_EDGE` to use another executable.
* `browser.version`, `.name`, `.pid`, `.pages`, `.kill()` (stop at once), `.conn.send(method, params)` (raw DevTools command).

### Navigation, waiting and queries

| Call | Notes |
|---|---|
| `await page.goto(url, {timeout, waitUntil: 'load' \| 'domcontentloaded' \| 'networkidle'})` | waits for the event **of this navigation** and for web fonts; a `#hash` change returns at once |
| `await page.reload()`, `waitForLoad()`, `waitForNetworkIdle({idleMs = 500})` | |
| `page.url()`, `await page.title()` | |
| `await page.eval(expression \| fn, {args, timeout})` | runs in the page, returns the result by value, awaits promises; a thrown error comes back as an exception of this call (it is **not** recorded as a page problem). An endless loop is terminated when `timeout` passes. |
| `await page.waitFor(selector \| fn \| 'function string', {visible, timeout, interval})` | `visible: true` waits until visible, `false` until hidden or gone; a function waits until it returns something truthy |
| `exists(sel)`, `count(sel)`, `isVisible(sel)` | |
| `text(sel)`, `attr(sel, name)`, `prop(sel, name)`, `rect(sel)`, `focused()` | `null` when nothing matches. `rect` is in viewport pixels; `focused()` gives `{desc, qa, tag, editable}` |
| `await page.settle({timeout = 5000})` | waits until no **finite** CSS animation / transition runs and two frames passed. Endless animations (spinners) are ignored; a long animation fails with its name. |
| `await page.measureFps(ms)` | `{fps, frames, avgFrameMs, p95FrameMs, maxFrameMs, slowFrames}` (a headless browser has no real GPU: use it to compare, not as an absolute number) |
| `page.setStep(name)`, `page.timeout`, `page.navigationTimeout` | |

### Input (real events)

Before every pointer action the element is scrolled into view, must be visible and enabled, must stop moving for two frames,
and must really receive events at its centre (nothing may cover it). Otherwise the call keeps trying until its timeout and
then explains why (`is disabled`, `is not visible`, `obscured by <div#shield.cover>`, `keeps moving`, `has pointer-events: none`...).
After each action the page gets one animation frame (two after a wheel) before the call returns.

| Call | Notes |
|---|---|
| `click(sel, {dx, dy, button, clickCount, delay, modifiers, force, timeout})`, `dblclick(sel)` | `dx`, `dy` shift the point from the centre; `force: true` skips the hit test |
| `hover(sel)` | |
| `tap(sel)` | touch events; throws on a page without touch (`touch: true` or `mobile: true`) |
| `activate(sel)` | `tap` on touch pages, `click` otherwise: one scenario for every viewport |
| `type(sel, text, {clear, delay, enter, timeout})` | focuses the field, ASCII as key events, anything else (Korean, emoji) as inserted text. `\n` is Enter, `\t` is Tab. No IME composition events. |
| `focus(sel)`, `press(key, {modifiers, delay})` | `press('Enter')`, `press('Escape')`, `press('k', {modifiers: ['Control']})` or `press('Control+Shift+P')`. Names: Enter, Escape, Tab, Space, Backspace, Delete, Insert, Arrow*, Home, End, PageUp, PageDown, F1-F12, single characters (aliases: esc, ctrl, cmd, del, up/down/left/right, ...). `Control+A`, `Home`, `Shift+End` work. |
| `swipe({from, to, steps = 12, durationMs = 240, touch})` | `from`/`to` are `[x, y]`, a selector or `{selector, dx, dy}`. Touch events on touch pages, mouse events otherwise (`touch: false` forces the mouse). |
| `drag(from, to, {steps, html5})` | mouse drag; with `html5: true` the browser's own drag and drop for `draggable="true"` elements (dragenter / dragover / drop) |
| `wheel(target, {dx, dy})` | `dy` is in CSS pixels whatever the pixel ratio |

### Screenshots

```js
await page.screenshot('shot.png');                                   // the viewport
await page.screenshot('shot.png', { selector: 'qa=card' });          // one element
await page.screenshot('shot.png', { clip: {x:0, y:0, width:300, height:200} }); // viewport coordinates
await page.screenshot('shot.png', { fullPage: true });               // the whole scrollable page
// -> { path, width, height, bytes }; width x height are device pixels (viewport x dpr)
```

### Network: stubbing, blocking, offline

```js
const weather = await page.route('https://api.aion-demo.test/*', { status: 200, body: { temp: 21 } });
await page.route(/\/news/, (req) => ({ status: 500, delayMs: 300 }));        // a function decides per request
await page.route('analytics', 'block');                                       // the request fails
// weather.calls -> [{url, method, headers, postData, time}], weather.preflights, await weather.remove()
await page.setOffline(true);
```

* Pattern: a string without `*` matches when the URL **contains** it; with `*` the whole URL must match; or a RegExp, or a function `(url) => boolean`. **The newest matching route wins.**
* Answer: `{status = 200, body, json, headers, delayMs}` (an object body is sent as JSON; a string, `Buffer` or `Uint8Array` as it is), `'block'` or `{abort: 'ConnectionRefused'}` (the request fails), `'continue'` / `undefined` (real network). A function receives `{url, method, headers, postData, json()}` and may return any of these (or a promise).
* **CORS is handled for you:** answers get permissive CORS headers (`Access-Control-Allow-Origin` echoes the page origin, `null` for `file://` pages, with credentials allowed) and preflight `OPTIONS` requests are answered automatically.
* Only `http://` and `https://` requests can be intercepted. **A page opened from `file://` cannot have its own files stubbed** (Chromium does not offer them to DevTools); use `--http` for that.
* Call `route()` **before** `goto()` (in `setup(t)`) to catch the first requests.
* Requests that a test stubbed, blocked or let fail while offline are **deliberate**: they are listed in `page.notes` / `expectedEvents` and are not problems. A request that is not stubbed and fails is a problem, even if the same URL was stubbed before.

### Environment

`await page.emulateMedia({colorScheme: 'dark', reducedMotion: 'reduce'})`, `await page.setGeolocation({latitude, longitude})`,
`page.onDialog((dialog) => ({accept: true, promptText: 'Kim'}))` (default: accept everything, `beforeunload` is always accepted),
`await page.close()`, raw `await page.send('Domain.method', params, {timeout})`.

## What is reported (and what is not)

`page.problems` is a list of `{type, text, url, line, time, step}`. Types:

| Type | Source | Fails the run |
|---|---|---|
| `console.error`, `console.assert` | `console.error(...)`, a failed `console.assert(...)` | yes |
| `exception` | an uncaught exception (also a thrown string or object) | yes |
| `unhandledrejection` | a promise rejection nobody handled (one that gets a handler later is removed again) | yes |
| `network` | a request failed (DNS, refused, blocked, CORS, file not found) | yes |
| `http` | a response with status 400 or higher (`--http` or real servers; `file://` has no status) | yes |
| `log.error` | an error the browser itself logs: Content-Security-Policy violation, mixed content, ... | yes |
| `dialog` | `alert`, `confirm`, `prompt`, `beforeunload`: recorded **and answered** (the page never blocks) | yes |
| `popup` | `window.open`, `target=_blank`: recorded and the new window is **closed** | yes |
| `crash` | the renderer died; every later call fails at once with "the page crashed" | yes |
| `harness` | a `route()` handler of the test threw | yes |
| `warning` | `console.warn`, browser warnings | **no**, listed in the report |

The same failed request is reported once (the browser's log line "Failed to load resource" is merged into the `network` / `http` record).
Output of `console.log`, `info` and `debug` is ignored. Problems of a page are collected from the moment it is created, so errors
during the first load are caught too.

Not detected: errors inside workers or cross-origin iframes that the browser does not forward, anything that is only visible
(overlapping text, wrong colours: take a screenshot), memory leaks, and accessibility beyond the control checks below.

## Control coverage

After every step and every action the driver lists the visible interactive elements: `button`, `a[href]`, `input`, `select`,
`textarea`, `summary`, elements with `onclick`, `contenteditable`, ARIA roles (`button`, `tab`, `menuitem`, `switch`, `checkbox`,
`slider`, `link`, `radio`, `option`, `combobox`, ...), elements with `tabindex >= 0`, and plain elements that only show
`cursor: pointer`. Hidden, `inert` and disabled elements are not counted. The **union over all snapshots** is what counts, so a button
that is only visible inside a dialog is seen as soon as the dialog is open during any action.

A control with a `data-qa` id is **exercised** when a real click, double click, tap, `type`, Enter/Space on it, swipe or drag started
on it, or a wheel was sent over it, or the test said `t.exercise('id')`.

The report always lists: `uncovered` (seen, never exercised), `unlabeled` (no `data-qa`), `unnamed` (no accessible name: no text,
`aria-label`, label, `alt`, `title`), `duplicates` (same `data-qa` on several visible controls), `small` (smaller than 44 x 44 CSS px; a
warning only, never a failure) and `disabledOnly` (only ever seen disabled). `--strict-controls` turns the first four into failures.

## Conventions for the demo (recommended)

These are **recommendations** so that the demo can be tested well. None of them is enforced except by `--strict-controls`.

### 1. A `data-qa` id on every interactive element

* Put `data-qa="<id>"` on the element that receives the click: buttons, links, inputs, tabs, sliders, cards that open something.
* Ids are **unique on the page**, stable and **independent of the text** (it changes with the language): `language-ko`,
  `stop-search`, `dialog-close`, `route-card-402`. Use `kebab-case`; for lists add the data id (`route-card-402`), not the position.
* Use real `<button>` / `<a href>` / `<input>`, or `role="button"` with `tabindex="0"`. A clickable `<div>` is found only by its `cursor: pointer`.
* Every control has an **accessible name** (visible text, or `aria-label` for icon buttons).
* Touch targets of at least **44 x 44 CSS px** (the report warns about smaller ones).
* Mark purely decorative or hidden things `aria-hidden` / `inert` / `display: none`; do not give them `data-qa`.

### 2. `?qa=1` makes the page deterministic

With `qa=1` in the query string the page should:

* replace `Math.random` by a **seeded** generator (restarted on every load);
* **freeze the clock** (`Date`, `new Date()`, `Date.now()`) at a fixed moment and move it only through `window.__AION.tick(ms)`;
* not start **timers that move the UI by themselves** (carousel auto-advance, idle screensaver, auto-refresh, polling): either off or driven by `tick(ms)`;
* not run **endless animations** (spinners, marquees, pulsing) or paused ones (`animation-play-state: paused`); one-shot transitions may run, tests wait for them with `page.settle()`;
* not call the real internet: every external call goes to a host that a test can stub (for example `https://api.aion-demo.test/...`); fonts, images and data are local;
* not autoplay sound or video, not show cookie banners or analytics.

The driver is **safe against frozen pages**: its helpers keep private copies of `setTimeout`, `requestAnimationFrame`, `performance.now` and
`getComputedStyle`, and polling runs from Node, so a page that freezes the clock cannot make the test tool wait forever.

### 3. `window.__AION` hooks

Small, boring, JSON-only. Names are a proposal:

```js
window.__AION = {
  ready: true,              // set when the first screen is rendered and fonts are loaded (and dispatch "aion:ready")
  qa: true,                 // the page runs in ?qa=1 mode
  version: '0.1.0',
  state: () => ({ screen: 'home', lang: 'ko', dialog: null, selectedStop: null, idle: false }),   // plain data, no DOM nodes
  tick: (ms) => { /* move the frozen clock and run the timers that became due */ },
  // optional shortcuts to reach a state quickly:  go('stops'), setLanguage('ru'), setIdle(true), reset()
};
```

Use them to **wait** (`page.waitFor(() => window.__AION.ready)`) and to **read** (`page.eval('window.__AION.state()')`), and to jump to a starting state.
Do the thing under test with **real input** (`click`, `type`, `swipe`), not with a hook, or the test proves nothing about the user's path.

### 4. Kiosk specifics

The `kiosk` preset in `viewports.json` is a mouse viewport. A real kiosk is a touch screen: add `+touch`
(`--viewport 1920x3414+touch`) or a second preset, and use `page.activate()` so the same scenario works everywhere. Test the
idle timeout with `__AION.tick(ms)`, not with `sleep`.

## Using the driver without the runner

```js
import { launch } from './tools/qa/cdp.mjs';

const browser = await launch({ browser: 'edge' });
try {
  const page = await browser.newPage({ width: 1080, height: 1920 });
  await page.goto('file:///C:/.../index.html?qa=1');
  await page.click('qa=language-ko');
  console.log(await page.text('qa=title'));
  await page.screenshot('.work/qa/home.png');
  console.log(page.problems);          // [] when nothing went wrong
} finally {
  await browser.close();               // always: it stops the process and removes the profile folder
}
```

If your script forgets `close()` or crashes, the browser is stopped anyway (see below).

## Troubleshooting

### "Browser chrome was not found"
Set `QA_CHROME` / `QA_EDGE` to the full path of the executable, or pass `launch({browser: 'C:/path/chrome.exe'})`.

### A browser or a profile folder is left behind
This should not happen. Layers of protection, from the closest to the last resort:

1. `browser.close()` / the runner close the browser (`Browser.close`), then stop it by **PID** if it does not end in 4 s, then delete the profile.
2. When the Node process exits (also after an uncaught error or `process.exit()`), an exit hook stops every browser it started.
   `SIGINT` / `SIGTERM` / `SIGHUP` / `SIGBREAK` end the process with code 130 through the same hook.
3. When Node is **killed hard** (a tool timeout, Task Manager) no hook can run. On Windows the system then usually ends the browser
   together with its owner at once (observed here: gone within a second). A detached watchdog (`reaper.mjs`, one per browser) notices
   the end of the owner within about a second and deletes the profile folder; a browser that is still alive is stopped by PID, but only after
   the watchdog has checked that the PID's command line still contains the exact profile folder (a recycled PID is never touched).

Profile folders are `.work/qa/profiles/<yyyymmdd-hhmmss>-<node pid>-<hex>`. Folders of **running** browsers are in use; old ones may be deleted by hand.
To stop a browser by hand use its PID only (`taskkill /PID <pid> /T /F` - **never** `taskkill /IM chrome.exe`, that would also close your own
browser windows). The tool never selects processes by name.

### The run is cut off with "--timeout"
The page or the scenario hung (an endless loop in the page, a forgotten `await`, a wait for something that never comes). The message names
the step that was running. Raise `--timeout` only if the work is really that long.

### "obscured by <div...>" / "is not visible" / "keeps moving"
That is the point of the checks: a real user could not click there either. `obscured` names the covering element; `keeps moving` means an
animation is still running (`await page.settle()` first); `is not visible` usually means the element is inside a closed panel.

### `file://` pages: cookies, CORS, fetch of local files
Chrome keeps no cookies for `file://` pages (checked by the self-test), and a page opened from `file://` normally cannot `fetch()` other
local files (browser security; this tool does not change it and the self-test does not cover it). Use `--http` when the demo needs them.
Stubbed requests to `https://...` work from `file://` pages (CORS is answered for you).

### `net::ERR_UNSAFE_PORT`
Chrome refuses to connect to some well-known ports (1, 7, 9, 22, ...). When a test needs "a port that nothing listens on", take a free high
port (see `fixtures/scenarios/net.mjs`).

### Flaky waits
Wait for a **condition** (`page.waitFor(selector | fn)`), not for time. For animations use `page.settle()`. If your page replaces
`requestAnimationFrame` or the clock, none of this breaks (see `?qa=1`), but fake timers that never advance will also stop your UI:
advance them with `window.__AION.tick(ms)`.

### Text typed into fields is wrong / Korean input
Korean and other non-ASCII text is inserted as text, the way paste does. Handlers for `input` / `change` see it; handlers that need IME
composition events (`compositionstart`...) are not triggered.

### Windows quoting
Use forward slashes or quotes for paths with spaces (`node tools/qa/run.mjs "tools/qa/scenarios/my scenario.mjs"`). In Git Bash, do not
start a path with `/` unless you mean the root of the drive. In PowerShell 5.1 do not use `&&`.

### The first run is slow / Antivirus
A fresh profile takes about a second to start; antivirus software may add more. Eight parallel runs on a small computer are slower
(CPU bound); raise `--timeout` rather than `page.timeout`.

## Known limits

* `--headed` is implemented but **not tested** (no screen was available); on Windows `SIGINT` / `SIGTERM` cannot be sent to a Node
  process the same way as on Linux, so the signal handlers are **not tested**; the exit hook and the watchdog are tested.
* Only Chrome and Edge (Chromium). Firefox and Safari are not supported (no cross-browser claims for the demo).
* IME composition events are not simulated; hardware keyboards of a kiosk are, as far as the DevTools allow.
* Selectors do not look inside shadow roots or iframes; hit tests do pierce open shadow roots. Popups are closed at once.
* Requests for `file://` subresources cannot be stubbed.
* Dialogs are answered automatically (accepted by default). The browser's own UI (permission prompts, print dialog, file chooser) is not driven.
* Frame rate numbers of a headless browser without GPU are only good for comparisons.
* Edge was tested as installed here (Edge 158, Chrome 159, Windows 11). Other versions should work (only stable DevTools features are used) but were not run.

## Self-test

```bash
node tools/qa/selftest.mjs                         # everything, Chrome and Edge (about 4-6 minutes)
node tools/qa/selftest.mjs --browser edge          # one browser
node tools/qa/selftest.mjs --group unit,api        # groups: unit (no browser), api (direct driver), cli (run.mjs), process (parallel, watchdog, exit hooks)
```

It runs the driver and the runner against the pages in `fixtures/pages/`: the **working** page (`good.html`, every feature of the API, on a
mouse and a touch viewport) must pass; every deliberately **broken** page (console errors, exceptions, 404s, alerts, popups, covered
buttons, a hung page, a crashed renderer, ...) must be reported as a failure with the right problem type; timeouts must kill the
browser; eight runners at once must not disturb each other; a browser must never outlive its owner, even when the owner is killed hard.
It prints one line per check and exits `0` only when all passed. Results: `.work/qa/selftest/<run>/results.json`.
