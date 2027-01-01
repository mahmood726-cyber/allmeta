// Helpers for the property-based / metamorphic self-checks (selfcheck-*.test.mjs).
// A self-check does not need R: it states something that must hold whatever the data are
// (study order does not matter; flipping every effect flips the estimate; two independent ways of
// fitting the same model agree) and tries it on many generated data sets.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const req = createRequire(import.meta.url);
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
export const load = (f) => req(path.join(root, 'shared', f));
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
export function dataset(seed, k, het = 0.3) { const r = rng(seed), yi = [], vi = []; for (let i = 0; i < k; i++) { const v = 0.01 + 0.3 * r() * r(); vi.push(v); yi.push(0.2 + Math.sqrt(het * het + v) * gauss(r)); } return { yi, vi }; }
export function perm(n, seed) { const r = rng(seed), a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const pick = (a, p) => p.map((i) => a[i]);
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(1e-12, Math.abs(a), Math.abs(b)));
// Collects disagreements instead of stopping at the first one; call done() to fail with the full list.
export function collector() {
  const faults = [];
  return {
    faults,
    ok(name, cond, detail) { if (!cond) faults.push(name + ': ' + detail); },
    same(name, a, b, keys, tol = 1e-8, abs = 1e-10) {
      for (const k of keys) { const x = a[k], y = b[k]; if (x == null && y == null) continue;
        if (typeof x !== 'number' || typeof y !== 'number') { if (x !== y) faults.push(`${name} ${k}: ${x} vs ${y}`); continue; }
        if (Number.isNaN(x) && Number.isNaN(y)) continue;
        if (!(Math.abs(x - y) <= abs || rel(x, y) <= tol)) faults.push(`${name} ${k}: ${x} vs ${y}`); }
    },
    done(assert) { assert.equal(faults.length, 0, faults.length + ' fault(s):\n' + faults.slice(0, 20).join('\n')); },
  };
}
