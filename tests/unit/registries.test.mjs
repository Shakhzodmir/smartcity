// AION.tabs / AION.data / AION.ui: ordering, replacement and error isolation. There is no DOM in the sandbox,
// so the error panel (which builds elements) is replaced by a stub where a test reaches it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const fresh = () => {
  const sb = createSandbox({ files: ['namespace', 'dom', 'store', 'i18n', 'registries'] });
  sb.AION.errorPanel = (area, id) => ({ nodeType: 1, stub: `${area}:${id}` });
  return sb;
};
const mount = () => ({});

test('tabs: sorted by order, then registration order; a tab without order goes after the numbered ones', () => {
  const { AION } = fresh();
  AION.tabs.register({ id: 'culture', order: 4, mount });
  AION.tabs.register({ id: 'extra-b', mount });
  AION.tabs.register({ id: 'transit', order: 1, mount });
  AION.tabs.register({ id: 'extra-a', mount });
  AION.tabs.register({ id: 'weather', order: 2, mount });
  AION.tabs.register({ id: 'same-order', order: 2, mount });
  assert.deepEqual(plain(AION.tabs.ids()), ['transit', 'weather', 'same-order', 'culture', 'extra-b', 'extra-a']);
  assert.equal(AION.tabs.get('weather').id, 'weather');
  assert.equal(AION.tabs.get('nope'), null);
  assert.deepEqual(plain(AION.tabs.list().map((t) => t.id)), plain(AION.tabs.ids()));
});

test('tabs: registering an id again replaces the definition and keeps its place in the registration order', () => {
  const { AION } = fresh();
  AION.tabs.register({ id: 'a', mount });
  AION.tabs.register({ id: 'b', mount });
  const replacement = { id: 'a', labelKey: 'x', mount };
  AION.tabs.register(replacement);
  assert.deepEqual(plain(AION.tabs.ids()), ['a', 'b']);
  assert.equal(AION.tabs.get('a'), replacement);
});

test('tabs: a registration without id or mount is reported and ignored', () => {
  const sb = fresh();
  sb.AION.tabs.register(null);
  sb.AION.tabs.register({ id: 'x' });
  sb.AION.tabs.register({ mount });
  assert.deepEqual(plain(sb.AION.tabs.ids()), []);
  assert.equal(sb.errors.length, 3);
  assert.equal(sb.errors[0].area, 'tabs');
});

test('data: register returns the wrapped provider, also reachable as AION.data[name]; names/has/startAll/stopAll', () => {
  const { AION } = fresh();
  const calls = [];
  const w = AION.data.register('weather', { start: () => calls.push('start'), stop: () => calls.push('stop'), get: () => ({ temp: 22 }) });
  assert.equal(AION.data.weather, w);
  assert.equal(AION.data.has('weather'), true);
  assert.equal(AION.data.has('news'), false);
  AION.data.register('news', { start: () => calls.push('news-start') });
  assert.deepEqual(plain(AION.data.names()), ['weather', 'news']);
  assert.deepEqual(plain(w.get()), { temp: 22 });
  AION.data.startAll();
  AION.data.stopAll();
  assert.deepEqual(calls, ['start', 'news-start', 'stop']);
});

test('data: methods a provider does not have return quiet defaults', async () => {
  const sb = fresh();
  const w = sb.AION.data.register('bare', {});
  assert.equal(w.get(), undefined);
  assert.equal(w.start(), undefined);
  assert.equal(w.stop(), undefined);
  assert.equal(await w.refresh(), undefined);
  assert.equal(typeof w.subscribe(() => {}), 'function');
  assert.equal(sb.errors.length, 0);
});

test('data: an exception inside a provider is reported and does not travel on', () => {
  const sb = fresh();
  const w = sb.AION.data.register('broken', {
    get() { throw new Error('get failed'); },
    start() { throw new Error('start failed'); },
    stop() { throw new Error('stop failed'); },
  });
  assert.equal(w.get(), undefined);
  assert.doesNotThrow(() => sb.AION.data.startAll());
  assert.doesNotThrow(() => sb.AION.data.stopAll());
  assert.deepEqual(sb.errors.map((e) => `${e.area}:${e.id}`), ['data:broken:get', 'data:broken:start', 'data:broken:stop']);
});

test('data: refresh is isolated for a sync throw and for a rejected promise; refreshAll resolves anyway', async () => {
  const sb = fresh();
  sb.AION.data.register('sync', { refresh() { throw new Error('sync boom'); } });
  sb.AION.data.register('async', { refresh: () => Promise.reject(new Error('async boom')) });
  let okRan = false;
  sb.AION.data.register('ok', { refresh: async () => { okRan = true; } });
  await sb.AION.data.refreshAll();
  assert.equal(okRan, true);
  const ids = sb.errors.map((e) => e.id).sort();
  assert.deepEqual(ids, ['async:refresh', 'sync:refresh']);
});

test('data: subscribe passes values on, isolates a throwing subscriber, and returns the provider off function', () => {
  const sb = fresh();
  const listeners = [];
  let offCalled = 0;
  const w = sb.AION.data.register('feed', {
    subscribe(fn) {
      listeners.push(fn);
      return () => { offCalled++; };
    },
  });
  const got = [];
  const off = w.subscribe((v) => got.push(v));
  w.subscribe(() => { throw new Error('subscriber failed'); });
  const push = (v) => listeners.forEach((fn) => fn(v));
  push(1);
  assert.deepEqual(got, [1]);
  assert.equal(sb.errors.length, 1);
  assert.equal(sb.errors[0].id, 'feed:subscriber');
  off();
  assert.equal(offCalled, 1);
  assert.equal(typeof w.subscribe('not a function'), 'function');
});

test('data: a provider whose subscribe throws still gives a callable off function', () => {
  const sb = fresh();
  const w = sb.AION.data.register('bad-sub', { subscribe() { throw new Error('no'); } });
  const off = w.subscribe(() => {});
  assert.equal(typeof off, 'function');
  assert.doesNotThrow(off);
  assert.equal(sb.errors.length, 1);
});

test('data: register needs a name and a provider', () => {
  const sb = fresh();
  assert.equal(sb.AION.data.register(), null);
  assert.equal(sb.AION.data.register('x'), null);
  assert.equal(sb.errors.length, 2);
});

test('data: registering a name again replaces the provider but keeps one entry in names()', () => {
  const { AION } = fresh();
  AION.data.register('weather', { get: () => 1 });
  AION.data.register('weather', { get: () => 2 });
  assert.deepEqual(plain(AION.data.names()), ['weather']);
  assert.equal(AION.data.weather.get(), 2);
});

test('ui: register / has / get / list keep the registration order and the kit metadata', () => {
  const { AION } = fresh();
  const el = { nodeType: 1 };
  AION.ui.register('ui.a', { build: () => el, kit: { group: 'Core', title: 'A' } });
  AION.ui.register('ui.b', { build: () => el });
  assert.equal(AION.ui.has('ui.a'), true);
  assert.equal(AION.ui.has('ui.zzz'), false);
  assert.equal(AION.ui.get('ui.zzz'), null);
  assert.deepEqual(plain(AION.ui.list()), [{ name: 'ui.a', kit: { group: 'Core', title: 'A' } }, { name: 'ui.b', kit: null }]);
  assert.equal(AION.ui.build('ui.a', {}), el);
});

test('ui: build passes the props, and an empty call gets {}', () => {
  const { AION } = fresh();
  let got;
  AION.ui.register('ui.p', { build: (p) => { got = p; return { nodeType: 1 }; } });
  AION.ui.build('ui.p', { kind: 'clear' });
  assert.deepEqual(plain(got), { kind: 'clear' });
  AION.ui.build('ui.p');
  assert.deepEqual(plain(got), {});
});

test('ui: an unknown component, a throwing build and a build that returns no element all give a small error panel and a report', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.ui.register('ui.throws', { build() { throw new Error('build failed'); } });
  AION.ui.register('ui.nothing', { build() { return null; } });
  assert.equal(AION.ui.build('ui.missing', {}).stub, 'ui:ui.missing');
  assert.equal(AION.ui.build('ui.throws', {}).stub, 'ui:ui.throws');
  assert.equal(AION.ui.build('ui.nothing', {}).stub, 'ui:ui.nothing');
  assert.deepEqual(sb.errors.map((e) => e.id), ['ui.missing', 'ui.throws:build', 'ui.nothing:build']);
});

test('ui: register needs a name and a build function', () => {
  const sb = fresh();
  sb.AION.ui.register('ui.x', {});
  sb.AION.ui.register(7, { build: () => ({ nodeType: 1 }) });
  assert.equal(sb.AION.ui.has('ui.x'), false);
  assert.equal(sb.errors.length, 2);
});
