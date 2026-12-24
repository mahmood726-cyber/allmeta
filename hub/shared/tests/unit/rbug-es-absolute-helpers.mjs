// Helpers for the rbug-es-absolute-* pins: pull named top-level functions out of a page's inline script.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
export const root = new URL('../../../../', import.meta.url);
export const read = (rel) => readFileSync(new URL(rel, root), 'utf8');
// Source text of `function name(...) {...}` by brace matching (strings and comments are skipped).
export function fnSource(src, name) {
  const start = src.search(new RegExp('function\\s+' + name + '\\s*\\('));
  if (start < 0) throw new Error('function not found: ' + name);
  let i = src.indexOf('{', src.indexOf(')', start)), depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === '`') { const q = c; i++; while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++; } continue; }
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('unbalanced function: ' + name);
}
export function load(src, names, extra = '') {
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(extra + names.map((n) => fnSource(src, n)).join('\n') + '\n' + names.map((n) => 'this.' + n + ' = ' + n + ';').join('\n'), ctx);
  return ctx;
}
