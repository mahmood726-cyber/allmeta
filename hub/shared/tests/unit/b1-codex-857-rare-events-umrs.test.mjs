// Codex review of PR #857 (rare-events UM.RS panel).
//
// (a) The panel refused as "complete separation" a dataset metafor fits. Every study had an odds ratio of 0
//     (A: 0/20 vs 5/20, B: 5/20 vs 20/20, events/total treatment vs control), which separates a model with FIXED
//     study intercepts but not UM.RS, whose intercepts are random (the Laplace log-determinant bounds them).
//     R 4.5.1, metafor 4.8-0, lme4 (webR), the panel's exported call:
//       rma.glmm(measure = "OR", ai = c(0, 5), bi = c(20, 15), ci = c(5, 20), di = c(15, 0), model = "UM.RS")
//       default glmer control: beta -5.3599661757  se 1.68571498709  tau2 0  sigma2 7.15646764696  ll -7.87483218175
//       tight (tolPwrss 1e-12, as the panel's R check): beta -5.35997279765  se 1.68571906345  tau2 3.7e-15
//         sigma2 7.15648141507  ll -7.87483218173  QE.LRT 0.0785675221169  QE.Wld 4.8e-12
//     Arms reversed (ai = c(5, 20), bi = c(15, 0), ci = c(0, 5), di = c(20, 15)), tight: beta 5.35997271873
//       se 1.68571901297  tau2 0  sigma2 7.15648125898  ll -7.87483218173  QE.LRT 2.67484765264
//     Where no finite estimate exists (every treatment arm without events: ai = c(0, 0), bi = c(20, 20), ci = c(5, 3),
//     di = c(15, 17); or every control arm all events) R does not stop but returns a diverged glmer point
//     (estimate -36.45, se 1.06e7; -29.12, se 1.67e5): the panel still refuses those.
// (b) The exported R code ignored the confidence level. With level = 90 the exported script (run in webR) prints
//     ci.lb -8.13273 / ci.ub -2.58721 for the data above (R: -8.132734, -2.587212) and "MATCH".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const U = require('../../../../rare-events-glmm/umrs.js');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);
const rows = [{ label: 'A', events_T: 0, n_T: 20, events_C: 5, n_C: 20 }, { label: 'B', events_T: 5, n_T: 20, events_C: 20, n_C: 20 }];
const reversed = rows.map((r) => ({ label: r.label, events_T: r.events_C, n_T: r.n_C, events_C: r.events_T, n_C: r.n_T }));

test('(a) every study with OR 0 but no common empty arm: fitted, as metafor does (tight glmer, 1e-4)', () => {
  for (const [data, R] of [[rows, { beta: -5.35997279765, se: 1.68571906345, sigma2: 7.15648141507, ll: -7.87483218173, QE_LRT: 0.0785675221169 }],
                           [reversed, { beta: 5.35997271873, se: 1.68571901297, sigma2: 7.15648125898, ll: -7.87483218173, QE_LRT: 2.67484765264 }]]) {
    const r = U.fit(data, { level: 95 });
    for (const k of Object.keys(R)) near(r[k], R[k], 1e-4, k);
    near(r.tau2, 0, 1e-6, 'tau2');
    assert.ok(r.ll >= R.ll - 1e-8, 'log-likelihood not below glmer\'s');
  }
});

test('(a) still refused where no finite estimate exists (one arm empty, or full, in every study)', () => {
  const allTzero = [{ label: 'A', events_T: 0, n_T: 20, events_C: 5, n_C: 20 }, { label: 'B', events_T: 0, n_T: 20, events_C: 3, n_C: 20 }];
  const allCfull = [{ label: 'A', events_T: 5, n_T: 20, events_C: 20, n_C: 20 }, { label: 'B', events_T: 3, n_T: 20, events_C: 20, n_C: 20 }];
  for (const d of [allTzero, allCfull]) {
    assert.throws(() => U.fit(d), /separation/);
    const flip = d.map((r) => ({ label: r.label, events_T: r.events_C, n_T: r.n_C, events_C: r.events_T, n_C: r.n_T }));
    assert.throws(() => U.fit(flip), /separation/);
  }
});

test('(b) the exported metafor calls carry the chosen confidence level; the R check compares the CI', () => {
  const r = U.fit(rows, { level: '90' });
  near(r.ci_lb, -8.132734, 1e-6, 'ci.lb at 90%'); near(r.ci_ub, -2.587212, 1e-6, 'ci.ub at 90%');
  const s = U.rScript(rows, r);
  const calls = s.split('\n').filter((l) => /rma\.glmm\(/.test(l));
  assert.equal(calls.length, 2);
  for (const l of calls) assert.match(l, /level = 90, model = "UM\.RS"/);
  assert.match(s, /ci\.lb = -8\.13273/);
  assert.match(s, /ci\.lb = ref\$ci\.lb, ci\.ub = ref\$ci\.ub/);
  assert.match(U.rScript(rows), /level = 95, model = "UM\.RS"\)/);
});

// metafor reads level = 0.95 as 95%, so the exported call gave a 95% CI while the panel showed a 0.95% CI.
test('(c) a confidence level typed as a proportion (0.95) is refused, not read as 0.95%', () => {
  for (const level of ['0.95', 0.99, '0.05']) assert.throws(() => U.fit(rows, { level }), /per cent.*95/);
  assert.equal(U.fit(rows, { level: '95' }).level, 95);
});
