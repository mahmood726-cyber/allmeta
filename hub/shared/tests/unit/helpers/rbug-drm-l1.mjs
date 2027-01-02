// Shared loader for the lane-l1 pins against the dosresmeta 2.2.0 fault register: the real engine
// (shared/dose-response.js) and the real page parser (parse() cut out of dose-response-ma/index.html).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

export function loadEngine() {
  const context = vm.createContext({});
  vm.runInContext(read('shared/ma-core.js'), context);
  const anchor = '_internal: { nmmin:';
  const source = read('shared/dose-response.js');
  assert.ok(source.includes(anchor), 'engine export anchor moved');
  // Expose the two reconstructions in this VM only; the production API is unchanged.
  vm.runInContext(source.replace(anchor, '_internal: { hamlingCounts: hamlingCounts, grlCounts: grlCounts, nmmin:'), context);
  return context.AlmDoseResponse;
}

const html = read('dose-response-ma/index.html');
export function loadParse() {
  const a = html.indexOf('    function inputError('), b = html.indexOf('    function syncControls(');
  assert.ok(a > 0 && b > a, 'page parser anchors moved');
  const context = vm.createContext({ window: {}, cov: 'gl' });
  vm.runInContext('function $(id) { return { value: cov }; }\n' + html.slice(a, b), context);
  // (text, covariance, useMod) -> plain studies [{id, rows, mod}]; throws the page's own input errors
  return (text, covariance = 'gl', useMod = false) => { context.cov = covariance; return JSON.parse(JSON.stringify(context.parse(text, useMod))); };
}

// The page's built-in example (dosresmeta::alcohol_cvd, 6 studies, 25 rows), as CSV lines.
export const EXAMPLE = [...html.match(/var EXAMPLE = \[([\s\S]*?)\]\.join/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((l) => l[0] !== '#');
assert.equal(EXAMPLE.length, 25);

export const cells = (line) => line.split(',').map((c) => c.trim());
export const edit = (lines, i, f) => lines.map((l, j) => { if (j !== i) return l; const p = cells(l); f(p); return p.join(', '); });

export function lcg(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
export function shuffled(a, seed) { const r = lcg(seed); a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
