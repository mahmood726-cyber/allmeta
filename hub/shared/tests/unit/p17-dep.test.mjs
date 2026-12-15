// Dependent-samples panel engine (correlation-ma/dep-core.js) against metafor 4.8-0
// rma.mv(yi, vi, random = ~ 1 | study/es, method = "REML") with test "z" and "t", predict(), QE and the
// multilevel I² split (p17-dep-reference.R -> p17-dep-reference.json, 30 data sets: dat.konstantopoulos2011,
// dat.assink2016, 4 leave-one-district-out sets, 24 synthetic correlation sets incl. variance components at 0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
globalThis.AlmMultilevelREML = require('../../../../shared/multilevel-reml.js');
const D = require('../../../../correlation-ma/dep-core.js');
const ref = JSON.parse(readFileSync(new URL('./p17-dep-reference.json', import.meta.url)));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: app ${a} vs metafor ${b}`);

test('reference corpus is the full set', () => {
  assert.equal(ref.cases.length, 30);
  assert.ok(ref.cases.filter((c) => c.r).length >= 20);
});

for (const c of ref.cases) {
  test(`rma.mv three-level: ${c.name}`, () => {
    const rows = c.yi.map((y, i) => ({ y, v: c.vi[i], cluster: c.study[i] }));
    const a = D.fitYV(rows), b = D.fitYV(rows, { test: 't' });
    assert.equal(a.k, c.k); assert.equal(a.clusters, c.clusters);
    // The REML optimum is never worse than metafor's.
    assert.ok(a.logLik >= c.logLik - 1e-8, `logLik ${a.logLik} below metafor ${c.logLik}`);
    if (a.logLik - c.logLik > 1e-7) {
      // metafor's nlminb stopped at the zero boundary short of the optimum (one synthetic set); the
      // app's fit is better, so only the boundary itself is compared.
      assert.ok(c.sigma2[0] < 1e-9 && a.sigma2[0] < 1e-4, c.name);
      return;
    }
    near(a.mu, c.mu, 1e-6, 'mu'); near(a.se, c.se, 1e-5, 'se'); near(a.p, c.pz, 1e-6, 'p (z)');
    near(a.ci_lb, c.ci_lb, 1e-6, 'ci.lb'); near(a.ci_ub, c.ci_ub, 1e-6, 'ci.ub');
    near(a.pi_lb, c.pi_lb, 1e-6, 'pi.lb'); near(a.pi_ub, c.pi_ub, 1e-6, 'pi.ub');
    near(b.p, c.pt, 1e-6, 'p (t)'); assert.equal(b.df, c.df);
    near(b.ci_lb, c.ci_lb_t, 1e-6, 'ci.lb (t)'); near(b.ci_ub, c.ci_ub_t, 1e-6, 'ci.ub (t)');
    near(b.pi_lb, c.pi_lb_t, 1e-6, 'pi.lb (t)'); near(b.pi_ub, c.pi_ub_t, 1e-6, 'pi.ub (t)');
    near(a.sigma2[0], c.sigma2[0], 1e-6, 'sigma2 study'); near(a.sigma2[1], c.sigma2[1], 1e-6, 'sigma2 within');
    near(a.QE, c.QE, 1e-10, 'QE'); near(a.QEp, c.QEp, 1e-10, 'QEp');
    near(a.I2[0], c.I2[0], 1e-3, 'I2 between'); near(a.I2[1], c.I2[1], 1e-3, 'I2 within');
    near(a.typical_v, c.typical_v, 1e-12, 'typical v');
    if (c.r) {
      const s = c.r.map((r, i) => ({ label: 'e' + i, r, n: c.n[i], study: c.study[i] }));
      const m = D.analyse(s);
      near(m.r, Math.tanh(c.mu), 1e-6, 'pooled r'); near(m.r_lo, Math.tanh(c.ci_lb), 1e-6, 'r ci.lb'); near(m.r_pi_hi, Math.tanh(c.pi_ub), 1e-6, 'r pi.ub');
    }
  });
}

test('refusals: one study, no repeated studies, too few correlations', () => {
  const s = (ids) => ids.map((id, i) => ({ label: 'e' + i, r: 0.1 + 0.05 * i, n: 50 + i, study: id }));
  assert.match(D.analyse(s(['A', 'A', 'A'])).reason, /one study/);
  assert.match(D.analyse(s(['A', 'B', 'C'])).reason, /no dependence/);
  assert.match(D.analyse(s(['A', 'A'])).reason, /at least 3/);
  assert.equal(D.analyse(s(['A', 'A', 'B'])).refused, undefined);
});

test('parseStudyIds: label may hold commas; repeats and blanks rejected', () => {
  const p = D.parseStudyIds('# label, study\nSmith, 2010 a, S1\nSmith, 2010 b, S1\nLee, S2\nLee, S3\nNoStudy,\n');
  assert.deepEqual({ ...p.map }, { 'Smith, 2010 a': 'S1', 'Smith, 2010 b': 'S1', Lee: 'S2' });
  assert.equal(p.rejected.length, 2);
});

test('R script reproduces the call', () => {
  const s = [{ label: 'a "x"', r: 0.2, n: 40, study: 'S1' }, { label: 'b', r: 0.3, n: 50, study: 'S1' }, { label: 'c', r: 0.1, n: 60, study: 'S2' }];
  const txt = D.rScript(s, D.analyse(s, { test: 't' }));
  assert.match(txt, /rma\.mv\(yi, vi, random = ~ 1 \| study\/es, data = dat, method = "REML", test = "t"\)/);
  assert.match(txt, /"a \\"x\\""/);
});
