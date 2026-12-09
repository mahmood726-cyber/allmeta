// Codex review of #885 (influence radial/Baujat, head 64f66683):
// 1. ML tau^2 stopped at a lower local maximum of the profile likelihood, so the panel's CI was wrong. The
//    estimator is shared/ma-core.js tau2ML, used by every page that offers ML.
// 2. The Baujat axis tick loop never ended when the axis range was about one float step.
// R reference for (1): metafor 4.8.0, R 4.5.1 (webR), rma(yi, sei = sei, method = "ML",
// control = list(threshold = 1e-12, maxiter = 10000)); Codex reports the same with metafor 5.2-1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const C = require('../../../../shared/ma-core.js');
globalThis.AlmMaCore = C;
const R = require('../../../../influence/radial-re.js');
const radialPath = fileURLToPath(new URL('../../../../influence/radial-re.js', import.meta.url));

const yi = [4.9, -3.3, -3.5, -4.3], sei = [2.23, 0.092, 0.206, 0.025], vi = sei.map((s) => s * s);
const METAFOR = { tau2: 6.3524626481271129, ll: -10.460743149876709, est: -2.3427790313805095, se: 1.3371593807904945,
  lb: -4.9635632593197583, ub: 0.27800519655873934, llAtOldTau2: -10.592790437820565 };
// Profile ML log-likelihood, metafor's logLik() for method = "ML" (constant -k/2 log(2 pi) included).
function ll(y, v, t) {
  let sw = 0, swy = 0, sl = 0;
  for (let i = 0; i < y.length; i++) { const w = 1 / (v[i] + t); sw += w; swy += w * y[i]; sl += Math.log(v[i] + t); }
  const mu = swy / sw; let q = 0;
  for (let i = 0; i < y.length; i++) q += (y[i] - mu) ** 2 / (v[i] + t);
  return -0.5 * (sl + q) - 0.5 * y.length * Math.log(2 * Math.PI);
}
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

test('Codex case: ML tau^2 is the global maximum metafor finds, not the lower mode at 0.289', () => {
  const t = C.tau2ML(yi, vi);
  assert.ok(rel(t, METAFOR.tau2) < 1e-9, `tau2 ${t} vs metafor ${METAFOR.tau2}`);
  assert.ok(Math.abs(ll(yi, vi, t) - METAFOR.ll) < 1e-9, `logLik ${ll(yi, vi, t)} vs ${METAFOR.ll}`);
  assert.ok(Math.abs(ll(yi, vi, 0.2890149767137188) - METAFOR.llAtOldTau2) < 1e-9, 'the old estimate is the lower mode R reports');
});

test('Codex case through the panel: ML estimate and CI equal metafor (CI was [-4.168, -2.930])', () => {
  const rows = yi.map((y, i) => ({ yi: y, vi: vi[i], te: y, se: sei[i], label: 'S' + (i + 1) }));
  const r = R.radial(rows, { model: 'ML', level: 95 });
  assert.ok(rel(r.tau2, METAFOR.tau2) < 1e-9, `panel tau2 ${r.tau2}`);
  assert.ok(rel(r.beta, METAFOR.est) < 1e-9, `panel estimate ${r.beta}`);
  assert.ok(rel(r.ci_lb, METAFOR.lb) < 1e-8 && rel(r.ci_ub, METAFOR.ub) < 1e-8, `panel CI [${r.ci_lb}, ${r.ci_ub}]`);
});

test('ML tau^2 reaches the global maximum on 3000 two-mode inputs (one imprecise outlier against precise studies)', () => {
  let seed = 11;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let lower = 0;
  for (let it = 0; it < 3000; it++) {
    const k = 3 + Math.floor(rnd() * 5), y = [], v = [];
    for (let i = 0; i < k; i++) {
      if (i === 0) { y.push(3 + rnd() * 6); v.push((rnd() * 3 + 0.5) ** 2); } else { y.push(-3 - rnd() * 1.5); v.push((0.01 + rnd() * 0.25) ** 2); }
    }
    const R2 = (Math.max(...y) - Math.min(...y)) ** 2;
    let gl = ll(y, v, 0);
    for (let j = 0; j <= 3000; j++) gl = Math.max(gl, ll(y, v, R2 * 10 ** (-12 + 12 * j / 3000)));
    if (ll(y, v, C.tau2ML(y, v)) < gl - 1e-9 * Math.max(1, Math.abs(gl))) lower++;
  }
  assert.equal(lower, 0, 'inputs where the returned tau2 is below the best grid likelihood');
});

test('Baujat axis ticks end when the axis range is about one float step', () => {
  const code = `const M = require(${JSON.stringify(radialPath)});
    const r = M.baujatSvg({ x: [1, 1 + 2.220446049250313e-16, 1], y: [0, 0.5, 1], ids: [1, 2, 3], slab: ['a', 'b', 'c'], model: 'REML' });
    process.stdout.write(typeof r.inner);`;
  const out = spawnSync(process.execPath, ['-e', code], { timeout: 10000, encoding: 'utf8' });
  assert.equal(out.signal, null, 'baujatSvg did not return within 10 s');
  assert.equal(out.stdout, 'string');
  assert.deepEqual(R.niceTicks(1, 1 + 2e-16).length <= 12, true);
  assert.deepEqual(R.niceTicks(0, 10), [0, 2, 4, 6, 8, 10]);
  assert.deepEqual(R.niceTicks(NaN, 1), []);
});
