// shared/ma-core.js tau2ML returns the global maximum of the ML profile likelihood (Codex review of #885).
// R reference: metafor 4.8.0, R 4.5.1 (webR), rma(yi, sei = sei, method = "ML", control = list(threshold = 1e-12,
// maxiter = 10000)); Codex reports the same with metafor 5.2-1. The same commit is on every PR whose panel offers ML.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const C = createRequire(import.meta.url)('../../../../shared/ma-core.js');
const yi = [4.9, -3.3, -3.5, -4.3], vi = [2.23, 0.092, 0.206, 0.025].map((s) => s * s);
function ll(y, v, t) {
  let sw = 0, swy = 0, sl = 0;
  for (let i = 0; i < y.length; i++) { const w = 1 / (v[i] + t); sw += w; swy += w * y[i]; sl += Math.log(v[i] + t); }
  const mu = swy / sw; let q = 0;
  for (let i = 0; i < y.length; i++) q += (y[i] - mu) ** 2 / (v[i] + t);
  return -0.5 * (sl + q) - 0.5 * y.length * Math.log(2 * Math.PI);
}

test('ML tau^2 on the Codex case is metafor\'s 6.3525 (logLik -10.461), not the lower mode 0.289 (-10.593)', () => {
  const t = C.tau2ML(yi, vi);
  assert.ok(Math.abs(t - 6.3524626481271129) / 6.3524626481271129 < 1e-9, `tau2 ${t}`);
  assert.ok(Math.abs(ll(yi, vi, t) - -10.460743149876709) < 1e-9);
});

test('ML tau^2 reaches the global maximum on 3000 two-mode inputs', () => {
  let seed = 11, lower = 0;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let it = 0; it < 3000; it++) {
    const k = 3 + Math.floor(rnd() * 5), y = [], v = [];
    for (let i = 0; i < k; i++) {
      if (i === 0) { y.push(3 + rnd() * 6); v.push((rnd() * 3 + 0.5) ** 2); } else { y.push(-3 - rnd() * 1.5); v.push((0.01 + rnd() * 0.25) ** 2); }
    }
    const R2 = (Math.max(...y) - Math.min(...y)) ** 2;
    let gl = ll(y, v, 0);
    for (let j = 0; j <= 3000; j++) gl = Math.max(gl, ll(y, v, R2 * 10 ** (-12 + 12 * j / 3000)));
    const t = C.tau2ML(y, v);
    assert.ok(Number.isFinite(t) && t >= 0, `tau2ML must be finite and >= 0, got ${t}`);
    if (ll(y, v, t) < gl - 1e-9 * Math.max(1, Math.abs(gl))) lower++;
  }
  assert.equal(lower, 0);
});

// Codex review of #896: a variance of 1e200 overflowed the squared weights; the search hit its evaluation cap and
// returned 7.033 with no warning. The study with vi 1e200 has no weight, so the answer is the k = 3 fit, 7.4953.
test('ML tau^2 with one variance of 1e200 is the global maximum, not an unfinished search', () => {
  const y4 = [5.36, -3.07, -4.26, 0], v4 = [8.39, 0.0131, 0.0262, 1e200];
  const t = C.tau2ML(y4, v4), t3 = C.tau2ML(y4.slice(0, 3), v4.slice(0, 3));
  let best = -Infinity, arg = NaN;
  for (let j = 0; j <= 200000; j++) { const g = 20 * j / 200000, l = ll(y4.slice(0, 3), v4.slice(0, 3), g); if (l > best) { best = l; arg = g; } }
  assert.ok(Math.abs(t - 7.4953) < 1e-3, `tau2 ${t}`);
  assert.ok(Math.abs(t - t3) < 1e-9 * t3, `k = 4 ${t} vs k = 3 ${t3}`);
  assert.ok(Math.abs(t - arg) < 1e-3, `grid argmax ${arg}`);
});

test('ML tau^2 refuses (NaN) rather than return an uncertified value when the likelihood cannot be evaluated', () => {
  // range^2 / min(vi) overflows double precision: no certified search is possible.
  assert.ok(Number.isNaN(C.tau2ML([0, 3, 1e100], [1e-120, 1, 1])));
  // ordinary extreme spreads (variances 1e-100 .. 1e100, effects 1e-10 .. 1e10) still resolve
  let seed = 9; const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let it = 0; it < 500; it++) {
    const k = 3 + Math.floor(r() * 8), y = [], v = [];
    for (let i = 0; i < k; i++) { y.push((r() - 0.5) * 10 ** (r() * 20 - 10)); v.push(10 ** (r() * 200 - 100)); }
    const t = C.tau2ML(y, v);
    assert.ok(Number.isFinite(t) && t >= 0, JSON.stringify([y, v, t]));
  }
});
