/**
 * Real input events (mouse, touch, keyboard) sent through the DevTools Input domain.
 * The methods in `inputMethods` are mixed into the Page class and use `this` as the page.
 */
import { QaError, deferred, sleep, withTimeout } from './util.mjs';

const MODIFIER_BITS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
const BUTTON_BITS = { left: 1, right: 2, middle: 4 };

const NAMED_KEYS = {
  Enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  Escape: { key: 'Escape', code: 'Escape', vk: 27 },
  Tab: { key: 'Tab', code: 'Tab', vk: 9 },
  Space: { key: ' ', code: 'Space', vk: 32, text: ' ' },
  Backspace: { key: 'Backspace', code: 'Backspace', vk: 8 },
  Delete: { key: 'Delete', code: 'Delete', vk: 46 },
  Insert: { key: 'Insert', code: 'Insert', vk: 45 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  Home: { key: 'Home', code: 'Home', vk: 36 },
  End: { key: 'End', code: 'End', vk: 35 },
  PageUp: { key: 'PageUp', code: 'PageUp', vk: 33 },
  PageDown: { key: 'PageDown', code: 'PageDown', vk: 34 },
  ContextMenu: { key: 'ContextMenu', code: 'ContextMenu', vk: 93 },
  Shift: { key: 'Shift', code: 'ShiftLeft', vk: 16, location: 1 },
  Control: { key: 'Control', code: 'ControlLeft', vk: 17, location: 1 },
  Alt: { key: 'Alt', code: 'AltLeft', vk: 18, location: 1 },
  Meta: { key: 'Meta', code: 'MetaLeft', vk: 91, location: 1 },
};
for (let i = 1; i <= 12; i++) NAMED_KEYS[`F${i}`] = { key: `F${i}`, code: `F${i}`, vk: 111 + i };

const KEY_ALIASES = {
  esc: 'Escape', return: 'Enter', ctrl: 'Control', cmd: 'Meta', command: 'Meta', win: 'Meta', option: 'Alt',
  del: 'Delete', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
  pgup: 'PageUp', pgdn: 'PageDown', spacebar: 'Space', ' ': 'Space',
};

/** US-layout punctuation: character -> [code, virtual key code, needs Shift] */
const SYMBOLS = {
  '`': ['Backquote', 192, false], '~': ['Backquote', 192, true], '-': ['Minus', 189, false], _: ['Minus', 189, true],
  '=': ['Equal', 187, false], '+': ['Equal', 187, true], '[': ['BracketLeft', 219, false], '{': ['BracketLeft', 219, true],
  ']': ['BracketRight', 221, false], '}': ['BracketRight', 221, true], '\\': ['Backslash', 220, false], '|': ['Backslash', 220, true],
  ';': ['Semicolon', 186, false], ':': ['Semicolon', 186, true], "'": ['Quote', 222, false], '"': ['Quote', 222, true],
  ',': ['Comma', 188, false], '<': ['Comma', 188, true], '.': ['Period', 190, false], '>': ['Period', 190, true],
  '/': ['Slash', 191, false], '?': ['Slash', 191, true],
  '!': ['Digit1', 49, true], '@': ['Digit2', 50, true], '#': ['Digit3', 51, true], $: ['Digit4', 52, true], '%': ['Digit5', 53, true],
  '^': ['Digit6', 54, true], '&': ['Digit7', 55, true], '*': ['Digit8', 56, true], '(': ['Digit9', 57, true], ')': ['Digit0', 48, true],
};

/**
 * Key description for a key name ("Enter", "ArrowLeft", "F5") or one character ("k", "?", "7").
 * @returns {{key: string, code: string, vk: number, text?: string, location?: number, shift?: boolean}}
 */
export function keyInfo(name) {
  const named = NAMED_KEYS[name] ?? NAMED_KEYS[KEY_ALIASES[String(name).toLowerCase()]];
  if (named) return named;
  const ch = String(name);
  if ([...ch].length !== 1) {
    throw new QaError(`Unknown key "${name}". Use a name such as Enter, Escape, Tab, Space, ArrowLeft, Home, Delete, F5, or a single character.`);
  }
  if (/[a-z]/i.test(ch)) return { key: ch, code: `Key${ch.toUpperCase()}`, vk: ch.toUpperCase().charCodeAt(0), text: ch, shift: ch !== ch.toLowerCase() };
  if (/[0-9]/.test(ch)) return { key: ch, code: `Digit${ch}`, vk: ch.charCodeAt(0), text: ch };
  if (SYMBOLS[ch]) return { key: ch, code: SYMBOLS[ch][0], vk: SYMBOLS[ch][1], text: ch, shift: SYMBOLS[ch][2] };
  return { key: ch, code: '', vk: 0, text: ch };
}

/** Split "Control+Shift+P" into modifiers and the final key. */
export function parseCombo(combo, extraModifiers = []) {
  const raw = String(combo);
  let parts = raw === '+' ? ['+'] : raw.split('+');
  if (parts.length > 1 && parts[parts.length - 1] === '') parts = [...parts.slice(0, -2), '+'];
  const key = parts.pop();
  const names = [...extraModifiers, ...parts].map((m) => {
    const info = keyInfo(m);
    if (!MODIFIER_BITS[info.key]) throw new QaError(`"${m}" is not a modifier key (use Control, Shift, Alt or Meta)`);
    return info.key;
  });
  return { modifiers: [...new Set(names)], key };
}

/** Where to act: [x, y], a selector, or {selector, dx, dy}. */
async function resolvePoint(page, spec, opts) {
  if (Array.isArray(spec)) return { x: spec[0], y: spec[1], qa: null, fromSelector: false };
  const o = typeof spec === 'object' ? spec : { selector: spec };
  const p = await page._actionPoint(opts.op, o.selector, { ...opts, dx: o.dx ?? 0, dy: o.dy ?? 0 });
  return { ...p, fromSelector: true };
}

/** @this {import('./page.mjs').Page} */
export const inputMethods = {
  /**
   * Real mouse click at the centre of the element (after scrolling it into view and checking
   * that nothing covers it). Options: dx, dy, button, clickCount, delay, modifiers, force, timeout.
   */
  async click(selector, opts = {}) {
    const p = await this._actionPoint('click', selector, opts);
    await this._mouseClick(p.x, p.y, { ...opts, clickCount: opts.clickCount ?? 1 });
    this._markExercised(p.qa);
    await this._afterAction();
    return { x: p.x, y: p.y, qa: p.qa };
  },

  /** Double click. */
  async dblclick(selector, opts = {}) {
    const p = await this._actionPoint('dblclick', selector, opts);
    await this._mouseClick(p.x, p.y, { ...opts, clickCount: 2 });
    this._markExercised(p.qa);
    await this._afterAction();
    return { x: p.x, y: p.y, qa: p.qa };
  },

  /** Move the mouse over the element (hover styles, tooltips). Does not require it to be enabled. */
  async hover(selector, opts = {}) {
    const p = await this._actionPoint('hover', selector, { ...opts, enabled: false });
    await this._mouseMove(p.x, p.y);
    await this._afterAction();
    return { x: p.x, y: p.y, qa: p.qa };
  },

  /** Touch tap. Needs a touch page (touch:true). */
  async tap(selector, opts = {}) {
    if (!this.touch) {
      throw this.fail('tap', selector, 'this page has no touch support. Create it with touch:true (the phone and tablet viewports do), or use click() / activate().');
    }
    const p = await this._actionPoint('tap', selector, opts);
    await this._touch('touchStart', [{ x: p.x, y: p.y }]);
    await sleep(opts.delay ?? 40);
    await this._touch('touchEnd', []);
    this._markExercised(p.qa);
    await this._afterAction();
    return { x: p.x, y: p.y, qa: p.qa };
  },

  /** tap() on touch pages, click() otherwise: one scenario for every viewport. */
  activate(selector, opts = {}) {
    return this.touch ? this.tap(selector, opts) : this.click(selector, opts);
  },

  /**
   * Focus an input and type text. ASCII characters are sent as key events; other characters
   * (Korean, emoji, ...) are inserted with Input.insertText (no IME composition events).
   * Options: clear (replace the current content), delay (ms between characters), enter, timeout.
   */
  async type(selector, text, opts = {}) {
    const f = await this._focusElement('type', selector, opts);
    if (opts.clear) {
      await this.eval('(() => { const e = document.activeElement; if (e && e.select) e.select(); else document.execCommand("selectAll"); })()');
      await this.press('Backspace');
    }
    let run = '';
    const flush = async () => {
      if (run) await this.send('Input.insertText', { text: run });
      run = '';
    };
    for (const ch of String(text)) {
      const ascii = ch.codePointAt(0) >= 0x20 && ch.codePointAt(0) <= 0x7e;
      if (ch === '\n' || ch === '\t') {
        await flush();
        await this.press(ch === '\n' ? 'Enter' : 'Tab');
      } else if (ascii) {
        await flush();
        await this._typeChar(ch);
      } else {
        run += ch;
        continue;
      }
      if (opts.delay) await sleep(opts.delay);
    }
    await flush();
    if (opts.enter) await this.press('Enter');
    this._markExercised(f.qa);
    await this._afterAction();
  },

  /** Focus an element without clicking it. */
  async focus(selector, opts = {}) {
    await this._focusElement('focus', selector, opts);
    await this._afterAction();
  },

  /**
   * Press a key or chord on the focused element: press("Enter"), press("Escape"),
   * press("k", {modifiers: ["Control"]}) or press("Control+Shift+P").
   */
  async press(key, { modifiers = [], delay = 0 } = {}) {
    const combo = parseCombo(key, modifiers);
    const info = keyInfo(combo.key);
    let mask = 0;
    for (const m of combo.modifiers) {
      mask |= MODIFIER_BITS[m];
      await this._keyEvent('down', NAMED_KEYS[m], mask);
    }
    const shifted = mask & MODIFIER_BITS.Shift && /^[a-z]$/.test(info.key) ? keyInfo(info.key.toUpperCase()) : info;
    await this._keyEvent('down', shifted, mask);
    if (delay) await sleep(delay);
    await this._keyEvent('up', shifted, mask);
    for (const m of [...combo.modifiers].reverse()) {
      mask &= ~MODIFIER_BITS[m];
      await this._keyEvent('up', NAMED_KEYS[m], mask);
    }
    if (combo.key === 'Enter' || combo.key === 'Space' || combo.key === ' ') {
      const focused = await this.call('focused').catch(() => null);
      this._markExercised(focused?.qa);
    }
    await this._afterAction();
  },

  /**
   * Swipe or drag from one point to another with real events. `from` / `to` are [x, y],
   * a selector, or {selector, dx, dy}. Uses touch events on touch pages (override with touch:false).
   * Options: steps (default 12), durationMs (default 240), touch, timeout.
   */
  async swipe({ from, to, steps = 12, durationMs = 240, touch = this.touch, timeout } = {}) {
    if (!from || !to) throw this.fail('swipe', '', 'both from and to are required');
    if (touch && !this.touch) throw this.fail('swipe', '', 'touch swipe needs a touch page (touch:true); pass touch:false for a mouse drag');
    const a = await resolvePoint(this, from, { op: 'swipe', timeout, enabled: false });
    const b = await resolvePoint(this, to, { op: 'swipe', timeout, enabled: false, scroll: false });
    const pause = Math.max(0, Math.round(durationMs / steps));
    const at = (i) => ({ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps });
    if (touch) {
      await this._touch('touchStart', [at(0)]);
      for (let i = 1; i <= steps; i++) {
        await sleep(pause);
        await this._touch('touchMove', [at(i)]);
      }
      await this._touch('touchEnd', []);
    } else {
      await this._mouseMove(a.x, a.y);
      await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', buttons: 1, clickCount: 1 });
      this.mouse.buttons = 1;
      for (let i = 1; i <= steps; i++) {
        await sleep(pause);
        const p = at(i);
        await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'left', buttons: 1 });
        this.mouse.x = p.x;
        this.mouse.y = p.y;
      }
      await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', buttons: 0, clickCount: 1 });
      this.mouse.buttons = 0;
    }
    this._markExercised(a.qa ?? (await this.call('pointAt', a.x, a.y).catch(() => null))?.qa);
    await this._afterAction();
  },

  /**
   * Mouse drag. With html5:true the browser's own drag-and-drop for draggable="true"
   * elements is driven (dragenter / dragover / drop), otherwise it is a plain mouse swipe.
   */
  async drag(from, to, opts = {}) {
    if (!opts.html5) return this.swipe({ ...opts, from, to, touch: false });
    const a = await resolvePoint(this, from, { op: 'drag', timeout: opts.timeout, enabled: false });
    const b = await resolvePoint(this, to, { op: 'drag', timeout: opts.timeout, enabled: false, scroll: false });
    const intercepted = deferred();
    const off = this.conn.on('Input.dragIntercepted', (params, sessionId) => {
      if (sessionId === this.sessionId) intercepted.resolve(params.data);
    });
    try {
      await this.send('Input.setInterceptDrags', { enabled: true });
      await this._mouseMove(a.x, a.y);
      await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', buttons: 1, clickCount: 1 });
      const steps = opts.steps ?? 8;
      for (let i = 1; i <= steps; i++) {
        const x = a.x + ((b.x - a.x) * i) / steps;
        const y = a.y + ((b.y - a.y) * i) / steps;
        await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
      }
      const data = await withTimeout(intercepted.promise, 3000, `drag(html5): the browser did not start a drag at ${a.x},${a.y} (is the element draggable="true"?)`);
      await this.send('Input.dispatchDragEvent', { type: 'dragEnter', x: b.x, y: b.y, data });
      await this.send('Input.dispatchDragEvent', { type: 'dragOver', x: b.x, y: b.y, data });
      await sleep(50);
      await this.send('Input.dispatchDragEvent', { type: 'drop', x: b.x, y: b.y, data });
      await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', buttons: 0, clickCount: 1 });
      this.mouse.x = b.x;
      this.mouse.y = b.y;
      this._markExercised(a.qa);
      await this._afterAction();
    } finally {
      off();
      await this.send('Input.setInterceptDrags', { enabled: false }).catch(() => {});
    }
  },

  /** Mouse wheel over an element or point. wheel(target, {dx, dy}); target defaults to the mouse position. */
  async wheel(target, { dx = 0, dy = 0, timeout } = {}) {
    let x = this.mouse.x;
    let y = this.mouse.y;
    let picked = null;
    if (target !== undefined && target !== null) {
      picked = await resolvePoint(this, target, { op: 'wheel', timeout, enabled: false });
      ({ x, y } = picked);
    }
    await this._mouseMove(x, y);
    // DevTools wheel deltas are in device pixels; the page sees CSS pixels, so scale up by the pixel ratio.
    const scale = this.options.dpr || 1;
    await this.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: dx * scale, deltaY: dy * scale });
    if (target !== undefined && target !== null) this._markExercised(picked?.qa);
    await this._afterAction(2); // wheel events reach the page at frame time
  },

  // ---------------------------------------------------------------- internals

  /** Wait until the element can receive a real pointer event, then return where. */
  async _actionPoint(op, selector, { dx = 0, dy = 0, timeout = this.timeout, force = false, enabled = true, scroll = true } = {}) {
    const deadline = Date.now() + timeout;
    const reasons = {
      missing: () => 'no element matches',
      hidden: (r) => `<${r.desc}> is not visible`,
      disabled: (r) => `<${r.desc}> is disabled`,
      detached: () => 'the element was removed from the page while clicking',
      moving: (r) => `<${r.desc}> keeps moving (an animation? call settle() first)`,
      'no-pointer-events': (r) => `<${r.desc}> has pointer-events: none`,
      offscreen: (r) => `the point ${Math.round(r.x)},${Math.round(r.y)} of <${r.desc}> is outside the ${r.viewport.width}x${r.viewport.height} viewport`,
      obscured: (r) => `obscured by <${r.blocker}> at ${Math.round(r.x)},${Math.round(r.y)} (target <${r.desc}>)`,
    };
    for (;;) {
      const left = deadline - Date.now();
      let r;
      try {
        r = await this._callT(Math.max(2000, left), 'prepare', selector, { dx, dy, enabled, scroll });
      } catch (err) {
        if (!this.isTransientPageError(err) || left <= 0) throw this.fail(op, selector, err.message);
        r = { state: 'detached' };
      }
      if (r.state === 'ok') return r;
      if (force && r.x !== undefined) return { ...r, qa: r.qa ?? null };
      if (left <= 0) {
        throw this.fail(op, selector, `${(reasons[r.state] || (() => r.state))(r)} (waited ${timeout} ms)`);
      }
      await sleep(60);
    }
  },

  async _focusElement(op, selector, { timeout = this.timeout } = {}) {
    const deadline = Date.now() + timeout;
    for (;;) {
      let r;
      try {
        r = await this._callT(Math.max(2000, deadline - Date.now()), 'prepare', selector, { enabled: true, scroll: true });
      } catch (err) {
        if (!this.isTransientPageError(err)) throw this.fail(op, selector, err.message);
        r = { state: 'detached' };
      }
      if (['ok', 'obscured', 'offscreen'].includes(r.state)) {
        const f = await this.call('focus', selector);
        if (f.state === 'ok') return f;
        if (Date.now() > deadline) throw this.fail(op, selector, `<${f.desc}> cannot receive keyboard focus (active element is <${f.active}>)`);
      } else if (Date.now() > deadline) {
        throw this.fail(op, selector, r.state === 'missing' ? 'no element matches' : `element is ${r.state} (waited ${timeout} ms)`);
      }
      await sleep(60);
    }
  },

  async _mouseMove(x, y, modifiers = 0) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: this.mouse.buttons, modifiers });
    this.mouse.x = x;
    this.mouse.y = y;
  },

  async _mouseClick(x, y, { button = 'left', clickCount = 1, delay = 20, modifiers = [] } = {}) {
    const mask = modifiers.reduce((m, name) => m | (MODIFIER_BITS[keyInfo(name).key] || 0), 0);
    await this._mouseMove(x, y, mask);
    for (let i = 1; i <= clickCount; i++) {
      await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons: BUTTON_BITS[button], clickCount: i, modifiers: mask });
      if (delay) await sleep(delay);
      await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: i, modifiers: mask });
    }
  },

  async _touch(type, points) {
    await this.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id, radiusX: 1, radiusY: 1, force: 1 })),
    });
  },

  async _keyEvent(direction, info, modifiers) {
    const text = direction === 'down' && info.text && !(modifiers & (MODIFIER_BITS.Alt | MODIFIER_BITS.Control | MODIFIER_BITS.Meta)) ? info.text : undefined;
    await this.send('Input.dispatchKeyEvent', {
      type: direction === 'up' ? 'keyUp' : text ? 'keyDown' : 'rawKeyDown',
      modifiers,
      key: info.key,
      code: info.code,
      windowsVirtualKeyCode: info.vk,
      nativeVirtualKeyCode: info.vk,
      text,
      unmodifiedText: text,
      location: info.location,
    });
  },

  /** One typed ASCII character: Shift is held for capitals and shifted symbols. */
  async _typeChar(ch) {
    const info = keyInfo(ch);
    const modifiers = info.shift ? MODIFIER_BITS.Shift : 0;
    await this._keyEvent('down', info, modifiers);
    await this._keyEvent('up', info, modifiers);
  },

  _markExercised(qa) {
    if (qa) this.exercised.add(qa);
  },

  /** Tell the test context that the page may look different now (it records the visible controls). */
  async _afterAction(frames = 1) {
    try {
      await this._callT(3000, 'frames', frames).catch(() => {});
      await this.afterAction?.();
    } catch { /* bookkeeping must never fail an action */ }
  },
};
