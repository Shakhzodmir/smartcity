// AION.idle: attract mode after 60 s without input (tabs rotate every 12 s), session reset after 180 s, wake-up on input.
// The time is moved with idle.advance(ms) (what __AION.tick uses), so nothing waits for real seconds. No DOM in the sandbox: the
// input listeners are not attached, input is simulated with idle.touch().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, plain } from '../helpers/load.mjs';

function fresh() {
  const sb = createSandbox({ files: ['namespace', 'store', 'i18n', 'clock', 'idle'] });
  const A = sb.AION;
  A.store.init({});
  A.reset = (opts) => {
    // the keys of the real AION.reset (js/boot.js) that matter here
    A.store.reset(opts && opts.keepIdle ? ['lang', 'tab', 'overlay', 'voice'] : ['lang', 'tab', 'overlay', 'voice', 'idle']);
    sb.resets = (sb.resets || 0) + 1;
  };
  return sb;
}

test('defaults: 60 s until attract mode, 180 s until the reset, a new tab every 12 s', () => {
  const { AION } = fresh();
  assert.deepEqual(plain([AION.idle.attractAfter, AION.idle.resetAfter, AION.idle.rotateEvery]), [60000, 180000, 12000]);
});

test('not running: advance does nothing and says so', () => {
  const { AION } = fresh();
  assert.equal(AION.idle.isRunning(), false);
  assert.equal(AION.idle.advance(100000), false);
  assert.equal(AION.store.get('idle'), false);
});

test('advance needs a positive number', () => {
  const { AION } = fresh();
  AION.idle.start();
  assert.equal(AION.idle.advance(0), false);
  assert.equal(AION.idle.advance(-5), false);
  assert.equal(AION.idle.advance('1000'), false);
  AION.idle.stop();
});

test('attract mode starts after 60 s without input, not before', () => {
  const { AION } = fresh();
  AION.idle.start();
  assert.equal(AION.idle.isRunning(), true);
  AION.idle.advance(30000);
  assert.equal(AION.store.get('idle'), false);
  AION.idle.advance(29000);
  assert.equal(AION.store.get('idle'), false, '59 s is not enough');
  AION.idle.advance(2000);
  assert.equal(AION.store.get('idle'), true);
  AION.idle.stop();
});

test('while idle the tabs rotate every 12 s, in the order of the tab bar, and wrap around', () => {
  const { AION } = fresh();
  AION.idle.start();
  AION.idle.advance(61000);
  assert.equal(AION.store.get('idle'), true);
  const seen = [AION.store.get('tab')];
  for (let i = 0; i < 4; i++) {
    AION.idle.advance(11000);
    assert.equal(AION.store.get('tab'), seen.at(-1), 'no rotation before 12 s');
    AION.idle.advance(1500);
    seen.push(AION.store.get('tab'));
  }
  assert.deepEqual(seen, ['transit', 'weather', 'news', 'culture', 'transit']);
  AION.idle.stop();
});

test('input wakes the screen up and starts the count again', () => {
  const { AION } = fresh();
  AION.idle.start();
  AION.idle.advance(70000);
  assert.equal(AION.store.get('idle'), true);
  AION.idle.touch();
  assert.equal(AION.store.get('idle'), false);
  AION.idle.advance(50000);
  assert.equal(AION.store.get('idle'), false, 'the 60 s start again from the touch');
  AION.idle.advance(12000);
  assert.equal(AION.store.get('idle'), true);
  AION.idle.stop();
});

test('after 180 s without input the session is reset once (idle stays on), until the next input', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.idle.start();
  AION.store.patch({ lang: 'en', tab: 'news' });
  AION.idle.advance(185000);
  assert.equal(sb.resets, 1);
  assert.equal(AION.store.get('lang'), 'ko');
  assert.equal(AION.store.get('idle'), true, 'the reset keeps the attract mode on');
  AION.idle.advance(30000);
  assert.equal(sb.resets, 1, 'one reset per quiet period');
  AION.idle.touch();
  AION.idle.advance(190000);
  assert.equal(sb.resets, 2, 'a new quiet period can reset again');
  AION.idle.stop();
});

test('an open window keeps the tabs from rotating behind it, but the reset after 180 s still closes it', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.idle.start();
  AION.store.patch({ tab: 'news', overlay: 'settings' });
  AION.idle.advance(100000);
  assert.equal(AION.store.get('idle'), false, 'no attract mode while a window is open');
  assert.equal(AION.store.get('tab'), 'news', 'the tabs do not rotate behind the window');
  assert.equal(sb.resets || 0, 0, 'no reset before 180 s');
  AION.idle.advance(90000);
  assert.equal(sb.resets, 1, 'the reset runs after 180 s without input, window or not');
  assert.equal(AION.store.get('overlay'), null, 'and it closed the window');
  assert.equal(AION.store.get('tab'), 'transit');
  AION.idle.advance(1000);
  assert.equal(AION.store.get('idle'), true, 'with the window gone the attract mode starts');
  AION.idle.stop();
});

test('input inside an open window starts the count again (a window that is being used is not reset)', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.idle.start();
  AION.store.set('overlay', 'settings');
  AION.idle.advance(150000);
  AION.idle.touch();
  AION.idle.advance(150000);
  assert.equal(sb.resets || 0, 0, '150 s after the last input is not enough');
  assert.equal(AION.store.get('overlay'), 'settings');
  AION.idle.stop();
});

test('a voice conversation counts as input: it wakes the screen, and there is no attract mode and no reset while it lasts', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.idle.start();
  AION.idle.advance(70000);
  assert.equal(AION.store.get('idle'), true);
  AION.store.set('voice', 'listening');
  AION.idle.advance(1000);
  assert.equal(AION.store.get('idle'), false, 'speaking to the kiosk wakes it up');
  AION.idle.advance(200000);
  assert.equal(AION.store.get('idle'), false, 'no attract mode during the conversation');
  assert.equal(sb.resets || 0, 0, 'and no reset');
  AION.store.set('voice', 'off');
  AION.idle.advance(61000);
  assert.equal(AION.store.get('idle'), true, 'the count started again when the conversation ended');
  AION.idle.stop();
});

test('stop ends attract mode and clears the interval; configure changes the times (positive numbers only)', () => {
  const sb = fresh();
  const { AION, timers } = sb;
  AION.idle.configure({ attractAfter: 5000, resetAfter: 'x', rotateEvery: -1 });
  assert.deepEqual(plain([AION.idle.attractAfter, AION.idle.resetAfter, AION.idle.rotateEvery]), [5000, 180000, 12000]);
  AION.idle.start();
  assert.equal(timers.pendingCount(), 1);
  AION.idle.advance(6000);
  assert.equal(AION.store.get('idle'), true);
  AION.idle.stop();
  assert.equal(AION.store.get('idle'), false);
  assert.equal(AION.idle.isRunning(), false);
  assert.equal(timers.pendingCount(), 0);
});

// ---- core review fixes (CT-07, CT-15, RT-14) ----

test('CT-07: the timers are properties that work when they are assigned, and bad values are ignored like in configure', () => {
  const { AION } = fresh();
  AION.idle.attractAfter = 1000;
  AION.idle.rotateEvery = 500;
  assert.deepEqual(plain([AION.idle.attractAfter, AION.idle.rotateEvery]), [1000, 500]);
  AION.idle.attractAfter = -5;
  AION.idle.resetAfter = 'soon';
  AION.idle.rotateEvery = NaN;
  assert.deepEqual(plain([AION.idle.attractAfter, AION.idle.resetAfter, AION.idle.rotateEvery]), [1000, 180000, 500]);
  AION.idle.start();
  AION.idle.advance(1500);
  assert.equal(AION.store.get('idle'), true, 'the assigned 1 s is what the check uses');
  AION.idle.stop();
  assert.ok(Object.keys(AION.idle).includes('attractAfter'), 'the properties are still listed like the plain numbers were');
});

test('CT-15: a voice state that never changes for 5 minutes stops counting as input (a forgotten "listening" no longer blocks the attract mode and the reset)', () => {
  const sb = fresh();
  const { AION } = sb;
  assert.equal(AION.idle.voiceStuckAfter, 300000);
  AION.idle.start();
  AION.store.set('voice', 'listening');
  AION.idle.advance(299000);
  assert.equal(AION.store.get('idle'), false, 'just under 5 minutes it is still a conversation');
  AION.idle.advance(2000);
  assert.equal(AION.store.get('idle'), false, 'the watchdog has tripped, but the quiet time starts only now');
  AION.idle.advance(59000);
  assert.equal(AION.store.get('idle'), true, 'a minute after the trip the attract mode starts');
  AION.idle.advance(125000);
  assert.equal(sb.resets, 1, '3 minutes after the trip the session is reset');
  assert.equal(AION.store.get('voice'), 'off', 'and the reset puts the voice back to off');
  AION.idle.stop();
});

test('CT-15: every change of the voice state restarts the watchdog (a long conversation is not cut)', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.idle.start();
  const states = ['listening', 'thinking', 'speaking', 'listening', 'thinking', 'speaking'];
  for (const s of states) {
    AION.store.set('voice', s);
    AION.idle.advance(250000);
    assert.equal(AION.store.get('idle'), false, `${s} for 250 s is still a conversation`);
  }
  assert.equal(sb.resets || 0, 0, '25 minutes of talking never reset the session');
  AION.store.set('voice', 'off');
  AION.idle.stop();
});

test('CT-15: voiceStuckAfter can be configured and assigned like the other times', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.idle.configure({ voiceStuckAfter: 10000 });
  assert.equal(AION.idle.voiceStuckAfter, 10000);
  AION.idle.voiceStuckAfter = -1;
  assert.equal(AION.idle.voiceStuckAfter, 10000);
  AION.idle.start();
  AION.store.set('voice', 'speaking');
  AION.idle.advance(9000);
  assert.equal(AION.store.get('idle'), false);
  AION.idle.advance(2000);
  AION.idle.advance(60000);
  assert.equal(AION.store.get('idle'), true);
  AION.idle.stop();
});

test('RT-14: after the reset the start tab stays for a full rotation period before the attract mode moves on', () => {
  const sb = fresh();
  const { AION } = sb;
  AION.idle.start();
  AION.idle.advance(61000);
  for (let i = 0; i < 9; i++) AION.idle.advance(12100); // rotates every time: weather, news, ... until 169.9 s of silence
  AION.idle.advance(10000); // 179.9 s
  assert.equal(sb.resets || 0, 0);
  AION.idle.advance(200); // 180.1 s: the reset
  assert.equal(sb.resets, 1);
  assert.equal(AION.store.get('tab'), 'transit', 'the reset goes back to the start tab');
  AION.idle.advance(2000);
  assert.equal(AION.store.get('tab'), 'transit', 'and it is not rotated away at once because the last rotation was long ago');
  AION.idle.advance(11000);
  assert.notEqual(AION.store.get('tab'), 'transit', 'after a full period the rotation goes on');
  AION.idle.stop();
});
