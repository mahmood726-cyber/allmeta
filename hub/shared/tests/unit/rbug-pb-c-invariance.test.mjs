// Lane C pins (allmeta pages against fault classes found in publication-bias R packages, 24 Dec 2026).
// Pages: pubbias-tests (main-table Egger and Begg, regtest/ranktest variants, fail-safe N, test of excess
// significance, fixed-weights panel, selection-model panel with a step function), registry-pubbias.
// Classes and the R faults they mirror:
//   P1  unit invariance      weightr stops with an error for effects x 0.01 and returns another fit for x 1000
//   P2  row order and ties   Begg rank test with tied ranks (cor.test: tau-b, normal p with ties, exact p without)
//   P4  cut-points           weightr does not reorder user weights with unsorted steps (mean .057 sorted, .019 unsorted)
//   P6  direction            puniform/PublicationBias sign and side faults: mirrored data must give mirrored results
//   P8  starting values      weightr and metafor::selmodel stop at a local maximum (data set sim12 below)
//   P10 level / alpha        PublicationBias ignores alpha_select and always prints 95% intervals
//   P13 fixed-weight output  weightr returns leftover optimiser parameters and no SE for fixed weights
// References: exact invariance (mathematics); rbug-pb-c-begg-ties.{R,json} (metafor 4.8-0, meta 8.3-0, webR);
// rbug-pb-c-weightr-scales.{R,json} (weightr 2.0.2, webR). The ML/REML/EB estimators of the regtest panel are left
// out of the unit checks: PR #1563 covers them; the main table's Thompson-Sharp, trim-and-fill and selection rows are
// covered by #1666 and by the fix branches of this lane.
// Wording: on these inputs the pages do not show these specific faults.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const S = require('../../../../pubbias-tests/selmodel-panel.js');
const F = require('../../../../pubbias-tests/fixed-weights.js');
const RG = require('../../../../pubbias-tests/regtest-variants.js');
const FS = require('../../../../pubbias-tests/fsn.js');
const T = require('../../../../pubbias-tests/tes.js');
const here = (f) => JSON.parse(readFileSync(new URL('./' + f, import.meta.url), 'utf8'));
const E = loadPage('pubbias-tests/index.html', { shared: ['shared/ma-core.js', 'shared/selmodel.js'], pick: (s) => s.includes('window.__almPubBiasEngine = {') }).ctx.__almPubBiasEngine;

// deterministic data: mulberry32 + Box-Muller, studies kept with probability 0.3 when one-sided p > 0.05
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function gen(seed, k, mu, tau) {
  const r = rng(seed), rn = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), yi = [], vi = [];
  while (yi.length < k) { const se = 0.08 + 0.4 * r(), t = mu + tau * rn() + se * rn(); if (1 - S.pnorm(t / se) > 0.05 && r() > 0.3) continue; yi.push(+t.toFixed(4)); vi.push(+(se * se).toFixed(6)); }
  return { yi, vi, ni: vi.map((v) => Math.round(4 / v + 3)) };
}
const SETS = [1, 2, 3, 4, 5, 6].map((s) => gen(s, [6, 12, 20, 30][s % 4], s % 3 ? 0.2 : -0.1, s % 2 ? 0.15 : 0));
const SCALES = [1e-4, 1e-2, 10, 1e3, 1e6];
const rows = (y, v) => y.map((t, i) => ({ te: t, se: Math.sqrt(v[i]) }));
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), msg + ': ' + a + ' vs ' + b);
const flip = { greater: 'less', less: 'greater', 'two.sided': 'two.sided' };
function shuffled(d, seed) { const r = rng(seed), idx = d.yi.map((_, i) => i); for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; } return { yi: idx.map((i) => d.yi[i]), vi: idx.map((i) => d.vi[i]), ni: idx.map((i) => d.ni[i]) }; }
const CLOSED = ['FE', 'DL', 'HE', 'HS', 'HSk', 'SJ', 'PM'];

test('P1 main table: Egger t, p and intercept and the Begg tau and p do not change with the unit', () => {
  for (const d of SETS) {
    const e0 = E.eggerGeneric(rows(d.yi, d.vi)), b0 = E.beggMazumdar(rows(d.yi, d.vi));
    for (const c of SCALES) {
      const y = d.yi.map((x) => x * c), v = d.vi.map((x) => x * c * c), e = E.eggerGeneric(rows(y, v)), b = E.beggMazumdar(rows(y, v));
      close(e.statistic, e0.statistic, 1e-9, 'Egger t x' + c); close(e.p, e0.p, 1e-9, 'Egger p'); close(e.b0, e0.b0, 1e-9, 'Egger intercept (it is on the z scale, so it must not scale)');
      assert.equal(b.tau, b0.tau); assert.equal(b.p, b0.p);
    }
  }
});

test('P1 regtest (lm; rma with closed-form or Paule-Mandel tau^2), ranktest, fail-safe N, excess significance: unit-free', () => {
  for (const d of SETS) for (const c of SCALES) {
    const y = d.yi.map((x) => x * c), v = d.vi.map((x) => x * c * c), sd = Math.sqrt(Math.min(...d.vi));
    for (const predictor of RG.PREDICTORS) {
      for (const [model, method, t] of [['lm', 'REML', 'z']].concat(CLOSED.flatMap((m) => [['rma', m, 'z'], ['rma', m, 'knha']]))) {
        const a = RG.regtest(d.yi, d.vi, { model, predictor, method, test: t, ni: d.ni }), b = RG.regtest(y, v, { model, predictor, method, test: t, ni: d.ni });
        close(b.zval, a.zval, 1e-7, `regtest ${model} ${predictor} ${method} ${t} x${c} z`); close(b.pval, a.pval, 1e-7, 'p');
        if (a.est !== undefined) assert.ok(Math.abs(a.est - b.est / c) < 1e-7 * sd, `limit estimate ${model} ${predictor} ${method} x${c}: ${a.est} vs ${b.est / c}`);
      }
    }
    for (const exact of [true, false]) { const a = RG.ranktest(d.yi, d.vi, { exact }), b = RG.ranktest(y, v, { exact }); assert.equal(b.tau, a.tau); assert.equal(b.pval, a.pval); }
    for (const o of [{ type: 'Rosenthal' }, { type: 'Rosenthal', pool: 'fisher' }, { type: 'Binomial' }, { type: 'Orwin' }, { type: 'Orwin', weighted: false }, { type: 'Orwin', target: 0.05 }, { type: 'Rosenberg' },
      { type: 'General' }, { type: 'General', method: 'DL' }, { type: 'General', method: 'ML' }, { type: 'General', method: 'PM' }, { type: 'General', target: 0.05 }, { type: 'General', alpha: 0.01 }]) {
      const o2 = Object.assign({}, o); if (o2.target !== undefined) o2.target *= c;
      const a = FS.fsn(d.yi, d.vi, o), b = FS.fsn(y, v, o2);
      assert.equal(b.fsnum, a.fsnum, 'fail-safe N ' + JSON.stringify(o) + ' x' + c);
      if (Number.isFinite(a.pval)) close(b.pval, a.pval, 1e-9, 'fsn p');
    }
    for (const src of ['FE', 'DL', 'value']) for (const alt of ['two.sided', 'greater', 'less']) {
      const mk = (yy, vv, cc) => { const o = { alternative: alt, H0: 0.02 * cc, findLim: false }; if (src === 'value') o.theta = 0.25 * cc; else if (src !== 'FE') { const f = globalThis.AlmMaCore.pool(yy, vv, { method: src }); o.theta = f.mu; o.tau2 = f.tau2; o.relTol = 1e-12; } return T.tes(yy, vv, o); };
      const a = mk(d.yi, d.vi, 1), b = mk(y, v, c);
      assert.equal(b.O, a.O); close(b.E, a.E, 1e-9, 'tes E ' + src + ' ' + alt + ' x' + c); close(b.pval, a.pval, 1e-9, 'tes p');
    }
  }
});

test('P1 excess significance: theta.lim as metafor (absolute uniroot tolerance) is coarse in small units, and the scaled-tolerance root the panel shows beside it is unit-free', () => {
  const d = SETS[1], c = 1e-4, y = d.yi.map((x) => x * c), v = d.vi.map((x) => x * c * c);
  const a = T.tes(d.yi, d.vi, { limTol: 1e-12 }), b = T.tes(y, v, { limTol: 1e-12 * c });
  assert.ok(Number.isFinite(a.thetaLim[0]));
  assert.ok(Math.abs(a.thetaLim[0] - b.thetaLim[0] / c) < 1e-6, 'precise root ' + a.thetaLim[0] + ' vs ' + b.thetaLim[0] / c);
  // the panel computes that precise root (tes-ui.js: limTol relative to the scale) and prints it when it differs
  const ui = readFileSync(new URL('../../../../pubbias-tests/tes-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /limTol: 1e-10 \* scale/); assert.match(ui, /theta_lim_precise/);
});

test('P1, P13 fixed-weights panel: mean, SE, tau^2, SE of tau^2 and p are unit-free; estimates only for mu and tau^2', () => {
  for (const d of SETS) for (const alt of ['greater', 'less', 'two.sided']) for (const model of ['RE', 'EE']) {
    const sc = alt === 'two.sided' ? { steps: [0.05, 0.5, 1], delta: [1, 0.6, 0.3] } : { steps: F.VW_STEPS, delta: F.VW[1].delta };
    const a = F.fit(d.yi, d.vi, { ...sc, alternative: alt, model }), sd = Math.sqrt(Math.min(...d.vi));
    assert.deepEqual(a.delta.join(), sc.delta.join());              // the weights reported are the weights given
    assert.ok(!('par' in a) && Number.isFinite(a.se) && a.se > 0);  // an SE from the exact Hessian; no optimiser leftovers
    for (const c of SCALES) {
      const b = F.fit(d.yi.map((x) => x * c), d.vi.map((x) => x * c * c), { ...sc, alternative: alt, model });
      assert.ok(Math.abs(a.mu - b.mu / c) < 1e-9 * sd, 'mu x' + c); close(b.se / c, a.se, 1e-8, 'se'); close(b.p, a.p, 1e-8, 'p');
      assert.ok(Math.abs(a.tau2 - b.tau2 / c / c) < 1e-9 * sd * sd, 'tau2'); assert.equal(b.boundary, a.boundary);
      if (Number.isFinite(a.seTau2)) close(b.seTau2 / c / c, a.seTau2, 1e-7, 'seTau2'); else assert.ok(!Number.isFinite(b.seTau2));
    }
  }
});

test('P1 selection-model panel, step function: estimates and LRT unit-free (x 0.01, x 100)', () => {
  for (const d of SETS.slice(0, 4)) for (const steps of [[0.025], [0.025, 0.5]]) {
    const a = S.fit(d.yi, d.vi, { type: 'stepfun', steps }), sd = Math.sqrt(Math.min(...d.vi));
    for (const c of [1e-2, 100]) {
      const b = S.fit(d.yi.map((x) => x * c), d.vi.map((x) => x * c * c), { type: 'stepfun', steps });
      assert.ok(Math.abs(a.mu - b.mu / c) < 1e-4 * sd, 'mu x' + c + ': ' + a.mu + ' vs ' + b.mu / c); close(b.LRT, a.LRT, 1e-5, 'LRT');
      a.delta.forEach((x, j) => close(b.delta[j].estimate, x.estimate, 1e-3, 'delta'));
    }
  }
});

test('P2 row order: every test gives the same result on shuffled rows', () => {
  SETS.forEach((d, q) => {
    const s = shuffled(d, 77 + q);
    close(E.eggerGeneric(rows(s.yi, s.vi)).statistic, E.eggerGeneric(rows(d.yi, d.vi)).statistic, 1e-10, 'Egger');
    assert.equal(E.beggMazumdar(rows(s.yi, s.vi)).p, E.beggMazumdar(rows(d.yi, d.vi)).p);
    for (const method of ['DL', 'PM', 'REML']) close(RG.regtest(s.yi, s.vi, { method, predictor: 'ni', ni: s.ni }).zval, RG.regtest(d.yi, d.vi, { method, predictor: 'ni', ni: d.ni }).zval, 1e-9, 'regtest ' + method);
    for (const type of FS.TYPES) assert.equal(FS.fsn(s.yi, s.vi, { type }).fsnum, FS.fsn(d.yi, d.vi, { type }).fsnum);
    const a = T.tes(d.yi, d.vi, {}), b = T.tes(s.yi, s.vi, {}); assert.equal(b.O, a.O); close(b.pval, a.pval, 1e-10, 'tes p');
    const f = { steps: [0.025, 0.5, 1], delta: [1, 0.5, 0.2] }; close(F.fit(s.yi, s.vi, f).mu, F.fit(d.yi, d.vi, f).mu, 1e-10, 'fixed weights');
  });
});

test('P2 Begg rank test with ties: main table and panel against metafor ranktest() and meta metabias() (tau-b; normal p with ties, exact p without)', () => {
  const ref = here('rbug-pb-c-begg-ties.json');
  for (const [name, s] of Object.entries(ref.sets)) {
    const vi = s.sei.map((x) => x * x), m = E.beggMazumdar(rows(s.yi, vi)), ex = RG.ranktest(s.yi, vi, { exact: true }), no = RG.ranktest(s.yi, vi, { exact: false });
    close(m.tau, s.tau, 1e-9, name + ' main tau'); close(ex.tau, s.tau, 1e-9, name + ' panel tau');
    close(no.pval, s.pNormal, 1e-8, name + ' normal p'); close(no.pval, s.pMeta, 1e-8, name + ' meta::metabias p (no continuity correction)');
    if (s.pExact !== null) { close(ex.pval, s.pExact, 1e-8, name + ' panel p'); close(m.p, s.pExact, 1e-6, name + ' main-table p'); }
    else { // k = 200: metafor 4.8-0 prints NaN. The panel falls back to the normal p and says so; the main table gives the exact p.
      assert.match(ex.method, /k > 170/); close(ex.pval, s.pNormal, 1e-8, 'fallback'); assert.ok(Math.abs(m.p - s.pNormal) < 0.005 && m.p !== ex.pval);
    }
  }
  // the tied sets take the normal branch and are labelled
  assert.match(RG.ranktest(ref.sets.tiedSE.yi, ref.sets.tiedSE.sei.map((x) => x * x), {}).method, /ties/);
});

test('P4 fixed-weights cut-points: weights cannot be detached from their interval', () => {
  const d = SETS[1], ok = F.fit(d.yi, d.vi, { steps: [0.025, 0.5, 1], delta: [1, 0.5, 0.2] });
  const refuse = (steps, delta, re) => assert.throws(() => F.fit(d.yi, d.vi, { steps, delta }), re);
  refuse([0.5, 0.025, 1], [0.5, 1, 0.2], /increasing order/);        // weightr: fitted with the weights on the wrong intervals
  refuse([0.025, 0.025, 1], [1, 0.5, 0.2], /only once/);
  refuse([0, 0.5, 1], [1, 0.5, 0.2], /above 0/);
  refuse([0.025, 0.5], [1, 0.5], /3 p-value intervals .* but 2 weights/);
  refuse([0.025, 0.5], [1, 0.5, 0.2, 0.1], /but 4 weights/);
  refuse([0.025, 1], [1, -1], /negative/);
  assert.throws(() => F.fit(d.yi, d.vi, { steps: [0.025, 1], delta: [0, 1] }), /weight 0/);   // a study in a zero-weight interval
  // 1 is appended; only ratios of the weights matter
  for (const alt of [{ steps: [0.025, 0.5], delta: [1, 0.5, 0.2] }, { steps: [0.025, 0.5, 1], delta: [7, 3.5, 1.4] }]) { const r = F.fit(d.yi, d.vi, alt); close(r.mu, ok.mu, 1e-9, 'mu'); close(r.se, ok.se, 1e-8, 'se'); }
  // an interval with no study is counted and shown, and the fit goes through
  const e = F.fit(d.yi, d.vi, { steps: [1e-12, 0.5, 1], delta: [1, 0.5, 0.2] }); assert.equal(e.counts[0], 0); assert.equal(e.emptyIntervals, 1); assert.ok(Number.isFinite(e.mu));
  // a p-value on a cut-point belongs to the interval that ends there (p <= step), as metafor
  const M = F._prepare([0.4, 0.1, 0.0], [0.04, 0.04, 0.04], F.spec([0.5, 1], [1, 0.5]), 'greater'); assert.equal(M.p[2], 0.5); assert.equal(M.grp[2], 0);
});

test('P4 selection-model panel cut-points: order and duplicates do not matter (no weights are attached); 0 and too many steps are refused; empty interval warned', () => {
  const d = SETS[1], a = S.fit(d.yi, d.vi, { type: 'stepfun', steps: [0.025, 0.5] });
  for (const steps of [[0.5, 0.025], [0.025, 0.025, 0.5], [0.025, 0.5, 1]]) { const b = S.fit(d.yi, d.vi, { type: 'stepfun', steps }); close(b.mu, a.mu, 1e-6, 'mu'); close(b.LRT, a.LRT, 1e-6, 'LRT'); assert.equal(b.LRTdf, 2); }
  assert.throws(() => S.fit(d.yi, d.vi, { type: 'stepfun', steps: [0, 0.5] }), /must be > 0/);
  assert.throws(() => S.fit(d.yi.slice(0, 4), d.vi.slice(0, 4), { type: 'stepfun', steps: [0.01, 0.05, 0.1, 0.5] }), /too small/);
  assert.ok(S.fit(d.yi, d.vi, { type: 'stepfun', steps: [1e-12, 0.5] }).warnings.some((w) => /do not contain any observed p-values/.test(w)));
});

test('P6 direction: mirrored effects with the mirrored option give mirrored results', () => {
  for (const d of SETS) {
    const ym = d.yi.map((x) => -x);
    const e = E.eggerGeneric(rows(d.yi, d.vi)), em = E.eggerGeneric(rows(ym, d.vi)); close(em.statistic, -e.statistic, 1e-12, 'Egger'); close(em.p, e.p, 1e-12, 'Egger p');
    const b = E.beggMazumdar(rows(d.yi, d.vi)), bm = E.beggMazumdar(rows(ym, d.vi)); close(bm.tau, -b.tau, 1e-12, 'Begg tau'); assert.equal(bm.p, b.p);
    for (const predictor of ['sei', 'vi', 'ninv']) { const a = RG.regtest(d.yi, d.vi, { method: 'DL', predictor, ni: d.ni }), m = RG.regtest(ym, d.vi, { method: 'DL', predictor, ni: d.ni }); close(m.zval, -a.zval, 1e-10, 'regtest'); close(m.est, -a.est, 1e-10, 'limit'); close(m.ciLb, -a.ciUb, 1e-10, 'limit CI'); }
    for (const o of [{ type: 'Rosenthal' }, { type: 'Rosenthal', pool: 'fisher' }, { type: 'Binomial' }, { type: 'Orwin' }, { type: 'Orwin', target: 0.05 }, { type: 'Rosenberg' }, { type: 'General' }, { type: 'General', target: 0.05 }]) {
      const o2 = Object.assign({}, o); if (o2.target) o2.target = -o2.target; assert.equal(FS.fsn(ym, d.vi, o2).fsnum, FS.fsn(d.yi, d.vi, o).fsnum, 'fail-safe N ' + JSON.stringify(o));
    }
    // Orwin: a target given with the wrong sign is turned to the side of the estimate, and the target used is returned
    assert.equal(FS.fsn(d.yi, d.vi, { type: 'Orwin', target: -0.05 }).fsnum, FS.fsn(d.yi, d.vi, { type: 'Orwin', target: 0.05 }).fsnum);
    for (const alt of ['two.sided', 'greater', 'less']) for (const ta of ['greater', 'less', 'two.sided']) {
      const a = T.tes(d.yi, d.vi, { alternative: alt, tesAlternative: ta, H0: 0.02 }), m = T.tes(ym, d.vi, { alternative: flip[alt], tesAlternative: ta, H0: -0.02 });
      assert.equal(m.O, a.O, 'tes O ' + alt); close(m.E, a.E, 1e-10, 'tes E'); close(m.pval, a.pval, 1e-10, 'tes p');
      const al = a.thetaLim.slice().sort(), ml = m.thetaLim.map((x) => -x).sort();
      al.forEach((x, i) => { if (Number.isNaN(x)) assert.ok(Number.isNaN(ml[i])); else assert.ok(Math.abs(x - ml[i]) < 1e-9, 'theta.lim'); });
    }
    for (const alt of ['greater', 'less', 'two.sided']) {
      const sc = alt === 'two.sided' ? { steps: [0.05, 0.5, 1], delta: [1, 0.6, 0.3] } : { steps: F.VW_STEPS, delta: F.VW[1].delta };
      const a = F.fit(d.yi, d.vi, { ...sc, alternative: alt }), m = F.fit(ym, d.vi, { ...sc, alternative: flip[alt] });
      close(m.mu, -a.mu, 1e-10, 'fixed weights mu ' + alt); close(m.se, a.se, 1e-9, 'se'); close(m.lower, -a.upper, 1e-9, 'CI'); close(m.tau2, a.tau2, 1e-9, 'tau2'); close(m.logLik, a.logLik, 1e-10, 'logLik');
    }
  }
});

test('P8 starting values: fixed-weights panel reaches the higher maximum where weightr and metafor stop at a local one, in every unit', () => {
  const wr = here('rbug-pb-c-weightr-scales.json').fits, ref = here('../../../../pubbias-tests/validate/fixed-weights-reference.json');
  const d = ref.data.sim12, s = ref.scenarios.sev1, M = F._prepare(d.yi, d.vi, F.spec(s.steps, s.delta), 'greater');
  const page = F.fit(d.yi, d.vi, { steps: s.steps, delta: s.delta });
  const w1 = wr.find((w) => w.set === 'sim12' && w.scenario === 'sev1' && w.c === 1), w3 = wr.find((w) => w.set === 'sim12' && w.scenario === 'sev1' && w.c === 1000);
  assert.ok(Math.abs(w1.mu - w3.mu) > 0.05, 'weightr itself changes with the unit: ' + w1.mu + ' vs ' + w3.mu);
  for (const w of [w1, w3]) assert.ok(page.logLik > F._loglik(M, w.mu, w.tau2, 0).f + 0.3, 'page logLik ' + page.logLik + ' above weightr\'s point');
  for (const c of [1e-3, 1e-2, 1e3]) { const b = F.fit(d.yi.map((x) => x * c), d.vi.map((x) => x * c * c), { steps: s.steps, delta: s.delta }); close(b.mu / c, page.mu, 1e-9, 'x' + c); assert.equal(b.tau2, 0); }
  // weightr stops with an error for x 0.001 and x 0.01 on every pinned set tried (20 fits); the page fits them
  const failed = wr.filter((w) => w.c < 1); assert.equal(failed.length, 20); assert.ok(failed.every((w) => /non-finite finite-difference/.test(w.error)));
  for (const set of ['bcg', 'cohen1981', 'molloy2014', 'three']) for (const scn of ['sev1', 'mod2']) {
    const dd = ref.data[set], ss = ref.scenarios[scn], a = F.fit(dd.yi, dd.vi, { steps: ss.steps, delta: ss.delta }), b = F.fit(dd.yi.map((x) => x * 1e-3), dd.vi.map((x) => x * 1e-6), { steps: ss.steps, delta: ss.delta });
    assert.ok(Math.abs(a.mu - b.mu * 1e3) < 1e-8, set + ' ' + scn);
  }
});

test('P10 level and alpha controls change what depends on them', () => {
  const d = SETS[2], f = { steps: [0.025, 0.5, 1], delta: [1, 0.5, 0.2] };
  const a = F.fit(d.yi, d.vi, { ...f, level: 0.95 }), b = F.fit(d.yi, d.vi, { ...f, level: 0.8 });
  close((a.upper - a.lower) / a.se, 2 * 1.959963984540054, 1e-9, '95%'); close((b.upper - b.lower) / b.se, 2 * 1.2815515655446004, 1e-9, '80%'); assert.equal(a.mu, b.mu);
  close((b.tau2Upper - b.tau2) / b.seTau2, 1.2815515655446004, 1e-9, 'tau2 interval uses the level too');
  assert.throws(() => F.fit(d.yi, d.vi, { ...f, level: 1 }), /confidence level/);
  // fail-safe N: alpha moves Rosenthal, Rosenberg and General; the target moves Orwin and General
  const y = [0.3, 0.5, 0.1, 0.2, 0.4, 0.35, -0.1, 0.6], v = [0.01, 0.04, 0.02, 0.03, 0.05, 0.01, 0.03, 0.06];
  for (const type of ['Rosenthal', 'Rosenberg', 'General']) assert.ok(FS.fsn(y, v, { type, alpha: 0.001 }).fsnum < FS.fsn(y, v, { type, alpha: 0.05 }).fsnum, type);
  assert.ok(FS.fsn(y, v, { type: 'Orwin', target: 0.01 }).fsnum > FS.fsn(y, v, { type: 'Orwin', target: 0.1 }).fsnum);
  assert.ok(FS.fsn(y, v, { type: 'General', target: 0.01 }).fsnum > FS.fsn(y, v, { type: 'General', target: 0.1 }).fsnum);
  assert.throws(() => FS.fsn(y, v, { alpha: 0.6 }), /alpha/);
  // excess significance: alpha changes which studies count as significant and their power; tes.alpha changes the limit only
  const t1 = T.tes(d.yi, d.vi, { alpha: 0.05 }), t2 = T.tes(d.yi, d.vi, { alpha: 0.001 }), t3 = T.tes(d.yi, d.vi, { alpha: 0.05, tesAlpha: 0.3 });
  assert.ok(t2.O < t1.O && t2.E < t1.E); assert.equal(t3.O, t1.O); assert.equal(t3.pval, t1.pval); assert.ok(t3.thetaLim[0] !== t1.thetaLim[0]);
  // one-sided counts never exceed the two-sided count at the same one-sided level
  assert.ok(T.tes(d.yi, d.vi, { alternative: 'greater', alpha: 0.025 }).O <= t1.O);
});

test('registry-pubbias: pools, shift, Egger p and the classification are unit-free and mirror with the data', () => {
  globalThis.AlmEgger = require('../../../../shared/egger.js');
  const A = require('../../../../shared/registry-pubbias-v1.js');
  for (let q = 0; q < 12; q++) {
    const d = gen(40 + q, 6 + q % 5, 0.3, 0.1), g = gen(90 + q, 1 + q % 3, 0, 0.1);
    const mk = (c, sg) => ({ published: d.yi.map((y, i) => ({ label: 'p' + i, est: sg * y * c, se: Math.sqrt(d.vi[i]) * c })), ghosts: g.yi.map((y, i) => ({ label: 'g' + i, est: sg * y * c, se: Math.sqrt(g.vi[i]) * c })) });
    const a = A.assess(mk(1, 1));
    for (const [c, sg] of [[1e-4, 1], [1e3, 1], [1, -1], [1e-2, -1]]) {
      const b = A.assess(mk(c, sg));
      assert.equal(b.classification, a.classification); close(sg * b.measuredShift / c, a.measuredShift, 1e-9, 'shift'); close(sg * b.published.mu / c, a.published.mu, 1e-9, 'pool');
      if (a.egger) close(b.egger.p, a.egger.p, 1e-9, 'Egger p');
    }
  }
});
