// HTA network meta-analysis (HTA/src/engine/nma.js), the diagnostic tau2 shown under the fixed-effect results: the
// DerSimonian-Laird denominator was the pairwise sum(w) - sum(w^2) / sum(w), so tau2 was far too small in any network with more
// than one comparison (on main), and with a multi-arm study it changed with the order of its arms. The older fixtures have
// tau2 = 0 and hid it.
// Reference: netmeta 3.4-0, method.tau = "DL" (24 networks with multi-arm studies, multi-outcome-nma-multiarm-tau2.R; two-arm
// networks of nma-global-inconsistency-r-validation.R), and Q of lm(y ~ 0 + X, weights = 1/v) and rma.mv() with its trace. (metafor
// 4.8-0 rma(y, v, mods = ~ 0 + X, method = "DL") centres y first and gives Q 153.53 instead of 175.74: not usable without an intercept.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';
const require = createRequire(import.meta.url);
const AlmTail = require('../../../../shared/upper-tail.js'), AlmMaCore = require('../../../../shared/ma-core.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail, AlmMaCore });

// the engine with ready-made contrasts: rows { study, t1, t2, y, v, base } (t2 against t1; base = variance of arm t1)
function engine(rows) {
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed' });
  e.studies = [...new Set(rows.map((r) => r.study))]; e.treatments = [...new Set(rows.flatMap((r) => [r.t1, r.t2]))].sort();
  e.contrasts = rows.map((r) => ({ study: r.study, treatment1: r.t1, treatment2: r.t2, effect: r.y, variance: r.v, se: Math.sqrt(r.v) }));
  e.contrastCovariances = new Map();
  for (const s of e.studies) { const c = e.contrasts.filter((x) => x.study === s), b = rows.find((r) => r.study === s).base;
    if (c.length > 1) e.contrastCovariances.set(s, { contrasts: c, covarianceMatrix: c.map((x, i) => c.map((_, j) => (i === j ? x.variance : b))) }); }
  e.rawData = [];
  e.network = e.buildNetworkStructure();
  return e.runFrequentistNMA();
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a}, R ${b}`);

test('24 networks with multi-arm studies: tau2 as netmeta', () => {
  const fx = readFixture('multi-outcome-nma-multiarm-tau2.json').cases, base = readFixture('hta-nma-dl-tau2-baseline.json').baselineVariance;
  let positive = 0;
  for (const c of fx) {
    near(engine(c.study.map((study, i) => ({ study, t1: c.tA[i], t2: c.tB[i], y: c.y[i], v: c.se[i] ** 2, base: base[c.id][i] }))).tauSquared, c.tau2_multi, 1e-9, c.id);
    if (c.tau2_multi > 0) positive++;
  }
  assert.equal(positive, 22);
});
test('two-arm networks: tau2 as netmeta, and Q as lm() and rma.mv()', () => {
  let positive = 0;
  for (const c of readFixture('nma-global-inconsistency-r-validation.json').cases) if (c.netmeta) {
    near(engine(c.te.map((y, i) => ({ study: 's' + i, t1: c.t1[i], t2: c.t2[i], y, v: c.se[i] ** 2 }))).tauSquared, c.netmeta.tau2, 1e-9, c.id);
    if (c.netmeta.tau2 > 0) positive++;
  }
  assert.ok(positive >= 8);
  const y = [0.9, -0.6, 1.8, 0.2, 2.4, -1.1, 0.7, 1.9, -0.4, 1.2], se = [0.2, 0.35, 0.25, 0.4, 0.3, 0.22, 0.5, 0.28, 0.33, 0.45], t1 = 'AAAABBACBC', t2 = 'BBCCCDDDCD';
  const r = engine(y.map((q, i) => ({ study: 's' + i, t1: t1[i], t2: t2[i], y: q, v: se[i] ** 2 })));
  near(r.tauSquared, 2.3130192633871554, 1e-12, 'tau2'); near(r.Q, 175.74171558725976, 1e-12, 'Q');
});
test('one comparison: the usual pairwise DerSimonian-Laird value; no residual degrees of freedom: 0', () => {
  const y = [0.1, 0.5, 1.2, -0.3], v = [0.04, 0.02, 0.06, 0.05], w = v.map((x) => 1 / x), W = w.reduce((a, b) => a + b), m = w.reduce((a, x, i) => a + x * y[i], 0) / W;
  const want = (w.reduce((a, x, i) => a + x * (y[i] - m) ** 2, 0) - 3) / (W - w.reduce((a, x) => a + x * x, 0) / W);
  near(engine(y.map((q, i) => ({ study: 's' + i, t1: 'A', t2: 'B', y: q, v: v[i] }))).tauSquared, want, 1e-12, 'pairwise');
  assert.equal(engine([{ study: 's1', t1: 'A', t2: 'B', y: 1, v: 0.1 }, { study: 's2', t1: 'A', t2: 'C', y: 2, v: 0.1 }]).tauSquared, 0);
});
test('arm-level data: tau2 does not depend on which arm of a multi-arm study is listed first', () => {
  const fx = readFixture('rbug-nm-core-hta-nma-multiarm.json'), ev = [20, 30, 60, 30, 20, 25, 70, 60, 50, 15, 40, 18, 50, 20, 60];   // other events: real heterogeneity
  const arms = fx.study.map((study, i) => ({ study, treatment: fx.treatment[i], n: fx.n[i], events: ev[i] })), out = [];
  for (const k of [0, 1, 2, 3]) {
    const by = new Map(); arms.forEach((a) => by.set(a.study, [...(by.get(a.study) || []), a]));
    const data = [...by.values()].flatMap((l) => { const m = k % l.length; return l.slice(m).concat(l.slice(0, m)); });
    const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A' }); e.setData(data, 'binary'); out.push(e.runFrequentistNMA().tauSquared);
  }
  assert.ok(out[0] > 0.1, 'tau2 ' + out[0]); for (const t of out) near(t, out[0], 1e-9, 'arm order');
});
