/**
 * Code that runs INSIDE the page under test.
 *
 * installHelpers() is serialised with Function.prototype.toString() and injected with
 * Page.addScriptToEvaluateOnNewDocument, so it runs before any script of the page. It keeps
 * private copies of the timer / animation-frame / clock functions, so a page that freezes
 * the clock or replaces requestAnimationFrame (a "?qa=1" mode) cannot break the test tool.
 * The helpers live on window.__qa (not enumerable). The function must stay self-contained.
 */

/* eslint-disable no-undef */
function installHelpers() {
  if (window.__qa) return;
  const native = {
    raf: window.requestAnimationFrame.bind(window),
    setTimeout: window.setTimeout.bind(window),
    now: performance.now.bind(performance),
    getComputedStyle: window.getComputedStyle.bind(window),
    elementFromPoint: document.elementFromPoint.bind(document),
    getAnimations: document.getAnimations.bind(document),
  };
  const api = {};

  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const round = (n) => Math.round(n * 100) / 100;
  /** Wait for one animation frame, but never longer than 100 ms (hidden pages do not run frames). */
  const frame = () => new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    native.raf(finish);
    native.setTimeout(finish, 100);
  });

  // ---- selectors: css (default), qa=<data-qa>, text=<text>, xpath=<path>, css=<css> ----
  function findAll(sel) {
    if (typeof sel !== 'string' || !sel) throw new Error('selector must be a non-empty string');
    if (sel.startsWith('qa=')) {
      return Array.from(document.querySelectorAll(`[data-qa="${sel.slice(3).replace(/["\\]/g, '\\$&')}"]`));
    }
    if (sel.startsWith('text=')) return findByText(sel.slice(5));
    if (sel.startsWith('xpath=')) {
      const snap = document.evaluate(sel.slice(6), document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
      const out = [];
      for (let i = 0; i < snap.snapshotLength; i++) if (snap.snapshotItem(i).nodeType === 1) out.push(snap.snapshotItem(i));
      return out;
    }
    return Array.from(document.querySelectorAll(sel.startsWith('css=') ? sel.slice(4) : sel));
  }

  function findByText(raw) {
    const exact = raw.length > 1 && raw.startsWith('"') && raw.endsWith('"');
    const needle = norm(exact ? raw.slice(1, -1) : raw).toLowerCase();
    const matches = new Set();
    for (const el of document.querySelectorAll('body *')) {
      if (/^(script|style|noscript|template)$/i.test(el.tagName)) continue;
      const hay = norm(el.textContent).toLowerCase();
      const aria = norm(el.getAttribute('aria-label')).toLowerCase();
      if (exact ? hay === needle || aria === needle : hay.includes(needle) || aria.includes(needle)) matches.add(el);
    }
    // keep the innermost elements only
    return [...matches].filter((el) => ![...el.children].some((c) => matches.has(c)));
  }

  // ---- element facts ----
  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) {
      const first = el.getClientRects()[0];
      if (!first || first.width <= 0 || first.height <= 0) return false;
    }
    if (native.getComputedStyle(el).visibility !== 'visible') return false;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = native.getComputedStyle(n);
      if (cs.display === 'none' || parseFloat(cs.opacity) === 0) return false;
    }
    return true;
  }
  const isDisabled = (el) => !!el.disabled || el.getAttribute('aria-disabled') === 'true' || !!el.closest('fieldset:disabled');
  const rectOf = (r) => ({ x: round(r.x), y: round(r.y), width: round(r.width), height: round(r.height) });
  const closestQa = (el) => (el && el.closest ? (el.closest('[data-qa]')?.getAttribute('data-qa') ?? null) : null);

  /** Short readable name of an element: tag#id.class[data-qa=...] */
  function describe(el) {
    if (!el || !el.tagName) return String(el);
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    if (cls.length) s += `.${cls.join('.')}`;
    const qa = el.getAttribute('data-qa');
    if (qa) s += `[data-qa=${qa}]`;
    return s;
  }

  function cssPath(el) {
    const parts = [];
    for (let n = el; n && n.nodeType === 1 && n !== document.body && parts.length < 4; n = n.parentElement) {
      let part = n.tagName.toLowerCase();
      if (n.id) { parts.unshift(`${part}#${n.id}`); break; }
      const same = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : [];
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(n) + 1})`;
      parts.unshift(part);
    }
    return parts.join(' > ');
  }

  function infoOf(el) {
    const text = el.innerText ?? el.textContent ?? '';
    return {
      desc: describe(el),
      tag: el.tagName.toLowerCase(),
      qa: el.getAttribute('data-qa'),
      visible: isVisible(el),
      disabled: isDisabled(el),
      rect: rectOf(el.getBoundingClientRect()),
      text: norm(text).slice(0, 200),
    };
  }

  function pick(sel) {
    const all = findAll(sel);
    const visible = all.filter(isVisible);
    return { all, visible, el: visible[0] ?? all[0] ?? null };
  }

  const composedContains = (root, node) => {
    for (let n = node; n; n = n.parentNode || n.host) if (n === root) return true;
    return false;
  };

  function deepFromPoint(x, y) {
    let el = native.elementFromPoint(x, y);
    while (el && el.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  }

  // ---- queries ----
  api.state = (sel) => {
    const { all, visible, el } = pick(sel);
    return { count: all.length, visibleCount: visible.length, info: el ? infoOf(el) : null };
  };
  api.count = (sel) => findAll(sel).length;
  api.text = (sel) => {
    const { el } = pick(sel);
    return el ? String(el.innerText ?? el.textContent ?? '').trim() : null;
  };
  api.attr = (sel, name) => {
    const { el } = pick(sel);
    return el ? el.getAttribute(name) : null;
  };
  api.prop = (sel, name) => {
    const { el } = pick(sel);
    return el ? el[name] : null;
  };
  api.rect = (sel) => {
    const { el } = pick(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { ...rectOf(r), top: round(r.top), left: round(r.left), right: round(r.right), bottom: round(r.bottom) };
  };
  /** Rectangle in page (document) coordinates, for screenshots. */
  api.pageRect = (sel) => {
    const { el } = pick(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height };
  };
  api.focused = () => {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    return { desc: describe(el), qa: closestQa(el), tag: el.tagName.toLowerCase(), editable: !!el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName) };
  };
  api.pointAt = (x, y) => {
    const el = deepFromPoint(x, y);
    return el ? { desc: describe(el), qa: closestQa(el) } : null;
  };
  api.focus = (sel) => {
    const { el } = pick(sel);
    if (!el) return { state: 'missing' };
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    el.focus();
    const ok = document.activeElement === el || composedContains(el, document.activeElement);
    return { state: ok ? 'ok' : 'not-focusable', desc: describe(el), qa: closestQa(el), active: describe(document.activeElement) };
  };

  /**
   * Get an element ready for a real mouse or touch event: visible, enabled, scrolled into view,
   * not moving for two frames, and really receiving events at its centre.
   */
  api.prepare = async (sel, { dx = 0, dy = 0, enabled = true, scroll = true } = {}) => {
    const { el } = pick(sel);
    if (!el) return { state: 'missing' };
    if (!isVisible(el)) return { state: 'hidden', desc: describe(el) };
    if (enabled && isDisabled(el)) return { state: 'disabled', desc: describe(el) };
    if (scroll) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const before = el.getBoundingClientRect();
    await frame();
    await frame();
    if (!el.isConnected) return { state: 'detached' };
    const r = el.getBoundingClientRect();
    const moved = ['x', 'y', 'width', 'height'].some((k) => Math.abs(before[k] - r[k]) > 0.5);
    if (moved) return { state: 'moving', desc: describe(el), rect: rectOf(r) };
    if (native.getComputedStyle(el).pointerEvents === 'none') return { state: 'no-pointer-events', desc: describe(el) };
    const x = r.x + r.width / 2 + dx;
    const y = r.y + r.height / 2 + dy;
    if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) {
      return { state: 'offscreen', desc: describe(el), x, y, viewport: { width: window.innerWidth, height: window.innerHeight } };
    }
    const hit = deepFromPoint(x, y);
    if (!hit || !composedContains(el, hit)) return { state: 'obscured', desc: describe(el), blocker: describe(hit), x, y };
    return { state: 'ok', desc: describe(el), qa: closestQa(el), x, y, rect: rectOf(r) };
  };

  // ---- controls ----
  const NATIVE_OR_ROLE = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [onclick], [contenteditable=""], [contenteditable="true"], ' +
    ['button', 'tab', 'menuitem', 'switch', 'checkbox', 'slider', 'link', 'radio', 'option', 'combobox', 'menuitemcheckbox', 'menuitemradio'].map((r) => `[role="${r}"]`).join(', ');
  const IMPLICIT_ROLE = { button: 'button', a: 'link', select: 'combobox', textarea: 'textbox', summary: 'button' };

  function roleOf(el) {
    const explicit = el.getAttribute('role');
    if (explicit) return explicit.split(/\s+/)[0];
    const tag = el.tagName.toLowerCase();
    if (tag === 'input') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (['button', 'submit', 'reset', 'image'].includes(type)) return 'button';
      if (type === 'checkbox' || type === 'radio') return type;
      if (type === 'range') return 'slider';
      return 'textbox';
    }
    return IMPLICIT_ROLE[tag] || 'generic';
  }

  function accessibleName(el) {
    const aria = norm(el.getAttribute('aria-label'));
    if (aria) return aria;
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const t = norm(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
      if (t) return t;
    }
    if (el.labels && el.labels.length) {
      const t = norm([...el.labels].map((l) => l.textContent).join(' '));
      if (t) return t;
    }
    if (el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes((el.type || '').toLowerCase()) && norm(el.value)) return norm(el.value);
    const text = norm(el.innerText ?? el.textContent);
    if (text) return text;
    const img = el.querySelector('img[alt]');
    if (img && norm(img.alt)) return norm(img.alt);
    const svgTitle = el.querySelector('svg title');
    if (svgTitle && norm(svgTitle.textContent)) return norm(svgTitle.textContent);
    return norm(el.getAttribute('title') || el.getAttribute('alt') || el.getAttribute('placeholder'));
  }

  /** Every visible interactive element, with its data-qa id, role, name and size. */
  api.controls = ({ pointer = true } = {}) => {
    const out = [];
    const seen = new Set();
    const add = (el, source) => {
      if (seen.has(el)) return;
      seen.add(el);
      const r = el.getBoundingClientRect();
      const qa = el.getAttribute('data-qa');
      out.push({
        qa,
        tag: el.tagName.toLowerCase(),
        role: roleOf(el),
        name: accessibleName(el),
        rect: rectOf(r),
        ok44: r.width >= 44 && r.height >= 44,
        disabled: isDisabled(el),
        source,
        selector: qa ? `[data-qa="${qa}"]` : cssPath(el),
      });
    };
    for (const el of document.querySelectorAll(`${NATIVE_OR_ROLE}, [tabindex]`)) {
      if (!el.matches(NATIVE_OR_ROLE)) {
        const tabindex = parseInt(el.getAttribute('tabindex'), 10);
        if (!(tabindex >= 0)) continue;
      }
      if (el.closest('[inert]') || !isVisible(el)) continue;
      add(el, el.matches(NATIVE_OR_ROLE) ? 'semantic' : 'tabindex');
    }
    if (pointer) {
      // Elements that only look clickable (cursor: pointer) and have no semantics at all.
      for (const el of document.body.querySelectorAll('*')) {
        if (seen.has(el) || el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
        if (el.closest('[inert]') || el.closest(`${NATIVE_OR_ROLE}, [tabindex]`)) continue;
        if (native.getComputedStyle(el).cursor !== 'pointer') continue;
        const parent = el.parentElement;
        if (parent && native.getComputedStyle(parent).cursor === 'pointer') continue;
        if (!isVisible(el)) continue;
        add(el, 'pointer');
      }
    }
    return out;
  };

  // ---- timing ----
  const isFiniteRunning = (a) => {
    if (a.playState !== 'running' || a.timeline !== document.timeline) return false;
    const end = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().endTime : Infinity;
    return Number.isFinite(end);
  };

  /** Resolve when no finite CSS animation or transition runs and two frames have passed. */
  api.settle = async (timeout = 5000) => {
    const t0 = native.now();
    let quiet = 0;
    for (;;) {
      const running = native.getAnimations().filter(isFiniteRunning);
      if (running.length === 0) {
        if (++quiet >= 2) return { ok: true, ms: Math.round(native.now() - t0) };
      } else {
        quiet = 0;
      }
      if (native.now() - t0 > timeout) {
        return {
          ok: false,
          ms: Math.round(native.now() - t0),
          running: running.slice(0, 5).map((a) => `${a.constructor.name} ${a.animationName || a.transitionProperty || a.id || ''} on ${describe(a.effect && a.effect.target)}`.trim()),
        };
      }
      await frame();
    }
  };

  /** Count animation frames for `ms` milliseconds. */
  api.fps = (ms = 1000) => new Promise((resolve) => {
    const start = native.now();
    const deltas = [];
    let last = start;
    let frames = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      const elapsed = native.now() - start;
      const sorted = [...deltas].sort((a, b) => a - b);
      resolve({
        fps: round((frames * 1000) / Math.max(elapsed, 1)),
        frames,
        durationMs: Math.round(elapsed),
        avgFrameMs: deltas.length ? round(deltas.reduce((a, b) => a + b, 0) / deltas.length) : 0,
        p95FrameMs: sorted.length ? round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]) : 0,
        maxFrameMs: sorted.length ? round(sorted[sorted.length - 1]) : 0,
        slowFrames: deltas.filter((d) => d > 50).length,
      });
    };
    const tick = () => {
      const now = native.now();
      if (frames > 0) deltas.push(now - last);
      last = now;
      frames++;
      if (now - start >= ms) finish();
      else native.raf(tick);
    };
    native.raf(tick);
    native.setTimeout(finish, ms + 2000);
  });

  /** Wait for `n` animation frames: events that the browser delivers at frame time (wheel, touch) have run afterwards. */
  api.frames = async (n = 1) => {
    for (let i = 0; i < n; i++) await frame();
  };

  /** Wait until web fonts are loaded (never longer than `timeout`). */
  api.fontsReady = (timeout = 3000) => Promise.race([
    document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : Promise.resolve(true),
    new Promise((resolve) => native.setTimeout(() => resolve(false), timeout)),
  ]);

  Object.defineProperty(window, '__qa', { value: Object.freeze(api), enumerable: false, configurable: false, writable: false });
}

/** Source text to inject into every new document. */
export const HELPERS_SOURCE = `(${installHelpers.toString()})();`;
