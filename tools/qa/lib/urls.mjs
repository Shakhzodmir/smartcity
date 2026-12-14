/**
 * Turn the url of a scenario into something the browser can open.
 *
 *   "index.html?qa=1#top"                      -> file:///C:/.../index.html?qa=1#top
 *   "docs/한글 폴더/a b.html?x=1 2"              -> percent-encoded file URL (spaces, Korean letters survive)
 *   same with an `origin`                      -> http://127.0.0.1:PORT/docs/%ED%95%9C.../a%20b.html?x=1%202
 *   "https://example.test/", "about:blank", ... -> unchanged
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { QaError } from './util.mjs';

const ABSOLUTE_SCHEME = /^(https?|file|about|data|blob|chrome|edge|chrome-error):/i;

/** Split "path?query#hash" into its three parts (the parts keep their ? and #). */
export function splitUrl(spec) {
  const hashAt = spec.indexOf('#');
  const hash = hashAt >= 0 ? spec.slice(hashAt) : '';
  const rest = hashAt >= 0 ? spec.slice(0, hashAt) : spec;
  const queryAt = rest.indexOf('?');
  return { pathPart: queryAt >= 0 ? rest.slice(0, queryAt) : rest, query: queryAt >= 0 ? rest.slice(queryAt) : '', hash };
}

/**
 * @param {string} spec url or project-relative path of a scenario
 * @param {{root: string, origin?: string | null}} ctx `root` is the project folder; `origin` is the static server (http://127.0.0.1:port) or null for file URLs
 * @returns {string}
 */
export function buildUrl(spec, { root, origin = null }) {
  if (typeof spec !== 'string' || !spec.trim()) throw new QaError('The scenario has no url');
  if (ABSOLUTE_SCHEME.test(spec)) return spec;
  const { pathPart, query, hash } = splitUrl(spec.trim());
  const isDrivePath = /^[a-z]:[\\/]/i.test(pathPart);
  const abs = isDrivePath ? path.resolve(pathPart) : path.resolve(root, pathPart.replace(/^[\\/]+/, ''));
  let url;
  if (origin) {
    const rel = path.relative(root, abs);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new QaError(`"${spec}" is outside the project folder, so --http cannot serve it`);
    }
    const encoded = rel.split(path.sep).filter(Boolean).map(encodeURIComponent).join('/');
    url = new URL(`${origin}/${encoded}`);
  } else {
    url = pathToFileURL(abs);
  }
  if (query) url.search = query;
  if (hash) url.hash = hash;
  return url.href;
}
