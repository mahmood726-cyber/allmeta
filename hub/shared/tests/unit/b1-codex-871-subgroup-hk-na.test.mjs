// Codex #871, cumulative-subgroup "Tests of subgroup differences" panel.
// (a) Hartung-Knapp with identical effects within subgroups: the subgroup SE is 0 (0/0 for Q), so R gives NA where
//     the page showed p = 1 (between-subgroup Q) and p = 0 or 1 (knha F). R (webR, R 4.5.1, meta 8.3, metafor 4.8):
//   ctl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)
//   d1: yi = c(.5,.5,.5,.2,.2), sei = c(.1,.2,.15,.1,.3), g = c("A","A","A","B","B")
//     metagen(yi, sei, subgroup = g, method.tau = "REML" | "DL", tau.common = TRUE | FALSE, method.random.ci = "HK",
//             control = ctl): Q.b.random NA, pval.Q.b.random NA, seTE.random.w 0 0
//     rma(yi, sei = sei, mods = ~ factor(g), method = "REML" | "DL" | "EE", test = "knha", control = ctl): QM NA, QMp NA
//   d2: as d1 with every yi = .5: the same NAs (page had F = 0/0 -> p = 1).
//   d4: yi = c(.5,.5,.5,-.2,.05,.4), sei = c(.1,.2,.15,.1,.3,.12), g = A x3, B x3 (only A identical):
//     meta drops the zero-SE subgroup from Q but keeps df: Q.b.random 0, df 1, p 1 (REML and DL, common and separate);
//     rma(..., method = "REML", test = "knha"): QM 4.823471, QMp 0.09304196.
//   d5: d4 plus C: yi = c(.3,.1,.25), sei = c(.2,.1,.15): REML tau.common = TRUE Q.b.random 0.33534382334779922,
//     df 2, p 0.84563123091198666; tau.common = FALSE 0.18668051370166286, p 0.91088351320583805.
// (b) EE (tau^2 = 0) with Hartung-Knapp: the panel's numbers are meta's random-effects model with tau^2 fixed at 0 and
//     HK, but the exported R call used metagen(common = TRUE, random = FALSE), whose Q.b.common (Wald) differs:
//   d3: yi = c(.1,.3,.35,-.2,.05,.4), sei = c(.1,.2,.15,.1,.3,.12), g = A x3, B x3
//     metagen(yi, sei, subgroup = g, tau.preset = 0, tau.common = TRUE, method.random.ci = "HK"):
//       Q.b.random 0.46708378759015301, p 0.49433183061433839, seTE.random.w 0.081407927986459905 0.20213358989955249
//     metagen(yi, sei, subgroup = g, common = TRUE, random = FALSE): Q.b.common 1.9387578369818801 (the old export)
//     rma(yi, sei = sei, mods = ~ factor(g), method = "EE", test = "knha"): F 0.45617361482531049, p 0.5364494215519694
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const S = require('../../../../cumulative-subgroup/subgroup-tests.js');
const mk = (yi, se, g) => yi.map((y, i) => ({ yi: y, vi: se[i] * se[i], group: g[i] }));
const near = (a, b, t, what) => assert.ok(Math.abs(a - b) <= t * Math.max(1, Math.abs(b)), `${what}: ${a} vs R ${b}`);
const d1 = mk([0.5, 0.5, 0.5, 0.2, 0.2], [0.1, 0.2, 0.15, 0.1, 0.3], ['A', 'A', 'A', 'B', 'B']);
const d2 = mk([0.5, 0.5, 0.5, 0.5, 0.5], [0.1, 0.2, 0.15, 0.1, 0.3], ['A', 'A', 'A', 'B', 'B']);
const G6 = ['A', 'A', 'A', 'B', 'B', 'B'];
const d3 = mk([0.1, 0.3, 0.35, -0.2, 0.05, 0.4], [0.1, 0.2, 0.15, 0.1, 0.3, 0.12], G6);
const d4 = mk([0.5, 0.5, 0.5, -0.2, 0.05, 0.4], [0.1, 0.2, 0.15, 0.1, 0.3, 0.12], G6);
const d5 = mk([0.5, 0.5, 0.5, -0.2, 0.05, 0.4, 0.3, 0.1, 0.25], [0.1, 0.2, 0.15, 0.1, 0.3, 0.12, 0.2, 0.1, 0.15], G6.concat(['C', 'C', 'C']));

test('(a) HK, identical effects in every subgroup: Q, F and both p are NaN (R NA), not 1 or 0', () => {
  for (const d of [d1, d2]) for (const method of ['REML', 'DL', 'EE']) for (const tau of ['common', 'separate']) {
    const r = S.analyze(d, { method, tau, ci: 'HK' }), what = method + ' ' + tau;
    assert.ok(Number.isNaN(r.between.Q), what + ' Q'); assert.ok(Number.isNaN(r.between.p), what + ' Q p');
    r.groups.forEach((g) => assert.equal(g.se, 0));
    if (tau === 'common') { assert.ok(Number.isNaN(r.moderator.F), what + ' F'); assert.ok(Number.isNaN(r.moderator.p), what + ' F p'); }
  }
  assert.match(S.csv(S.analyze(d1, { method: 'REML', tau: 'common', ci: 'HK' })), /"between_Q",.*"NA","1","","NA"/);
  // Wald is unaffected: d1 classic Q = 6.0396039603960396, p = 0.013988421930902611 (meta Q.b.random / Q.b.common).
  const z = S.analyze(d1, { method: 'REML', tau: 'common', ci: 'classic' });
  near(z.between.Q, 6.0396039603960396, 1e-12, 'Wald Q'); near(z.between.p, 0.013988421930902611, 1e-10, 'Wald p');
});

test('(a) HK, identical effects in some subgroups: meta drops those from Q and keeps df', () => {
  for (const method of ['REML', 'DL']) for (const tau of ['common', 'separate']) {
    const r = S.analyze(d4, { method, tau, ci: 'HK' });
    assert.equal(r.between.Q, 0); assert.equal(r.between.df, 1); assert.equal(r.between.p, 1);
  }
  const m = S.analyze(d4, { method: 'REML', tau: 'common', ci: 'HK' }).moderator;
  near(m.F, 4.823471, 1e-6, 'd4 knha F'); near(m.p, 0.09304196, 1e-6, 'd4 knha p');
  const c = S.analyze(d5, { method: 'REML', tau: 'common', ci: 'HK' }), s = S.analyze(d5, { method: 'REML', tau: 'separate', ci: 'HK' });
  near(c.between.Q, 0.33534382334779922, 1e-8, 'd5 common Q'); near(c.between.p, 0.84563123091198666, 1e-8, 'd5 common p'); assert.equal(c.between.df, 2);
  near(s.between.Q, 0.18668051370166286, 1e-8, 'd5 separate Q'); near(s.between.p, 0.91088351320583805, 1e-8, 'd5 separate p');
});

test('(b) EE with Hartung-Knapp: panel and exported R call agree (meta tau.preset = 0, HK)', () => {
  for (const tau of ['common', 'separate']) {
    const r = S.analyze(d3, { method: 'EE', tau, ci: 'HK' });
    near(r.between.Q, 0.46708378759015301, 1e-12, tau + ' Q'); near(r.between.p, 0.49433183061433839, 1e-10, tau + ' p');
    near(r.groups[0].se, 0.081407927986459905, 1e-12, 'SE A'); near(r.groups[1].se, 0.20213358989955249, 1e-12, 'SE B');
    const code = S.rCode(d3, { method: 'EE', tau, ci: 'HK' });
    assert.match(code, /metagen\(yi, sqrt\(vi\), subgroup = g, tau\.preset = 0, tau\.common = TRUE, method\.random\.ci = "HK"\)/);
    assert.match(code, /m\$Q\.b\.random; m\$pval\.Q\.b\.random/);
    assert.doesNotMatch(code, /common = TRUE, random = FALSE/);
  }
  const m = S.analyze(d3, { method: 'EE', tau: 'common', ci: 'HK' }).moderator;
  near(m.F, 0.45617361482531049, 1e-12, 'EE knha F'); near(m.p, 0.5364494215519694, 1e-10, 'EE knha p');
  // EE with Wald keeps meta's common-effect call: Q.b.common 1.9387578369818801.
  near(S.analyze(d3, { method: 'EE', tau: 'common', ci: 'classic' }).between.Q, 1.9387578369818801, 1e-12, 'EE Wald Q');
  assert.match(S.rCode(d3, { method: 'EE', tau: 'common', ci: 'classic' }), /common = TRUE, random = FALSE/);
});
