// Truthcert1 (TruthCert-PairwisePro): the pooling engine against R.
//
// The page a visitor reaches is Truthcert1/index.html, which links to TruthCert-PairwisePro-v1.0-production.html;
// that page loads shared/upper-tail.js, shared/ma-core.js, shared/heterogeneity-ci.js and Truthcert1/app.min.js.
// This test loads those four files whole into one context (with a stand-in for the page) and calls the engine's
// own functions on every data set of truthcert1-r-validation.json, which truthcert1-r-validation.R wrote with
// metafor and meta. The three functions the page defines inline (DL meta-regression, cumulative by year and by
// precision) are cut out of the HTML and run in the same context.
//
// TC1_ROOT points the test at another copy of Truthcert1 (used to show that it fails on the code before the fix).
// TC1_PRINT=1 prints the worst difference of every quantity.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.TC1_ROOT || path.resolve(HERE, '../../../../Truthcert1');
const REF = JSON.parse(fs.readFileSync(path.join(HERE, 'truthcert1-r-validation.json'), 'utf8'));
const HTML = 'TruthCert-PairwisePro-v1.0-production.html';

// ---- the page, loaded whole -------------------------------------------------------------------------------
const els = {};
const any = () => new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === 'then' ? undefined
    : k === Symbol.iterator ? function* () {} : any(),
  apply: () => any(), construct: () => any(), set: () => true,
});
const doc = new Proxy(function () {}, {
  get: (t, k) => k === 'getElementById' ? id => els[id] || any() : any()[k], set: () => true,
});
const c = vm.createContext({
  console, Math, JSON, isFinite, isNaN, parseFloat, parseInt, Number, String, Array, Object, Date, Map, Set,
  Float64Array, Symbol, Promise, Error, RegExp,
  setTimeout() {}, clearTimeout() {}, setInterval() {}, requestAnimationFrame() {},
  document: doc, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, navigator: { userAgent: 'node' },
  location: { href: '', search: '', hash: '' }, performance: { now: () => Date.now() }, Plotly: any(), alert() {},
  confirm: () => true, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {},
});
c.window = c; c.self = c; c.globalThis = c;
for (const f of ['../shared/upper-tail.js', '../shared/ma-core.js', '../shared/heterogeneity-ci.js', 'app.min.js'])
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });

// The inline functions of the page: the text from `head` to the brace that closes it.
const html = fs.readFileSync(path.join(ROOT, HTML), 'utf8').replace(/\r\n/g, '\n');
function cut(head) {
  const i = html.indexOf(head);
  assert.ok(i >= 0, `${HTML} has no "${head}"`);
  for (let d = 0, j = html.indexOf('{', i); j < html.length; j++) {
    if (html[j] === '{') d++;
    else if (html[j] === '}' && --d === 0) return html.slice(i, j + 1);
  }
  throw new Error('not closed: ' + head);
}
c.showToast = () => {};
c.sanitizeHTML = s => String(s);
for (const head of ['function pairwiseStudyYears(', 'function pairwiseMetaRegTau2(', 'function cumulativeByYear(',
  'function cumulativeByPrecision(', 'window.runMetaRegression = function()'])
  vm.runInContext(cut(head), c, { filename: HTML });

const set = (k, v) => vm.runInContext(`AppState.settings.${k}=${JSON.stringify(v)}`, c);

// ---- comparison ---------------------------------------------------------------------------------------------
// Every quantity keeps its largest difference |page - R| / max(|R|, scale); `scale` is the size of the data
// (so that a value that is 0 by chance is not compared in relative terms).
const D = {};
function rec(q, page, r, id, scale = 1) {
  if (r === null || r === undefined) return;
  const d = D[q] || (D[q] = { n: 0, max: 0, w: '', bad: [] }); d.n++;
  if (typeof page !== 'number' || !Number.isFinite(page)) { d.bad.push(`${id}: page ${page}, R ${r}`); return; }
  const e = Math.abs(page - r) / Math.max(Math.abs(r), scale, 1e-300);
  if (e >= d.max) { d.max = e; d.w = `${id}: page ${page}, R ${r}`; }
}
const T = f => { try { return f(); } catch (e) { return { __err: e.message }; } };
let nSets = 0;

// The restricted log-likelihood of a random-effects model with design columns X (constant dropped), written here
// independently of the page. REML is its maximum over tau2 >= 0. metafor climbs from a starting value by Fisher
// scoring and can stop on a lower peak; the page searches for the highest. Where the two tau2 differ, the fit with
// the higher restricted likelihood is the REML estimate; a set where that is the page's is listed in `lowerPeakInR`
// and the quantities that follow from tau2 are not compared for it.
function reml(y, v, X, t) {
  const w = v.map(e => 1 / (e + t)), p = X.length, S = (f) => y.reduce((a, _, i) => a + f(i), 0);
  const A = X.map(a => X.map(b => S(i => w[i] * a[i] * b[i]))), g = X.map(a => S(i => w[i] * a[i] * y[i]));
  let det, beta;
  if (p === 1) { det = A[0][0]; beta = [g[0] / det]; }
  else { det = A[0][0] * A[1][1] - A[0][1] * A[1][0]; beta = [(A[1][1] * g[0] - A[0][1] * g[1]) / det, (A[0][0] * g[1] - A[1][0] * g[0]) / det]; }
  return -0.5 * (S(i => Math.log(v[i] + t)) + Math.log(det) + S(i => w[i] * (y[i] - X.reduce((a, col, j) => a + beta[j] * col[i], 0)) ** 2));
}
const lowerPeakInR = [];
function pageHasHigherPeak(what, y, v, X, tPage, tR, sc) {
  if (!(Math.abs(tPage - tR) > 1e-6 * Math.max(tR, sc * sc))) return false;
  const a = reml(y, v, X, tPage), b = reml(y, v, X, tR);
  if (!(a > b + 1e-9)) return false;
  lowerPeakInR.push(`${what}: page tau2 ${tPage} (restricted log-likelihood ${a}), R tau2 ${tR} (${b})`);
  return true;
}

for (const cs of REF.cases) {
  let studies, measures;
  if (cs.type === 'binary') {
    set('dataType', 'binary'); measures = ['OR', 'RR', 'RD'];
    studies = cs.a.map((a, i) => ({ index: i, name: 'S' + (i + 1), valid: true, events_t: a, n_t: cs.n1[i], events_c: cs.c[i], n_c: cs.n2[i] }));
  } else if (cs.type === 'continuous') {
    set('dataType', 'continuous'); measures = ['SMD', 'MD'];
    studies = cs.m1.map((m, i) => ({ index: i, name: 'S' + (i + 1), valid: true, mean_t: m, sd_t: cs.s1[i], n_t: cs.n1[i], mean_c: cs.m2[i], sd_c: cs.s2[i], n_c: cs.n2[i] }));
  } else {
    set('dataType', 'proportion'); measures = ['PLO', 'PAS', 'PFT', 'PR'];
    studies = cs.x.map((x, i) => ({ index: i, name: 'S' + (i + 1), valid: true, events: x, n: cs.n[i] }));
  }
  for (const m of measures) {
    const R = cs[m], id = cs.name + '/' + m;
    if (!R || R.error || R.reml_failed) continue;
    nSets++;
    set('effectMeasure', m);
    // ---- effect sizes (escalc; RD from meta::metabin) ----
    const es = c.pwUsable(c.convertToEffectSizes(studies, m));
    if (es.length !== R.yi.length) { rec('yi', NaN, R.yi.length, id + ` (page keeps ${es.length} studies, R ${R.yi.length})`); continue; }
    const f = m === 'PFT' ? 2 : 1;   // the page keeps the Freeman-Tukey sum of the two arcsines, metafor their mean
    const sc = Math.max(...R.yi.map(Math.abs), ...R.vi.map(Math.sqrt));
    es.forEach((e, i) => { rec('yi', e.yi / f, R.yi[i], id + ' #' + i, sc); rec('vi', e.vi / (f * f), R.vi[i], id + ' #' + i); });
    // From here R's yi and vi go in, so that each step is compared on its own.
    const yi = R.yi, vi = R.vi, sei = vi.map(Math.sqrt), k = yi.length, names = yi.map((_, i) => 'S' + i);
    // ---- tau2 estimators ----
    for (const e of ['DL', 'REML', 'PM', 'ML', 'HS', 'SJ', 'HE', 'EB']) rec('tau2_' + e, T(() => c.estimateTau2(yi, vi, e)).tau2, R['tau2_' + e], id, sc * sc);
    // ---- random-effects model (REML) ----
    const t2 = c.estimateTau2(yi, vi, 'REML').tau2, p = c.calculatePooledEstimate(yi, vi, t2);
    rec('pooled', p.theta, R.b, id, sc); rec('pooled_se', p.se, R.se, id); rec('pooled_ci', p.ci_lower, R.ci[0], id, sc); rec('pooled_ci', p.ci_upper, R.ci[1], id, sc);
    rec('pooled_p', p.p_value, R.p, id, 1e-300);
    const fe = c.calculatePooledEstimate(yi, vi, 0); rec('fixed', fe.theta, R.fe[0], id, sc); rec('fixed_se', fe.se, R.fe[1], id);
    // Hartung-Knapp with the variance factor not below 1: meta's adhoc.hakn.ci = "se"
    if (R.hk_adhoc_se !== undefined) {
      const h = T(() => c.calculateHKSJ(yi, vi, p.theta, t2));
      rec('hksj_se', h.se_hksj, R.hk_adhoc_se, id); rec('hksj_ci', h.ci_lower, R.hk_adhoc_ci[0], id, sc); rec('hksj_ci', h.ci_upper, R.hk_adhoc_ci[1], id, sc);
      rec('hksj_p', h.p_value, R.hk_adhoc_p, id, 1e-300);
      // where the factor is above 1 nothing is truncated, and metafor test = "knha" must agree as well
      if (h.q_raw > 1) { rec('hksj_se_knha', h.se_hksj, R.hk_se, id); rec('hksj_p_knha', h.p_value, R.hk_p, id, 1e-300); }
    }
    // ---- heterogeneity ----
    const het = T(() => c.calculateHeterogeneity(yi, vi, t2));
    rec('Q', het.Q, R.Q, id); rec('Q_p', het.p_Q, R.Qp, id, 1e-300); rec('I2', het.I2, R.I2, id, 1); rec('H2_Q_over_df', het.H2, R.H2_Q, id);
    if (R.tau2_ci) {
      const q = T(() => c.calculateTau2_CI_QProfile(yi, vi, t2));
      rec('tau2_ci', q.lower, R.tau2_ci[0], id, sc * sc); rec('tau2_ci', q.upper, R.tau2_ci[1], id, sc * sc);
      if (het.I2_ci) { rec('I2_ci', het.I2_ci.lower, R.I2_ci[0], id, 1); rec('I2_ci', het.I2_ci.upper, R.I2_ci[1], id, 1); }
    }
    const pi = T(() => c.predictionInterval_Standard(p.theta, p.se, t2, k));
    rec('prediction_interval', pi.lower, R.pi_km1[0], id, sc); rec('prediction_interval', pi.upper, R.pi_km1[1], id, sc);
    // ---- small-study effects ----
    const eg = T(() => c.eggersTest(yi, sei, null, cs.type));
    rec('egger', eg.intercept, R.egger[0], id, 1); rec('egger', eg.se, R.egger[1], id); rec('egger', eg.t_statistic, R.egger[2], id, 1); rec('egger_p', eg.p_value, R.egger[3], id, 1e-300);
    if (k >= 5) {
      const pp = T(() => c.petPeese(yi, vi));
      if (pp.pet) { rec('pet_peese', pp.pet.intercept, R.egger_lim[0], id, sc); rec('pet_peese', pp.pet.se, R.egger_lim[1], id); rec('pet_peese', pp.peese.intercept, R.peese_lim[0], id, sc); rec('pet_peese', pp.peese.se, R.peese_lim[1], id); }
    }
    for (const est of ['L0', 'R0']) {
      const tr = R['tf_' + est]; if (!tr) continue;
      const tf = T(() => c.trimAndFill(yi, vi, 'auto', est, 100, 'REML'));
      if (tf.__err) { rec('trimfill_k0', NaN, tr.k0, id + ' ' + tf.__err); continue; }
      rec('trimfill_k0', tf.k0_imputed, tr.k0, id + ' ' + est, 1); rec('trimfill_side', tf.side === tr.side ? 1 : 0, 1, id + ` ${est}: page ${tf.side}, R ${tr.side}`);
      // the adjusted estimate: trimfill() refits at metafor's default tolerance (1e-5), so the tight refit of the
      // same filled data (tfx) is the reference where studies were filled
      const x = R['tfx_' + est] || [tr.b, tr.se, tr.tau2];
      if (tf.k0_imputed === tr.k0) { rec('trimfill_adjusted', tf.adjusted.theta, x[0], id + ' ' + est, sc); rec('trimfill_adjusted', tf.adjusted.se, x[1], id + ' ' + est); }
    }
    // ---- leave-one-out, influence, Baujat ----
    if (R.loo_b) {
      const lo = T(() => c.leaveOneOut(yi, vi, names, 'REML'));
      if (lo.loo_results) lo.loo_results.forEach((r, i) => { rec('leave1out', r.effect, R.loo_b[i], id + ' -' + i, sc); rec('leave1out', r.se, R.loo_se[i], id + ' -' + i); rec('leave1out', r.tau2, R.loo_tau2[i], id + ' -' + i, sc * sc); rec('leave1out_I2', r.I2, R.loo_I2[i], id + ' -' + i, 1); });
      else rec('leave1out', NaN, 1, id + ' ' + JSON.stringify(lo).slice(0, 80));
    }
    if (R.inf_dfbs) {
      const inf = T(() => c.influenceDiagnostics(yi, vi, names));
      if (inf.studies) inf.studies.forEach((q, i) => { rec('influence_rstudent', q.residual_std, R.inf_rstudent[i], id + ' #' + i, 1); rec('influence_dfbetas', q.dfbetas, R.inf_dfbs[i], id + ' #' + i, 1); rec('influence_cook', q.cooksD, R.inf_cook[i], id + ' #' + i, 1); rec('influence_weight', q.weight, R.inf_weight[i], id + ' #' + i); });
      else rec('influence_dfbetas', NaN, 1, id + ' ' + JSON.stringify(inf).slice(0, 80));
      // the Influence diagnostics panel (its own function; tau2 without each study by the page's chosen estimator)
      set('tau2Method', 'REML');
      const pan = T(() => c.calculateInfluenceDiagnostics(yi, vi, t2));
      if (pan.diagnostics) pan.diagnostics.forEach((q, i) => {
        rec('influence_panel', q.stud_resid, R.inf_rstudent[i], id + ' rstudent #' + i, 1); rec('influence_panel', q.cooks_d, R.inf_cook[i], id + ' cook #' + i, 1);
        rec('influence_panel', q.dfbetas, R.inf_dfbs[i], id + ' dfbetas #' + i, 1); rec('influence_panel', q.dffits, R.inf_dffits[i], id + ' dffits #' + i, 1);
        rec('influence_panel', q.cov_ratio, R.inf_covr[i], id + ' cov.r #' + i, 1); rec('influence_panel', q.hat, R.inf_hat[i], id + ' hat #' + i); rec('influence_panel', q.weight_pct, R.inf_weight[i], id + ' weight #' + i);
      });
      else rec('influence_panel', NaN, 1, id + ' ' + JSON.stringify(pan).slice(0, 80));
    }
    if (R.baujat_re_x) {
      const bj = T(() => c.baujatPlotData(yi, vi, names, 'REML'));
      if (bj.points) bj.points.forEach((q, i) => { rec('baujat_x', q.contribution_to_Q, R.baujat_re_x[i], id + ' #' + i); rec('baujat_y', q.influence_on_effect, R.baujat_re_y[i], id + ' #' + i, 1e-6); });
      else rec('baujat_x', NaN, 1, id + ' ' + JSON.stringify(bj).slice(0, 80));
    }
    // ---- cumulative ----
    for (const mth of ['REML', 'DL', 'PM']) {
      if (!R['cum_' + mth + '_b']) continue;
      const cu = T(() => c.cumulativeMetaAnalysis(yi, vi, yi.map((_, i) => i), names, mth));
      if (Array.isArray(cu.cumulative)) cu.cumulative.forEach((r, i) => { rec('cumulative', r.theta, R['cum_' + mth + '_b'][i], `${id} ${mth} @${i}`, sc); rec('cumulative', r.se, R['cum_' + mth + '_se'][i], `${id} ${mth} @${i}`); rec('cumulative', r.tau2, R['cum_' + mth + '_tau2'][i], `${id} ${mth} @${i}`, sc * sc); rec('cumulative_p', r.pval, R['cum_' + mth + '_p'][i], `${id} ${mth} @${i}`, 1e-300); });
      else rec('cumulative', NaN, 1, `${id} ${mth}: ${cu.__err || JSON.stringify(cu).slice(0, 80)}`);
    }
    if (R.cum_DL_b) {   // the page's own two (inline) functions: studies added in the order given, DL
      const cy = T(() => c.cumulativeByYear(yi, vi, yi.map((_, i) => 1990 + i), names));
      if (Array.isArray(cy)) cy.forEach((r, i) => { rec('cumulative_inline', r.theta, R.cum_DL_b[i], id + ' @' + i, sc); rec('cumulative_inline', r.se, R.cum_DL_se[i], id + ' @' + i); });
      else rec('cumulative_inline', NaN, 1, id + ' ' + cy.__err);
      // by precision is the same computation after sorting by SE: it must equal "by year" with the SE rank as year
      const ord = sei.map((s, i) => i).sort((a, b) => sei[a] - sei[b]), rank = []; ord.forEach((i, r) => rank[i] = r);
      const cp = T(() => c.cumulativeByPrecision(yi, vi, names)), cr = T(() => c.cumulativeByYear(yi, vi, rank, names));
      if (Array.isArray(cp) && Array.isArray(cr)) cp.forEach((r, i) => { rec('cumulative_inline_precision', r.theta, cr[i].theta, id + ' @' + i, sc); });
    }
    // ---- meta-regression ----
    if (R.mr) {
      const mr = T(() => c.metaRegression(yi, vi, R.x, 'x', 'REML'));
      if (mr.available && pageHasHigherPeak(id + ' meta-regression', yi, vi, [yi.map(() => 1), R.x], mr.tau2_residual, R.mr.tau2, sc)) { /* listed */ }
      else if (mr.available) {
        rec('metareg', mr.intercept, R.mr.b[0], id, sc); rec('metareg', mr.slope, R.mr.b[1], id, sc / 10); rec('metareg', mr.se_slope, R.mr.se_t[1], id); rec('metareg', mr.se_intercept, R.mr.se_t[0], id);
        rec('metareg', mr.se_slope_z, R.mr.se_z[1], id); rec('metareg_p', mr.p_value, R.mr.p_t[1], id, 1e-300); rec('metareg_p', mr.p_value_z, R.mr.p_z[1], id, 1e-300);
        rec('metareg', mr.ci_lower, R.mr.ci_t[0], id, sc / 10); rec('metareg', mr.ci_upper, R.mr.ci_t[1], id, sc / 10);
        rec('metareg_tau2', mr.tau2_residual, R.mr.tau2, id, sc * sc); rec('metareg_QE', mr.Q_E, R.mr.QE, id); // R2 = 1 - tau2(model) / tau2(no covariate): where metafor's tau2 without the covariate is rounding noise
        // (1e-13 for an exact 0) its R2 is the ratio of two noise values, and is not compared
        if (R.tau2_REML > 1e-8 * sc * sc) rec('metareg_R2', mr.R2, Math.max(0, R.mr.R2), id, 100); rec('metareg_I2', mr.I2_residual, R.mr.I2, id, 1);
      } else rec('metareg', NaN, R.mr.b[1], id + ' ' + (mr.__err || mr.message));
    }
    if (R.mr_dl) {   // the meta-regression the page shows (inline): DL, Wald z, covariate centred
      rec('metareg_inline_tau2', T(() => c.pairwiseMetaRegTau2(yi, vi, R.x.map(x => x - R.x.reduce((a, b) => a + b, 0) / k))), R.mr_dl.tau2, id, sc * sc);
      // the table itself, as the page writes it (4 decimals; p and z as shown)
      els.metaregCovariateSelect = { value: 'year' }; els.metaregResults = { innerHTML: '' };
      vm.runInContext(`AppState.results={studies:${JSON.stringify(yi.map((y, i) => ({ name: 'S' + i, yi: y, vi: vi[i], year: R.x[i] })))}}`, c);
      const er = T(() => c.runMetaRegression());
      const cells = [...els.metaregResults.innerHTML.matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map(mm => mm[1].trim());
      if (cells.length === 10) {
        const v = j => Number(cells[j]), h = 5.0001e-5;
        [[1, R.mr_dl.b[0]], [2, R.mr_dl.se[0]], [4, R.mr_dl.p[0]], [6, R.mr_dl.b[1]], [7, R.mr_dl.se[1]], [9, R.mr_dl.p[1]]]
          .forEach(([j, r]) => rec('metareg_inline_table_4dp', Math.abs(v(j) - r) <= h ? 0 : v(j) - r, 0, `${id} cell ${j}: page ${cells[j]}, R ${r}`, 1));
        [[3, R.mr_dl.z[0]], [8, R.mr_dl.z[1]]].forEach(([j, r]) => rec('metareg_inline_table_4dp', Math.abs(v(j) - r) <= 5.0001e-3 ? 0 : v(j) - r, 0, `${id} cell ${j}: page ${cells[j]}, R ${r}`, 1));
        const r2 = /<strong>R²:<\/strong>\s*([\d.]+)%/.exec(els.metaregResults.innerHTML);
        rec('metareg_inline_table_4dp', r2 && Math.abs(Number(r2[1]) - Math.max(0, R.mr_dl.R2)) <= 0.050001 ? 0 : 1, 0, `${id} R2: page ${r2 && r2[1]}, R ${R.mr_dl.R2}`, 1);
      } else rec('metareg_inline_table_4dp', NaN, 0, `${id}: no table (${er && er.__err})`);
      delete els.metaregCovariateSelect; delete els.metaregResults;
    }
    // ---- subgroups ----
    if (R.sub) {
      const S = R.sub, sg = T(() => c.subgroupAnalysis(S.g.map(g => ({ subgroup: g })), yi, vi, 'REML'));
      if (sg.subgroups && sg.test) {
        let peak = false;
        S.levels.forEach((lv, j) => {
          const q = sg.subgroups.find(z => z.name === lv);
          if (!q) { rec('subgroup', NaN, 1, id + ' no subgroup ' + lv); return; }
          const ix = S.g.map((g, i) => g === lv ? i : -1).filter(i => i >= 0);
          if (q.k > 1 && pageHasHigherPeak(`${id} subgroup ${lv}`, ix.map(i => yi[i]), ix.map(i => vi[i]), [ix.map(() => 1)], q.tau2, S.tau2[j], sc)) { peak = true; return; }
          rec('subgroup', q.theta, S.b[j], id + ' ' + lv, sc); rec('subgroup', q.se, S.se[j], id + ' ' + lv); if (q.k > 1) rec('subgroup', q.tau2, S.tau2[j], id + ' ' + lv, sc * sc);
        });
        if (!peak) rec('subgroup_Q_between', sg.test.Q_between, S.Qb_random, id, 1); if (!peak) rec('subgroup_Q_between', sg.test.df_between, S.df, id); if (!peak) rec('subgroup_p', sg.test.p_value, S.p_random, id, 1e-300);
        rec('subgroup_Q_between_common', sg.test.Q_between_common, S.Qb_common, id, 1); rec('subgroup_p', sg.test.p_value_common, S.p_common, id, 1e-300);
      } else rec('subgroup', NaN, 1, id + ' ' + JSON.stringify(sg).slice(0, 100));
    }
  }
  if (cs.type === 'binary') {
    const id = cs.name;
    if (cs.mh) { const mh = T(() => c.calculateMH_OR(studies)); rec('mantel_haenszel', mh.logOR, cs.mh[0], id, 1); rec('mantel_haenszel', mh.se, cs.mh[1], id); }
    if (cs.peto) { const pt = T(() => c.calculatePeto_OR(studies)); rec('peto', pt.logOR, cs.peto[0], id, 1); rec('peto', pt.se, cs.peto[1], id); }
    set('effectMeasure', 'OR');
    if (cs.peters) { const pe = T(() => c.pwPeters(c.pwUsable(c.convertToEffectSizes(studies, 'OR')))); rec('peters', pe.t_statistic, cs.peters[2], id, 1); rec('peters_p', pe.p_value, cs.peters[3], id, 1e-300); }
  }
}

// ---- tolerances ---------------------------------------------------------------------------------------------
// Closed forms and one-dimensional roots agree to 1e-8 or better (most to 1e-12). The wider ones:
const TOL = {
  // metafor leaves a REML tau2 of order 1e-9 (relative to the data) where the page returns exactly 0, and I2 is in percent
  I2: 1e-6, leave1out_I2: 1e-6, I2_ci: 1e-6,
  metareg_inline_table_4dp: 0, trimfill_k0: 0, trimfill_side: 0,
  // baujat() refits each leave-one-out model at metafor's default tolerance (it takes no control argument)
  baujat_y: 1e-6,
  // p-values are compared in relative terms down to 1e-300; the upper tails of shared/upper-tail.js hold 6 to 7
  // significant digits out there (1e-43, 1e-119), 10 or more for ordinary p-values
  pooled_p: 1e-6, cumulative_p: 1e-6, hksj_p: 1e-6, hksj_p_knha: 1e-6, Q_p: 1e-6, egger_p: 1e-6, metareg_p: 1e-6, subgroup_p: 1e-6, peters_p: 1e-6,
};
const DEFAULT = 1e-8;

test('the reference holds every kind of data set', () => {
  assert.equal(REF.metafor, '4.8.0'); assert.equal(REF.meta, '8.3.0');
  assert.ok(nSets >= 80, `${nSets} data set x measure combinations`);
  for (const q of ['yi', 'vi', 'tau2_REML', 'pooled', 'hksj_se', 'tau2_ci', 'I2_ci', 'prediction_interval', 'egger', 'pet_peese',
    'trimfill_k0', 'trimfill_adjusted', 'leave1out', 'influence_rstudent', 'influence_dfbetas', 'influence_cook', 'influence_panel', 'baujat_y',
    'cumulative', 'cumulative_inline', 'metareg', 'metareg_inline_tau2', 'metareg_inline_table_4dp', 'subgroup',
    'subgroup_Q_between', 'mantel_haenszel', 'peto', 'peters'])
    assert.ok(D[q] && D[q].n >= 15, `${q}: ${D[q] ? D[q].n : 0} comparisons`);
});

test('R stops on a lower peak of the restricted likelihood in at most a few sets', () => {
  if (process.env.TC1_PRINT) lowerPeakInR.forEach(l => console.log('lower peak in R  ' + l));
  assert.ok(lowerPeakInR.length <= 4, lowerPeakInR.join('\n'));
});

for (const q of Object.keys(D).sort()) {
  const d = D[q], tol = q in TOL ? TOL[q] : DEFAULT;
  test(`${q}: ${d.n} values against R, largest difference ${d.max.toExponential(1)} (limit ${tol})`, () => {
    assert.deepEqual(d.bad.slice(0, 5), [], `${q}: the page gave no number`);
    assert.ok(d.max <= tol, `${q}: ${d.max.toExponential(3)} > ${tol} at ${d.w}`);
  });
}

if (process.env.TC1_PRINT) for (const q of Object.keys(D).sort()) console.log(q.padEnd(30), String(D[q].n).padStart(5), D[q].max.toExponential(2).padStart(10), D[q].bad.length ? `NO NUMBER x${D[q].bad.length} ${D[q].bad[0]}` : '', D[q].w.slice(0, 110));
