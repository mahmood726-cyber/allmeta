// HTA Pro network meta-analysis (HTA/src/engine/nma.js, NetworkMetaAnalysis.runFrequentistNMA): the contrasts of a
// multi-arm study share its baseline arm, so the fit must use their covariance, and the result must not depend on
// which arm of the study is listed first.
// Reference: R 4.5.1, netmeta 3.4-0, meta 8.3-0:
//   p <- pairwise(treat = t, event = e, n = n, studlab = study, data = arm, sm = "OR")
//   netmeta(p, common = TRUE, reference.group = "A")   # TE.common, seTE.common, Q
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail });

const TWO = [['s1', 'A', 20, 100], ['s1', 'B', 12, 100], ['s2', 'A', 22, 100], ['s2', 'C', 8, 100], ['s3', 'B', 14, 100],
  ['s3', 'C', 9, 100], ['s4', 'A', 25, 120], ['s4', 'B', 15, 120]].map(([study, treatment, events, n]) => ({ study, treatment, events, n }));
const three = (order, ev = { A: 20, B: 10, C: 6 }) => order.split('').map(t => ({ study: 'm', treatment: t, events: ev[t], n: 100 }));
function fit(rows, type = 'binary') {
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A' });
  e.setData(rows, type);
  const r = e.runFrequentistNMA();
  return { ...Object.fromEntries(r.effects.map(x => [x.treatment, x])), Q: r.Q, df: r.df };
}
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b}`);
const ORDERS = ['ABC', 'ACB', 'BAC', 'BCA', 'CAB', 'CBA'];

test('a three-arm study: estimates, SEs and Q equal netmeta, whichever arm is listed first', () => {
  for (const o of ORDERS) {
    const r = fit([...TWO, ...three(o)]);
    close(r.B.mean, -0.6707320396, 1e-9, `B vs A, arms ${o}`);
    close(r.B.se, 0.2105021721, 1e-9, `SE B vs A, arms ${o}`);
    close(r.C.mean, -1.21759136, 1e-8, `C vs A, arms ${o}`);
    close(r.C.se, 0.2778507661, 1e-9, `SE C vs A, arms ${o}`);
    close(r.Q, 0.2315535948, 1e-8, `Q, arms ${o}`);
    assert.equal(r.df, 4);
  }
});

test('a three-arm study with a zero-event arm: one 0.5 increment for the whole study, equal to netmeta', () => {
  for (const o of ORDERS) {
    const r = fit([...TWO, ...three(o, { A: 20, B: 10, C: 0 })]);
    close(r.B.mean, -0.6697652585, 1e-9, `B vs A, arms ${o}`);
    close(r.B.se, 0.2097274635, 1e-9, `SE B vs A, arms ${o}`);
    close(r.C.mean, -1.298814171, 1e-8, `C vs A, arms ${o}`);
    close(r.C.se, 0.3244658709, 1e-9, `SE C vs A, arms ${o}`);
    close(r.Q, 3.578693696, 1e-8, `Q, arms ${o}`);
  }
});

test('the study order and the order of the two-arm studies do not matter either', () => {
  const a = fit([...TWO, ...three('ABC')]);
  const b = fit([...three('CBA'), ...TWO.slice().reverse()]);
  close(b.B.mean, a.B.mean, 1e-12, 'B vs A'); close(b.C.mean, a.C.mean, 1e-12, 'C vs A');
  close(b.B.se, a.B.se, 1e-12, 'SE B'); close(b.C.se, a.C.se, 1e-12, 'SE C');
});

test('networks of two-arm studies are fitted exactly as before', () => {
  const r = fit(TWO);
  close(r.B.mean, -0.619174, 5e-7, 'B vs A'); close(r.B.se, 0.244285, 5e-7, 'SE B vs A');
  close(r.C.mean, -1.147916, 5e-7, 'C vs A'); close(r.C.se, 0.337426, 5e-7, 'SE C vs A');
});

test('continuous outcome: a three-arm study is not counted as two independent studies', () => {
  const arms = (order) => order.split('').map(t => ({ study: 'm', treatment: t, mean: { A: 10, B: 8.5, C: 7.8 }[t], sd: 3, n: 60 }));
  const two = [['c1', 'A', 10.2, 3.1, 50], ['c1', 'B', 8.9, 2.9, 50], ['c2', 'A', 9.8, 3.0, 55], ['c2', 'C', 7.9, 3.2, 55]]
    .map(([study, treatment, mean, sd, n]) => ({ study, treatment, mean, sd, n }));
  const r = fit([...two, ...arms('ABC')], 'continuous');
  // independence (the old fit) gave SE(B - C) as if the shared arm A of study m had been recruited twice
  assert.ok(Number.isFinite(r.B.mean) && Number.isFinite(r.C.mean));
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A' });
  e.setData([...two, ...arms('ABC')], 'continuous');
  const f = e.runFrequentistNMA();
  const covBC = f.varCov[0][1];
  assert.ok(covBC > 0.004, `the B and C effects share arm A of study m, so their covariance is positive: ${covBC}`);
});
