// Tests for the fixes of the two core reviews (.work/status/core-review-contract.json CT-xx, core-review-runtime.json RT-xx).
// Pure logic only (no DOM in the sandbox); what needs a browser is in tests/e2e/shell-core.mjs. The idle fixes (CT-07, CT-15, RT-14)
// are in idle.test.mjs and the weather code 97 (derive) in derive.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const flush = () => new Promise((resolve) => setImmediate(resolve));
const lean = () => createSandbox({ files: ['namespace'] });
const withRegistries = () => {
  const sb = createSandbox({ files: ['namespace', 'dom', 'store', 'i18n', 'registries'] });
  sb.AION.errorPanel = (area, id) => ({ nodeType: 1, stub: `${area}:${id}` });
  return sb;
};

// ---- CT-10: report and guard are fail-safe and bounded ---------------------------------------------------------------

test('CT-10: __AION.errors is bounded per area:id, a new kind of error is always recorded, and the console is not flooded', () => {
  const sb = lean();
  const A = sb.AION;
  for (let i = 0; i < 600; i++) A.report('x', 'y', new Error('message ' + i));
  A.report('a', 'b', new Error('a new kind'));
  const mine = sb.errors.filter((e) => e.area === 'x' && e.id === 'y');
  assert.equal(mine.length, 25, 'at most 25 entries per area:id');
  assert.ok(sb.errors.some((e) => e.id === 'b'), 'the new kind is recorded although 600 others came before');
  assert.equal(sb.qa.errorsDropped, 575, 'what was not stored is counted');
  assert.ok(sb.logs.error.length <= 21, `console lines: ${sb.logs.error.length}`);
});

test('CT-10: the same message is printed 5 times at most, however many areas repeat it', () => {
  const sb = lean();
  for (let i = 0; i < 50; i++) sb.AION.report('tick', 'render', new Error('same'));
  assert.equal(sb.logs.error.length, 5);
  assert.equal(sb.errors.length, 25);
});

test('CT-10: report and guard never throw, whatever was thrown (null prototype, throwing message getter, throwing toString, symbol)', () => {
  const sb = lean();
  const A = sb.AION;
  const nullProto = sb.run('Object.create(null)');
  const badGetter = sb.run('({ get message() { throw new Error("getter"); } })');
  const badString = sb.run('({ toString() { throw new Error("toString"); } })');
  const sym = sb.run('Symbol("s")');
  for (const thrown of [nullProto, badGetter, badString, sym, null, undefined, 0, '', NaN]) {
    assert.equal(A.guard('x', 'y', () => { throw thrown; }, 'fallback'), 'fallback');
  }
  A.report(nullProto, badString, nullProto); // even the labels may be garbage
  assert.ok(sb.errors.length >= 9, 'every one was recorded');
});

// ---- CT-02: promises are inside the error isolation ---------------------------------------------------------------------

test('CT-02: guard records the rejection of a promise that the callback returned, and still hands the promise back', async () => {
  const sb = lean();
  const A = sb.AION;
  const asyncFail = sb.run('(async function () { throw new Error("async boom"); })');
  const p = A.guard('store', 'on:lang', asyncFail);
  assert.equal(typeof p.then, 'function', 'the caller still gets the promise');
  assert.equal(sb.errors.length, 0, 'nothing is recorded before the rejection');
  await flush();
  assert.deepEqual(plain(sb.errors.map((e) => [e.area, e.id, e.message])), [['store', 'on:lang', 'async boom']]);
});

test('CT-02: a resolved promise records nothing; a guarded thenable that is not a promise is watched too', async () => {
  const sb = lean();
  const A = sb.AION;
  A.guard('a', 'b', sb.run('(async function () { return 1; })'));
  A.guard('a', 'c', () => ({ then(ok, bad) { bad(new Error('thenable boom')); } }));
  await flush();
  assert.deepEqual(plain(sb.errors.map((e) => e.id)), ['c']);
});

test('CT-02: watchPromise records the rejection once and returns the same promise', async () => {
  const sb = lean();
  const A = sb.AION;
  const p = sb.run('Promise.reject(new Error("late"))');
  assert.equal(A.watchPromise('data', 'x:refresh', p), p);
  await flush();
  assert.equal(sb.errors.length, 1);
  assert.equal(sb.errors[0].id, 'x:refresh');
  assert.equal(A.watchPromise('a', 'b', 5), 5, 'a value that is not a promise passes through');
});

test('CT-02: an async bus handler, an async ready callback and an async store listener that reject are recorded', async () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n'] });
  const A = sb.AION;
  A.store.init({});
  A.bus.on('x', sb.run('(async function () { throw new Error("bus boom"); })'));
  A.bus.emit('x');
  A.ready(sb.run('(async function asyncReady() { throw new Error("ready boom"); })'));
  A.runReady();
  A.store.on('lang', sb.run('(async function () { throw new Error("store boom"); })'));
  A.store.set('lang', 'en');
  await flush();
  assert.deepEqual(plain(sb.errors.map((e) => e.area + ':' + e.id + ':' + e.message).sort()),
    ['bus:x:bus boom', 'ready:asyncReady:ready boom', 'store:on:lang:store boom']);
});

test('CT-02: an async clock tick handler that rejects is recorded', async () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n', 'clock'] });
  const A = sb.AION;
  A.store.init({});
  A.clock.init({ qa: true });
  A.clock.on('tick', sb.run('(async function () { throw new Error("tick boom"); })'));
  A.clock.set('2025-12-12T10:00:00+09:00', { freeze: true }); // set() ticks once
  await flush();
  assert.deepEqual(plain(sb.errors.map((e) => e.area + ':' + e.id)), ['clock:tick']);
});

test('CT-02: an async build() of a component is reported as a misuse and its rejection is recorded as well', async () => {
  const sb = withRegistries();
  const A = sb.AION;
  A.ui.register('slow', { build: sb.run('(async function () { throw new Error("build boom"); })') });
  const el = A.ui.build('slow');
  assert.deepEqual(plain(el), { nodeType: 1, stub: 'ui:slow' }, 'the error panel is shown');
  await flush();
  const messages = sb.errors.map((e) => e.message);
  assert.ok(messages.some((m) => /must return an Element, not a Promise/.test(m)), messages.join(' | '));
  assert.ok(messages.includes('build boom'), 'the real cause is recorded too');
});

test('CT-02: a provider with an async subscriber and an async refresh that reject records each once', async () => {
  const sb = withRegistries();
  const A = sb.AION;
  let push = null;
  A.data.register('feed', {
    get: () => 1,
    subscribe: (fn) => { push = fn; return () => {}; },
    refresh: sb.run('(async function () { throw new Error("refresh boom"); })'),
  });
  A.data.feed.subscribe(sb.run('(async function () { throw new Error("subscriber boom"); })'));
  push(5);
  await A.data.feed.refresh();
  await flush();
  assert.deepEqual(plain(sb.errors.map((e) => e.id + ':' + e.message).sort()), ['feed:refresh:refresh boom', 'feed:subscriber:subscriber boom']);
});

// ---- CT-09: names of Object.prototype are ordinary names ----------------------------------------------------------------------

const PROTO_NAMES = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', 'isPrototypeOf'];

test('CT-09: i18n.t and i18n.has treat prototype names like any missing key', () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n'] });
  const A = sb.AION;
  A.store.init({ params: { qa: true } });
  for (const name of PROTO_NAMES) {
    assert.equal(A.i18n.t(name), name, name);
    assert.equal(A.i18n.t(name, { a: 1 }), name, name + ' with variables');
    assert.equal(A.i18n.has(name), false, name);
  }
  assert.ok(sb.qa.missingKeys.includes('constructor'), 'listed as missing in QA mode');
  assert.equal(sb.errors.length, 0, 'nothing threw');
});

test('CT-09: store.get is silent for them, store.on refuses them with one report and hands back a working off()', () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n'] });
  const A = sb.AION;
  A.store.init({});
  for (const name of PROTO_NAMES) assert.equal(A.store.get(name), undefined, name);
  assert.equal(sb.errors.length, 0, 'get does not report');
  const off = A.store.on('constructor', () => {});
  assert.equal(typeof off, 'function');
  off();
  assert.equal(sb.errors.length, 1);
  assert.match(sb.errors[0].message, /unknown store key "constructor"/);
  assert.equal(A.store.set('__proto__', { polluted: true }), false);
  assert.equal(sb.run('({}).polluted'), undefined, 'no prototype pollution');
  assert.equal(sb.errors.length, 2, 'the refused set() is reported too');
  const off2 = A.store.on('*', () => {});
  assert.equal(typeof off2, 'function', 'the wildcard is still allowed');
  assert.equal(sb.errors.length, 2, 'the wildcard did not report');
});

test('CT-09: ui.has / ui.get, tabs.get, data.has and the overlay-style tables ignore prototype names', () => {
  const sb = withRegistries();
  const A = sb.AION;
  for (const name of PROTO_NAMES) {
    assert.equal(A.ui.has(name), false, 'ui.has ' + name);
    assert.equal(A.ui.get(name), null, 'ui.get ' + name);
    assert.equal(A.tabs.get(name), null, 'tabs.get ' + name);
    assert.equal(A.data.has(name), false, 'data.has ' + name);
  }
});

test('CT-09: data.register refuses a provider name that is a member of AION.data and hands back null', () => {
  const sb = withRegistries();
  const A = sb.AION;
  for (const name of ['register', 'has', 'names', 'startAll', 'stopAll', 'refreshAll', 'constructor', 'toString']) {
    assert.equal(A.data.register(name, { get() {} }), null, name);
    assert.equal(A.data.has(name), false, name);
  }
  assert.equal(typeof A.data.register, 'function', 'the registry method survived');
  assert.equal(sb.errors.length, 8, 'each refusal is reported');
  assert.ok(A.data.register('weather', { get() { return 1; } }), 'a normal name works');
  assert.ok(A.data.register('weather', { get() { return 2; } }), 'and may be registered again (replaces)');
  assert.equal(A.data.weather.get(), 2);
});

test('CT-09: a helper that another file put on AION.data cannot be overwritten by a provider of the same name', () => {
  const sb = withRegistries();
  const A = sb.AION;
  A.data.weatherKind = () => 'clear';
  assert.equal(A.data.register('weatherKind', { get() {} }), null);
  assert.equal(A.data.weatherKind(), 'clear');
});

// ---- CT-12 / CT-13: late tabs and presenter sections ---------------------------------------------------------------------------

test('CT-12: a tab that registers after freeze() is reported (it cannot appear any more) but the registry stays consistent', () => {
  const sb = withRegistries();
  const A = sb.AION;
  const mount = () => ({});
  A.tabs.register({ id: 'transit', order: 1, mount });
  assert.equal(A.tabs.isFrozen(), false);
  A.tabs.freeze();
  assert.equal(A.tabs.isFrozen(), true);
  assert.equal(sb.errors.length, 0);
  A.tabs.register({ id: 'late', order: 9, mount });
  assert.equal(sb.errors.length, 1);
  assert.equal(sb.errors[0].area, 'tabs');
  assert.match(sb.errors[0].message, /registered after the shell built the tab bar/);
  assert.deepEqual(plain(A.tabs.ids()), ['transit', 'late']);
});

test('CT-06: the presenter registry lives in the core: register works at load time, before the panel exists', () => {
  const sb = withRegistries();
  const A = sb.AION;
  assert.equal(typeof A.presenter.register, 'function');
  A.presenter.register({ id: 'a', order: 5, build() {} });
  A.presenter.register({ id: 'b', build() {} });
  assert.deepEqual(plain(A.presenter.sections().map((s) => [s.id, s.order])), [['a', 5], ['b', 101]], 'a section without order goes behind the others');
  assert.equal(A.presenter.el, null, 'no panel yet');
});

test('CT-06 / CT-13: attach() receives every section that registers later; the same id replaces instead of adding a second section', () => {
  const sb = withRegistries();
  const A = sb.AION;
  const seen = [];
  A.presenter.register({ id: 'early', order: 1, build() {} });
  A.presenter.attach((def, replaced) => seen.push([def.id, def.order, replaced ? replaced.order : null]));
  A.presenter.register({ id: 'z', order: 1, build() {} });
  A.presenter.register({ id: 'z', order: 2, build() {} });
  A.presenter.register({ id: 'z', build() {} }); // no order: keeps the one of the section it replaces
  assert.deepEqual(plain(seen), [['z', 1, null], ['z', 2, 1], ['z', 2, 2]]);
  assert.equal(A.presenter.sections().filter((s) => s.id === 'z').length, 1, 'one section z, not three');
  assert.equal(A.presenter.sections().length, 2);
});

test('CT-13: presenter.register refuses a bad definition with a report', () => {
  const sb = withRegistries();
  sb.AION.presenter.register({ id: 'x' });
  sb.AION.presenter.register(null);
  sb.AION.presenter.register({ build() {} });
  assert.equal(sb.errors.length, 3);
  assert.equal(sb.AION.presenter.sections().length, 0);
});

test('CT-13: a throwing sink is isolated, the registration still counts', () => {
  const sb = withRegistries();
  sb.AION.presenter.attach(() => { throw new Error('panel broke'); });
  sb.AION.presenter.register({ id: 'q', build() {} });
  assert.equal(sb.AION.presenter.sections().length, 1);
  assert.equal(sb.errors[0].id, 'q:attach');
});

// ---- RT-02 / CT-01: apply(root) translates the root element ---------------------------------------------------------------------

function fakeElement(attrs, children = []) {
  const a = { ...attrs };
  return {
    nodeType: 1,
    textContent: '',
    hasAttribute: (k) => Object.prototype.hasOwnProperty.call(a, k),
    getAttribute: (k) => (Object.prototype.hasOwnProperty.call(a, k) ? a[k] : null),
    setAttribute: (k, v) => { a[k] = String(v); },
    querySelectorAll: () => children,
  };
}

test('CT-01 / RT-02: i18n.apply(root) also translates the root element itself (data-i18n-attr and data-i18n)', () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n', 'js/i18n/shell.js'] });
  const A = sb.AION;
  A.store.init({});
  const child = fakeElement({ 'data-i18n': 'shell.city' });
  const root = fakeElement({ 'data-i18n-attr': 'aria-label:shell.city;title:shell.title', 'data-i18n': 'shell.title' }, [child]);
  A.i18n.apply(root);
  assert.equal(root.getAttribute('aria-label'), A.i18n.t('shell.city'));
  assert.equal(root.getAttribute('title'), A.i18n.t('shell.title'));
  assert.equal(root.textContent, A.i18n.t('shell.title'));
  assert.equal(child.textContent, A.i18n.t('shell.city'), 'the children still work');
  A.store.set('lang', 'en');
  A.i18n.apply(root);
  assert.equal(root.getAttribute('aria-label'), A.i18n.t('shell.city'));
  assert.match(root.getAttribute('aria-label'), /[A-Za-z]/, 'now in English');
});

test('i18n.apply: an element without i18n attributes is left alone, and a missing root means the document', () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n'] });
  const el = fakeElement({ class: 'x' });
  sb.AION.i18n.apply(el);
  assert.equal(el.getAttribute('aria-label'), null);
  sb.window.document = { nodeType: 9, querySelectorAll: () => [fakeElement({ 'data-i18n': 'nope.key' })] };
  sb.AION.i18n.apply();
  assert.equal(sb.errors.length, 0);
});

// ---- CT-04: a rounded zero has no sign ----------------------------------------------------------------------------------------------

test('CT-04: fmt.number prints a rounded negative zero as "0", in both languages, and keeps real signs', () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n'] });
  const { fmt } = sb.AION.i18n;
  for (const lang of ['ko', 'en']) {
    const n = fmt.number(lang);
    assert.equal(n(Math.round(-0.4)), '0', lang + ' Math.round(-0.4)');
    assert.equal(n(-0), '0', lang + ' -0');
    assert.equal(n(0), '0');
    assert.equal(n(-0.4, { maximumFractionDigits: 0 }), '0', lang + ' a value that rounds to zero');
    assert.equal(n(-5), '-5');
    assert.equal(n(-0.04), '-0.04', 'a small negative value that does not round to zero keeps its sign');
    assert.equal(n(1234.5), '1,234.5');
  }
  assert.equal(fmt.number('en', -0), '0', 'the one-call form');
});

test('CT-04: a caller that chooses its own signDisplay gets it', () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n'] });
  const n = sb.AION.i18n.fmt.number('en');
  assert.equal(n(5, { signDisplay: 'always' }), '+5');
});

// ---- idle watchdog helper: nothing here, see idle.test.mjs --------------------------------------------------------------------------
