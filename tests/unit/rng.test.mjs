import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

const fresh = () => createSandbox({ files: ['namespace', 'rng'] }).AION;
const take = (r, n) => Array.from({ length: n }, () => r.next());

test('the same seed gives the same sequence, different seeds give different ones', () => {
  const A = fresh();
  assert.deepEqual(plain(take(A.rng(42), 50)), plain(take(A.rng(42), 50)));
  assert.notDeepEqual(plain(take(A.rng(42), 10)), plain(take(A.rng(43), 10)));
});

test('golden values: the algorithm (mulberry32) must not change, simulators and fixtures depend on it', () => {
  const A = fresh();
  assert.deepEqual(plain(take(A.rng(1), 3).map((v) => +v.toFixed(8))), [0.62707394, 0.00273572, 0.52744704]);
  assert.deepEqual(plain(take(A.rng(42), 3).map((v) => +v.toFixed(8))), [0.60110375, 0.44829056, 0.85246579]);
});

test('the sequence is exactly the public-domain mulberry32 reference implementation', () => {
  const A = fresh();
  const reference = (a) => () => {
    let t = (a += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (const seed of [0, 1, 42, 123456789]) {
    const mine = A.rng(seed);
    const ref = reference(seed);
    for (let i = 0; i < 1000; i++) assert.equal(mine.next(), ref(), `seed ${seed}, value ${i}`);
  }
});

test('next stays in [0, 1)', () => {
  const r = fresh().rng(7);
  for (let i = 0; i < 20000; i++) {
    const v = r.next();
    assert.ok(v >= 0 && v < 1, String(v));
  }
});

test('range stays in [a, b)', () => {
  const r = fresh().rng(7);
  for (let i = 0; i < 5000; i++) {
    const v = r.range(10, 20);
    assert.ok(v >= 10 && v < 20, String(v));
  }
});

test('int includes both ends, stays inside, and swaps reversed arguments', () => {
  const r = fresh().rng(3);
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const v = r.int(1, 6);
    assert.ok(Number.isInteger(v) && v >= 1 && v <= 6, String(v));
    seen.add(v);
  }
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6]);
  for (let i = 0; i < 200; i++) {
    const v = r.int(6, 1);
    assert.ok(v >= 1 && v <= 6);
  }
  assert.equal(r.int(5, 5), 5);
});

test('pick: an element of the array; undefined for an empty one', () => {
  const r = fresh().rng(9);
  const list = ['a', 'b', 'c'];
  for (let i = 0; i < 100; i++) assert.ok(list.includes(r.pick(list)));
  assert.equal(r.pick([]), undefined);
});

test('chance: 0 never, 1 always, 0.5 about half', () => {
  const r = fresh().rng(11);
  for (let i = 0; i < 200; i++) {
    assert.equal(r.chance(0), false);
    assert.equal(r.chance(1), true);
  }
  let hits = 0;
  for (let i = 0; i < 4000; i++) if (r.chance(0.5)) hits++;
  assert.ok(hits > 1800 && hits < 2200, String(hits));
});

test('shuffle: a permutation, a new array, deterministic', () => {
  const A = fresh();
  const src = [1, 2, 3, 4, 5, 6, 7, 8];
  const out = A.rng(5).shuffle(src);
  assert.deepEqual(plain(src), [1, 2, 3, 4, 5, 6, 7, 8], 'the input is untouched');
  assert.deepEqual(plain(out).sort((a, b) => a - b), src);
  assert.deepEqual(plain(out), plain(A.rng(5).shuffle(src)));
  assert.notDeepEqual(plain(out), src);
});

test('a string seed works and is stable', () => {
  const A = fresh();
  assert.deepEqual(plain(take(A.rng('demo'), 5)), plain(take(A.rng('demo'), 5)));
  assert.notDeepEqual(plain(take(A.rng('demo'), 5)), plain(take(A.rng('demo2'), 5)));
});

test('no seed means seed 1', () => {
  const A = fresh();
  assert.deepEqual(plain(take(A.rng(), 5)), plain(take(A.rng(1), 5)));
  assert.deepEqual(plain(take(A.rng(null), 5)), plain(take(A.rng(1), 5)));
});

test('reseed starts the sequence again', () => {
  const r = fresh().rng(8);
  const first = take(r, 4);
  r.reseed(8);
  assert.deepEqual(plain(take(r, 4)), plain(first));
});

test('shared is seeded with 1; init(seed) re-seeds it', () => {
  const A = fresh();
  assert.deepEqual(plain(take(A.rng.shared, 4)), plain(take(A.rng(1), 4)));
  A.rng.init(77);
  assert.deepEqual(plain(take(A.rng.shared, 4)), plain(take(A.rng(77), 4)));
  A.rng.init();
  assert.deepEqual(plain(take(A.rng.shared, 4)), plain(take(A.rng(1), 4)));
});

test('independent generators do not disturb each other', () => {
  const A = fresh();
  const a = A.rng(1);
  const b = A.rng(1);
  a.next(); a.next();
  assert.equal(b.next(), A.rng(1).next());
});
