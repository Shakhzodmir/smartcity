import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const fresh = () => createSandbox({ files: ['namespace'] });

test('AION and __AION exist with the documented defaults', () => {
  const sb = fresh();
  const A = sb.AION;
  assert.equal(typeof A.version, 'string');
  assert.deepEqual(plain(A.fixtures), {});
  assert.equal(A.page, 'demo');
  assert.equal(A.qa, false);
  assert.deepEqual(plain(sb.qa.errors), []);
  assert.deepEqual(plain(sb.qa.missingKeys), []);
});

test('report records {area, id, message, stack} and prints the same error only 5 times', () => {
  const sb = fresh();
  const A = sb.AION;
  const err = new Error('boom');
  for (let i = 0; i < 8; i++) A.report('tab', 'weather:mount', err);
  assert.equal(sb.errors.length, 8, 'every call is recorded for the tests');
  assert.equal(sb.errors[0].area, 'tab');
  assert.equal(sb.errors[0].id, 'weather:mount');
  assert.equal(sb.errors[0].message, 'boom');
  assert.match(sb.errors[0].stack, /boom/);
  assert.equal(sb.logs.error.length, 5, 'the console is not flooded');
  assert.match(sb.logs.error[0], /tab:weather:mount - boom/);
  A.report('tab', 'weather:mount', new Error('another message'));
  assert.equal(sb.logs.error.length, 6, 'a different message is printed again');
});

test('report accepts a non-Error value', () => {
  const sb = fresh();
  sb.AION.report('x', 'y', 'plain text');
  assert.equal(sb.errors[0].message, 'plain text');
});

test('guard returns the value, or the fallback after reporting', () => {
  const sb = fresh();
  const A = sb.AION;
  assert.equal(A.guard('a', 'b', () => 7, -1), 7);
  assert.equal(A.guard('a', 'b', () => { throw new Error('nope'); }, -1), -1);
  assert.equal(sb.errors.length, 1);
  assert.equal(sb.errors[0].message, 'nope');
});

test('guarded keeps this and the arguments', () => {
  const sb = fresh();
  const A = sb.AION;
  const obj = { n: 2, mul: A.guarded('a', 'mul', function (k) { return this.n * k; }) };
  assert.equal(obj.mul(21), 42);
  const bad = A.guarded('a', 'bad', () => { throw new Error('x'); });
  assert.equal(bad(), undefined);
  assert.equal(sb.errors.length, 1);
});

test('ready queues callbacks until runReady, then runs new ones at once; one failing callback does not stop the others', () => {
  const sb = fresh();
  const A = sb.AION;
  const order = [];
  A.ready(() => order.push('a'));
  A.ready(() => { throw new Error('bad ready'); });
  A.ready(() => order.push('c'));
  A.ready('not a function');
  assert.equal(A.isReady(), false);
  assert.deepEqual(order, []);
  A.runReady();
  assert.deepEqual(order, ['a', 'c']);
  assert.equal(A.isReady(), true);
  assert.equal(sb.errors.length, 1);
  A.ready(() => order.push('late'));
  assert.deepEqual(order, ['a', 'c', 'late']);
});

test('bus: on, emit with data, off, count; a throwing handler does not stop the next one', () => {
  const sb = fresh();
  const A = sb.AION;
  const seen = [];
  const off1 = A.bus.on('x', (d) => seen.push('one:' + d));
  A.bus.on('x', () => { throw new Error('handler failed'); });
  A.bus.on('x', (d) => seen.push('three:' + d));
  assert.equal(A.bus.count('x'), 3);
  assert.equal(A.bus.emit('x', 5), 3);
  assert.deepEqual(seen, ['one:5', 'three:5']);
  assert.equal(sb.errors.length, 1);
  off1();
  off1(); // a second off is harmless
  assert.equal(A.bus.count('x'), 2);
  assert.equal(A.bus.emit('nobody-listens'), 0);
});

test('makeCtx merges extra fields and sees the registries as they are when it is called', () => {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n'] });
  const A = sb.AION;
  const ctx = A.makeCtx({ id: 'weather', root: 'ROOT' });
  assert.equal(ctx.store, A.store);
  assert.equal(ctx.i18n, A.i18n);
  assert.equal(ctx.t, A.i18n.t);
  assert.equal(ctx.id, 'weather');
  assert.equal(ctx.ui, undefined, 'ui is not loaded in this sandbox');
  A.ui = { late: true };
  assert.equal(A.makeCtx().ui, A.ui);
});
