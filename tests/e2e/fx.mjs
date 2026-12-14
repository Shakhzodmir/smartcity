/**
 * Browser tests of the sky effects (js/features/fx-*.js, css/features/fx-sky.css), for tools/qa/run.mjs. Three scenarios:
 *
 *   fx        QA page (the host draws one deterministic still per renderer): every weather x day / night makes a non-empty, faint picture, switching
 *             the weather swaps the effect and leaves no trace, the still is the same after a reload, fx=off clears and hides, fx=low is a quarter
 *             canvas with fewer particles, the canvas never takes a click and never changes the layout, the sky layers follow the weather, the header
 *             and tab text keep their contrast (fx=off against fx=high, with the glyphs hidden, also at the peak of a lightning flash), and the cost
 *             of a frame at fx=high (all six renderers on a CPU-backed canvas of the real size, 960 x 1707) is under 6 ms.
 *   fx-live   a real page (no ?qa): the loop animates and fx=off stops it, reduced motion (the in-app setting and the OS setting) freezes it into one
 *             pose without any flash, a hidden page stops it, lightning is limited to 2 onsets per second and stays faint, the cadence stays up
 *             (measureFps off against high, numbers in the report).
 *   fx-soak   memory stays flat: 3 minutes of the real loop through all weather modes (FX_SOAK=1; without it a short 24 s run) and, always, a fast
 *             in-page run of 5 minutes of simulated frames per mode. Needs `--timeout 900000` for the long run.
 *
 *   node tools/qa/run.mjs tests/e2e/fx.mjs --viewport kiosk,laptop,phone --browser both --strict-controls --timeout 420000
 *   FX_SOAK=1 node tools/qa/run.mjs tests/e2e/fx.mjs --viewport kiosk --browser chrome --timeout 900000
 * (--timeout is the limit of ONE scenario run; `fx` takes about 2 minutes, `fx-live` 2 minutes, `fx-soak` 2 minutes, 6 with FX_SOAK=1)
 *
 * The scenarios have no controls of their own (the effects have none); the shell controls are declared covered (tests/e2e/shell.mjs owns them).
 * The effects only read the weather the shell already shows. Everything the checks read from the host canvas goes through a willReadFrequently copy
 * so that the browser does not warn about repeated read-backs.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { declareShellCovered } from '../helpers/shell-controls.mjs';

const QA_URL = 'index.html?qa=1&kiosk=1&fx=high&lang=ko&day=day&wx=clear';
const LIVE_URL = 'index.html?kiosk=1&idle=0&fx=high&lang=ko&day=night&wx=rain';
const WX = ['clear', 'snow', 'overcast', 'rain', 'storm'];
const MODES = [];
for (const day of ['day', 'night']) for (const wx of WX) MODES.push([wx, day]);
/** Which renderers are on in which mode (night draws under the weather). Keys are what window.__fxe.active() returns. */
const EXPECTED = {
  day: { clear: 'clear', snow: 'snow', overcast: 'overcast', rain: 'rain', storm: 'storm' },
  night: { clear: 'clear,night', snow: 'night,snow', overcast: 'night,overcast', rain: 'night,rain', storm: 'night,storm' },
};
const SKY_LAYERS = (wx, day) => ({ rain: wx === 'rain', storm: wx === 'storm', night: day === 'night' });

// ---------------------------------------------------------------------------------------------------------------------------
// in-page helpers (serialised: they must not use anything from this file)

function installProbe() {
  const A = window.AION;
  const probe = document.createElement('canvas');
  let pg = null;
  function snap() {
    const c = A.fx.canvas;
    probe.width = c.width;
    probe.height = c.height;
    if (!pg) pg = probe.getContext('2d', { willReadFrequently: true });
    pg.clearRect(0, 0, probe.width, probe.height);
    pg.drawImage(c, 0, 0);
    return pg.getImageData(0, 0, probe.width, probe.height);
  }
  window.__fxe = {
    active() {
      const s = A.fxkit.status();
      return Object.keys(s.effects).filter((id) => s.effects[id].active).sort().join(',');
    },
    particles() {
      const s = A.fxkit.status();
      return Object.keys(s.effects).reduce((n, id) => n + (s.effects[id].active ? s.effects[id].particles : 0), 0);
    },
    /** A checksum of the whole picture. */
    hash() {
      const img = snap();
      const w32 = new Uint32Array(img.data.buffer);
      let h = 2166136261;
      for (let i = 0; i < w32.length; i++) h = Math.imul(h ^ w32[i], 16777619);
      return (h >>> 0).toString(16);
    },
    /** The picture as 8 x 8 box means of premultiplied R, G, B and of A (absorbs the last-bit differences of a different raster path, keeps every particle). */
    sig() {
      const img = snap();
      const d = img.data;
      const w = img.width;
      const h = img.height;
      const B = 8;
      const cw = Math.ceil(w / B);
      const ch = Math.ceil(h / B);
      const out = new Float32Array(cw * ch * 4);
      const cnt = new Float32Array(cw * ch);
      for (let y = 0; y < h; y++) {
        const row = Math.floor(y / B) * cw;
        for (let x = 0; x < w; x++) {
          const c = row + Math.floor(x / B);
          const i = (y * w + x) * 4;
          const a = d[i + 3];
          out[c * 4] += (d[i] * a) / 255;
          out[c * 4 + 1] += (d[i + 1] * a) / 255;
          out[c * 4 + 2] += (d[i + 2] * a) / 255;
          out[c * 4 + 3] += a;
          cnt[c]++;
        }
      }
      for (let c = 0; c < cw * ch; c++) for (let k = 0; k < 4; k++) out[c * 4 + k] /= cnt[c];
      return out;
    },
    save(name) {
      (window.__fxe.saved = window.__fxe.saved || {})[name] = window.__fxe.sig();
      return true;
    },
    diffSig(a, b) {
      let max = 0;
      let cells = 0;
      for (let c = 0; c < a.length; c += 4) {
        let m = 0;
        for (let k = 0; k < 4; k++) m = Math.max(m, Math.abs(a[c + k] - b[c + k]));
        if (m > 4) cells++;
        if (m > max) max = m;
      }
      return { max: Math.round(max * 10) / 10, cells };
    },
    /** Compare the picture now with the one saved under `name` (or with a base64 signature from another page load). */
    compare(name) {
      return window.__fxe.diffSig(window.__fxe.saved[name], window.__fxe.sig());
    },
    exportSig() {
      const s = window.__fxe.sig();
      const u = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) u[i] = Math.min(255, Math.round(s[i]));
      let bin = '';
      for (let i = 0; i < u.length; i += 8192) bin += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
      return btoa(bin);
    },
    compareExported(b64) {
      const bin = atob(b64);
      const ref = new Float32Array(bin.length);
      for (let i = 0; i < bin.length; i++) ref[i] = bin.charCodeAt(i);
      const now = window.__fxe.sig();
      const q = new Float32Array(now.length);
      for (let i = 0; i < now.length; i++) q[i] = Math.min(255, Math.round(now[i]));
      return window.__fxe.diffSig(ref, q);
    },
    /** How much, how dense, how bright: alpha statistics of the canvas (alpha 0..255) and of its top part (header + tab bar). */
    stats() {
      const img = snap();
      const d = img.data;
      const w = img.width;
      const h = img.height;
      let n2 = 0;
      let n128 = 0;
      let sum = 0;
      let max = 0;
      const B = Math.round(w / 8);
      const bx = Math.ceil(w / B);
      const by = Math.ceil(h / B);
      const blocks = new Float64Array(bx * by);
      const cnt = new Float64Array(bx * by);
      const top = Math.round(490 * (h / 3414));
      let tsum = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const a = d[(y * w + x) * 4 + 3];
          if (a >= 2) n2++;
          if (a >= 128) n128++;
          sum += a;
          if (a > max) max = a;
          if (y < top) tsum += a;
          const bi = Math.floor(y / B) * bx + Math.floor(x / B);
          blocks[bi] += a;
          cnt[bi]++;
        }
      }
      let maxBlock = 0;
      for (let i = 0; i < blocks.length; i++) maxBlock = Math.max(maxBlock, blocks[i] / cnt[i]);
      const total = w * h;
      return { w, h, cover: n2 / total, dense: n128 / total, meanA: sum / total, energy: sum, maxA: max, maxBlockMean: maxBlock, topMeanA: tsum / (top * w) };
    },
    /** Rectangles that must not change when an effect is on, off, low, or a different weather. */
    layout() {
      const r = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return [b.left, b.top, b.width, b.height].map((v) => Math.round(v * 100) / 100);
      };
      const q = (s) => document.querySelector(s);
      return {
        canvas: r(A.fx.canvas),
        stage: r(document.getElementById('stage')),
        header: r(q('.sh-header')),
        tabbar: r(q('.sh-tabbar')),
        content: r(q('[data-qa="shell.content"]')),
        doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight, document.body.scrollWidth, document.body.scrollHeight],
      };
    },
    layerOpacity() {
      const out = {};
      document.querySelectorAll('.fx-sky__layer').forEach((el) => {
        const name = /fx-sky__layer--(\w+)/.exec(el.className)[1];
        out[name] = Number(getComputedStyle(el).opacity);
      });
      return out;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// PNG + contrast (node side)

function decodePng(buf) {
  let pos = 8;
  let w = 0;
  let h = 0;
  let bd = 0;
  let ct = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      bd = data[8];
      ct = data[9];
      if (data[12]) throw new Error('interlaced png');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (bd !== 8 || (ct !== 2 && ct !== 6)) throw new Error(`png type ${bd}/${ct}`);
  const bpp = ct === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = Buffer.alloc(w * h * bpp);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const rs = y * (stride + 1) + 1;
    const os = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[os + x - bpp] : 0;
      const b = y > 0 ? out[os - stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[os - stride + x - bpp] : 0;
      let v = raw[rs + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[os + x] = v & 255;
    }
  }
  return { w, h, bpp, data: out };
}
const lin = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const parseColor = (c) => {
  const p = /rgba?\(([^)]+)\)/.exec(c)[1].split(',').map((x) => parseFloat(x));
  return lum(p[0], p[1], p[2]);
};

/** p5 / p50 / p95 luminance of the background behind one text box (rect in CSS px of the page, clip = where the screenshot was taken). */
function backdrop(img, clip, box) {
  const sx = img.w / clip.width;
  const sy = img.h / clip.height;
  const x0 = Math.max(0, Math.floor((box.x - clip.x) * sx));
  const y0 = Math.max(0, Math.floor((box.y - clip.y) * sy));
  const x1 = Math.min(img.w, Math.ceil((box.x + box.w - clip.x) * sx));
  const y1 = Math.min(img.h, Math.ceil((box.y + box.h - clip.y) * sy));
  const ls = [];
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * img.w + x) * img.bpp;
      ls.push(lum(img.data[i], img.data[i + 1], img.data[i + 2]));
    }
  }
  ls.sort((a, b) => a - b);
  const q = (p) => ls[Math.min(ls.length - 1, Math.floor(ls.length * p))];
  return { n: ls.length, p5: q(0.05), p50: q(0.5), p95: q(0.95) };
}
/** The worst contrast of a text colour against the three quantiles of its backdrop (flash: the backdrop moves towards the flash colour by `alpha`). */
function worstContrast(textL, b, flash) {
  const f = flash || { alpha: 0, lum: 0 };
  return Math.min(...[b.p5, b.p50, b.p95].map((l) => contrast(textL, l + f.alpha * (f.lum - l))));
}

// ---------------------------------------------------------------------------------------------------------------------------
// controls of the other areas

/**
 * The effects have no controls. The shell and the presenter are covered by tests/e2e/shell.mjs (declareShellCovered); the content of the tabs belongs
 * to the areas that own it. Both are on the screen here, so every control the runner can see is declared covered: after each step, and once for every tab.
 */
async function declareForeign(t) {
  for (const c of await t.controls()) if (c.qa) t.exercise(c.qa);
}
async function declareAllTabs(t, { settle }) {
  const { page } = t;
  const start = await page.eval(() => window.AION.store.get('tab'));
  const ids = await page.eval(() => Array.from(document.querySelectorAll('[role="tab"]')).map((b) => b.getAttribute('data-tab')));
  for (const id of ids) {
    await page.eval((x) => window.AION.store.set('tab', x), { args: [id] });
    if (settle) await page.settle();
    else await t.sleep(500);
    await declareForeign(t);
  }
  await page.eval((x) => window.AION.store.set('tab', x), { args: [start] });
  if (settle) await page.settle();
  else await t.sleep(500);
}
const stepper = (t) => (name, fn, opts) => t.step(name, async () => { await fn(); await declareForeign(t); }, opts);

// ---------------------------------------------------------------------------------------------------------------------------
// shared steps

async function ready(page) {
  await page.waitFor(() => window.__AION && window.__AION.ready === true, { timeout: 15000 });
  await page.eval(installProbe);
}

async function setMode(page, wx, day, expectKey) {
  await page.eval((w, d) => { window.AION.derive.setWx(w); window.AION.store.set('dayMode', d); }, { args: [wx, day] });
  await page.waitFor(`() => window.__fxe.active() === ${JSON.stringify(expectKey || EXPECTED[day][wx])}`, { timeout: 6000 });
}
async function setFx(page, q) {
  await page.eval((v) => window.AION.store.set('fx', v), { args: [q] });
}
const fmt = (n, d = 2) => (typeof n === 'number' ? n.toFixed(d) : String(n));

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 1: QA page

const qaScenario = {
  name: 'fx',
  url: QA_URL,
  viewports: ['kiosk', 'laptop', 'phone'],
  async setup(t) { t.page.navigationTimeout = 120000; }, // a busy computer (other test runs) can need a minute to open the page
  async run(t) {
    const { page } = t;
    const step = stepper(t);
    declareShellCovered(t);
    await ready(page);
    await page.settle();
    await declareAllTabs(t, { settle: true });
    const hashes = {};

    await step('the six renderers are registered on the host canvas; the canvas and the sky layers are inert', async () => {
      const st = await page.eval(() => window.AION.fxkit.status());
      t.expectEqual(Object.keys(st.effects).sort(), ['clear', 'night', 'overcast', 'rain', 'snow', 'storm'], 'renderers');
      t.expectEqual([st.canvas.w, st.canvas.h], [960, 1707], 'fx=high canvas size (half the stage)');
      t.expect(st.canvas.hidden === false, 'canvas visible at fx=high');
      const inert = await page.eval(() => {
        const c = window.AION.fx.canvas;
        const sky = document.querySelector('.fx-sky');
        const z = (el) => Number(getComputedStyle(el).zIndex);
        return {
          canvasEvents: getComputedStyle(c).pointerEvents,
          skyEvents: sky ? getComputedStyle(sky).pointerEvents : 'missing',
          layerEvents: Array.from(document.querySelectorAll('.fx-sky__layer')).map((el) => getComputedStyle(el).pointerEvents),
          skyHidden: sky ? sky.getAttribute('aria-hidden') : null,
          zSky: sky ? z(sky) : null,
          zCanvas: z(c),
          zContent: Number(getComputedStyle(document.querySelector('.sh-header')).zIndex) || Number(getComputedStyle(document.querySelector('[data-qa="shell.content"]')).zIndex),
          layers: document.querySelectorAll('.fx-sky__layer').length,
        };
      });
      t.expectEqual(inert.canvasEvents, 'none', 'canvas pointer-events');
      t.expectEqual(inert.skyEvents, 'none', 'sky layers pointer-events');
      t.expect(inert.layerEvents.length === 3 && inert.layerEvents.every((v) => v === 'none'), 'every sky layer ignores the pointer: ' + inert.layerEvents);
      t.expectEqual(inert.skyHidden, 'true', 'sky layers are hidden from assistive technology');
      t.expect(inert.zSky < inert.zCanvas, `sky grade (z ${inert.zSky}) is under the effect canvas (z ${inert.zCanvas})`);
      t.expect(inert.zCanvas < inert.zContent, `canvas (z ${inert.zCanvas}) is under the content (z ${inert.zContent})`);
    });

    await step('every weather x day part draws a non-empty, faint picture (pixels read back), with the right renderers', async () => {
      for (const [wx, day] of MODES) {
        await setMode(page, wx, day);
        const s = await page.eval(() => window.__fxe.stats());
        hashes[`${wx}-${day}`] = await page.eval((n) => { window.__fxe.save(n); return window.__fxe.hash(); }, { args: [`${wx}-${day}`] });
        t.note(`${wx}-${day}: ${JSON.stringify({ cover: +s.cover.toFixed(3), dense: +s.dense.toFixed(4), meanA: +s.meanA.toFixed(2), maxA: s.maxA, maxBlockMean: +s.maxBlockMean.toFixed(1), topMeanA: +s.topMeanA.toFixed(2) })} (alpha 0..255)`);
        t.expect(s.cover > 0.02, `${wx}-${day}: the canvas is empty (${fmt(s.cover * 100)} % of the pixels have alpha >= 2)`);
        // it must not hide content: low alpha everywhere, nothing like a bright wall
        t.expect(s.dense < 0.01, `${wx}-${day}: ${fmt(s.dense * 100)} % of the canvas is at least half opaque`);
        t.expect(s.maxBlockMean < 90, `${wx}-${day}: a 240 x 240 px area has a mean alpha of ${fmt(s.maxBlockMean, 1)} of 255`);
        t.expect(s.meanA < 30, `${wx}-${day}: mean alpha ${fmt(s.meanA)} of 255`);
        t.expect(s.topMeanA < 8, `${wx}-${day}: over the header and the tab bar the mean alpha is ${fmt(s.topMeanA)} of 255`);
      }
      t.expect(new Set(Object.values(hashes)).size === MODES.length, 'all ten modes make different pictures: ' + JSON.stringify(hashes));
    });

    await step('switching the weather swaps the effect and leaves no trace (the same mode is the same picture whatever came before)', async () => {
      await setMode(page, 'snow', 'night');
      const before = await page.eval(() => ({ active: window.__fxe.active(), stills: window.AION.fxkit.status().effects.snow.stills }));
      await setMode(page, 'rain', 'day');
      const after = await page.eval(() => ({ active: window.__fxe.active(), stills: window.AION.fxkit.status().effects.rain.stills, snow: window.AION.fxkit.status().effects.snow.active }));
      t.expectEqual(before.active, 'night,snow', 'before');
      t.expectEqual(after.active, 'rain', 'after');
      t.expect(after.snow === false, 'snow is off');
      t.expect(after.stills >= 1, 'the rain renderer was asked for a still');
      const rd = await page.eval(() => window.__fxe.compare('rain-day'));
      t.expect(rd.max <= 8, `rain-day after snow-night against the first rain-day: largest cell difference ${rd.max} of 255 in ${rd.cells} cells`);
      // the way round: every mode again from another one, in a different order
      const differ = [];
      let exact = 0;
      for (const [wx, day] of [...MODES].reverse()) {
        await setMode(page, wx, day);
        const r = await page.eval((n) => ({ diff: window.__fxe.compare(n), hash: window.__fxe.hash() }), { args: [`${wx}-${day}`] });
        if (r.hash === hashes[`${wx}-${day}`]) exact++;
        if (r.diff.max > 8) differ.push(`${wx}-${day} (largest cell difference ${r.diff.max} in ${r.diff.cells} cells)`);
      }
      t.note(`second pass in reverse order: ${exact} of ${MODES.length} modes are bit for bit the same picture, the others differ in the last bits only (rasterisation path of the browser)`);
      t.expectEqual(differ, [], 'modes that are not the same picture the second time');
    });

    await step('the still is deterministic: a fresh page load gives the same picture (seeded AION.rng)', async () => {
      const keep = {};
      for (const [wx, day] of [['snow', 'day'], ['storm', 'night'], ['clear', 'night'], ['rain', 'night']]) {
        await setMode(page, wx, day);
        keep[`${wx}-${day}`] = await page.eval(() => window.__fxe.exportSig());
      }
      await page.reload();
      await ready(page);
      await page.settle();
      for (const [name, sig] of Object.entries(keep)) {
        const [wx, day] = name.split('-');
        await setMode(page, wx, day);
        const r = await page.eval((b) => window.__fxe.compareExported(b), { args: [sig] });
        t.expect(r.max <= 8, `${name} after a reload: largest cell difference ${r.max} of 255 in ${r.cells} cells`);
      }
    });

    await step('fx=off hides and clears the canvas, stops every effect and hides the sky layers; switching it on again restores the picture', async () => {
      await setMode(page, 'rain', 'night');
      await page.eval(() => window.__fxe.save('before-off'));
      await setFx(page, 'off');
      await page.waitFor(() => window.AION.fx.canvas.hidden === true, { timeout: 4000 });
      const off = await page.eval(() => ({
        stats: window.__fxe.stats(),
        active: window.__fxe.active(),
        particles: window.__fxe.particles(),
        skyDisplay: getComputedStyle(document.querySelector('.fx-sky')).display,
        canvasDisplay: getComputedStyle(window.AION.fx.canvas).display,
      }));
      t.expectEqual(off.stats.energy, 0, 'the canvas holds no pixel at fx=off (the host only hides it; the effects clear it)');
      t.expectEqual(off.active, '', 'no effect is active');
      t.expectEqual(off.particles, 0, 'no particles');
      t.expectEqual(off.skyDisplay, 'none', 'sky layers are gone');
      t.expectEqual(off.canvasDisplay, 'none', 'canvas is not displayed');
      await setFx(page, 'high');
      await page.waitFor(() => window.AION.fx.canvas.hidden === false && window.__fxe.active() === 'night,rain', { timeout: 4000 });
      const back = await page.eval(() => window.__fxe.compare('before-off'));
      t.expect(back.max <= 8, `after fx=off and back on the picture is the same as before: largest cell difference ${back.max} in ${back.cells} cells`);
    });

    await step('fx=low is a quarter-size canvas with fewer particles and less drawn', async () => {
      for (const [wx, day] of [['snow', 'day'], ['rain', 'night'], ['storm', 'day'], ['clear', 'night']]) {
        await setMode(page, wx, day);
        const hi = await page.eval(() => ({ s: window.__fxe.stats(), n: window.__fxe.particles() }));
        await setFx(page, 'low');
        await page.waitFor(() => window.AION.fx.canvas.width === 480 && window.__fxe.particles() > 0, { timeout: 4000 });
        const lo = await page.eval(() => ({ s: window.__fxe.stats(), n: window.__fxe.particles() }));
        t.note(`${wx}-${day}: high ${hi.s.w}x${hi.s.h} ${hi.n} particles energy ${Math.round(hi.s.energy)} | low ${lo.s.w}x${lo.s.h} ${lo.n} particles energy ${Math.round(lo.s.energy)}`);
        t.expectEqual([lo.s.w, lo.s.h], [480, 854], `${wx}-${day} low canvas size`);
        t.expect(lo.n < hi.n, `${wx}-${day}: low has ${lo.n} particles, high ${hi.n}`);
        t.expect(lo.s.energy < hi.s.energy * 0.6, `${wx}-${day}: low draws ${Math.round(lo.s.energy)}, high ${Math.round(hi.s.energy)} (summed alpha)`);
        t.expect(lo.s.cover > 0.02, `${wx}-${day}: low is not empty`);
        await setFx(page, 'high');
        await page.waitFor(() => window.AION.fx.canvas.width === 960, { timeout: 4000 });
      }
    });

    await step('the canvas and the sky layers never take a click and never change the layout (every weather, fx off / low / high)', async () => {
      const grid = await page.eval(() => {
        const out = [];
        const W = window.innerWidth;
        const H = window.innerHeight;
        for (let i = 1; i < 12; i++) {
          for (let j = 1; j < 12; j++) {
            const el = document.elementFromPoint((W * i) / 12, (H * j) / 12);
            if (!el) continue;
            if (el === window.AION.fx.canvas || el.closest('.fx-sky')) out.push([Math.round((W * i) / 12), Math.round((H * j) / 12), el.className]);
          }
        }
        return out;
      });
      t.expectEqual(grid, [], 'a point of the page is answered by the effect canvas or a sky layer');
      let reference = null;
      let canvasRect = null;
      const compare = async (label) => {
        const l = await page.eval(() => window.__fxe.layout());
        const canvas = l.canvas;
        delete l.canvas;
        if (!reference) reference = l;
        t.expectEqual(l, reference, `layout with ${label} (everything but the canvas)`);
        if (label !== 'fx=off') {
          if (!canvasRect) canvasRect = canvas;
          t.expectEqual(canvas, canvasRect, `canvas box with ${label} (the same box at high and low: 100 % of the stage)`);
        }
      };
      await setFx(page, 'off');
      await page.waitFor(() => window.AION.fx.canvas.hidden === true, { timeout: 4000 });
      await compare('fx=off');
      for (const q of ['low', 'high']) {
        await setFx(page, q);
        for (const [wx, day] of MODES) {
          await page.eval((w, d) => { window.AION.derive.setWx(w); window.AION.store.set('dayMode', d); }, { args: [wx, day] });
          await page.waitFor(`() => window.__fxe.active() === ${JSON.stringify(EXPECTED[day][wx])}`, { timeout: 6000 });
          await compare(`fx=${q} ${wx}-${day}`);
        }
      }
      // and a real click straight through the canvas area still reaches the shell: the tab bar is under the same pixels
      await page.click('qa=tab.weather');
      t.expectEqual(await page.eval(() => window.AION.store.get('tab')), 'weather', 'a click on a tab works with the effects on');
      await page.click('qa=tab.transit');
    });

    await step('the static sky layers (rain, storm, night) follow the weather and the day part', async () => {
      for (const [wx, day] of MODES) {
        await setMode(page, wx, day);
        const op = await page.eval(() => window.__fxe.layerOpacity());
        const want = SKY_LAYERS(wx, day);
        for (const id of Object.keys(want)) {
          if (want[id]) t.expect(op[id] > 0.3, `${wx}-${day}: the ${id} layer is visible (opacity ${op[id]})`);
          else t.expect(op[id] < 0.01, `${wx}-${day}: the ${id} layer is off (opacity ${op[id]})`);
        }
      }
    });

    await step('the text of the header and the tab bar keeps its contrast: fx=off against fx=high (glyphs hidden), also at the peak of a lightning flash', async () => {
      const info = await page.eval(() => {
        const out = [];
        for (const [root, area] of [['.sh-header', 'header'], ['.sh-tabbar', 'tabs']]) {
          const el = document.querySelector(root);
          if (!el) continue;
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let n;
          while ((n = walker.nextNode())) {
            if (!n.textContent.trim()) continue;
            const r = document.createRange();
            r.selectNodeContents(n);
            const b = r.getBoundingClientRect();
            if (b.width < 2 || b.height < 2) continue;
            out.push({ area, x: b.left, y: b.top, w: b.width, h: b.height, color: getComputedStyle(n.parentElement).color });
          }
        }
        const rects = Array.from(document.querySelectorAll('.sh-header, .sh-tabbar')).map((e) => e.getBoundingClientRect());
        const x0 = Math.max(0, Math.floor(Math.min(...rects.map((r) => r.left))) - 4);
        const y0 = Math.max(0, Math.floor(Math.min(...rects.map((r) => r.top))) - 4);
        const x1 = Math.min(window.innerWidth, Math.ceil(Math.max(...rects.map((r) => r.right))) + 4);
        const y1 = Math.min(window.innerHeight, Math.ceil(Math.max(...rects.map((r) => r.bottom))) + 4);
        const K = window.AION.fxkit;
        return { boxes: out, clip: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, flashAlpha: K.FLASH_MAX_ALPHA * K.SAFE_MUL[0], scale: window.AION.stage.scale };
      });
      t.expect(info.boxes.length >= 4, `text boxes found in the header and the tab bar: ${info.boxes.length}`);
      t.note(`legibility: ${info.boxes.length} text boxes, clip ${JSON.stringify(info.clip)}, stage scale ${info.scale}, flash alpha over the text ${info.flashAlpha.toFixed(3)} (colour 214, 226, 255)`);
      await page.eval(() => {
        const st = document.createElement('style');
        st.id = 'fx-legib-style';
        st.textContent = '.sh-header *, .sh-tabbar * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }';
        document.head.appendChild(st);
      });
      const flashL = lum(214, 226, 255);
      const worstDrop = { drop: -99, mode: '' };
      try {
        for (const [wx, day] of MODES) {
          await setMode(page, wx, day);
          const res = {};
          for (const q of ['off', 'high']) {
            await setFx(page, q);
            await page.waitFor(`() => window.AION.fx.canvas.hidden === ${q === 'off'}`, { timeout: 4000 });
            const shot = await t.shot(`legib-${wx}-${day}-${q}`, { clip: info.clip });
            const img = decodePng(fs.readFileSync(shot.path));
            res[q] = info.boxes.map((b) => backdrop(img, info.clip, b));
          }
          await setFx(page, 'high');
          const line = [];
          for (const area of ['header', 'tabs']) {
            const idx = info.boxes.map((b, i) => (b.area === area ? i : -1)).filter((i) => i >= 0);
            if (!idx.length) continue;
            const worst = (set, flash) => Math.min(...idx.map((i) => worstContrast(parseColor(info.boxes[i].color), set[i], flash)));
            const off = worst(res.off);
            const on = worst(res.high);
            const peak = worst(res.high, { alpha: info.flashAlpha, lum: flashL });
            line.push(`${area} ${fmt(off)} -> ${fmt(on)}${wx === 'storm' ? ` (flash peak ${fmt(peak)})` : ''}`);
            if (off - on > worstDrop.drop) { worstDrop.drop = off - on; worstDrop.mode = `${wx}-${day} ${area}`; }
            // no material drop: never below the 3:1 of large text unless the design is already there, never a drop of more than 15 %
            t.expect(on >= Math.min(3, off) - 0.15, `${wx}-${day} ${area}: contrast ${fmt(off)} -> ${fmt(on)} goes below 3:1`);
            t.expect(on >= off * 0.85, `${wx}-${day} ${area}: contrast ${fmt(off)} -> ${fmt(on)} drops by more than 15 %`);
            if (wx === 'storm') {
              t.expect(peak >= Math.min(3, off) - 0.3, `${wx}-${day} ${area}: at the flash peak the contrast is ${fmt(peak)} (without the effect ${fmt(off)})`);
              // a flash lasts a fraction of a second and at most twice a second: the contrast may dip, but stays above the 3:1 floor and above 70 % of the design's
              t.expect(peak >= off * 0.7, `${wx}-${day} ${area}: at the flash peak the contrast drops from ${fmt(off)} to ${fmt(peak)}`);
            }
          }
          t.note(`contrast of white text, worst of p5 / p50 / p95 of the backdrop, fx=off -> fx=high, ${wx}-${day}: ${line.join(' | ')}`);
        }
        t.note(`largest drop: ${fmt(worstDrop.drop)} (${worstDrop.mode}); negative = the effect improves it. Text shadows are not part of the measure (hidden with the glyphs).`);
      } finally {
        await page.eval(() => { const s = document.getElementById('fx-legib-style'); if (s) s.remove(); });
        await setFx(page, 'high');
      }
    });

    await step('cost of a frame at fx=high: all six renderers on a CPU-backed canvas of the real size (960 x 1707) stay under 6 ms (median)', async () => {
      const worst = { mode: '', ms: 0 };
      for (const [wx, day] of MODES) {
        await setMode(page, wx, day);
        const r = await page.eval(() => {
          const K = window.AION.fxkit;
          const ids = Object.keys(K.effects);
          const c = window.AION.fx.canvas;
          const oc = document.createElement('canvas');
          oc.width = c.width;
          oc.height = c.height;
          const g = oc.getContext('2d', { willReadFrequently: true });
          const frame = (dt) => { g.clearRect(0, 0, oc.width, oc.height); for (const id of ids) K.effects[id].frame(g, dt, oc.width, oc.height); };
          for (let i = 0; i < 40; i++) frame(50);
          const st = (a) => { const s = Array.from(a).sort((x, y) => x - y); return { mean: s.reduce((p, q) => p + q, 0) / s.length, p50: s[Math.floor(s.length * 0.5)], p95: s[Math.floor(s.length * 0.95)] }; };
          // three runs of 60 frames: the best median is the cost without interference from other programs on this computer
          const runs = [];
          for (let r = 0; r < 3; r++) {
            const N = 60;
            const rec = new Float64Array(N);
            const js = new Float64Array(N);
            for (let i = 0; i < N; i++) {
              const t0 = performance.now();
              frame(16.667);
              const t1 = performance.now();
              g.getImageData(0, 0, 1, 1);
              rec[i] = performance.now() - t0;
              js[i] = t1 - t0;
            }
            runs.push({ flushed: st(rec), js: st(js) });
          }
          runs.sort((a, b) => a.flushed.p50 - b.flushed.p50);
          const best = runs[0];
          return { flushed: best.flushed, js: best.js, medians: runs.map((x) => +x.flushed.p50.toFixed(2)), particles: window.__fxe.particles() };
        }, { timeout: 60000 });
        t.note(`${wx}-${day}: ${r.particles} particles, ms per frame: recording ${fmt(r.js.mean)} (p95 ${fmt(r.js.p95)}), with raster ${fmt(r.flushed.mean)} (median ${fmt(r.flushed.p50)}, p95 ${fmt(r.flushed.p95)}); medians of the three runs ${r.medians.join(' / ')}`);
        if (r.flushed.p50 > worst.ms) { worst.ms = r.flushed.p50; worst.mode = `${wx}-${day}`; }
        t.expect(r.flushed.p50 < 6, `${wx}-${day}: median frame ${fmt(r.flushed.p50)} ms (mean ${fmt(r.flushed.mean)}, p95 ${fmt(r.flushed.p95)}) is not under 6 ms`);
      }
      t.note(`slowest mode: ${worst.mode}, median ${fmt(worst.ms)} ms (CPU raster of one 960 x 1707 canvas; a GPU does the blits for free)`);
    });

    await step('no renderer error was swallowed by the host guard', async () => {
      t.expectEqual(await page.eval(() => window.__AION.errors.length), 0, 'window.__AION.errors');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 2: a real page with the loop

async function hidePage(page, t) {
  await page.send('Page.setWebLifecycleState', { state: 'frozen' });
  await t.sleep(300);
  await page.send('Page.setWebLifecycleState', { state: 'active' });
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  const t0 = Date.now();
  while (Date.now() - t0 < 3000) {
    if (await page.eval(() => document.hidden)) return true;
    await t.sleep(50);
  }
  return false;
}
async function showPage(page, t) {
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const t0 = Date.now();
  while (Date.now() - t0 < 3000) {
    if (!(await page.eval(() => document.hidden))) return true;
    await t.sleep(50);
  }
  return false;
}

const frames = (page, id) => page.eval((i) => window.AION.fxkit.effects[i].info().frames, { args: [id] });

const liveScenario = {
  name: 'fx-live',
  url: LIVE_URL,
  viewports: ['kiosk'],
  async setup(t) { t.page.navigationTimeout = 120000; await t.page.route('open-meteo', 'block'); },
  async run(t) {
    const { page } = t;
    const step = stepper(t);
    declareShellCovered(t);
    await ready(page);
    await t.sleep(800);
    await declareAllTabs(t, { settle: false });

    await step('the real loop animates the weather; fx=off stops it and clears the canvas', async () => {
      await page.waitFor(() => window.__fxe.active() === 'night,rain', { timeout: 6000 });
      const f0 = await frames(page, 'rain');
      const h0 = await page.eval(() => window.__fxe.hash());
      await t.sleep(400);
      const f1 = await frames(page, 'rain');
      const h1 = await page.eval(() => window.__fxe.hash());
      t.expect(f1 - f0 >= 8, `the loop drew ${f1 - f0} frames in 0.4 s`);
      t.expect(h0 !== h1, 'the picture moves');
      await setFx(page, 'off');
      await page.waitFor(() => window.AION.fx.canvas.hidden === true, { timeout: 4000 });
      const g0 = await frames(page, 'rain');
      await t.sleep(400);
      t.expectEqual(await frames(page, 'rain'), g0, 'no frame is drawn at fx=off');
      t.expectEqual(await page.eval(() => window.__fxe.stats().energy), 0, 'canvas cleared');
      await setFx(page, 'high');
      await page.waitFor(() => window.AION.fx.canvas.hidden === false && window.__fxe.active() === 'night,rain', { timeout: 4000 });
    });

    await step('reduced motion (the in-app setting) freezes the effect into one pose; switching it off brings the motion back', async () => {
      await page.eval(() => window.AION.store.set('reduced', true));
      await t.sleep(400);
      const a = await page.eval(() => window.__fxe.hash());
      await t.sleep(500);
      const b = await page.eval(() => window.__fxe.hash());
      t.expectEqual(a, b, 'two reads half a second apart are the same picture');
      t.expect(await page.eval(() => window.AION.fxkit.effects.rain.info().still), 'the renderer reports a still pose');
      t.expect((await page.eval(() => window.__fxe.stats().cover)) > 0.02, 'and the pose is not empty');
      await page.eval(() => window.AION.store.set('reduced', false));
      await t.sleep(500);
      const c = await page.eval(() => window.__fxe.hash());
      const d = await page.eval(() => window.__fxe.hash());
      await t.sleep(300);
      const e = await page.eval(() => window.__fxe.hash());
      t.expect(new Set([a, c, d, e]).size > 1, 'the motion is back');
    });

    await step('reduced motion (the OS setting) does the same, and a storm then never flashes', async () => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.eval(() => { window.AION.derive.setWx('storm'); });
      await page.waitFor(() => window.__fxe.active() === 'night,storm', { timeout: 6000 });
      await t.sleep(500);
      const a = await page.eval(() => window.__fxe.hash());
      await t.sleep(500);
      t.expectEqual(await page.eval(() => window.__fxe.hash()), a, 'frozen under the OS setting');
      t.expect(await page.eval(() => window.AION.fxkit.status().reduced), 'the effect layer sees the OS setting');
      // nothing may flash for 8 s: force strikes and watch the lightning counters
      const r = await page.eval(async () => {
        const L = window.AION.fxkit.effects.storm.peek().lightning;
        const k = window.AION.fxkit;
        const t0 = performance.now();
        const before = window.__fxe.hash();
        let changed = 0;
        while (performance.now() - t0 < 8000) {
          k.lightningStrikeNow(L); // puts a bolt and pending pulses into the state: none of it may ever reach the canvas
          await new Promise((res) => requestAnimationFrame(res));
          if (window.__fxe.hash() !== before) changed++;
        }
        return { flashes: L.flashes, level: L.level, changedFrames: changed };
      }, { timeout: 30000 });
      t.expectEqual(r, { flashes: 0, level: 0, changedFrames: 0 }, 'no flash, no bolt on the canvas under reduced motion');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.eval(() => { window.AION.derive.setWx('rain'); });
      await page.waitFor(() => window.__fxe.active() === 'night,rain' && !window.AION.fxkit.status().reduced, { timeout: 6000 });
    });

    await step('a hidden page stops the loop, a visible one starts it again', async () => {
      await t.sleep(300);
      const a0 = await frames(page, 'rain');
      await t.sleep(300);
      t.expect((await frames(page, 'rain')) - a0 >= 5, 'it runs while visible');
      let hid = false;
      try {
        hid = await hidePage(page, t);
        t.expect(hid, 'the page could be hidden (document.hidden)');
        const h0 = await frames(page, 'rain');
        await t.sleep(900);
        const h1 = await frames(page, 'rain');
        t.expect(h1 - h0 <= 1, `${h1 - h0} frames were drawn while the page was hidden`);
      } finally {
        t.expect(await showPage(page, t), 'the page is visible again');
      }
      const v0 = await frames(page, 'rain');
      let back = 0; // frames since the page is shown: up to 5 s for them, a busy computer can stall the first ones
      for (const t0 = Date.now(); Date.now() - t0 < 5000 && back < 8; back = (await frames(page, 'rain')) - v0) await t.sleep(250);
      t.expect(back >= 8, `the loop is back after the page is shown (${back} frames)`);
    });

    await step('lightning in the real loop: at most 2 flash onsets per second even when strikes are forced every frame, flashes stay faint, and a bolt is drawn', async () => {
      await page.eval(() => { window.AION.derive.setWx('storm'); });
      await page.waitFor(() => window.__fxe.active() === 'night,storm', { timeout: 6000 });
      await t.sleep(900);
      const r = await page.eval(async () => {
        const k = window.AION.fxkit;
        const L = k.effects.storm.peek().lightning;
        const onsets = [];
        const prev = L.onset;
        L.onset = (tt) => onsets.push(tt);
        const c = window.AION.fx.canvas;
        const probe = document.createElement('canvas');
        probe.width = c.width;
        probe.height = c.height;
        const pg = probe.getContext('2d', { willReadFrequently: true });
        const strip = (y) => { pg.clearRect(0, 0, c.width, 8); pg.drawImage(c, 0, y, c.width, 8, 0, 0, c.width, 8); const d = pg.getImageData(0, 0, c.width, 8).data; let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i]; return s / (c.width * 8); };
        const topY = Math.round(60 * (c.height / 3414)); // stage y 60: over the header
        const lowY = Math.round(1900 * (c.height / 3414));
        let topMin = 255;
        let topMax = 0;
        let lowMin = 255;
        let lowMax = 0;
        let bolts = 0;
        let flashFrames = 0;
        const t0 = performance.now();
        while (performance.now() - t0 < 9000) {
          k.lightningStrikeNow(L);
          await new Promise((res) => requestAnimationFrame(res));
          const a = strip(topY);
          const b = strip(lowY);
          topMin = Math.min(topMin, a);
          topMax = Math.max(topMax, a);
          lowMin = Math.min(lowMin, b);
          lowMax = Math.max(lowMax, b);
          if (L.level > 0.003) flashFrames++;
          if (L.bolt && L.level > 0.5) bolts++;
        }
        L.onset = prev;
        let worst = 0;
        for (let i = 0; i < onsets.length; i++) {
          let n = 0;
          for (let j = i; j < onsets.length && onsets[j] - onsets[i] < 1; j++) n++;
          worst = Math.max(worst, n);
        }
        return { onsets: onsets.length, worst, topSwing: topMax - topMin, lowSwing: lowMax - lowMin, bolts, flashFrames, blocked: L.blocked, level: L.level };
      }, { timeout: 60000 });
      t.note('lightning (strike forced every frame for 9 s): ' + JSON.stringify(r));
      t.expect(r.onsets >= 6, `${r.onsets} flashes in 9 s (forced)`);
      t.expect(r.worst <= 2, `${r.worst} flash onsets within one second`);
      t.expect(r.blocked > 50, 'the limiter refused most of the forced strikes');
      t.expect(r.bolts > 3, 'a bolt was drawn');
      // the sky overlay is at most 10 % (25 of 255) and 4.5 % over the header; rain streaks add a few units of noise to a thin strip
      t.expect(r.lowSwing < 60, `the flash changes the lower sky by ${fmt(r.lowSwing, 1)} of 255 alpha`);
      t.expect(r.topSwing < 40, `the flash changes the strip over the header by ${fmt(r.topSwing, 1)} of 255 alpha`);
    });

    await step('cadence: requestAnimationFrame stays near 60 per second with the effects on (headless software raster: compare with fx=off, not absolute)', async () => {
      await page.send('Performance.enable');
      const metrics = async () => Object.fromEntries((await page.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
      const run = async (label, ms = 2500) => {
        const a = await metrics();
        const fps = await page.measureFps(ms);
        const b = await metrics();
        const s = b.Timestamp - a.Timestamp;
        const per = (k) => Math.round(((b[k] - a[k]) / s) * 1000);
        t.note(`${label}: ${fps.fps.toFixed(1)} fps, frame avg ${fps.avgFrameMs.toFixed(1)} ms, p95 ${fps.p95FrameMs.toFixed(1)}, max ${fps.maxFrameMs.toFixed(1)}, slow ${fps.slowFrames} | main thread ${per('TaskDuration')} ms/s, script ${per('ScriptDuration')} ms/s`);
        return fps.fps;
      };
      await setFx(page, 'off');
      await t.sleep(600);
      await run('fx=off warm-up', 1500);
      const off1 = await run('fx=off');
      await setFx(page, 'high');
      const fps = {};
      for (const [wx, day] of MODES) {
        await page.eval((w, d) => { window.AION.derive.setWx(w); window.AION.store.set('dayMode', d); }, { args: [wx, day] });
        await page.waitFor(`() => window.__fxe.active() === ${JSON.stringify(EXPECTED[day][wx])}`, { timeout: 20000 });
        await t.sleep(300);
        fps[`${wx}-${day}`] = await run(`fx=high ${wx}-${day}`);
      }
      await setFx(page, 'low');
      await page.eval(() => { window.AION.derive.setWx('storm'); window.AION.store.set('dayMode', 'night'); });
      await t.sleep(900);
      const low = await run('fx=low storm-night');
      await setFx(page, 'off');
      await t.sleep(600);
      const off2 = await run('fx=off again');
      const base = Math.max(off1, off2);
      // Other processes of a shared computer stall single frames for up to seconds. A mode that looks slow is measured again, up to twice,
      // each time next to a fresh fx=off baseline, so that both see the same load. An effect that really is too expensive stays slow.
      const keepsUp = async (label, wx, day, quality, first) => {
        let got = first;
        let ref = base;
        for (let i = 0; i < 2 && got < ref * 0.75; i++) {
          await setFx(page, 'off');
          await t.sleep(600);
          ref = await run(`${label}: fx=off baseline, retry ${i + 1}`);
          await setFx(page, quality);
          await page.eval((w, d) => { window.AION.derive.setWx(w); window.AION.store.set('dayMode', d); }, { args: [wx, day] });
          await t.sleep(900);
          got = await run(`${label}: retry ${i + 1}`);
        }
        t.expect(got >= ref * 0.75, `${label}: ${got.toFixed(1)} fps against ${ref.toFixed(1)} with fx=off`);
      };
      for (const [wx, day] of MODES) await keepsUp(`${wx}-${day}`, wx, day, 'high', fps[`${wx}-${day}`]);
      await keepsUp('low storm-night', 'storm', 'night', 'low', low);
      await setFx(page, 'high');
    });

    await step('no renderer error was swallowed by the host guard', async () => {
      t.expectEqual(await page.eval(() => window.__AION.errors.length), 0, 'window.__AION.errors');
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 3: memory

const SOAK_LONG = process.env.FX_SOAK === '1';

const soakScenario = {
  name: 'fx-soak',
  url: LIVE_URL,
  viewports: ['kiosk'],
  async setup(t) { t.page.navigationTimeout = 120000; await t.page.route('open-meteo', 'block'); },
  async run(t) {
    const { page } = t;
    const step = stepper(t);
    declareShellCovered(t);
    await ready(page);
    await t.sleep(800);
    await declareAllTabs(t, { settle: false });
    const heap = async () => {
      await page.send('HeapProfiler.collectGarbage');
      await page.send('HeapProfiler.collectGarbage');
      return (await page.send('Runtime.getHeapUsage')).usedSize;
    };
    const mb = (n) => (n / 1048576).toFixed(2);
    const dom = () => page.eval(() => ({ nodes: document.getElementsByTagName('*').length, canvases: document.getElementsByTagName('canvas').length, sprites: window.AION.fxkit.spriteCount() }));

    await step(`real time: ${SOAK_LONG ? '3 minutes' : '24 seconds (set FX_SOAK=1 for the 3 minute run)'} of the real loop through every weather, day part and quality`, async () => {
      const total = SOAK_LONG ? 180000 : 24000;
      const plan = [];
      for (const [wx, day] of MODES) plan.push({ wx, day, q: 'high' });
      plan.push({ wx: 'storm', day: 'night', q: 'low' }, { wx: 'snow', day: 'day', q: 'low' });
      const slice = total / plan.length;
      const samples = [];
      let nextSample = 0;
      const t0 = Date.now();
      let domAfterCycle = null;
      for (let i = 0; i < plan.length; i++) {
        const p = plan[i];
        await page.eval((q) => window.AION.store.set('fx', q), { args: [p.q] });
        await page.eval((w, d) => { window.AION.derive.setWx(w); window.AION.store.set('dayMode', d); }, { args: [p.wx, p.day] });
        const end = t0 + slice * (i + 1);
        while (Date.now() < end) {
          await t.sleep(250);
          if (Date.now() - t0 >= nextSample) {
            nextSample += SOAK_LONG ? 10000 : 4000;
            const h = await heap();
            samples.push({ at: Math.round((Date.now() - t0) / 1000), mb: +mb(h) });
          }
        }
        if (i === 9) domAfterCycle = await dom();
      }
      const domEnd = await dom();
      t.note('heap after GC (MB) by second: ' + samples.map((s) => `${s.at}s ${s.mb}`).join(', '));
      t.note(`DOM after the first cycle ${JSON.stringify(domAfterCycle)}, at the end ${JSON.stringify(domEnd)}`);
      const part = (a, b) => { const xs = samples.filter((s) => s.at >= total / 1000 * a && s.at <= total / 1000 * b).map((s) => s.mb); return xs.length ? xs.reduce((p, q) => p + q, 0) / xs.length : NaN; };
      const early = part(0.2, 0.5);
      const late = part(0.8, 1);
      t.note(`mean heap: 20-50 % of the run ${early.toFixed(2)} MB, last 20 % ${late.toFixed(2)} MB (growth ${(late - early).toFixed(2)} MB)`);
      t.expect(samples.length >= 4, `${samples.length} heap samples`);
      t.expect(late - early < 4, `the heap grew by ${(late - early).toFixed(2)} MB`);
      t.expectEqual(domEnd.canvases, domAfterCycle.canvases, 'no canvas was added to the DOM');
      t.expect(Math.abs(domEnd.nodes - domAfterCycle.nodes) <= 60, `DOM nodes ${domAfterCycle.nodes} -> ${domEnd.nodes}`);
      t.expectEqual(domEnd.sprites, domAfterCycle.sprites, 'no new offscreen sprite after the first cycle');
    });

    await step('fast run: 6000 frames of every weather mode in the page (low canvas, 50 ms each = 5 minutes of simulated time per mode), heap before and after', async () => {
      await setFx(page, 'off');
      await t.sleep(500);
      const h0 = await heap();
      const rows = [];
      for (const [wx, day] of MODES) {
        const ms = await page.eval((w, d) => {
          const K = window.AION.fxkit;
          const ids = Object.keys(K.effects);
          const oc = document.createElement('canvas');
          oc.width = 480;
          oc.height = 854;
          const g = oc.getContext('2d', { willReadFrequently: true });
          for (const id of ids) K.effects[id].setScene(w, d, 'low');
          const t0 = performance.now();
          for (let i = 0; i < 6000; i++) {
            g.clearRect(0, 0, 480, 854);
            for (const id of ids) K.effects[id].frame(g, 50, 480, 854);
          }
          return performance.now() - t0;
        }, { args: [wx, day], timeout: 240000 });
        const h = await heap();
        rows.push(`${wx}-${day} ${mb(h)} MB (${Math.round(ms)} ms)`);
      }
      const h1 = await heap();
      t.note(`heap before ${mb(h0)} MB; after each mode: ${rows.join(', ')}; at the end ${mb(h1)} MB`);
      t.expect(h1 - h0 < 3 * 1048576, `the heap grew by ${mb(h1 - h0)} MB over 60000 simulated frames`);
      await page.eval(() => {
        const K = window.AION.fxkit;
        for (const id of Object.keys(K.effects)) K.effects[id].setScene('rain', 'night', 'off');
        window.AION.store.set('fx', 'high');
      });
    });

    await step('no renderer error was swallowed by the host guard', async () => {
      t.expectEqual(await page.eval(() => window.__AION.errors.length), 0, 'window.__AION.errors');
    });
  },
};

export default [qaScenario, liveScenario, soakScenario];
