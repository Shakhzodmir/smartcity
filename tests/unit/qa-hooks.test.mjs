// window.__AION: the hooks that the browser tests and the presenter rely on (js/core/qa.js). The parts that need a DOM
// (settle, controls) are covered by tests/e2e/shell.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

function fresh({ qa = true } = {}) {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n', 'clock', 'derive', 'idle', 'qa'] });
  const A = sb.AION;
  A.store.init({ params: { qa } });
  A.clock.init({ qa });
  A.derive.init();
  return sb;
}

test('state() is the store snapshot', () => {
  const sb = fresh();
  assert.deepEqual(plain(sb.qa.state()), plain(sb.AION.store.snapshot()));
  assert.equal(sb.qa.state().qa, true);
  assert.equal(sb.qa.ready, false, 'ready is set by boot, not by the hooks');
});

test('setTime freezes the clock at that time and ticks the header', () => {
  const sb = fresh();
  let ticks = 0;
  sb.AION.clock.on('tick', () => ticks++);
  assert.equal(sb.qa.setTime('2025-12-31T23:59:58+09:00'), true);
  assert.equal(sb.AION.clock.isFrozen(), true);
  assert.equal(sb.AION.clock.parts().second, 58);
  assert.equal(ticks, 1);
  assert.equal(sb.qa.setTime('not a time'), false);
});

test('tick(ms) moves a frozen clock forward and keeps it frozen; it returns the new time', () => {
  const sb = fresh();
  assert.equal(sb.qa.tick(3 * 60 * 60 * 1000), '2025-12-12T08:30:00.000Z'); // 14:30 + 3 h Seoul = 17:30
  assert.equal(sb.AION.clock.isFrozen(), true);
  assert.equal(sb.AION.clock.parts().hour, 17);
  assert.equal(sb.AION.store.get('daypart'), 'day');
  sb.qa.tick(60 * 60 * 1000);
  assert.equal(sb.AION.clock.parts().hour, 18);
  assert.equal(sb.AION.store.get('daypart'), 'night', 'auto day mode follows the moved clock (18:00 is night)');
});

test('tick(ms) on a running clock jumps ahead and keeps it running', () => {
  const sb = fresh({ qa: false });
  const before = sb.AION.clock.now().getTime();
  sb.qa.tick(5000);
  assert.equal(sb.AION.clock.isFrozen(), false);
  const delta = sb.AION.clock.now().getTime() - before;
  assert.ok(delta >= 5000 && delta < 7000, String(delta));
});

test('tick(ms) needs a positive number, reports otherwise, and changes nothing', () => {
  const sb = fresh();
  const at = sb.AION.clock.now().getTime();
  for (const bad of [0, -1, '5', NaN, undefined]) assert.equal(sb.qa.tick(bad), null);
  assert.equal(sb.AION.clock.now().getTime(), at);
  assert.equal(sb.errors.length, 5);
  assert.match(sb.errors[0].message, /tick\(ms\) needs a positive number/);
});

test('tick(ms) also moves the idle timers (attract mode can be tested without waiting)', () => {
  const sb = fresh();
  sb.AION.idle.start();
  sb.qa.tick(61000);
  assert.equal(sb.AION.store.get('idle'), true);
  sb.AION.idle.stop();
});

test('reset() calls AION.reset when boot has defined it, and does nothing before', () => {
  const sb = fresh();
  assert.doesNotThrow(() => sb.qa.reset());
  let called = 0;
  sb.AION.reset = () => { called++; };
  sb.qa.reset();
  assert.equal(called, 1);
});

test('setWeather: a mode, or a WMO code; both set wxSource manual; a bad value returns null and is reported', () => {
  const sb = fresh();
  assert.equal(sb.qa.setWeather('snow'), 'snow');
  assert.deepEqual(plain([sb.AION.store.get('wx'), sb.AION.store.get('wxSource')]), ['snow', 'manual']);
  assert.equal(sb.qa.setWeather(95), 'storm');
  assert.equal(sb.qa.setWeather(61), 'rain');
  assert.equal(sb.qa.setWeather(3), 'overcast');
  assert.equal(sb.qa.setWeather(0), 'clear');
  assert.equal(sb.qa.setWeather('hail'), null);
  assert.equal(sb.qa.setWeather(undefined), null);
  assert.equal(sb.AION.store.get('wx'), 'clear', 'a bad value changes nothing');
  assert.equal(sb.errors.length, 2);
  assert.match(sb.errors[0].message, /setWeather needs a WMO code or one of clear\|snow\|overcast\|rain\|storm/);
});

test('setWeather(code) tells a weather provider that supports it (setOverride) and survives one that throws', () => {
  const sb = fresh();
  const seen = [];
  sb.AION.data = { weather: { raw: { setOverride: (c) => seen.push(c) } } };
  sb.qa.setWeather(95);
  assert.deepEqual(seen, [95]);
  sb.AION.data = { weather: { raw: { setOverride: () => { throw new Error('override failed'); } } } };
  assert.equal(sb.qa.setWeather(71), 'snow');
  assert.equal(sb.errors.at(-1).id, 'setWeather:override');
});

test('simulateVoice / simulateGesture: true when somebody listens on the bus', () => {
  const sb = fresh();
  assert.equal(sb.qa.simulateVoice('hello'), false);
  const got = [];
  sb.AION.bus.on('qa:voice', (t) => got.push(t));
  sb.AION.bus.on('qa:gesture', (g) => got.push(g));
  assert.equal(sb.qa.simulateVoice('next bus'), true);
  assert.equal(sb.qa.simulateGesture('swipe-left'), true);
  assert.deepEqual(got, ['next bus', 'swipe-left']);
});
