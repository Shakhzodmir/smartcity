/**
 * Viewport presets (viewports.json) and custom sizes such as "1280x720@2+touch".
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QaError } from './util.mjs';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'viewports.json');

/** @returns {Record<string, {width: number, height: number, dpr: number, mobile: boolean, touch: boolean}>} */
export function loadViewports() {
  const raw = JSON.parse(readFileSync(FILE, 'utf8'));
  return Object.fromEntries(Object.entries(raw).filter(([key]) => !key.startsWith('_')));
}

/**
 * @param {string} name a preset name, or WIDTHxHEIGHT[@dpr][+mobile][+touch]
 * @param {Record<string, any>} presets
 * @returns {{name: string, width: number, height: number, dpr: number, mobile: boolean, touch: boolean}}
 */
export function resolveViewport(name, presets) {
  if (presets[name]) return { name, dpr: 1, mobile: false, touch: false, ...presets[name] };
  const m = /^(\d+)x(\d+)(?:@([\d.]+))?((?:\+\w+)*)$/.exec(name);
  if (!m) throw new QaError(`Unknown viewport "${name}". Presets: ${Object.keys(presets).join(', ')}; or WIDTHxHEIGHT[@dpr][+mobile][+touch]`);
  const flags = m[4].split('+').filter(Boolean);
  return { name, width: Number(m[1]), height: Number(m[2]), dpr: m[3] ? Number(m[3]) : 1, mobile: flags.includes('mobile'), touch: flags.includes('touch') };
}
