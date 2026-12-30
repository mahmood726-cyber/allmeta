// Offline statistical-rule audit: execute checked-in source, never a copied implementation.
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
export const root = new URL('../../../../../', import.meta.url);
export const require = createRequire(import.meta.url);
export const core = require('../../../../../shared/ma-core.js');
export const tail = require('../../../../../shared/upper-tail.js');
export const read = file => fs.readFileSync(new URL(file, root), 'utf8');
export const moduleAt = file => require(fileURLToPath(new URL(file, root)));
export function context(extra = {}) {
  const c = vm.createContext({ console: { log() {}, warn() {}, error() {}, info() {} },
    setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {}, performance,
    document: { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } },
    AlmMaCore: core, AlmTail: tail, ...extra });
  c.window = c; c.self = c; c.globalThis = c;
  return c;
}
export function load(files, expose, extra) {
  const c = context(extra);
  for (const file of files) vm.runInContext(read(file), c, { filename: file, timeout: 10000 });
  return vm.runInContext('({' + expose.join(',') + '})', c);
}
// Extract the actual named function or object/class method. Compile candidates to avoid
// mistaking braces in strings/comments for a function boundary. No body replacements.
export function extract(file, name, { method = false, arrow = false, occurrence = 0 } = {}) {
  const src = read(file);
  const re = new RegExp(method ? '\\b' + name + '\\s*(?::\\s*function\\s*)?\\([^)]*\\)\\s*\\{'
    : arrow ? '\\b' + name + '\\s*:\\s*\\('
    : '\\bfunction\\s+' + name + '\\s*\\(', 'g');
  let match;
  for (let i = 0; i <= occurrence; i++) { match = re.exec(src); if (!match) throw Error(file + ': missing ' + name); }
  const start = match.index, p = src.indexOf('(', start);
  for (let end = src.indexOf('}', p); end >= 0; end = src.indexOf('}', end + 1)) {
    const body = src.slice(start, end + 1);
    const expression = method ? '({' + body + '}).' + name
      : arrow ? '(' + src.slice(p, end + 1) + ')' : '(' + body + ')';
    try { new vm.Script(expression); return { expression, line: src.slice(0, start).split('\n').length }; } catch {}
  }
  throw Error(file + ': cannot extract ' + name);
}
export function functions(file, names, extra = {}) {
  const c = context(extra);
  for (const spec of names) {
    const [name, opts] = Array.isArray(spec) ? spec : [spec, {}];
    c[name] = vm.runInContext(extract(file, name, opts).expression, c, { filename: file });
  }
  return c;
}
export const y = [0.1, 0.2, 0.3];
export const v = [1, 1, 1];
export const studies = y.map((yi, i) => ({ label: 'synthetic-' + i, yi, vi: v[i] }));
// Closed-form t(.975,2), independent of every engine's quantile implementation.
export const t2 = Math.SQRT2 * 0.95 / Math.sqrt(1 - 0.95 ** 2);
export const floorUpper = 0.2 + t2 / Math.sqrt(3);
export function piUpper(mu, se, tau2, k) { return k < 2 ? null : mu + core._qt(.975, k - 1) * Math.sqrt(se * se + tau2); }
