// nma-pro-v2 (NMA Pro v8.0): network meta-regression must not depend on the direction a row is typed in.
// Runs the page's own NetworkMetaRegression / MultiCovariateMetaReg / categoricalAnalysis (main inline script, node:vm).
//
// Reference values: R 4.5.1 with metafor 4.8-0. The model is y = X d + slope * (x - mean(x)) * (a(t1) - a(t2)),
// a(t) = 0 for the reference and 1 otherwise (one common treatment-by-covariate interaction). REML and ML:
// rma.mv(yi, vi, mods = cbind(X, xint), intercept = FALSE, random = ~ 1 | study). FE, DL (generalised moment estimator
// (Q - df) / tr(P)) and PM (Q(tau2) = df): the same GLS written out in base R with solve() and uniroot().
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro, effectRow } from './helpers/nma-pro-vm.mjs';

const get = loadNmaPro();
const NMR = get('NetworkMetaRegression');
const Multi = get('MultiCovariateMetaReg');

const RAW = [['ab1','B','A',-0.42,0.12,1],['ab2','B','A',-0.01,0.15,2],['ab3','B','A',-0.53,0.10,3],['ab4','B','A',0.25,0.14,4],
  ['ab5','B','A',-0.02,0.11,5],['ab6','B','A',0.41,0.13,6],['ac1','C','A',-0.95,0.13,1],['ac2','C','A',-0.51,0.12,2.5],
  ['ac3','C','A',-1.0,0.16,3],['ac4','C','A',-0.44,0.11,4.5],['ac5','C','A',-0.3,0.14,5],['ac6','C','A',-0.3,0.12,6.5],
  ['bc1','C','B',-0.52,0.12,1.5],['bc2','C','B',-0.2,0.15,3.5],['bc3','C','B',-0.81,0.13,5.5],['dc1','D','C',0.35,0.14,2],
  ['dc2','D','C',0.0,0.12,4],['da1','D','A',-0.4,0.15,3],['da2','D','A',0.15,0.13,6]];
const rows = (flip = () => false) => RAW.map(([name, t1, t2, yi, se, x], i) =>
  flip(i) ? effectRow(name, t2, t1, -yi, se, { year: x }) : effectRow(name, t1, t2, yi, se, { year: x }));
const fit = (data, opts = {}) => NMR.analyze(data, 'year', { effectMeasure: 'SMD', reference: 'A', estimator: 'REML', ...opts });
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b}`);

// reference A: slope, SE, p, tau2 with the covariate, tau2 without, d_B, d_C, d_D
const R_A = {
  FE: [0.141051866444, 0.0194767880578, 4.41953933562e-13, 0, 0, -0.0807832750582, -0.57240446843, -0.338304756922],
  DL: [0.140915859556, 0.0356153582973, 7.60228844895e-05, 0.037111379646, 0.0869644915779, -0.0514486215437, -0.568045498694, -0.32475492618],
  PM: [0.140910967243, 0.0351788069263, 6.18696440786e-05, 0.0358147979829, 0.0851390865951, -0.051697700984, -0.568061883935, -0.324876941447],
  REML: [0.140911510934, 0.0352270395622, 6.33170142971e-05, 0.0359572583484, 0.0852840349345, -0.051669661933, -0.568060007231, -0.324863210868],
  ML: [0.140865777512, 0.0313158190157, 6.85213305404e-06, 0.025045725541, 0.0692577650133, -0.0544562838685, -0.568283168407, -0.326221526531],
};

for (const [est, R] of Object.entries(R_A)) {
  test(`meta-regression slope, SE, p and tau2 equal the R reference (${est}, reference A)`, () => {
    const r = fit(rows(), { estimator: est });
    assert.equal(r.applicable, true, r.message);
    close(r.slope, R[0], 2e-7, 'slope');
    close(r.slopeSE, R[1], 2e-7, 'slope SE');
    close(r.slopePValue / R[2], 1, 1e-4, 'p-value ratio');
    close(r.tau2, R[3], 2e-7, 'tau2 with the covariate');
    close(r.tau2Base, R[4], 2e-7, 'tau2 without the covariate');
    ['B', 'C', 'D'].forEach((t, k) => close(r.effectsAtMean[t].estimate, R[5 + k], 2e-7, `d_${t} at the covariate mean`));
    if (est === 'FE') assert.ok(Number.isNaN(r.R2), 'R2 is not estimable when tau2 is 0 without the covariate');
    else close(r.R2, 100 * (R[4] - R[3]) / R[4], 1e-3, 'R2 = share of tau2 removed');
  });
}

test('with another reference the model is a different one, and it too equals R (reference C, REML)', () => {
  const r = fit(rows(), { reference: 'C' });
  close(r.slope, -0.0682441349326, 2e-7, 'slope');
  close(r.slopeSE, 0.057519753852, 2e-7, 'slope SE');
  close(r.tau2, 0.0829026019054, 2e-7, 'tau2');
  assert.equal(r.reference, 'C');
});

test('the slope does not change when rows are typed the other way round, or in another order', () => {
  const base = fit(rows());
  const variants = {
    'every row reversed': rows(() => true),
    'odd rows reversed': rows(i => i % 2 === 1),
    'the B vs A rows reversed': rows(i => i < 6),
    'rows in reverse order': rows().reverse(),
  };
  for (const [what, data] of Object.entries(variants)) {
    const r = fit(data);
    close(r.slope, base.slope, 1e-9, `slope, ${what}`);
    close(r.slopeSE, base.slopeSE, 1e-9, `slope SE, ${what}`);
    close(r.tau2, base.tau2, 1e-9, `tau2, ${what}`);
    close(r.intercept, base.intercept, 1e-9, `level of the bubble-plot line, ${what}`);
  }
});

test('an effect that grows by 0.1 per unit in every comparison with the reference is recovered whatever the direction', () => {
  const mk = flip => [1, 2, 3, 4, 5, 6].flatMap(x => [['B', -0.5], ['C', -1.0]].map(([t, d0], k) => {
    const y = d0 + 0.1 * (x - 3.5);
    return flip(x, k) ? effectRow(`${t}${x}`, 'A', t, -y, 0.1, { year: x }) : effectRow(`${t}${x}`, t, 'A', y, 0.1, { year: x });
  }));
  for (const flip of [() => false, () => true, (x, k) => k === 0, x => x % 2 === 0]) {
    const r = fit(mk(flip), { estimator: 'DL' });
    close(r.slope, 0.1, 1e-9, 'slope');
    close(r.effectsAtMean.B.estimate, -0.5, 1e-9, 'd_B at the covariate mean');
    close(r.effectsAtMean.C.estimate, -1.0, 1e-9, 'd_C at the covariate mean');
  }
});

test('the bubble-plot points are the rows that involve the reference, as "other treatment vs reference"', () => {
  const r = fit(rows(i => i % 2 === 1));
  assert.equal(r.nRows, 19);
  assert.equal(r.nInformative, 14);
  assert.equal(r.data.length, 14);
  const ab2 = r.data.find(p => p.study === 'ab2');
  assert.equal(ab2.y, -0.01, 'ab2 was typed as A vs B (+0.01) and is shown as B vs A');
  assert.equal(r.data.some(p => p.study === 'bc1'), false, 'a C vs B row carries no information on the common slope');
});

test('rows between two non-reference treatments alone do not give a slope', () => {
  const r = fit(rows().filter(s => s.treatment2 !== 'A' || s.name.startsWith('ab')), { reference: 'D' });
  assert.equal(r.applicable, false);
  assert.match(r.message, /reference/);
});

test('a covariate that is blank on a usable row is refused, not read as 0', () => {
  const data = rows(); data[3] = { ...data[3], year: '' };
  const r = fit(data);
  assert.equal(r.applicable, false);
  assert.match(r.message, /1 of 19/);
});

test('multi-covariate table: same slope as the single-covariate model, whatever the direction', () => {
  const AppState = get('AppState'); AppState.reference = 'A'; AppState.effectMeasure = 'SMD';
  const a = Multi.analyze(rows(), ['year'], { effectMeasure: 'SMD', reference: 'A', estimator: 'REML' });
  const b = Multi.analyze(rows(i => i % 3 === 0), ['year'], { effectMeasure: 'SMD', reference: 'A', estimator: 'REML' });
  assert.equal(a.applicable, true, a.message);
  close(a.results[0].slope, R_A.REML[0], 2e-7, 'slope');
  close(a.results[0].se, R_A.REML[1], 2e-7, 'SE');
  close(b.results[0].slope, a.results[0].slope, 1e-9, 'slope after reversing rows');
  close(b.results[0].pValue, a.results[0].pValue, 1e-9, 'p after reversing rows');
  close(a.results[0].R2, (R_A.REML[4] - R_A.REML[3]) / R_A.REML[4], 1e-5, 'R2 as a fraction');
});

test('subgroup analysis: Q total is the Q of the network, the same whatever the direction of the rows', () => {
  const grp = data => data.map(s => ({ ...s, era: s.year < 3.6 ? 'early' : 'late' }));
  const a = NMR.categoricalAnalysis(grp(rows()), 'era', { effectMeasure: 'SMD', reference: 'A' });
  const b = NMR.categoricalAnalysis(grp(rows(i => i % 2 === 0)), 'era', { effectMeasure: 'SMD', reference: 'A' });
  assert.equal(a.applicable, true, a.message);
  close(a.Qtotal, 101.587208423, 1e-6, 'Q total (R: residual Q of the common-effect network fit)');
  close(b.Qtotal, a.Qtotal, 1e-9, 'Q total after reversing rows');
  close(b.Qbetween, a.Qbetween, 1e-9, 'Q between after reversing rows');
});
