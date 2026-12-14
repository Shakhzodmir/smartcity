/**
 * For the browser scenarios of the tabs and features (tests/e2e/<area>.mjs).
 *
 * The shell and the presenter panel are on screen in every scenario, so with --strict-controls the QA runner reports
 * their controls as "never exercised" in a scenario that is about something else. They are tested by tests/e2e/shell.mjs;
 * a scenario of another area calls declareShellCovered(t) once (after the page is open) to mark them as covered, and
 * keeps --strict-controls strict for its OWN controls.
 *
 *   import { declareShellCovered } from '../helpers/shell-controls.mjs';
 *   ...
 *   async run(t) { declareShellCovered(t); ... }
 *
 * Keep the list in step with tests/e2e/shell.mjs (declareCovered): when the shell gets a control, add it here too.
 */
const TABS = ['transit', 'weather', 'news', 'culture'];
const OVERLAYS = ['search', 'emergency', 'settings'];
const WX = ['clear', 'snow', 'overcast', 'rain', 'storm'];

/** data-qa ids of the shell and the presenter panel. */
export const SHELL_CONTROL_IDS = [
  ...TABS.map((id) => `tab.${id}`),
  ...OVERLAYS.map((id) => `rail.${id}`),
  'rail.refresh', 'header.daynight', 'header.lang', 'shell.content',
  ...OVERLAYS.map((id) => `overlay.${id}.close`),
  ...WX.map((id) => `presenter.wx.${id}`),
  ...['auto', 'day', 'night'].map((id) => `presenter.day.${id}`),
  'presenter.lang.ko', 'presenter.lang.en', 'presenter.fullscreen', 'presenter.reset', 'presenter.figma',
  // the voice button sits on the stage on every tab and the voice section in the presenter panel is always there, so every scenario sees
  // them (request of the voice area, docs/REQUESTS.md 2026-12-14); tests/e2e/voice.mjs uses them
  'voice.entry', 'voice.presenter.open', 'voice.presenter.close', 'voice.presenter.say.1', 'voice.presenter.say.2', 'voice.presenter.say.3', 'voice.presenter.mute',
];

/** Mark the controls of the shell and the presenter panel as exercised (they are tested by tests/e2e/shell.mjs). */
export function declareShellCovered(t) {
  t.exercise(...SHELL_CONTROL_IDS);
}
