// HTA Pro evidence-synthesis panels (metaMethods.js, nma.js) against metafor and netmeta
// (hta-synthesis-r-validation.R -> .json): 50 pairwise data sets (k = 2 to 40, three outcome scales),
// 16 extra sets for the rank test (tied SEs: normal approximation; up to 60 studies), 20 two-arm networks (10 log odds
// ratio, 10 Hedges' g).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const req = createRequire(import.meta.url);
const AlmTail = req('../../../../shared/upper-tail.js'), AlmMaCore = req('../../../../shared/ma-core.js');   // the page loads both before the engines
const { MetaAnalysisMethods, NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js', 'engine/metaMethods.js'], ['MetaAnalysisMethods', 'NetworkMetaAnalysis'], { AlmTail, AlmMaCore });
const fx = readFixture('hta-synthesis-r-validation.json');
const studies = c => c.yi.map((y, i) => ({ effect: y, se: c.sei[i], year: c.year ? c.year[i] : undefined, label: 'S' + i }));
const scaleOf = c => Math.max(...c.yi.map(Math.abs), ...c.sei);
function tracker() {
  const worst = {};
  const near = (what, id, a, b, tol, floor = 0) => {
    const d = Math.abs(a - b) / Math.max(Math.abs(b), floor, 1e-300);
    worst[what] = Math.max(worst[what] || 0, d);
    assert.ok(d <= tol, `${id} ${what}: page ${a} R ${b} (rel ${d.toExponential(2)})`);
  };
  return { near, report: label => console.log(label, Object.entries(worst).map(([k, v]) => `${k} ${v.toExponential(1)}`).join(', ')) };
}

test('fixture: 50 + 16 pairwise sets and 20 networks', () => {
  assert.equal(fx.pairwise.length, 50); assert.equal(fx.extra.length, 16); assert.equal(fx.network.length, 20);
  assert.equal(fx.network.filter(n => n.type === 'continuous').length, 10);
});

test('pooled estimate, SE, interval, p, tau², Q, I² and prediction interval equal metafor for REML, DL, PM and the fixed-effect fit', () => {
  const T = tracker();
  for (const c of [...fx.pairwise, ...fx.extra]) {
    const st = studies(c), sc = scaleOf(c);
    for (const m of ['REML', 'DL', 'PM', 'FE']) {
      const R = c[m]; if (!R) continue;
      const r = new MetaAnalysisMethods({ method: m === 'FE' ? 'DL' : m, autoHKSJ: false }).calculatePooledEffect(st);
      const x = m === 'FE' ? r.fixed : r.random, id = `${c.id} ${m}`;
      T.near('estimate', id, x.effect, R.b, 1e-9, sc); T.near('SE', id, x.se, R.se, 1e-9);
      T.near('CI', id, x.ci_lower, R.ci[0], 1e-8, sc); T.near('CI', id, x.ci_upper, R.ci[1], 1e-8, sc);
      T.near('p', id, x.pValue, R.p, 1e-8, 1e-300);
      if (m === 'FE') continue;
      T.near('tau2', id, r.heterogeneity.tauSquared, R.tau2, 1e-6, sc * sc * 1e-6);
      T.near('Q', id, r.heterogeneity.Q, R.Q, 1e-11, 1e-9); T.near('Q p', id, r.heterogeneity.pValueQ, R.Qp, 1e-9, 1e-3);
      T.near('I2', id, r.heterogeneity.I2, R.I2, 1e-10, 1);
      if (R.pi && R.pi[0] !== null) { T.near('PI', id, r.heterogeneity.predictionInterval.lower, R.pi[0], 1e-8, sc); T.near('PI', id, r.heterogeneity.predictionInterval.upper, R.pi[1], 1e-8, sc); }
    }
  }
  T.report('pooled fits: max rel diff');
});

test('Paule-Mandel tau² solves its own equation: generalised Q = k - 1, or tau² = 0 when Q(0) <= k - 1', () => {
  let n = 0;
  for (const c of [...fx.pairwise, ...fx.extra]) {
    const st = studies(c), k = st.length;
    const t2 = new MetaAnalysisMethods({ method: 'PM', autoHKSJ: false }).calculatePooledEffect(st).heterogeneity.tauSquared;
    const Q = tt => { const w = c.sei.map(s => 1 / (s * s + tt)); const sw = w.reduce((a, b) => a + b, 0); const mu = w.reduce((a, b, i) => a + b * c.yi[i], 0) / sw; return w.reduce((a, b, i) => a + b * (c.yi[i] - mu) ** 2, 0); };
    if (t2 > 0) { n++; assert.ok(Math.abs(Q(t2) - (k - 1)) <= 1e-9 * k, `${c.id}: Q(tau²) - (k-1) = ${Q(t2) - (k - 1)}`); }
    else assert.ok(Q(0) <= k - 1 + 1e-12, `${c.id}: tau² = 0 although Q(0) = ${Q(0)} > k - 1`);
  }
  assert.ok(n >= 20, 'enough positive roots');
});

test('cumulative and leave-one-out fits equal metafor cumul() and leave1out()', () => {
  const T = tracker();
  for (const c of fx.pairwise) {
    const st = studies(c), sc = scaleOf(c), e = new MetaAnalysisMethods({ method: 'REML', autoHKSJ: false });
    if (c.cumul) e.cumulativeMetaAnalysis(st, 'year').results.forEach((x, i) => { T.near('cumulative estimate', c.id, x.effect, c.cumul.b[i], 1e-8, sc); T.near('cumulative SE', c.id, x.se, c.cumul.se[i], 1e-8); });
    if (c.loo) e.leaveOneOut(st).results.forEach((x, i) => { T.near('leave-one-out estimate', c.id, x.effect, c.loo.b[i], 1e-8, sc); T.near('leave-one-out SE', c.id, x.se, c.loo.se[i], 1e-8); T.near('leave-one-out tau2', c.id, x.tau ** 2, c.loo.tau2[i], 1e-5, sc * sc * 1e-6); });
  }
  T.report('cumulative / leave-one-out: max rel diff');
});

test('Begg rank test equals metafor ranktest(): tau, and the exact or tie-corrected normal p-value', () => {
  const T = tracker(); let exact = 0, normal = 0;
  for (const c of [...fx.pairwise, ...fx.extra]) {
    if (!c.rank) continue;
    const b = new MetaAnalysisMethods({ method: 'REML', autoHKSJ: false }).beggTest(studies(c));
    assert.ok(!b.error, `${c.id}: ${b.error}`);
    T.near('tau', c.id, b.tau, c.rank.tau, 1e-12, 1e-3);
    const isExact = c.rank.exact !== undefined ? c.rank.exact : true;       // the 50 main sets have no ties
    T.near('p', c.id, b.pValue, c.rank.p !== undefined ? c.rank.p : c.rank.p_default, 1e-10, 1e-6);
    assert.equal(/^Exact/.test(b.method), isExact, `${c.id} method: ${b.method}`);
    if (isExact) exact++; else normal++;
  }
  assert.ok(exact >= 40 && normal >= 5, `exact ${exact}, normal ${normal}`);
  T.report(`rank test (${exact} exact, ${normal} normal approximation): max rel diff`);
});

test('Egger regression test equals metafor regtest(model = "lm", predictor = "sei")', () => {
  const T = tracker();
  for (const c of [...fx.pairwise, ...fx.extra]) {
    if (!c.egger) continue;
    const g = new MetaAnalysisMethods({ method: 'REML', autoHKSJ: false }).eggerTest(studies(c));
    if (g.error) continue;
    T.near('t', c.id, g.t, c.egger.t, 1e-9, 1e-6); T.near('p', c.id, g.pValue, c.egger.p, 1e-9, 1e-6);
    if (c.egger.intercept !== undefined) T.near('coefficient', c.id, g.intercept, c.egger.intercept, 1e-9, 1e-6);
  }
  T.report('Egger: max rel diff');
});

test('trim-and-fill (fixed effect, L0) imputes the same number of studies as metafor trimfill()', () => {
  let n = 0;
  for (const c of fx.pairwise) {
    if (!c.trimfill) continue;
    const t = new MetaAnalysisMethods({ method: 'REML', autoHKSJ: false }).trimAndFill(studies(c), 'auto', { estimator: 'L0' });
    assert.equal(t.nMissing, c.trimfill.k0, `${c.id} k0`); n++;
    if (t.adjusted && c.trimfill.k0 > 0) assert.ok(Math.abs(t.adjusted.effect - c.trimfill.b) <= 1e-9 * scaleOf(c), `${c.id} adjusted estimate: page ${t.adjusted.effect} R ${c.trimfill.b}`);
  }
  assert.ok(n >= 35);
});

test('influence diagnostics equal metafor influence(): Cook\'s distance, DFFITS, DFBETAS, hat values, covariance ratio', () => {
  const T = tracker();
  for (const c of fx.pairwise) {
    if (!c.influence) continue;
    const inf = new MetaAnalysisMethods({ method: 'REML', autoHKSJ: false }).influenceDiagnostics(studies(c));
    assert.ok(!inf.error, `${c.id}: ${inf.error}`);
    inf.diagnostics.forEach((d, i) => {
      T.near("Cook's distance", c.id, d.cooksD, c.influence.cook[i], 1e-6, 1e-9); T.near('DFFITS', c.id, d.dffits, c.influence.dffits[i], 1e-6, 1e-6);
      T.near('DFBETAS', c.id, d.dfbetas, c.influence.dfbetas[i], 1e-6, 1e-6); T.near('hat', c.id, d.hatValue, c.influence.hat[i], 1e-8); T.near('covariance ratio', c.id, d.covRatio, c.influence.covr[i], 1e-8);
    });
  }
  T.report('influence: max rel diff');
});

test('fixed-effect network meta-analysis equals netmeta: effects, SEs, Q, every pairwise contrast, P-scores', async () => {
  const T = tracker();
  for (const c of fx.network) {
    // The reference the R fixture was fitted with is given by name. ("Auto" used to pick it by row position among
    // equally connected treatments; it is now picked by label - hta-nma-auto-reference-row-order.test.mjs.)
    const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: c.reference });
    e.setData(c.rows, c.type);
    const r = await e.run();
    assert.equal(r.reference, c.reference, `${c.id} reference`);
    for (const ef of r.effects) { const i = c.treatments.indexOf(ef.treatment); T.near(c.type + ' effect', c.id, ef.mean, c.effect[i], 1e-10, 1e-3); T.near(c.type + ' SE', c.id, ef.se, c.se[i], 1e-10); }
    T.near('Q', c.id, r.Q, c.Q, 1e-9, 1e-6); assert.equal(r.df, c.df, `${c.id} df`);
    const names = r.leagueTable.treatments;
    for (let i = 0; i < names.length; i++) for (let j = 0; j < names.length; j++) if (i !== j) {
      const a = c.all_treatments.indexOf(names[j]), b = c.all_treatments.indexOf(names[i]);
      T.near('league contrast', c.id, r.leagueTable.table[i][j].effect, c.TE[a][b], 1e-10, 1e-3);
    }
    for (const s of r.sucra) T.near('P-score', c.id, s.pScore / 100, c.pscore[c.all_treatments.indexOf(s.treatment)], 1e-10, 1e-3);
  }
  T.report('network: max rel diff');
});
