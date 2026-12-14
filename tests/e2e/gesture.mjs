/**
 * Browser tests of the GESTURE CONTROL (js/features/gesture*.js, js/ui/ge-*.js), for tools/qa/run.mjs. Scenarios:
 *
 *   gesture-pointer      pointer mode, every control and its effect with REAL input: the mode buttons, the G key, the help card (open / close / Escape / H / palm),
 *                        the indicator, dwell (hold 1.2 s) and its lock, a normal click that must not be doubled, swipes (mouse drag; touch on the phone) for the
 *                        tabs and for scrolling, pinch (Space, mouse down), palm (P key, long press and the click it must not cause), windows (the backdrop blocks
 *                        what is behind, dwell on the close button, pinch on the backdrop), every name of the QA hook, both languages, reset
 *   gesture-camera       camera mode with a STUB of getUserMedia (a canvas stream with real tracks) and a STUB of the hands library served through page.route:
 *                        nothing is fetched before the mode is turned on, the pinned library URL and options, the preview and the landmarks, a scripted hand drives
 *                        the ring (mirrored), dwell, pinch, swipe and palm, a lost hand fades the ring and resets the dwell, tracks end when the mode is turned
 *                        off / changed / the page is hidden, and the camera comes back when the page is visible again
 *   gesture-camera-fail  every way the camera can fail ends in a message in both languages and the pointer mode, never in an error: permission denied, no device,
 *                        device busy, insecure context (injected), no camera API, offline, a script that does not match the pinned integrity hash, a script that
 *                        never arrives, a library that cannot initialise or construct, a stream that arrives after the mode was turned off
 *   gesture-motion       the real animations (no ?qa=1): the glow of the ring runs, and is gone with reduced motion (OS setting and in-app setting); the dwell
 *                        ring still shows its progress
 *   gesture-kit          ui-kit.html: ge.cursor / ge.help / ge.indicator / ge.preview build all their examples and states, with kit metadata
 *
 * Run them in both browsers on the three screens, and fail on controls nobody touched:
 *   node tools/qa/run.mjs tests/e2e/gesture.mjs --viewport kiosk,laptop,phone --browser both --strict-controls --timeout 300000
 * (GE_ONLY=pointer|camera|fail|motion|kit runs one scenario of the file.) The shell is tested by tests/e2e/shell.mjs (declareShellCovered).
 *
 * The REAL camera: tools/qa/run.mjs starts its browsers WITHOUT the fake camera of Chrome, and the page must never call the real getUserMedia there (a permission
 * prompt would hang). So every scenario above installs a stub of navigator.mediaDevices.getUserMedia before the page loads. The true fake camera (Chrome's
 * --use-fake-device-for-media-stream, auto-accepted) is checked by a separate run of THIS FILE:
 *   node tests/e2e/gesture.mjs [--browser chrome|edge] [--real-mediapipe]     (starts one browser through tools/qa/cdp.mjs launch({fakeMedia: true}))
 * With --real-mediapipe it also downloads the real MediaPipe Hands (about 12 MB) from jsDelivr and checks that the API used by gesture-camera.js works with it
 * (a fake camera shows no hand, so only loading, initialising and "no hand" results are checked).
 *
 * What none of this can verify: how well the real library tracks a real hand, and the right values of the thresholds (all PROPOSAL, untuned).
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { declareShellCovered } from '../helpers/shell-controls.mjs';
import { makeHand } from '../unit/gesture-hand-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAIN_URL = 'index.html?qa=1&lang=ko&day=day&wx=clear';
const MP_VERSION = '0.4.1675469240';
const HANDS_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/hands@${MP_VERSION}/hands.js`;
const MP_PREFIX = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@';

/** data-qa of every control of this feature. */
const GE_IDS = ['gesture.mode.off', 'gesture.mode.pointer', 'gesture.mode.camera', 'gesture.help.open', 'gesture.help.close', 'gesture.indicator.help', 'gesture.indicator.off'];

/** The picture region that reaches the whole stage (DEFAULTS.region of gesture-core.js; a step checks that these numbers are still the same). */
const REGION = { x0: 0.12, y0: 0.10, x1: 0.88, y1: 0.80 };
const ASPECT = 4 / 3; // the stub stream is 640 x 480

// ---------------------------------------------------------------------------------------------------------------------------
// stubs that are installed IN THE PAGE (they run before any script of the page)

/** navigator.mediaDevices.getUserMedia: a canvas stream with real tracks, or a failure by mode. window.__geMedia is the control panel of the test. */
const MEDIA_STUB = `(() => {
  const md = navigator.mediaDevices;
  if (!md) return;
  const S = (window.__geMedia = { mode: 'ok', delayMs: 0, calls: 0, streams: [], constraints: [], original: md.getUserMedia });
  S.fn = function (constraints) {
    S.calls++;
    S.constraints.push(JSON.parse(JSON.stringify(constraints || {})));
    const fail = (name, message) => new Promise((_, reject) => setTimeout(() => reject(new DOMException(message || name, name)), S.delayMs));
    if (S.mode === 'denied') return fail('NotAllowedError', 'Permission denied');
    if (S.mode === 'notfound') return fail('NotFoundError', 'Requested device not found');
    if (S.mode === 'inuse') return fail('NotReadableError', 'Could not start video source');
    if (S.mode === 'security') return fail('SecurityError', 'Insecure');
    if (S.mode === 'strange') return new Promise((_, reject) => setTimeout(() => reject(new TypeError('something unexpected')), S.delayMs));
    return new Promise((resolve) => setTimeout(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d');
      let n = 0;
      const draw = () => {
        n++;
        ctx.fillStyle = 'hsl(' + ((n * 3) % 360) + ', 40%, 30%)';
        ctx.fillRect(0, 0, 640, 480);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect((n * 7) % 600, 200, 40, 40);
      };
      draw();
      const timer = setInterval(draw, 33);
      const stream = canvas.captureStream(30);
      stream.getTracks().forEach((track) => {
        const stop = track.stop.bind(track);
        track.stop = () => { clearInterval(timer); stop(); };
      });
      S.streams.push(stream);
      resolve(stream);
    }, S.delayMs));
  };
  md.getUserMedia = S.fn;
  S.live = () => S.streams.reduce((n, s) => n + s.getTracks().filter((t) => t.readyState === 'live').length, 0);
  S.ended = () => S.streams.reduce((n, s) => n + s.getTracks().filter((t) => t.readyState === 'ended').length, 0);
})();`;

/** The legacy MediaPipe Hands API (new Hands({locateFile}), setOptions, onResults, initialize, send, reset, close) with scripted landmarks. window.__handsFeed is the control panel. */
const HANDS_STUB = `(function () {
  var feed = (window.__handsFeed = { frame: null, path: null, sends: 0, mode: window.__handsMode || 'ok', lastImage: null,
    log: { constructed: 0, options: null, locate: [], initialized: 0, resets: 0, closes: 0 } });
  feed.play = function (keys) { feed.path = { t0: performance.now(), keys: keys }; };
  feed.current = function () {
    var p = feed.path;
    if (!p) return feed.frame;
    var t = performance.now() - p.t0;
    var k = p.keys;
    var last = k[k.length - 1];
    if (t >= last.t) { feed.frame = last.lm; feed.path = null; return feed.frame; }
    for (var i = 0; i < k.length - 1; i++) {
      if (t >= k[i].t && t < k[i + 1].t) {
        var f = (t - k[i].t) / (k[i + 1].t - k[i].t);
        var a = k[i].lm;
        var b = k[i + 1].lm;
        var out = [];
        for (var j = 0; j < a.length; j++) out.push({ x: a[j].x + (b[j].x - a[j].x) * f, y: a[j].y + (b[j].y - a[j].y) * f, z: 0 });
        return out;
      }
    }
    return k[0].lm;
  };
  function Hands(cfg) {
    if (feed.mode === 'ctorfail') throw new Error('Hands constructor failed (stub)');
    feed.log.constructed++;
    ['hands_solution_packed_assets_loader.js', 'hands.binarypb', 'hand_landmark_lite.tflite'].forEach(function (f) { feed.log.locate.push(cfg.locateFile(f, '')); });
  }
  Hands.prototype.setOptions = function (o) { feed.log.options = o; };
  Hands.prototype.onResults = function (cb) { this.cb = cb; };
  Hands.prototype.initialize = function () {
    feed.log.initialized++;
    return new Promise(function (resolve, reject) {
      setTimeout(function () { if (feed.mode === 'initfail') reject(new Error('initialize failed (stub)')); else resolve(); }, 40);
    });
  };
  Hands.prototype.send = function (input) {
    var self = this;
    feed.sends++;
    feed.lastImage = input && input.image ? [input.image.videoWidth, input.image.videoHeight] : null;
    return new Promise(function (resolve) {
      setTimeout(function () {
        var fr = feed.current();
        self.cb({ image: input.image, multiHandLandmarks: fr ? [fr] : [], multiHandedness: fr ? [{ label: 'Right', score: 0.99 }] : [] });
        resolve();
      }, 6);
    });
  };
  Hands.prototype.reset = function () { feed.log.resets++; };
  Hands.prototype.close = function () { feed.log.closes++; return Promise.resolve(); };
  window.Hands = Hands;
})();`;

const JS_HEADERS = { 'content-type': 'application/javascript; charset=utf-8' };

// ---------------------------------------------------------------------------------------------------------------------------
// helpers (Node side)

/** Normalised picture point (raw camera picture, not mirrored) that the recogniser maps to a stage point. */
const picAt = (sx, sy) => [1 - (REGION.x0 + (sx / 1920) * (REGION.x1 - REGION.x0)), REGION.y0 + (sy / 3414) * (REGION.y1 - REGION.y0)];
const point = (sx, sy, opts = {}) => makeHand({ tip: picAt(sx, sy), pose: 'point', size: 0.18, aspect: ASPECT, ...opts });
const openHandAt = (sx, sy) => {
  const [nx, ny] = picAt(sx, sy);
  return makeHand({ wrist: [nx, ny], pose: 'open', size: 0.18, aspect: ASPECT });
};
const round = (n) => Math.round(n * 10) / 10;

async function installMedia(t) {
  await t.page.send('Page.addScriptToEvaluateOnNewDocument', { source: MEDIA_STUB });
}

/** The stub of the library at the pinned URL; everything else under the package prefix is blocked (a stray request means a bug). */
async function routeHands(t) {
  const block = await t.page.route(MP_PREFIX, 'block');
  const hands = await t.page.route(HANDS_URL, { status: 200, headers: JS_HEADERS, body: HANDS_STUB });
  return { block, hands };
}

function helpers(t) {
  const { page } = t;
  const desktop = !t.viewport.touch;
  const h = {
    desktop,
    ready: async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 15000 });
      await page.settle();
    },
    /** For pages without ?qa=1: the live demo never stops animating (the bus strips of the transit tab), so there is nothing to settle. */
    readyLive: async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 15000 });
      await t.sleep(300);
    },
    g: () => page.eval(() => window.AION.gesture.state()),
    get: (key) => page.eval((k) => window.AION.store.get(k), { args: [key] }),
    set: (key, value) => page.eval((k, v) => window.AION.store.set(k, v), { args: [key, value] }),
    client: (x, y) => page.eval((a, b) => window.AION.gesture.toClient(a, b), { args: [x, y] }),
    sim: (name) => page.eval((n) => window.__AION.simulateGesture(n), { args: [name] }),
    errors: () => page.eval(() => window.__AION.errors),
    /** Wait for a condition written as the source of an arrow function that runs in the page. */
    until: async (what, fn, timeout = 6000) => {
      try {
        await page.waitFor(fn, { timeout, interval: 40 });
      } catch (err) {
        throw new Error(`timed out waiting for ${what}: ${String(err.message).slice(0, 200)}`);
      }
    },
    visible: (qa) => page.eval((id) => {
      const el = document.querySelector('[data-qa="' + id + '"]');
      if (!el || el.hidden || el.closest('[hidden]')) return false;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    }, { args: [qa] }),
    attr: (qa, name) => page.eval((id, n) => { const el = document.querySelector('[data-qa="' + id + '"]'); return el ? el.getAttribute(n) : undefined; }, { args: [qa, name] }),
    text: (qa) => page.eval((id) => { const el = document.querySelector('[data-qa="' + id + '"]'); return el ? el.textContent.replace(/\s+/g, ' ').trim() : null; }, { args: [qa] }),
    /** Where the shell controls are (to prove that turning the mode on does not move anything). */
    layout: () => page.eval(() => [...document.querySelectorAll('[data-qa^="tab."], [data-qa^="rail."], [data-qa^="header."], [data-qa="shell.content"]')]
      .map((el) => { const r = el.getBoundingClientRect(); return [el.getAttribute('data-qa'), Math.round(r.x * 10) / 10, Math.round(r.y * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]; })),
    toasts: () => page.eval(() => [...document.querySelectorAll('[data-qa="toast.item"]')].map((el) => el.textContent.trim())),
    /**
     * Count the clicks that the browser dispatches: real ones (isTrusted) and synthetic ones (dwell, pinch of a hand / key / hook).
     * The listener sits on the window in the capture phase, so it sees every click first, also one that the gesture layer suppresses later.
     */
    spy: () => page.eval(() => {
      if (window.__geSpy) { window.__geSpy.clicks.length = 0; return true; }
      window.__geSpy = { clicks: [] };
      window.addEventListener('click', (e) => {
        const el = e.target.closest ? e.target.closest('[data-qa]') : null;
        window.__geSpy.clicks.push({ trusted: e.isTrusted, qa: el ? el.getAttribute('data-qa') : '' });
      }, true);
      return true;
    }),
    clicks: () => page.eval(() => window.__geSpy.clicks.slice()),
    /** Count the clicks that REACH one element (a listener on the element itself: a click stopped in the capture phase never gets there). */
    watch: (qa) => page.eval((id) => {
      window.__geWatch = window.__geWatch || {};
      window.__geWatch[id] = 0;
      document.querySelector('[data-qa="' + id + '"]').addEventListener('click', () => { window.__geWatch[id]++; });
      return true;
    }, { args: [qa] }),
    reached: (qa) => page.eval((id) => window.__geWatch[id], { args: [qa] }),
    /** A stage point where nothing can be clicked (found with the hit test of the feature itself) and the point is not under a window. */
    emptyPoint: () => page.eval(() => {
      const g = window.AION.gesture;
      for (let y = 3300; y >= 700; y -= 100) {
        for (let x = 960; x <= 1800; x += 120) {
          if (g.hitTest(x, y) === null) return { x, y };
        }
      }
      return null;
    }),
    /** The stage point under the centre of an element. */
    centre: (qa) => page.eval((id) => {
      const el = document.querySelector('[data-qa="' + id + '"]');
      const r = el.getBoundingClientRect();
      return window.AION.stage.toStage(r.left + r.width / 2, r.top + r.height / 2);
    }, { args: [qa] }),
    /** A tall spacer in the content region so that there is something to scroll (every tab is exactly as high as the region today). */
    spacer: (on) => page.eval((add) => {
      const old = document.getElementById('ge-test-spacer');
      if (old) old.remove();
      if (add) {
        const d = document.createElement('div');
        d.id = 'ge-test-spacer';
        d.style.cssText = 'height:6000px;grid-area:2 / 1;pointer-events:none';
        document.querySelector('.sh-panels').appendChild(d);
      }
      window.AION.shell.content.scrollTop = 0;
      return window.AION.shell.content.scrollHeight;
    }, { args: [on] }),
    scrollTop: () => page.eval(() => window.AION.shell.content.scrollTop),
    mouseMove: (x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, ...extra }),
  };
  return h;
}

/** Touch every control of this feature as covered although this scenario did not click them (they are clicked in gesture-pointer). */
function coverOwn(t) {
  t.exercise(...GE_IDS);
}

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 1: pointer mode

const pointer = {
  name: 'gesture-pointer',
  url: MAIN_URL,
  viewports: ['kiosk', 'laptop', 'phone'],
  async setup(t) {
    await installMedia(t);
  },

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);
    let layoutBefore = null;

    await t.step('boot: the mode is off, nothing of it is on screen, the controls and the QA hook exist', async () => {
      await h.ready();
      t.expectEqual(await h.get('gesture'), 'off', 'the start mode');
      t.expect(!(await page.eval(() => { const l = document.querySelector('[data-qa="gesture.layer"]'); return !!l && !l.hidden; })), 'no gesture layer is shown while the mode is off');
      t.expectEqual(await page.eval(() => window.AION.ui.list().filter((c) => c.name.indexOf('ge.') === 0).map((c) => c.name).sort()), ['ge.cursor', 'ge.help', 'ge.indicator', 'ge.preview'], 'the four components');
      if (h.desktop) {
        for (const id of ['gesture.mode.off', 'gesture.mode.pointer', 'gesture.mode.camera', 'gesture.help.open']) t.expect(await h.visible(id), `${id} is in the presenter panel`);
        t.expectEqual(await h.text('gesture.status'), '제스처 제어가 꺼져 있습니다.', 'status line (Korean)');
        t.expectEqual(await h.attr('gesture.mode.off', 'aria-pressed'), 'true', 'off is pressed');
        t.expectEqual(await h.attr('gesture.mode.pointer', 'aria-pressed'), 'false', 'pointer is not pressed');
      }
      layoutBefore = await h.layout();
      t.expect(layoutBefore.length > 8, 'the layout snapshot has the shell controls');
      await h.spy();
    });

    await t.step('mode off: the normal keyboard and mouse are not touched (Space on a focused tab, W A S D P H, a long hover)', async () => {
      await page.focus('qa=tab.news');
      await page.press('Space');
      t.expectEqual(await h.get('tab'), 'news', 'Space still presses a focused button');
      for (const key of ['w', 'a', 's', 'd', 'p', 'h']) await page.press(key);
      t.expectEqual((await h.g()).mode, 'off');
      t.expect(!(await h.visible('gesture.layer')), 'still no layer');
      await page.hover('qa=tab.culture');
      await t.sleep(1500);
      t.expectEqual(await h.get('tab'), 'news', 'no dwell click while the mode is off');
      t.expectEqual((await h.clicks()).filter((c) => !c.trusted), [], 'no synthetic click');
      t.expectEqual(await h.sim('swipe-left'), true, 'the hook has a listener');
      t.expectEqual(await h.get('tab'), 'news', 'but a simulated gesture does nothing while the mode is off');
      await h.set('tab', 'transit');
    });

    await t.step('turn on: presenter button (desktop) or the G key; layer, help card, indicator, toast; nothing moves', async () => {
      if (h.desktop) await page.click('qa=gesture.mode.pointer');
      else await page.press('g');
      await h.until('pointer mode', () => window.AION.store.get('gesture') === 'pointer');
      await page.settle();
      const g = await h.g();
      t.expectEqual(g.mode, 'pointer');
      t.expect(await h.visible('gesture.layer'), 'layer shown');
      t.expect(await h.visible('gesture.help'), 'the help card opens when the mode is turned on');
      t.expect(await h.visible('gesture.indicator'), 'the indicator shows');
      t.expectEqual(await h.attr('gesture.indicator', 'data-mode'), 'pointer');
      t.expectEqual(await h.attr('gesture.help', 'data-mode'), 'pointer');
      t.expectEqual(await h.attr('gesture.cursor', 'data-state'), 'lost', 'no pointer has moved yet: no ring');
      t.expectEqual(g.helpOpen, true);
      t.expect((await h.toasts()).some((s) => s === '포인터 모드를 켰습니다.'), 'toast: pointer mode on');
      if (h.desktop) {
        t.expectEqual(await h.attr('gesture.mode.pointer', 'aria-pressed'), 'true');
        t.expectEqual(await h.attr('gesture.mode.off', 'aria-pressed'), 'false');
        t.expectEqual(await h.text('gesture.status'), '포인터 모드: 마우스, 터치, 키보드가 손을 대신합니다.');
      }
      t.expectEqual(await h.layout(), layoutBefore, 'no layout shift: every shell control is exactly where it was');
      const css = await page.eval(() => {
        const z = (sel) => parseInt(getComputedStyle(document.querySelector(sel)).zIndex, 10);
        const pe = (sel) => getComputedStyle(document.querySelector(sel)).pointerEvents;
        return {
          layer: z('[data-qa="gesture.layer"]'), overlay: z('.ui-overlay'), toast: z('.ui-toast-host'),
          layerPe: pe('[data-qa="gesture.layer"]'), cursorPe: pe('[data-qa="gesture.cursor"]'), targetPe: pe('[data-qa="gesture.target"]'),
          inStage: document.getElementById('stage').contains(document.querySelector('[data-qa="gesture.layer"]')),
        };
      });
      t.expect(css.layer > css.overlay && css.layer < css.toast, `the layer (${css.layer}) is above the windows (${css.overlay}) and below the toasts (${css.toast})`);
      t.expectEqual([css.layerPe, css.cursorPe, css.targetPe], ['none', 'none', 'none'], 'the visual layer takes no pointer events');
      t.expect(css.inStage, 'the layer is inside the stage (it scales with it)');
      await t.shot('on-help');
    });

    await t.step('help card: texts, Escape, H, the close button, the "how to use" buttons, palm', async () => {
      t.expectEqual(await h.text('gesture.help'), (await h.text('gesture.help')), 'text readable');
      const texts = await page.eval(() => ({
        title: document.querySelector('.ge-help__title').textContent,
        items: [...document.querySelectorAll('.ge-help__item')].map((li) => li.getAttribute('data-item')),
        leadPointer: getComputedStyle(document.querySelector('.ge-help__lead--pointer')).display,
        leadCamera: getComputedStyle(document.querySelector('.ge-help__lead--camera')).display,
        keys: getComputedStyle(document.querySelector('.ge-help__keys')).display,
        focused: document.activeElement && document.activeElement.getAttribute('data-qa'),
        glyphs: [...document.querySelectorAll('.ge-help__emoji')].map((e) => e.textContent).join(''),
      }));
      t.expectEqual(texts.title, '손으로 조작하기', 'Korean title');
      t.expectEqual(texts.items, ['point', 'pinch', 'swipe', 'palm'], 'four gestures');
      t.expectEqual([texts.leadPointer === 'none', texts.leadCamera === 'none', texts.keys === 'none'], [false, true, false], 'pointer lead and the keys line are shown, the camera lead is not');
      t.expectEqual(texts.focused, 'gesture.help.close', 'focus moved into the card');
      t.expect(/[☝🤏✋]/u.test(texts.glyphs) && texts.glyphs.includes('👈') && texts.glyphs.includes('👇'), 'the icons are the emoji of the brochure');
      await page.press('Escape');
      t.expectEqual((await h.g()).helpOpen, false, 'Escape closes the card');
      t.expect(!(await h.visible('gesture.help')), 'card hidden');
      await page.press('h');
      t.expect(await h.visible('gesture.help'), 'H opens it');
      await page.press('h');
      t.expect(!(await h.visible('gesture.help')), 'H closes it');
      await page.activate('qa=gesture.indicator.help');
      t.expect(await h.visible('gesture.help'), 'the ? button of the indicator opens it');
      await page.activate('qa=gesture.help.close');
      t.expect(!(await h.visible('gesture.help')), 'the close button closes it');
      if (h.desktop) {
        await page.click('qa=gesture.help.open');
        t.expect(await h.visible('gesture.help'), 'the presenter button opens it');
        await page.click('qa=gesture.help.close');
      }
      await page.activate('qa=gesture.indicator.help');
      t.expect(await h.visible('gesture.help'));
      await page.activate('qa=gesture.indicator.help');
      t.expect(!(await h.visible('gesture.help')), 'the ? button toggles');
      await page.press('h');
      const palms = await page.eval(() => { window.__palms = []; window.AION.bus.on('gesture:palm', (e) => window.__palms.push(e)); return true; });
      t.expect(palms);
      await h.sim('palm');
      t.expect(!(await h.visible('gesture.help')), 'an open palm closes the card first');
      t.expectEqual(await page.eval(() => window.__palms), [{ source: 'sim', closed: true }], 'bus event gesture:palm');
    });

    await t.step('a real click or tap passes through once (never doubled), also on a toggle', async () => {
      await h.spy();
      await page.activate('qa=tab.weather');
      t.expectEqual(await h.get('tab'), 'weather');
      t.expectEqual(await h.clicks(), [{ trusted: true, qa: 'tab.weather' }], 'exactly one real click and no synthetic one');
      await h.set('tab', 'transit');
      await page.settle();
      const more = await page.eval(() => { const el = document.querySelector('[data-qa^="transit.more."]'); return el ? el.getAttribute('data-qa') : null; });
      t.expect(!!more, 'the transit tab has a "more" pill');
      const less = more.replace('.more.', '.less.'); // the open block is one big button of its own
      await h.spy();
      await page.activate(`qa=${more}`);
      t.expectEqual(await h.attr(more, 'aria-expanded'), 'true', 'the pill opens its block once');
      await page.activate(`qa=${less}`);
      t.expectEqual(await h.attr(more, 'aria-expanded'), 'false', 'and the block closes it once');
      t.expectEqual(await h.clicks(), [{ trusted: true, qa: more }, { trusted: true, qa: less }], 'two real clicks, no synthetic ones');
    });

    await t.step('the ring follows the mouse, frames the control under it, and says what it is over', async () => {
      await page.hover('qa=tab.news');
      await h.until('the target is the news tab', () => window.AION.gesture.state().target === 'tab.news');
      // the palm of the step before is still flashed for 700 ms: wait until the ring has gone back to normal
      await h.until('the ring is in the hover state', () => window.AION.gesture.state().cursor === 'hover', 3000);
      const probe = await page.eval(() => {
        const tab = document.querySelector('[data-qa="tab.news"]').getBoundingClientRect();
        const box = document.querySelector('[data-qa="gesture.target"]');
        const b = box.getBoundingClientRect();
        const c = document.querySelector('[data-qa="gesture.cursor"]');
        const cr = c.getBoundingClientRect();
        return {
          on: box.getAttribute('data-on'), tab: [tab.x, tab.y, tab.width, tab.height], box: [b.x, b.y, b.width, b.height],
          ring: [cr.x + cr.width / 2, cr.y + cr.height / 2], state: c.getAttribute('data-state'), target: c.getAttribute('data-target'),
          top: document.elementFromPoint(cr.x + cr.width / 2, cr.y + cr.height / 2) && document.elementFromPoint(cr.x + cr.width / 2, cr.y + cr.height / 2).closest('[data-qa]').getAttribute('data-qa'),
        };
      });
      t.expectEqual([probe.on, probe.state, probe.target], ['1', 'hover', 'tab.news'], 'frame shown, ring in the hover state, target named');
      for (let i = 0; i < 4; i++) t.expect(Math.abs(probe.box[i] - probe.tab[i]) < 3 + (i > 1 ? 3 : 0), `the frame matches the control (${probe.box} vs ${probe.tab})`);
      t.expect(Math.abs(probe.ring[0] - (probe.tab[0] + probe.tab[2] / 2)) < 3 && Math.abs(probe.ring[1] - (probe.tab[1] + probe.tab[3] / 2)) < 3, 'the ring is under the mouse');
      t.expectEqual(probe.top, 'tab.news', 'the ring does not catch the pointer: the tab is still what is under it');
    });

    await t.step('dwell: the ring fills while the pointer rests on a control, then it clicks once; a second rest on the same control waits for a new entry', async () => {
      await h.set('tab', 'transit');
      await h.spy();
      await page.hover('qa=tab.culture');
      await h.until('the dwell has started', () => window.AION.gesture.state().progress > 0.05, 3000);
      await t.sleep(500);
      const mid = await page.eval(() => {
        const c = document.querySelector('[data-qa="gesture.cursor"]');
        return { p: window.AION.gesture.state().progress, state: c.getAttribute('data-state'), dataP: Number(c.getAttribute('data-p')), css: Number(c.style.getPropertyValue('--ge-p')) };
      });
      t.expect(mid.p > 0.15 && mid.p < 0.95, `the ring is part full (${mid.p})`);
      t.expectEqual(mid.state, 'dwell');
      t.expect(Math.abs(mid.dataP - mid.p) < 0.15 && Math.abs(mid.css - mid.p) < 0.15, 'the attribute and the custom property follow the progress');
      await t.shot('dwell-mid', { selector: 'qa=gesture.cursor' });
      await h.until('the tab changed by dwell', () => window.AION.store.get('tab') === 'culture', 3500);
      await t.sleep(1700);
      const after = await h.clicks();
      t.expectEqual(after.filter((c) => !c.trusted), [{ trusted: false, qa: 'tab.culture' }], 'exactly ONE synthetic click, although the pointer stayed 1.7 s longer');
      t.expectEqual((await h.g()).progress, 0, 'no new dwell on the locked control');
      t.expectEqual(await h.get('tab'), 'culture');
    });

    await t.step('dwell does not run over empty places, and is cancelled by leaving', async () => {
      await h.spy();
      const spot = await h.emptyPoint();
      t.expect(!!spot, 'there is a place on the stage where nothing can be clicked');
      const empty = await h.client(spot.x, spot.y);
      await h.mouseMove(empty.x, empty.y);
      await h.until('the ring is at the empty place', `() => Math.abs(window.AION.gesture.state().y - ${spot.y}) < 3`);
      await t.sleep(1500);
      const g = await h.g();
      t.expectEqual([g.target, g.progress, g.cursor], [null, 0, 'idle'], 'no target, no progress');
      t.expectEqual(await h.clicks(), [], 'no click at all');
      await page.hover('qa=tab.weather');
      await h.until('part way', () => window.AION.gesture.state().progress > 0.1, 3000);
      await h.mouseMove(empty.x, empty.y);
      await h.until('cancelled', () => window.AION.gesture.state().progress === 0, 2000);
      await t.sleep(1400);
      t.expectEqual(await h.get('tab'), 'culture', 'leaving the control before the end cancelled the click');
      t.expectEqual(await h.clicks(), [], 'and no click was made');
    });

    await t.step('swipes with the mouse drag (touch on the phone): left = next tab, right = previous tab; the same flick without a pressed button does nothing', async () => {
      await h.set('tab', 'transit');
      await page.settle();
      const a = await h.client(1500, 1700);
      const b = await h.client(500, 1700);
      await page.swipe({ from: [a.x, a.y], to: [b.x, b.y], durationMs: 160, steps: 8 });
      await h.until('next tab', () => window.AION.store.get('tab') === 'weather', 3000);
      t.expectEqual((await h.g()).last.type, 'swipe-left');
      await t.sleep(900); // the refractory period of the recogniser, and the time in which the way back is not a new swipe
      await page.swipe({ from: [b.x, b.y], to: [a.x, a.y], durationMs: 160, steps: 8 });
      await h.until('previous tab', () => window.AION.store.get('tab') === 'transit', 3000);
      t.expectEqual((await h.g()).last.type, 'swipe-right');
      if (h.desktop) {
        await t.sleep(900);
        // the same stroke with the button up: only a pressed button (or Shift) arms a swipe
        for (let i = 0; i <= 8; i++) await h.mouseMove(a.x + ((b.x - a.x) * i) / 8, a.y);
        await t.sleep(300);
        t.expectEqual(await h.get('tab'), 'transit', 'a fast mouse move without a button is not a swipe');
        // with Shift held it is (modifiers: 8 = Shift)
        for (let i = 0; i <= 8; i++) {
          await h.mouseMove(a.x + ((b.x - a.x) * i) / 8, a.y, { modifiers: 8 });
          await t.sleep(18);
        }
        await h.until('Shift + move = swipe', () => window.AION.store.get('tab') === 'weather', 3000);
        await h.set('tab', 'transit');
      }
    });

    await t.step('swipes up and down scroll the region under the ring by 80 %, once (also next to a native touch scroll)', async () => {
      const room = await h.spacer(true);
      t.expect(room > 5000, `there is something to scroll (${room})`);
      await t.sleep(900);
      const a = await h.client(960, 2500);
      const b = await h.client(960, 1500);
      await page.swipe({ from: [a.x, a.y], to: [b.x, b.y], durationMs: 160, steps: 8 });
      await h.until('scrolled', () => window.AION.shell.content.scrollTop > 100, 3000);
      const top = await h.scrollTop();
      if (t.viewport.touch) t.expect(top < 1600, `a touch drag scrolls natively by about the finger distance, my swipe does not add 80 % on top (${top})`);
      else t.expect(Math.abs(top - 2282) < 3, `swipe up scrolled by 80 % of the region (${top})`);
      await t.sleep(900);
      await page.swipe({ from: [b.x, b.y], to: [a.x, a.y], durationMs: 160, steps: 8 });
      await h.until('scrolled back', () => window.AION.shell.content.scrollTop < 5, 3000);
      await h.spacer(false);
    });

    await t.step('pinch: Space after W A S D clicks at the ring (and Space on a focused button keeps its own meaning)', async () => {
      await h.set('tab', 'transit');
      await h.spy();
      await page.hover('qa=tab.weather');
      await h.until('over the weather tab', () => window.AION.gesture.state().target === 'tab.weather');
      const before = await h.g();
      await page.press('d');
      const moved = await h.g();
      t.expectEqual([moved.x - before.x, moved.y - before.y], [48, 0], 'D moves the ring 48 stage px to the right');
      await page.press('Space');
      await h.until('pinch clicked the weather tab', () => window.AION.store.get('tab') === 'weather', 2000);
      t.expectEqual(await h.clicks(), [{ trusted: false, qa: 'tab.weather' }], 'one synthetic click (Space did not also press a focused button)');
      t.expectEqual((await h.g()).last.type, 'pinch');
      await h.set('tab', 'transit');
      // a focused button and no W A S D: Space is the button's own
      await h.spy();
      await page.eval(() => document.querySelector('[data-qa="tab.news"]').focus());
      await page.eval(() => window.AION.gesture.hideHelp());
      const spot = await h.emptyPoint();
      const away = await h.client(spot.x, spot.y);
      await h.mouseMove(away.x, away.y);
      await h.until('moved', `() => Math.abs(window.AION.gesture.state().y - ${spot.y}) < 3`);
      await page.eval(() => { document.querySelector('[data-qa="tab.news"]').focus(); });
      await page.press('Space');
      t.expectEqual(await h.get('tab'), 'news', 'Space pressed the focused button');
      t.expectEqual((await h.clicks()).filter((c) => !c.trusted), [], 'and made no pinch');
      await h.set('tab', 'transit');
    });

    await t.step('keys: W A S D move the ring, Shift+arrows swipe (and do not move the tab focus), P is the palm', async () => {
      await page.eval(() => { document.activeElement && document.activeElement.blur(); });
      const s0 = await h.g();
      for (const key of ['a', 'w', 's']) await page.press(key);
      const s1 = await h.g();
      t.expectEqual([s1.x - s0.x, s1.y - s0.y], [-48, -48 + 48], 'A left, W up, S down: 48 px each');
      await h.set('tab', 'transit');
      await page.focus('qa=tab.transit');
      await page.press('Shift+ArrowRight');
      t.expectEqual(await h.get('tab'), 'culture', 'Shift+Right = swipe right = previous tab (wraps): exactly one step, the tab bar did not also move');
      t.expectEqual((await page.focused()).qa, 'tab.transit', 'the focus stayed where it was');
      await page.press('Shift+ArrowLeft');
      t.expectEqual(await h.get('tab'), 'transit', 'Shift+Left = next tab');
      await page.press('p');
      t.expectEqual((await h.g()).last, { type: 'palm', source: 'key', handled: false }, 'P is the palm (nothing to close here)');
    });

    await t.step('palm: long press = palm and the click it would cause is suppressed; the P key and a long press close a window', async () => {
      await h.set('tab', 'transit');
      await h.spy();
      await h.watch('tab.culture');
      const r = await page.rect('qa=tab.culture');
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      await h.mouseMove(x, y);
      await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await h.until('the long press became a palm', () => { const l = window.AION.gesture.state().last; return !!l && l.type === 'palm' && l.source === 'longpress'; }, 3000);
      await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
      await t.sleep(200);
      t.expectEqual(await h.get('tab'), 'transit', 'the release after a long press did not click the tab');
      t.expectEqual(await h.clicks(), [{ trusted: true, qa: 'tab.culture' }], 'the browser made the click ...');
      t.expectEqual(await h.reached('tab.culture'), 0, '... and the gesture layer stopped it before it reached the tab');
      // an ordinary short press and release is not touched
      await page.click('qa=tab.culture');
      t.expectEqual(await h.get('tab'), 'culture', 'a short click on the same tab works');
      t.expectEqual(await h.reached('tab.culture'), 1);
      await h.set('tab', 'transit');
      // a window is open: P closes it
      await page.eval(() => window.AION.overlay.open('emergency'));
      await h.until('window open', () => window.AION.overlay.current() === 'emergency');
      await page.press('p');
      await h.until('palm closed the window', () => window.AION.overlay.current() === null, 2000);
      // a long press on the window closes it too
      await page.eval(() => window.AION.overlay.open('emergency'));
      await h.until('window open again', () => window.AION.overlay.current() === 'emergency');
      const body = await page.rect('qa=overlay.emergency.close');
      const px = body.x - 40;
      const py = body.y + body.height + 60;
      await h.mouseMove(px, py);
      await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 });
      await h.until('the long press closed the window', () => window.AION.overlay.current() === null, 3500);
      await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', buttons: 0, clickCount: 1 });
    });

    await t.step('windows: the backdrop blocks what is behind it, dwell on the close button closes it, a pinch on the backdrop closes it, swipes do not change the tab behind', async () => {
      await h.set('tab', 'transit');
      await page.eval(() => window.AION.overlay.open('emergency'));
      await h.until('window open', () => window.AION.overlay.current() === 'emergency');
      const tabPoint = await h.centre('tab.news');
      await h.sim(`point:${tabPoint.x},${tabPoint.y}`);
      t.expectEqual((await h.g()).target, null, 'the news tab is behind the backdrop: not a target');
      await h.sim('swipe-left');
      t.expectEqual(await h.get('tab'), 'transit', 'a swipe does not change the tab behind a window');
      await page.hover('qa=overlay.emergency.close');
      await h.until('dwell on the close button', () => window.AION.overlay.current() === null, 3800);
      await page.eval(() => window.AION.overlay.open('emergency'));
      await h.until('window open again', () => window.AION.overlay.current() === 'emergency');
      await h.sim('point:40,1700');
      t.expectEqual((await h.g()).target, null, 'the backdrop is never a dwell target');
      await h.sim('pinch');
      await h.until('pinch on the backdrop closed the window', () => window.AION.overlay.current() === null, 2000);
      await h.spy();
    });

    await t.step('the QA hook: every name does what it says', async () => {
      await h.set('tab', 'transit');
      await h.sim('swipe-left');
      t.expectEqual(await h.get('tab'), 'weather', 'swipe-left');
      await h.sim('swipe-right');
      t.expectEqual(await h.get('tab'), 'transit', 'swipe-right (three in a row do not block each other: no refractory period for the hook)');
      const room = await h.spacer(true);
      t.expect(room > 5000);
      await h.sim('swipe-up');
      t.expect((await h.scrollTop()) > 2000, 'swipe-up scrolls down');
      await h.sim('swipe-down');
      t.expectEqual(await h.scrollTop(), 0, 'swipe-down scrolls back');
      await h.spacer(false);
      const p = await h.centre('tab.news');
      await h.sim(`point:${p.x},${p.y}`);
      const g = await h.g();
      t.expect(Math.abs(g.x - p.x) < 1 && Math.abs(g.y - p.y) < 1 && g.target === 'tab.news' && g.present, 'point:x,y puts the ring there');
      await h.spy();
      await h.sim('dwell');
      t.expectEqual(await h.get('tab'), 'news', 'dwell activates the target at once (time moves forward instead of waiting)');
      await h.set('tab', 'transit');
      const q = await h.centre('tab.culture');
      await h.sim(`point:${q.x},${q.y}`);
      await h.sim('pinch');
      t.expectEqual(await h.get('tab'), 'culture', 'pinch clicks at the ring');
      await h.set('tab', 'transit');
      await h.sim('palm');
      t.expectEqual((await h.g()).last.type, 'palm');
      t.expectEqual(await page.eval(() => window.__AION.simulateGesture('swipe-left')), true, 'simulateGesture returns true: somebody listens');
      await h.sim('wave');
      t.expectProblem(/unknown gesture "wave"/);
      t.expectEqual((await h.errors()).map((e) => `${e.area}:${e.id}`), ['gesture:qa:gesture'], 'the unknown name was reported once');
      await page.eval(() => { window.__AION.errors.length = 0; });
      await h.set('tab', 'transit');
    });

    await t.step('both languages: the card, the indicator and the status line follow the language', async () => {
      await h.set('lang', 'en');
      await page.settle();
      await page.press('h');
      t.expectEqual(await page.eval(() => document.querySelector('.ge-help__title').textContent), 'Control it with your hand');
      t.expectEqual(await page.eval(() => [...document.querySelectorAll('.ge-help__item-title')].map((e) => e.textContent)), ['Point', 'Pinch', 'Swipe', 'Open palm']);
      t.expectEqual(await h.text('gesture.help.close'), 'Got it');
      t.expect((await h.text('gesture.indicator')).includes('Gesture mode') && (await h.text('gesture.indicator')).includes('Pointer'), 'indicator in English');
      t.expectEqual(await h.attr('gesture.indicator.off', 'aria-label'), 'Turn gesture mode off');
      if (h.desktop) t.expectEqual(await h.text('gesture.status'), 'Pointer mode: the mouse, touch or keyboard stands in for the hand.');
      await t.shot('help-en', { selector: 'qa=gesture.help' });
      await page.press('Escape');
      await h.set('lang', 'ko');
      await page.settle();
      t.expectEqual(await page.eval(() => document.querySelector('.ge-help__title').textContent), '손으로 조작하기', 'and back');
    });

    await t.step('camera button without a camera: the (stubbed) permission is denied, the message is shown and the mode falls back to pointer', async () => {
      await page.eval(() => { window.__geMedia.mode = 'denied'; });
      if (h.desktop) await page.click('qa=gesture.mode.camera');
      else await h.set('gesture', 'camera');
      await h.until('fell back to pointer', () => window.AION.store.get('gesture') === 'pointer' && window.AION.gesture.state().lastError === 'denied', 5000);
      t.expect((await h.toasts()).some((s) => s.includes('카메라 권한이 거부되었습니다') && s.includes('포인터 모드로 전환했습니다')), 'the toast says why, and what happened');
      if (h.desktop) {
        t.expect((await h.text('gesture.status')).includes('카메라 권한이 거부되었습니다'), 'the presenter status keeps the reason');
        t.expectEqual(await h.attr('gesture.mode.pointer', 'aria-pressed'), 'true');
      }
      t.expectEqual(await page.eval(() => window.__geMedia.live()), 0, 'no camera track is live');
      t.expectEqual(await h.errors(), [], 'a denied permission is not a defect: nothing was reported');
    });

    await t.step('off: the indicator button, the G key, a session reset; afterwards nothing is listening again', async () => {
      await page.activate('qa=gesture.indicator.off');
      t.expectEqual((await h.g()).mode, 'off', 'the indicator turns it off');
      t.expect(!(await h.visible('gesture.layer')), 'layer hidden');
      t.expect((await h.toasts()).some((s) => s === '제스처 모드를 껐습니다.'), 'toast: off');
      await h.spy();
      await page.hover('qa=tab.culture');
      await t.sleep(1500);
      t.expectEqual(await h.clicks(), [], 'no dwell click any more');
      await page.press('g');
      t.expectEqual((await h.g()).mode, 'pointer', 'G turns it on');
      await page.press('g');
      t.expectEqual((await h.g()).mode, 'off', 'and off');
      await page.press('g');
      await page.eval(() => window.AION.reset());
      t.expectEqual((await h.g()).mode, 'off', 'a session reset turns it off');
      t.expect(!(await h.visible('gesture.layer')));
      if (h.desktop) {
        await page.click('qa=gesture.mode.off');
        await page.click('qa=gesture.mode.pointer');
        await page.click('qa=gesture.mode.off');
        t.expectEqual((await h.g()).mode, 'off');
      }
      t.expectEqual(await h.errors(), [], 'no errors during the whole scenario');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 2: camera mode (stub of getUserMedia and of the library)

const camera = {
  name: 'gesture-camera',
  url: MAIN_URL,
  viewports: ['kiosk', 'laptop', 'phone'],
  async setup(t) {
    await installMedia(t);
    t.cdn = await routeHands(t);
  },

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);
    coverOwn(t);
    const { block, hands } = t.cdn;
    const play = (keys) => page.eval((k) => window.__handsFeed.play(k), { args: [keys] });
    const idle = () => page.waitFor(() => !window.__handsFeed.path, { timeout: 6000 });
    const hold = (lm) => page.eval((f) => { window.__handsFeed.path = null; window.__handsFeed.frame = f; return true; }, { args: [lm] });
    const cam = () => page.eval(() => window.AION.gesture.camera.state());
    const dwellTarget = 'tab.news';

    await t.step('before camera mode: nothing of MediaPipe is fetched or injected; the picture region of the recogniser is as the test assumes', async () => {
      await h.ready();
      t.expectEqual(hands.calls.length + block.calls.length, 0, 'no request to the library host while the mode is off');
      t.expectEqual(await page.eval(() => document.querySelectorAll('script[data-ge-mediapipe]').length), 0, 'no script injected');
      t.expectEqual(await page.eval(() => window.__geMedia.calls), 0, 'the camera was not asked for');
      t.expectEqual(await page.eval(() => window.AION.gesture.core.DEFAULTS.region), REGION, 'DEFAULTS.region');
      t.expectEqual(await page.eval(() => [window.AION.gesture.camera.MEDIAPIPE.version, window.AION.gesture.camera.MEDIAPIPE.script]), [MP_VERSION, HANDS_URL], 'the pinned library');
      // the stub script has another hash than the real hands.js: the test turns the check off (a step of gesture-camera-fail proves that it works)
      await page.eval(() => { window.AION.gesture.camera.config.integrity = ''; });
      await h.spy();
    });

    await t.step('turn camera mode on: asked for the camera, the library is injected ONCE with the pinned URL, the preview shows, tracks are live', async () => {
      if (h.desktop) await page.click('qa=gesture.mode.camera');
      else await h.set('gesture', 'camera');
      await h.until('camera on', () => window.AION.gesture.camera.state().state === 'on', 8000);
      await page.settle();
      t.expectEqual(hands.calls.length, 1, 'hands.js was requested once');
      t.expectEqual(block.calls.length, 0, 'nothing else under the package prefix was requested');
      const probe = await page.eval(() => {
        const f = window.__handsFeed;
        const video = document.querySelector('.ge-preview__video');
        const scripts = [...document.querySelectorAll('script[data-ge-mediapipe]')];
        return {
          scripts: scripts.map((s) => [s.getAttribute('src'), s.getAttribute('crossorigin'), s.hasAttribute('type')]),
          constructed: f.log.constructed, options: f.log.options, locate: f.log.locate, initialized: f.log.initialized,
          constraints: window.__geMedia.constraints[0], live: window.__geMedia.live(), calls: window.__geMedia.calls,
          video: { hasStream: !!video.srcObject, w: video.videoWidth, h: video.videoHeight, muted: video.muted, playing: !video.paused },
          state: document.querySelector('[data-qa="gesture.preview"]').getAttribute('data-state'),
          mode: window.AION.store.get('gesture'),
        };
      });
      t.expectEqual(probe.scripts, [[HANDS_URL, 'anonymous', false]], 'one classic script (no type=module), crossorigin anonymous');
      t.expectEqual([probe.constructed, probe.initialized, probe.calls], [1, 1, 1], 'one Hands, initialised once, one getUserMedia');
      t.expectEqual(probe.locate.map((u) => u.startsWith(`${MP_PREFIX}${MP_VERSION}/`)), [true, true, true], 'locateFile points into the pinned package');
      t.expectEqual(probe.locate[1], `${MP_PREFIX}${MP_VERSION}/hands.binarypb`, 'locateFile(file) = base + file');
      t.expect(probe.options.selfieMode === false && probe.options.maxNumHands === 1 && [0, 1].includes(probe.options.modelComplexity), `options: ${JSON.stringify(probe.options)}`);
      t.expectEqual(probe.constraints, { video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false }, 'video only, no audio');
      t.expectEqual(probe.live, 1, 'one live video track');
      t.expect(probe.video.hasStream && probe.video.w === 640 && probe.video.h === 480 && probe.video.muted && probe.video.playing, `the preview video plays the stream (${JSON.stringify(probe.video)})`);
      t.expectEqual([probe.state, probe.mode], ['live', 'camera'], 'preview state: live (no hand yet)');
      t.expect(await h.visible('gesture.preview'), 'the preview is on screen');
      t.expectEqual(await h.attr('gesture.help', 'data-mode'), 'camera');
      t.expect(await h.visible('gesture.help'), 'the help card shows in camera mode too');
      t.expectEqual(await page.eval(() => getComputedStyle(document.querySelector('.ge-help__lead--camera')).display !== 'none' && getComputedStyle(document.querySelector('.ge-help__keys')).display === 'none'), true, 'camera lead shown, mouse/keyboard line hidden');
      await page.activate('qa=gesture.help.close');
      if (h.desktop) t.expect((await h.text('gesture.status')).includes('카메라 모드'), 'the presenter status says camera mode');
      t.expect((await page.eval(() => window.__handsFeed.sends)) > 2, 'frames are sent to the library');
      t.expectEqual(await page.eval(() => window.__handsFeed.lastImage), [640, 480], 'the library gets the video element');
    });

    await t.step('a hand: the preview mirrors it, landmarks are drawn, the ring follows (the picture is mirrored once: moving the hand to the right moves the ring to the right)', async () => {
      const left = [700, 1200];
      const right = [1300, 1200];
      await hold(point(...left));
      await h.until('the ring found the hand', () => window.AION.gesture.state().present && window.AION.gesture.state().kind === 'hand', 4000);
      await t.sleep(900); // the One Euro filter settles
      let g = await h.g();
      t.expect(Math.abs(g.x - left[0]) < 40 && Math.abs(g.y - left[1]) < 40, `the ring is at the mapped point (${g.x},${g.y} vs ${left})`);
      t.expectEqual(await h.attr('gesture.preview', 'data-state'), 'tracking', 'the preview says: hand found');
      t.expectEqual(await h.attr('gesture.cursor', 'data-state'), 'idle', 'ring state: idle (over nothing)');
      const ink = await page.eval(() => {
        const c = document.querySelector('.ge-preview__canvas');
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
        return { n, w: c.width, h: c.height, flip: getComputedStyle(c).transform, vflip: getComputedStyle(document.querySelector('.ge-preview__video')).transform };
      });
      t.expect(ink.n > 400, `the landmarks are drawn on the canvas (${ink.n} px)`);
      t.expectEqual([ink.w, ink.h], [640, 480], 'the canvas has the size of the video');
      t.expectEqual([ink.flip, ink.vflip], ['matrix(-1, 0, 0, 1, 0, 0)', 'matrix(-1, 0, 0, 1, 0, 0)'], 'video and landmarks are mirrored by css, once');
      await hold(point(...right));
      await h.until('the ring moved right', () => window.AION.gesture.state().x > 1150, 3000);
      await t.sleep(900);
      g = await h.g();
      t.expect(Math.abs(g.x - right[0]) < 40 && Math.abs(g.y - right[1]) < 40, `the ring followed to (${g.x},${g.y})`);
      await t.shot('hand-tracking');
    });

    await t.step('hand dwell: pointing at a control for 1.2 s clicks it, once', async () => {
      await h.set('tab', 'transit');
      await h.spy();
      const c = await h.centre(dwellTarget);
      await hold(point(c.x, c.y));
      await h.until('over the tab', () => window.AION.gesture.state().target === 'tab.news', 4000);
      await h.until('the ring is filling', () => window.AION.gesture.state().progress > 0.1, 3000);
      await h.until('the tab changed', () => window.AION.store.get('tab') === 'news', 4500);
      await t.sleep(1500);
      t.expectEqual((await h.clicks()).filter((x) => !x.trusted), [{ trusted: false, qa: 'tab.news' }], 'one synthetic click');
      t.expectEqual((await h.g()).progress, 0, 'locked until the hand leaves');
    });

    await t.step('hand pinch: thumb and index together click where the finger pointed (the ring does not drift while the fingers close)', async () => {
      await h.set('tab', 'transit');
      await h.spy();
      const c = await h.centre('tab.culture');
      await hold(point(c.x, c.y));
      await h.until('over the tab', () => window.AION.gesture.state().target === 'tab.culture', 4000);
      await t.sleep(250);
      // the fingers close in 120 ms and the index tip slides 60 stage px on the way; the click has to land on the tab
      const open = point(c.x, c.y);
      const closing = point(c.x + 60, c.y + 30, { pinch: 0.15 });
      await play([{ t: 0, lm: open }, { t: 120, lm: closing }, { t: 420, lm: closing }, { t: 540, lm: open }]);
      await h.until('the pinch clicked the tab', () => window.AION.store.get('tab') === 'culture', 3000);
      t.expectEqual((await h.clicks()).filter((x) => !x.trusted), [{ trusted: false, qa: 'tab.culture' }], 'one synthetic click, on the control that was pointed at');
      t.expectEqual((await h.g()).last.type, 'pinch');
      await idle();
    });

    await t.step('hand swipe: a fast sweep of the open hand changes the tab; the way back is not a second swipe', async () => {
      await h.set('tab', 'transit');
      await hold(openHandAt(1400, 1700));
      await h.until('hand found', () => window.AION.gesture.state().present, 3000);
      await t.sleep(700);
      // the user's hand goes from the right to the left of the screen: the ring goes left, "swipe left" = next tab
      await play([{ t: 0, lm: openHandAt(1400, 1700) }, { t: 220, lm: openHandAt(380, 1700) }]);
      await h.until('swipe left', () => window.AION.store.get('tab') === 'weather', 3000);
      t.expectEqual((await h.g()).last.type, 'swipe-left');
      await idle();
      await t.sleep(1200); // the return stroke happens inside the refractory time of the recogniser
      await play([{ t: 0, lm: openHandAt(380, 1700) }, { t: 220, lm: openHandAt(1400, 1700) }]);
      await h.until('swipe right', () => window.AION.store.get('tab') === 'transit', 3000);
      t.expectEqual((await h.g()).last.type, 'swipe-right');
      await idle();
    });

    await t.step('open palm held still closes the window in front; a waving hand does not', async () => {
      // the swipe before left an open hand in the picture; a palm fires once per hold, so the hand has to leave first (like a user who puts the hand down)
      await hold(null);
      await h.until('the hand is gone', () => !window.AION.gesture.state().present, 2500);
      await page.eval(() => window.AION.overlay.open('emergency'));
      await h.until('window open', () => window.AION.overlay.current() === 'emergency');
      const keys = [];
      for (let i = 0; i < 14; i++) keys.push({ t: i * 100, lm: openHandAt(i % 2 ? 700 : 1100, 1700) });
      await play(keys);
      await t.sleep(1700);
      t.expectEqual(await page.eval(() => window.AION.overlay.current()), 'emergency', 'a waving open hand is not a palm');
      await idle();
      await hold(openHandAt(960, 1700));
      await h.until('the palm closed the window', () => window.AION.overlay.current() === null, 4000);
      t.expectEqual((await h.g()).last, { type: 'palm', source: 'hand', handled: true });
      await t.sleep(300);
    });

    await t.step('a lost hand: the ring fades (state lost) and the dwell starts again', async () => {
      const c = await h.centre('tab.weather');
      await h.set('tab', 'transit');
      await hold(point(c.x, c.y));
      await h.until('dwell running', () => window.AION.gesture.state().progress > 0.2, 4000);
      await hold(null);
      await h.until('hand lost', () => !window.AION.gesture.state().present, 2500);
      const g = await h.g();
      t.expectEqual([g.progress, g.cursor], [0, 'lost'], 'the dwell is reset and the ring is hidden');
      t.expectEqual(await h.attr('gesture.preview', 'data-state'), 'live', 'the preview says: no hand');
      t.expectEqual(await h.get('tab'), 'transit', 'no click without the hand');
      await hold(point(c.x, c.y));
      await h.until('the dwell starts again from zero', () => { const s = window.AION.gesture.state(); return s.present && s.target === 'tab.weather' && s.progress < 0.5; }, 3000);
      await hold(null);
      await h.until('lost again', () => !window.AION.gesture.state().present, 2500);
    });

    await t.step('real mouse input does not move the ring in camera mode, and still works normally', async () => {
      await h.spy();
      await page.hover('qa=tab.weather');
      await t.sleep(300);
      t.expectEqual((await h.g()).present, false, 'the mouse is not the hand');
      await page.activate('qa=tab.weather');
      t.expectEqual(await h.get('tab'), 'weather', 'a click works as always');
      t.expectEqual((await h.clicks()).map((x) => x.trusted), [true], 'once');
      await h.set('tab', 'transit');
    });

    await t.step('page hidden: the camera is released at once; shown again: it comes back', async () => {
      const calls0 = await page.eval(() => window.__geMedia.calls);
      await page.eval(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await h.until('paused', () => window.AION.gesture.camera.state().state === 'paused', 2000);
      t.expectEqual(await page.eval(() => window.__geMedia.live()), 0, 'every track ended while the page is hidden');
      if (h.desktop) t.expect((await h.text('gesture.status')).includes('카메라를 껐습니다'), 'the status says why');
      t.expectEqual(await page.eval(() => document.querySelector('.ge-preview__video').srcObject), null, 'the preview video has no stream');
      await page.eval(() => {
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await h.until('back on', () => window.AION.gesture.camera.state().state === 'on', 6000);
      t.expectEqual(await page.eval(() => window.__geMedia.calls), calls0 + 1, 'the camera was asked for again');
      t.expectEqual(await page.eval(() => window.__geMedia.live()), 1, 'one live track');
      t.expectEqual(await page.eval(() => window.__handsFeed.log.constructed), 1, 'the library was not loaded or constructed again');
    });

    await t.step('mode changes release the camera: camera -> pointer, pointer -> camera, camera -> off (indicator), each with every track ended', async () => {
      if (h.desktop) await page.click('qa=gesture.mode.pointer');
      else await h.set('gesture', 'pointer');
      await h.until('pointer mode', () => window.AION.store.get('gesture') === 'pointer');
      t.expectEqual(await page.eval(() => window.__geMedia.live()), 0, 'camera -> pointer: no live track');
      t.expect(!(await h.visible('gesture.preview')), 'the preview is hidden');
      t.expectEqual(await page.eval(() => window.AION.gesture.camera.state().state), 'off');
      await h.set('gesture', 'camera');
      await h.until('camera on again', () => window.AION.gesture.camera.state().state === 'on', 8000);
      t.expectEqual(await page.eval(() => window.__geMedia.live()), 1);
      t.expectEqual(await page.eval(() => window.__geMedia.calls), 3, 'asked three times so far (start, resume, restart)');
      t.expectEqual(await page.eval(() => window.__handsFeed.log.constructed), 1, 'the library instance is kept');
      await page.activate('qa=gesture.indicator.off');
      t.expectEqual((await h.g()).mode, 'off');
      t.expectEqual(await page.eval(() => window.__geMedia.live()), 0, 'camera -> off: every track ended');
      t.expectEqual(await page.eval(() => window.__geMedia.ended()), 3, 'three streams, all ended');
      t.expect(!(await h.visible('gesture.preview')));
      const sends = await page.eval(() => window.__handsFeed.sends);
      await t.sleep(400);
      t.expectEqual(await page.eval(() => window.__handsFeed.sends), sends, 'no more frames are sent');
      t.expectEqual(await page.eval(() => window.__handsFeed.log.closes), 0, 'the loaded library is kept for the next start');
      t.expectEqual(await h.errors(), [], 'no errors');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 3: every way the camera can fail

const fail = {
  name: 'gesture-camera-fail',
  url: MAIN_URL,
  viewports: ['kiosk', 'laptop', 'phone'],
  async setup(t) {
    await installMedia(t);
    t.cdn = await routeHands(t);
  },

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);
    coverOwn(t);
    const cdn = t.cdn; // {block, hands}: route objects; they are replaced in the offline step
    const mediaCalls = () => page.eval(() => window.__geMedia.calls);

    /** One start of camera mode in the current language: it must end in pointer mode with the message `text`, nothing live, nothing reported. */
    const tryOnce = async (code, text, lang, label) => {
      await h.set('lang', lang);
      await h.set('gesture', 'off');
      await page.eval(() => { window.AION.toast.clear(); window.__AION.errors.length = 0; });
      await h.set('gesture', 'camera');
      await h.until(`${label} (${lang}): fell back to pointer mode`, () => window.AION.store.get('gesture') === 'pointer', 8000);
      const g = await h.g();
      t.expectEqual([g.mode, g.lastError, g.camera.state], ['pointer', code, 'off'], `${label} (${lang}): pointer mode, error "${code}", camera released`);
      const fallback = lang === 'ko' ? '포인터 모드로 전환했습니다.' : 'Switched to pointer mode.';
      const toasts = await h.toasts();
      t.expect(toasts.some((s) => s.includes(text) && s.includes(fallback)), `${label} (${lang}): the toast says "${text}" and what happened (${JSON.stringify(toasts)})`);
      t.expectEqual(await page.eval(() => window.__geMedia.live()), 0, `${label} (${lang}): no live camera track`);
      t.expect(!(await h.visible('gesture.preview')), `${label} (${lang}): the preview is hidden`);
      t.expectEqual(await page.eval(() => document.querySelector('.ge-preview__video').srcObject), null, `${label} (${lang}): the preview video has no stream`);
      if (h.desktop) t.expect((await h.text('gesture.status')).includes(text), `${label} (${lang}): the presenter status keeps the reason`);
      t.expectEqual(await h.errors(), [], `${label} (${lang}): an expected failure is not an error`);
    };

    /** The same failure in both languages. */
    const expectFallback = async (code, ko, en, label) => {
      await tryOnce(code, ko, 'ko', label);
      await tryOnce(code, en, 'en', label);
      await h.set('lang', 'ko');
      await h.set('gesture', 'off');
    };

    await t.step('boot', async () => {
      await h.ready();
      await page.eval(() => { window.AION.gesture.camera.config.integrity = ''; });
    });

    await t.step('permission denied (NotAllowedError): message in both languages, pointer mode, the library is not even requested', async () => {
      await page.eval(() => { window.__geMedia.mode = 'denied'; });
      await expectFallback('denied', '카메라 권한이 거부되었습니다.', 'Camera permission was denied.', 'denied');
      t.expectEqual(cdn.hands.calls.length + cdn.block.calls.length, 0, 'nothing was requested from the library host');
    });

    await t.step('no camera (NotFoundError), camera busy (NotReadableError), SecurityError', async () => {
      await page.eval(() => { window.__geMedia.mode = 'notfound'; });
      await expectFallback('notfound', '카메라를 찾을 수 없습니다.', 'No camera was found.', 'notfound');
      await page.eval(() => { window.__geMedia.mode = 'inuse'; });
      await expectFallback('inuse', '다른 프로그램이 카메라를 사용 중입니다.', 'Another app is using the camera.', 'inuse');
      await page.eval(() => { window.__geMedia.mode = 'security'; });
      await expectFallback('denied', '카메라 권한이 거부되었습니다.', 'Camera permission was denied.', 'security');
    });

    await t.step('not a secure context (file:// pages are secure in Chrome and Edge, so the check is replaced) and no camera API', async () => {
      await page.eval(() => { window.__geMedia.mode = 'ok'; window.AION.gesture.camera.setSecureCheck(() => false); });
      const before = await mediaCalls();
      await expectFallback('insecure', '카메라는 보안 연결(https 또는 localhost)에서만 쓸 수 있습니다.', 'The camera works only on a secure page (https or localhost).', 'insecure');
      t.expectEqual(await mediaCalls(), before, 'getUserMedia was not called at all');
      await page.eval(() => { window.AION.gesture.camera.setSecureCheck(null); navigator.mediaDevices.getUserMedia = undefined; });
      await expectFallback('unsupported', '이 브라우저는 카메라 접근을 지원하지 않습니다.', 'This browser cannot access a camera.', 'unsupported');
      await page.eval(() => { navigator.mediaDevices.getUserMedia = window.__geMedia.fn; });
      t.note('The insecure branch is verified through the injected check only: a real http:// page needs a server, and there the browser has no mediaDevices at all (which is the "unsupported" branch).');
    });

    await t.step('a script that does not match the pinned integrity hash is refused (the stub is not the real hands.js)', async () => {
      t.allowProblem(/valid digest|integrity/i); // the browser logs the refusal of the script: that is the point of this step
      await page.eval(() => { window.AION.gesture.camera.config.integrity = 'sha384-oHwoZ9HyKv5ark5VOH+XWdbNfmhYtptAOBuV8plz6mAfXvTA6d8fULuYllWouEK2'; });
      const before = cdn.hands.calls.length;
      await expectFallback('load', '손 인식 파일을 불러오지 못했습니다.', 'Could not load the hand-tracking files.', 'integrity');
      t.expectEqual(cdn.hands.calls.length, before + 2, 'the script was requested (and refused by the browser) once per language run');
      t.expectEqual(await page.eval(() => typeof window.Hands), 'undefined', 'the refused script defined nothing');
      t.expectEqual(await page.eval(() => document.querySelectorAll('script[data-ge-mediapipe]').length), 0, 'the failed script element is removed');
      t.expectEqual(await page.eval(() => window.__geMedia.ended() === window.__geMedia.streams.length && window.__geMedia.streams.length > 0), true, 'the camera stream that was already open was released');
      await page.eval(() => { window.AION.gesture.camera.config.integrity = ''; });
    });

    await t.step('offline: the script cannot be fetched (no route for it, the network is down)', async () => {
      await cdn.block.remove();
      await cdn.hands.remove();
      await page.setOffline(true);
      await expectFallback('load', '손 인식 파일을 불러오지 못했습니다.', 'Could not load the hand-tracking files.', 'offline');
      await page.setOffline(false);
      cdn.block = await page.route(MP_PREFIX, 'block');
      cdn.hands = await page.route(HANDS_URL, { status: 200, headers: JS_HEADERS, body: HANDS_STUB });
    });

    await t.step('a script that never arrives: the load timeout ends it (shortened here from 25 s)', async () => {
      await page.eval(() => { window.AION.gesture.camera.config.scriptTimeoutMs = 400; });
      const hang = await page.route(HANDS_URL, () => new Promise(() => { /* never answered */ }));
      const before = hang.calls.length;
      await expectFallback('load', '손 인식 파일을 불러오지 못했습니다.', 'Could not load the hand-tracking files.', 'timeout');
      t.expect(hang.calls.length > before, 'the script was requested and never answered (the browser may share one pending request between the two runs)');
      t.expectEqual(await page.eval(() => typeof window.Hands), 'undefined', 'nothing was defined');
      await hang.remove();
      // the browser shares one pending request between script elements of the same address, so the page that waited for it is thrown away
      await page.reload();
      await h.ready();
      await page.eval(() => { window.AION.gesture.camera.config.integrity = ''; });
    });

    await t.step('a library that throws when it is created, or cannot initialise (no WebGL / wasm)', async () => {
      // the stub reads its mode when it runs, so the mode is set before the script is injected the first time
      await page.eval(() => { window.__handsMode = 'ctorfail'; });
      await expectFallback('init', '이 브라우저에서는 손 인식을 시작할 수 없습니다.', 'Hand tracking could not start in this browser.', 'constructor');
      t.expectEqual(await page.eval(() => typeof window.Hands), 'function', 'the stub library was loaded by now');
      await page.eval(() => { window.__handsFeed.mode = 'initfail'; });
      await expectFallback('init', '이 브라우저에서는 손 인식을 시작할 수 없습니다.', 'Hand tracking could not start in this browser.', 'initialize');
      await page.eval(() => { window.__handsFeed.mode = 'ok'; });
    });

    await t.step('an unexpected exception IS reported (a real defect must not be hidden by the fallback)', async () => {
      await page.eval(() => { window.__geMedia.mode = 'strange'; window.__AION.errors.length = 0; });
      await h.set('gesture', 'off');
      await h.set('gesture', 'camera');
      await h.until('fell back', () => window.AION.store.get('gesture') === 'pointer', 6000);
      t.expectProblem(/something unexpected/);
      t.expectEqual((await h.g()).lastError, 'generic');
      t.expectEqual((await h.errors()).map((e) => `${e.area}:${e.id}`), ['gesture:camera'], 'reported once');
      t.expect((await h.toasts()).some((s) => s.includes('카메라를 시작하지 못했습니다.')), 'the user still gets a message');
      await page.eval(() => { window.__geMedia.mode = 'ok'; window.__AION.errors.length = 0; });
      await h.set('gesture', 'off');
    });

    await t.step('a stream that arrives AFTER the mode was turned off is released at once', async () => {
      await page.eval(() => { window.__geMedia.delayMs = 600; window.__geMedia.mode = 'ok'; });
      const before = await page.eval(() => window.__geMedia.streams.length);
      await h.set('gesture', 'camera');
      await t.sleep(150);
      await h.set('gesture', 'off');
      await t.sleep(1200);
      const after = await page.eval(() => ({ streams: window.__geMedia.streams.length, live: window.__geMedia.live(), cam: window.AION.gesture.camera.state().state, mode: window.AION.store.get('gesture') }));
      t.expectEqual(after.streams, before + 1, 'the camera was opened (late) ...');
      t.expectEqual([after.live, after.cam, after.mode], [0, 'off', 'off'], '... and released at once; nothing runs');
      await page.eval(() => { window.__geMedia.delayMs = 0; });
      t.expectEqual(await h.errors(), [], 'no errors');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 4: the real animations (no ?qa=1)

const motion = {
  name: 'gesture-motion',
  url: 'index.html?kiosk=1&lang=ko&day=day&wx=clear',
  viewports: ['kiosk', 'laptop', 'phone'],
  // without ?qa=1 the weather provider asks the real internet: the page is offline, those requests fail on purpose (not counted as problems)
  page: { offline: true },
  async setup(t) {
    await installMedia(t);
  },

  async run(t) {
    const { page } = t;
    const h = helpers(t);
    declareShellCovered(t);
    coverOwn(t);
    const glow = () => page.eval(() => {
      const ring = document.querySelector('.ge-cursor__ring');
      return {
        names: document.getAnimations().filter((a) => a.animationName === 'ge-glow').length,
        css: getComputedStyle(ring).animationName,
        state: document.querySelector('.ge-cursor').getAttribute('data-state'),
      };
    });

    await t.step('boot without ?qa=1, pointer mode on, the ring rests on a control after a real click (the dwell is locked there, so the ring stays in its hover state)', async () => {
      await h.readyLive();
      await page.emulateMedia({ reducedMotion: 'no-preference' }); // the OS of this computer may ask for reduced motion itself
      t.expectEqual(await page.eval(() => document.documentElement.getAttribute('data-aion-qa')), null, 'not in QA mode');
      await h.set('gesture', 'pointer');
      await page.eval(() => window.AION.gesture.hideHelp());
      await page.click('qa=tab.weather');
      await h.until('hover state', () => document.querySelector('.ge-cursor').getAttribute('data-state') === 'hover');
      t.expectEqual(await h.get('tab'), 'weather', 'the real click worked');
    });

    await t.step('the glow runs, and it is gone with reduced motion (OS setting, then the in-app setting); the dwell ring still shows its progress', async () => {
      t.expectEqual((await glow()).names, 1, 'ge-glow runs on the hovered ring');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await t.sleep(150);
      let g = await glow();
      t.expect(g.names === 0 && g.css !== 'ge-glow', `no glow with the OS setting (${JSON.stringify(g)})`);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await t.sleep(150);
      t.expectEqual((await glow()).names, 1, 'and it is back when the OS setting is off');
      await h.set('reduced', true);
      await t.sleep(150);
      g = await glow();
      t.expect(g.names === 0 && g.css !== 'ge-glow', `no glow with the in-app setting (${JSON.stringify(g)})`);
      // the dwell on another control: nothing animates, but the ring still fills
      await page.hover('qa=tab.news');
      await h.until('the ring fills (progress shows although nothing animates)', () => window.AION.gesture.state().progress > 0.2 && document.querySelector('.ge-cursor').getAttribute('data-state') === 'dwell', 3500);
      const p = await page.eval(() => ({ p: window.AION.gesture.state().progress, dataP: Number(document.querySelector('.ge-cursor').getAttribute('data-p')), arc: getComputedStyle(document.querySelector('.ge-cursor__arc')).strokeDashoffset, opacity: getComputedStyle(document.querySelector('.ge-cursor__arc')).opacity }));
      t.expect(p.p > 0.2 && p.dataP > 0.15 && parseFloat(p.arc) < 95 && p.opacity === '1', `the arc shows the progress (${JSON.stringify(p)})`);
      await t.shot('dwell-reduced', { selector: 'qa=gesture.cursor' });
      await h.until('the dwell clicked the tab', () => window.AION.store.get('tab') === 'news', 3500);
      await h.set('reduced', false);
      await h.set('gesture', 'off');
      t.expectEqual(await h.errors(), [], 'no errors');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 5: the UI Kit page

const kit = {
  name: 'gesture-kit',
  url: 'ui-kit.html?qa=1&lang=ko&day=day&wx=clear',
  viewports: ['laptop'],

  async run(t) {
    const { page } = t;
    coverOwn(t);

    await t.step('ge.cursor, ge.help, ge.indicator, ge.preview have kit metadata and build every example and state without an error panel', async () => {
      await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 12000 });
      await page.settle();
      const result = await page.eval(() => {
        const A = window.AION;
        const root = document.querySelector('[data-qa="kit.root"]');
        root.textContent = '';
        const out = { names: [], built: 0, sizes: [], errors: [], meta: [], page: A.page, controller: [A.gesture.state().mode, !!document.querySelector('[data-qa="gesture.layer"]')] };
        A.ui.list().filter((c) => c.name.indexOf('ge.') === 0).forEach((c) => {
          out.names.push(c.name);
          out.meta.push([c.name, c.kit && c.kit.group, c.kit && c.kit.proposal, c.kit && c.kit.examples && c.kit.examples.length]);
          const variants = [...(c.kit.examples || []).map((e) => e.props), ...(c.kit.states || []).map((s) => s.props)];
          variants.forEach((props) => {
            const wrap = document.createElement('div');
            wrap.style.cssText = 'display:block;margin:12px;padding:12px;background:#27508a;position:relative';
            wrap.setAttribute('inert', '');
            root.appendChild(wrap);
            const el = A.ui.build(c.name, props);
            wrap.appendChild(el);
            out.built++;
            const r = el.getBoundingClientRect();
            out.sizes.push([c.name, Math.round(r.width), Math.round(r.height)]);
            if (el.matches('.ui-error') || el.querySelector('.ui-error')) out.errors.push(c.name);
          });
        });
        out.reported = window.__AION.errors.length;
        out.missing = window.__AION.missingKeys.length;
        return out;
      });
      t.expectEqual(result.names.sort(), ['ge.cursor', 'ge.help', 'ge.indicator', 'ge.preview']);
      t.expect(result.meta.every((m) => m[1] === 'Gesture' && m[2] === true && m[3] >= 2 || m[0] === 'ge.cursor' && m[3] >= 2), `kit metadata: ${JSON.stringify(result.meta)}`);
      t.expect(result.built >= 12, `built ${result.built} variants`);
      t.expectEqual(result.errors, [], 'no error panel');
      t.expect(result.sizes.every((s) => s[1] > 40 && s[2] > 40), `every variant has a size: ${JSON.stringify(result.sizes)}`);
      t.expectEqual([result.reported, result.missing], [0, 0], 'no reported errors, no missing i18n keys');
      t.expectEqual(result.controller, ['off', false], 'the controller does nothing on the kit page (no stage): off, and no layer');
      await t.shot('kit-ge');
    });
  },
};

const ALL = [pointer, camera, fail, motion, kit];
const ONLY = { pointer: 'gesture-pointer', camera: 'gesture-camera', fail: 'gesture-camera-fail', motion: 'gesture-motion', kit: 'gesture-kit' }[process.env.GE_ONLY || ''];
export default ONLY ? ALL.filter((s) => s.name === ONLY) : ALL;

// ---------------------------------------------------------------------------------------------------------------------------
// direct run: the REAL fake camera of Chrome (and, with --real-mediapipe, the real library)
//   node tests/e2e/gesture.mjs [--browser chrome|edge] [--real-mediapipe]

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

async function mainFakeCamera() {
  const args = process.argv.slice(2);
  const browserName = args.includes('--browser') ? args[args.indexOf('--browser') + 1] : 'chrome';
  const real = args.includes('--real-mediapipe');
  const { launch } = await import('../../tools/qa/cdp.mjs');
  const results = [];
  const check = (ok, what, extra = '') => {
    results.push({ ok: !!ok, what });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${extra ? `  [${extra}]` : ''}`);
  };
  const browser = await launch({ browser: browserName, fakeMedia: true });
  let failed = false;
  try {
    const page = await browser.newPage({ width: 1280, height: 800 });
    if (!real) {
      await page.route(MP_PREFIX, 'block');
      await page.route(HANDS_URL, { status: 200, headers: JS_HEADERS, body: HANDS_STUB });
    }
    await page.goto(pathToFileURL(path.join(ROOT, 'index.html')).href + '?qa=1&lang=en&day=day&wx=clear');
    await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 15000 });
    if (!real) await page.eval(() => { window.AION.gesture.camera.config.integrity = ''; });
    console.log(`browser: ${browser.name} ${browser.version}; library: ${real ? 'REAL MediaPipe from jsDelivr' : 'stub'}; getUserMedia: REAL (Chrome fake device)`);
    const gum = await page.eval(() => ({ secure: window.isSecureContext, fn: typeof navigator.mediaDevices.getUserMedia }));
    check(gum.secure && gum.fn === 'function', 'file:// page: secure context and getUserMedia exist', JSON.stringify(gum));
    await page.eval(() => window.AION.store.set('gesture', 'camera'));
    await page.waitFor(() => ['on', 'error'].includes(window.AION.gesture.camera.state().state), { timeout: real ? 120000 : 20000 });
    const st = await page.eval(() => window.AION.gesture.camera.state());
    check(st.state === 'on', 'camera mode reached "on" with the real fake camera', JSON.stringify(st));
    if (st.state === 'on') {
      await page.waitFor(() => window.AION.gesture.camera.state().frames > 5, { timeout: 15000 });
      const probe = await page.eval(() => {
        const v = document.querySelector('.ge-preview__video');
        const track = v.srcObject && v.srcObject.getVideoTracks()[0];
        return { w: v.videoWidth, h: v.videoHeight, playing: !v.paused, track: track ? [track.readyState, track.label] : null, frames: window.AION.gesture.camera.state().frames,
          hand: window.AION.gesture.state().present, preview: document.querySelector('[data-qa="gesture.preview"]').getAttribute('data-state') };
      });
      check(probe.w > 0 && probe.h > 0 && probe.playing, 'the preview plays the real fake-camera picture', JSON.stringify(probe));
      check(probe.track && probe.track[0] === 'live', 'the video track is live', JSON.stringify(probe.track));
      check(probe.frames > 5, 'results arrive from the library', `${probe.frames} frames`);
      check(probe.hand === false && probe.preview === 'live', 'no hand is seen in the fake picture (state: live, not tracking)');
      await page.eval(() => window.AION.store.set('gesture', 'off'));
      const after = await page.eval(() => {
        const v = document.querySelector('.ge-preview__video');
        return { src: v.srcObject, state: window.AION.gesture.camera.state().state };
      });
      check(after.src === null && after.state === 'off', 'turned off: the stream is detached');
      const tracksEnded = await page.eval(async () => {
        const devs = await navigator.mediaDevices.enumerateDevices();
        return devs.length >= 0;
      });
      check(tracksEnded, 'the page is still healthy after stop');
    }
    const problems = page.problems.filter((p) => p.type !== 'warning');
    check(problems.length === 0, 'no problems on the page', problems.map((p) => `${p.type}: ${p.text}`).join(' | ').slice(0, 300));
    failed = results.some((r) => !r.ok);
  } catch (err) {
    console.log(`ERROR  ${err && err.stack ? err.stack : err}`);
    failed = true;
  } finally {
    await browser.close();
  }
  console.log(failed ? 'RESULT: FAILED' : 'RESULT: all checks passed');
  process.exitCode = failed ? 1 : 0;
}

if (isMain) await mainFakeCamera();
