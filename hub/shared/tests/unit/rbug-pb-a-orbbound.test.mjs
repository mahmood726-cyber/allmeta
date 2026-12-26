// Copas page, outcome-reporting-bias bound (copas/copas-orbbound.js, metasens::orbbound) against the fault
// classes found in metasens 1.5-3. PINS; "avoided" = does not show these specific faults on the tested inputs.
//
//   P12 back-transformation: print.orbbound() back-transforms the bias as if it were an effect (a bias of 0
//       prints as 0.5 for logit proportions). The panel has no back-transformation: bound and estimates are on
//       the scale entered, and a bias of 0 is shown as 0.                                  avoided / not applicable
//   P3  excluded studies: orbbound() uses studies that meta marks excluded (webR: maxbias -0.01599 becomes
//       -0.01409 when a 13th, excluded, study is in the meta object). The panel has no exclude switch and
//       reads only the listed rows.                                                        not applicable
//   P6  direction: mirrored data flip the side and the sign of the bound exactly           avoided
//   P1  unit of the data (DerSimonian-Laird tau): bound, estimates and p unchanged         avoided (2e-16)
//   P10 CI level honoured                                                                 avoided
//   (the tau-based bound added to the common-effect estimate is SHARED with metasens: see the draft
//    "copas ORB bound: the common-effect row is shifted by the random-effects (tau-based) bound")
//
// Reference: metasens 1.5-3 on meta 8.3-0, R 4.5.1 (webR): orbbound(metagen(TE, seTE, method.tau = "REML"),
// k.suspect = c(1, 2, 5)) for the 12 studies below (values in the test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const ORB = require(path.join(here, '../../../../copas/copas-orbbound.js'));
const CC = require(path.join(here, '../../../../shared/copas-core.js'));
const TE = [0.547, 0.237, 0.449, -0.24, 0.734, 0.577, 0.519, 0.255, 0.688, -0.462, 0.286, 0.135];
const SE = [0.297, 0.113, 0.097, 0.345, 0.319, 0.224, 0.333, 0.057, 0.213, 0.45, 0.056, 0.232];
const opt = (m, extra) => ({ method_tau: m, level_ma: 0.95, settings: Object.assign({ k_suspect: [1, 2, 5] }, extra || {}) });
const r = ORB.fit(TE, SE, opt('REML'));

test('the panel equals metasens::orbbound', () => {
  const R = { maxbias: [0, -0.0159866917057268, -0.0269197115861207, -0.0499146176155037],
              common: [0.304735632698701, 0.288748940992975, 0.277815921112581, 0.254821015083198],
              random: [0.309379997462737, 0.29339330575701, 0.282460285876616, 0.259465379847233] };
  assert.equal(r.left, true); assert.ok(Math.abs(r.tau - 0.0305406756696148) < 1e-12);
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(r.maxbias[i] - R.maxbias[i]) < 1e-13);
    assert.ok(Math.abs(r.common.TE[i] - R.common[i]) < 1e-13);
    assert.ok(Math.abs(r.random.TE[i] - R.random[i]) < 1e-13);
  }
});

test('P12: no back-transformation; a bias of 0 is 0 and leaves the estimate where it was', () => {
  assert.equal(Math.abs(r.maxbias[0]), 0);
  assert.equal(r.random.TE[0], ORB.pools(TE, SE, 'REML').TE_random);
  const csv = ORB.toCSV(r).split('\n');
  assert.equal(csv[0], ORB.CSV_HEAD);
  assert.ok(Math.abs(Number(csv[1].split(',')[2])) === 0, 'maxbias column of the k.suspect = 0 row');
  assert.ok(!/exp\(|plogis|tanh/.test(ORB.fit.toString() + ORB.bound.toString()));
});

test('P6: mirrored data flip the side and the sign of every number', () => {
  const m = ORB.fit(TE.map(x => -x), SE, opt('REML'));
  assert.equal(m.left, false);
  for (let i = 0; i < 4; i++) {
    assert.equal(Math.abs(m.maxbias[i]), Math.abs(r.maxbias[i])); assert.ok(i === 0 || m.maxbias[i] === -r.maxbias[i]);
    assert.equal(m.common.TE[i], -r.common.TE[i]); assert.equal(m.random.TE[i], -r.random.TE[i]);
    assert.equal(m.random.lower[i], -r.random.upper[i]); assert.equal(m.random.p[i], r.random.p[i]);
  }
});

test('P1: the unit of the data does not move the bound (DL)', () => {
  const one = ORB.fit(TE, SE, opt('DL'));
  for (const c of [1e-4, 1e-2, 10, 1e3, 1e6]) {
    const f = ORB.fit(TE.map(x => x * c), SE.map(x => x * c), opt('DL'));
    for (let i = 1; i < 4; i++) {
      assert.ok(Math.abs(f.maxbias[i] / c / one.maxbias[i] - 1) < 1e-12, `c = ${c}`);
      assert.ok(Math.abs(f.random.TE[i] / c / one.random.TE[i] - 1) < 1e-12);
      assert.ok(Math.abs(f.random.statistic[i] - one.random.statistic[i]) < 1e-9);
    }
  }
});

test('P10: the CI level is honoured; the bound itself does not depend on it', () => {
  const f = ORB.fit(TE, SE, { method_tau: 'REML', level_ma: 0.99, settings: { k_suspect: [1, 2, 5] } });
  const z = CC.qnorm(0.995);
  assert.equal(f.maxbias[1], r.maxbias[1]);
  assert.ok(Math.abs(f.random.upper[1] - (f.random.TE[1] + z * f.random.seTE)) < 1e-12);
  assert.ok(f.random.upper[1] > r.random.upper[1]);
});
