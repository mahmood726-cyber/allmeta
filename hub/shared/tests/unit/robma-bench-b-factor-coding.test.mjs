// RoBMA 5.0.0 fault-register benchmark, lane B: factor (category) coding in designs without a global intercept.
// Fault class F3: RoBMA's `~ 0 + factor` forces the reference level (or the average) to 0 instead of giving one mean
// per level. Pages tested: everything-model (`~ 0 + outcome + factor(time)`), crossed-ma covariance-structure panel
// (`~ inner - 1`), dta-sroc bivariate meta-regression on a category (`~ type`), multi-outcome-nma (no-intercept
// contrast model; a correlation that must NOT be centred).
// Verdict pinned here: on these inputs none of them forces a level to 0, drops a level, or centres where it must not.
//
// Independent references (python 3 + numpy 2.5.3, 24 Dec 2026; R was not available in the container): design matrices
// written out by hand (one indicator column per outcome / level, plus indicators for the non-reference periods),
// GLS b = (X' V^-1 X)^-1 X' V^-1 y, variance parameters by golden-section search on the ML (everything-model) or REML
// (crossed-ma) profile -2 log-likelihood; dta-sroc fixed-effect fit as two inverse-variance weighted regressions of
// logit sensitivity and logit FPR on the hand-coded indicators (no zero cells, so no continuity correction).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: page ${a}, reference ${b}`);
const read = (rel) => fs.readFileSync(new URL('../../../../' + rel, import.meta.url), 'utf8');

// ---------------- everything-model ----------------
const EM = require('../../../../shared/everything-model.js');
// 14 studies, outcomes pain (truth 2.0) and func (1.0), periods '0', '1', '2' (numeric-looking labels); period '2' is
// reported for func only; a quarter of the cells are missing.
const EM_ROWS = [{"study":"S1","time":"0","outcome":"pain","yi":1.9452,"vi":0.0446},{"study":"S1","time":"1","outcome":"pain","yi":2.5941,"vi":0.058},{"study":"S1","time":"0","outcome":"func","yi":0.8798,"vi":0.0455},{"study":"S1","time":"1","outcome":"func","yi":1.7206,"vi":0.0445},{"study":"S1","time":"2","outcome":"func","yi":0.77,"vi":0.0284},{"study":"S2","time":"1","outcome":"pain","yi":2.2906,"vi":0.0264},{"study":"S2","time":"0","outcome":"func","yi":0.6566,"vi":0.0579},{"study":"S2","time":"1","outcome":"func","yi":1.2122,"vi":0.0426},{"study":"S3","time":"0","outcome":"pain","yi":2.5245,"vi":0.0544},{"study":"S3","time":"1","outcome":"pain","yi":3.0067,"vi":0.0292},{"study":"S3","time":"0","outcome":"func","yi":1.4076,"vi":0.0378},{"study":"S3","time":"1","outcome":"func","yi":1.9347,"vi":0.0177},{"study":"S3","time":"2","outcome":"func","yi":0.7615,"vi":0.0221},{"study":"S4","time":"0","outcome":"pain","yi":1.9019,"vi":0.0307},{"study":"S4","time":"1","outcome":"pain","yi":2.4686,"vi":0.0395},{"study":"S4","time":"0","outcome":"func","yi":1.0365,"vi":0.05},{"study":"S4","time":"2","outcome":"func","yi":0.0137,"vi":0.0358},{"study":"S5","time":"0","outcome":"pain","yi":1.5607,"vi":0.0148},{"study":"S5","time":"1","outcome":"pain","yi":2.2032,"vi":0.0183},{"study":"S5","time":"0","outcome":"func","yi":0.5702,"vi":0.0235},{"study":"S5","time":"1","outcome":"func","yi":1.1156,"vi":0.0542},{"study":"S5","time":"2","outcome":"func","yi":0.0615,"vi":0.0371},{"study":"S6","time":"0","outcome":"pain","yi":1.9038,"vi":0.0366},{"study":"S6","time":"1","outcome":"pain","yi":2.4363,"vi":0.0433},{"study":"S6","time":"0","outcome":"func","yi":1.2896,"vi":0.0533},{"study":"S6","time":"2","outcome":"func","yi":0.2162,"vi":0.041},{"study":"S7","time":"0","outcome":"func","yi":0.6926,"vi":0.0403},{"study":"S7","time":"2","outcome":"func","yi":0.3136,"vi":0.052},{"study":"S8","time":"0","outcome":"func","yi":1.7266,"vi":0.0509},{"study":"S8","time":"1","outcome":"func","yi":2.1699,"vi":0.0447},{"study":"S9","time":"1","outcome":"pain","yi":3.009,"vi":0.011},{"study":"S9","time":"0","outcome":"func","yi":1.1273,"vi":0.0501},{"study":"S9","time":"1","outcome":"func","yi":1.8114,"vi":0.0162},{"study":"S9","time":"2","outcome":"func","yi":0.6299,"vi":0.0202},{"study":"S10","time":"0","outcome":"pain","yi":2.3152,"vi":0.0575},{"study":"S10","time":"0","outcome":"func","yi":1.0244,"vi":0.0434},{"study":"S10","time":"1","outcome":"func","yi":1.8841,"vi":0.0311},{"study":"S10","time":"2","outcome":"func","yi":0.5844,"vi":0.0498},{"study":"S11","time":"0","outcome":"pain","yi":2.0513,"vi":0.0259},{"study":"S11","time":"1","outcome":"pain","yi":2.5661,"vi":0.0344},{"study":"S11","time":"2","outcome":"func","yi":0.1007,"vi":0.0338},{"study":"S12","time":"0","outcome":"pain","yi":1.7195,"vi":0.0455},{"study":"S12","time":"0","outcome":"func","yi":0.2278,"vi":0.0431},{"study":"S12","time":"1","outcome":"func","yi":1.3564,"vi":0.0487},{"study":"S12","time":"2","outcome":"func","yi":-0.1687,"vi":0.0397},{"study":"S13","time":"0","outcome":"pain","yi":2.067,"vi":0.0533},{"study":"S13","time":"1","outcome":"pain","yi":2.1317,"vi":0.0457},{"study":"S13","time":"0","outcome":"func","yi":0.9297,"vi":0.0202},{"study":"S13","time":"1","outcome":"func","yi":1.3858,"vi":0.0122},{"study":"S13","time":"2","outcome":"func","yi":0.0662,"vi":0.0388},{"study":"S14","time":"0","outcome":"pain","yi":1.7248,"vi":0.0292},{"study":"S14","time":"1","outcome":"pain","yi":2.5437,"vi":0.0584},{"study":"S14","time":"0","outcome":"func","yi":1.0303,"vi":0.0221},{"study":"S14","time":"2","outcome":"func","yi":0.3887,"vi":0.0121}];
const EM_REF = {"0":{"names":["pain","func","1","2"],"b":[1.989006889760495,0.9711729179585588,0.595438391274308,-0.6241740769055077],"se":[0.09246537254977846,0.08963391100172324,0.05864707403455193,0.06996506909553653],"tau2":0.08003781486108344},"1":{"names":["pain","func","0","2"],"b":[2.584445281034801,1.5666113092328655,-0.5954383912743075,-1.219612468179815],"se":[0.09151241011225496,0.09195231263843544,0.058647074034551924,0.07375167775763698],"tau2":0.0800378148610835}};

test('everything-model: one mean per outcome (none forced to 0), period effects against the reference, as hand ML-GLS', () => {
  for (const ref of ['0', '1']) {
    const f = EM.fit(EM_ROWS, ref === '0' ? {} : { refTime: ref }), r = EM_REF[ref];
    assert.equal(f.ok, true); assert.equal(f.ref_time, ref);
    near(f.tau2_delta, r.tau2, 5e-8, 'tau2');
    r.names.forEach((n, i) => {
      const p = i < 2 ? f.mu[n] : f.gamma[n];
      near(p.estimate, r.b[i], 2e-7, `${n} (reference period ${ref})`); near(p.se, r.se[i], 2e-7, `SE ${n}`);
    });
    assert.equal(f.gamma[ref].estimate, 0); assert.equal(f.gamma[ref].is_reference, true);
  }
  // both outcome means are far from 0, and a period reported for one outcome only keeps its own effect
  const f0 = EM.fit(EM_ROWS, {});
  assert.ok(f0.mu.pain.estimate > 1.8 && f0.mu.func.estimate > 0.8);
  assert.deepEqual(Object.keys(f0.gamma), ['0', '1', '2']);
});

test('everything-model: the outcome means are means IN THE REFERENCE PERIOD, and the page says so', () => {
  const a = EM.fit(EM_ROWS, {}), b = EM.fit(EM_ROWS, { refTime: '1' });
  for (const o of ['pain', 'func']) near(b.mu[o].estimate, a.mu[o].estimate + a.gamma['1'].estimate, 1e-6, `${o}: mean in period 1 = mean in period 0 + gamma_1`);
  near(b.tau2_delta, a.tau2_delta, 1e-9, 'tau2 does not depend on the reference period');
  near(b.log_likelihood, a.log_likelihood, 1e-8, 'log-likelihood does not depend on the reference period');
  const html = read('everything-model/index.html');
  assert.match(html, /μ̂<sub>o<\/sub> is the outcome mean in the reference period/);
  assert.match(html, /<th>Reference\?<\/th>/);
});

test('everything-model: a period seen in one row keeps its own level; labels differing in case are different outcomes; inseparable designs are refused', () => {
  const lone = EM.fit(EM_ROWS.concat([{ study: 'S1', time: '9', outcome: 'pain', yi: 5, vi: 0.02 }]), {});
  assert.ok(lone.ok && Number.isFinite(lone.gamma['9'].estimate) && lone.gamma['9'].is_reference === false);
  near(lone.mu.pain.estimate, EM_REF['0'].b[0], 5e-4, 'pain mean barely moves');
  const mixed = EM.fit(EM_ROWS.map((r, i) => ({ ...r, outcome: i % 2 ? r.outcome : r.outcome.toUpperCase() })), {});
  assert.deepEqual(Object.keys(mixed.mu).sort(), ['FUNC', 'PAIN', 'func', 'pain']);
  const unsep = EM.fit(EM_ROWS.filter(r => r.outcome === 'func' || r.time === '0').map(r => r.outcome === 'pain' ? { ...r, time: 'X' } : r), {});
  assert.equal(unsep.ok, false); assert.match(unsep.error, /cannot be separated/);
});

// ---------------- crossed-ma, covariance-structure panel: mods = ~ inner - 1 ----------------
globalThis.window = globalThis;
require('../../../../shared/crossed-ma.js');
const ST = require('../../../../crossed-ma/struct.js');
// 15 studies; 'qol' (truth -0.5) is reported by ONE study only; 'func' is missing in some studies.
const CR = {"yi":[1.7831,1.2089,1.5926,1.1109,2.1549,1.0297,1.9056,0.5096,-0.8957,0.9934,0.2921,1.7051,0.5392,1.3555,0.5171,1.9069,2.1662,1.5205,2.0412,1.3426,1.8811,1.0365,2.2637,2.1836,1.0804,1.4972,1.1394,1.4905,1.3636],"vi":[0.0226,0.0557,0.0398,0.0265,0.0296,0.0344,0.0569,0.0409,0.0588,0.0528,0.0576,0.0238,0.0202,0.0572,0.0583,0.0394,0.0586,0.0428,0.0364,0.0487,0.0322,0.0277,0.0323,0.0408,0.0481,0.0423,0.0229,0.0573,0.0418],"inner":["pain","func","pain","func","pain","func","pain","func","qol","pain","func","pain","func","pain","func","pain","pain","func","pain","func","pain","func","pain","pain","func","pain","func","pain","func"],"outer":["S1","S1","S2","S2","S3","S3","S4","S4","S4","S5","S5","S6","S6","S7","S7","S8","S9","S9","S10","S10","S11","S11","S12","S13","S13","S14","S14","S15","S15"]};
const CR_REF = {"ID":{"tau2":0.0870181625529263,"beta":[1.8057424668433786,0.9793636643318505,-0.8957],"se":[0.09214505502990812,0.09851271803066265,0.3818614441822142]},"CS":{"tau2":0.0919446008506847,"rho":0.7215451687269983,"beta":[1.8074608763257758,0.9999095306018417,-0.7492853346431089],"se":[0.09380077104059306,0.09847786726232731,0.3330757700811579]}};

test('crossed-ma "one mean for every level": each level has its own mean (a single-study level too), as hand REML-GLS', () => {
  for (const struct of ['ID', 'CS']) {
    const f = ST.fit({ yi: CR.yi, vi: CR.vi, inner: CR.inner, outer: CR.outer, struct, fixed: 'levels', method: 'REML' }), r = CR_REF[struct];
    assert.deepEqual(f.names, ['pain', 'func', 'qol']);
    f.beta.forEach((b, i) => { near(b, r.beta[i], 2e-6, `${struct} mean ${f.names[i]}`); near(f.se[i], r.se[i], 2e-6, `${struct} SE ${f.names[i]}`); });
    near(f.tau2[0], r.tau2, 2e-7, `${struct} tau2`);
    if (struct === 'CS') near(f.rho[0], r.rho, 2e-6, 'CS rho');
  }
  // ID: the level seen once is that row's own estimate
  const id = ST.fit({ yi: CR.yi, vi: CR.vi, inner: CR.inner, outer: CR.outer, struct: 'ID', fixed: 'levels', method: 'REML' });
  near(id.beta[2], CR.yi[CR.inner.indexOf('qol')], 1e-9, 'qol');
});

test('crossed-ma level labels "0", "1", "NA" are categories; labels differing in case stay separate; the R script uses inner - 1', () => {
  const map = { pain: '0', func: '1', qol: 'NA' };
  const f = ST.fit({ yi: CR.yi, vi: CR.vi, inner: CR.inner.map(o => map[o]), outer: CR.outer, struct: 'CS', fixed: 'levels', method: 'REML' });
  assert.deepEqual(f.names, ['0', '1', 'NA']);
  f.beta.forEach((b, i) => near(b, CR_REF.CS.beta[i], 2e-6, `mean of level ${f.names[i]}`));
  const g = ST.fit({ yi: CR.yi, vi: CR.vi, inner: CR.inner.map((o, i) => i % 2 ? o : o.toUpperCase() + ' '), outer: CR.outer, struct: 'CS', fixed: 'levels', method: 'REML' });
  assert.deepEqual(g.names.slice().sort(), ['FUNC', 'PAIN', 'QOL', 'func', 'pain']);
  assert.match(read('crossed-ma/struct-panel.js'), /f\.fixed === "levels" \? "inner - 1" : "1"/);
});

// ---------------- dta-sroc: bivariate meta-regression on a category ----------------
const B = require('../../../../shared/dta-bivariate.js');
const html = read('dta-sroc/index.html');
const designFor = new Function(html.slice(html.indexOf('function designFor(studies)'), html.indexOf('// One analysis of the current state')) + '; return designFor;')();
const DTA = {"rows":[{"tp":54,"fn":27,"tn":54,"fp":8},{"tp":40,"fn":9,"tn":103,"fp":20},{"tp":41,"fn":34,"tn":115,"fp":22},{"tp":50,"fn":21,"tn":127,"fp":8},{"tp":50,"fn":7,"tn":66,"fp":14},{"tp":41,"fn":31,"tn":69,"fp":11},{"tp":34,"fn":13,"tn":117,"fp":11},{"tp":60,"fn":13,"tn":112,"fp":26},{"tp":53,"fn":30,"tn":130,"fp":17},{"tp":44,"fn":17,"tn":70,"fp":5},{"tp":64,"fn":15,"tn":80,"fp":18},{"tp":56,"fn":36,"tn":98,"fp":12},{"tp":60,"fn":27,"tn":71,"fp":8},{"tp":60,"fn":12,"tn":71,"fp":18},{"tp":25,"fn":17,"tn":109,"fp":16},{"tp":33,"fn":11,"tn":124,"fp":11},{"tp":74,"fn":12,"tn":107,"fp":22},{"tp":56,"fn":42,"tn":57,"fp":9}],"covs":["b-MRI","CT","a-US","b-MRI","CT","a-US","b-MRI","CT","a-US","b-MRI","CT","a-US","b-MRI","CT","a-US","b-MRI","CT","a-US"]};
// hand WLS with indicator coding, reference CT: [CT, a-US - CT, b-MRI - CT] on the logit scale
const DTA_REF = {"sens":[1.6219295555566955,-1.2646964675105232,-0.7619250055323152],"sensSe":[0.13286212305001316,0.16317700722529957,0.17305646057531954],"fpr":[-1.516679958676846,-0.3680519190813462,-0.856481912300537]};

test('dta-sroc category covariate: treatment coding WITH an intercept; every coding gives the same per-category accuracy', () => {
  const d = designFor(DTA.covs.map(c => ({ cov: c })));
  assert.deepEqual(d.names, ['(Intercept)', 'covariate = a-US', 'covariate = b-MRI']);   // reference = first in code-unit order (CT)
  const f = B.fit(DTA.rows, { method: 'fixed', X: d.X, covariateNames: d.names });
  DTA_REF.sens.forEach((v, i) => { near(f.coef[i], v, 1e-9, `logit sensitivity coefficient ${i}`); near(f.coefTable[i].se, DTA_REF.sensSe[i], 1e-9, `SE ${i}`); });
  DTA_REF.fpr.forEach((v, i) => near(f.coef[3 + i], v, 1e-9, `logit FPR coefficient ${i}`));
  for (const method of ['fixed', 'reml']) {
    const page = B.fit(DTA.rows, { method, X: d.X });
    const other = B.fit(DTA.rows, { method, X: DTA.covs.map(x => [1, x === 'b-MRI' ? 1 : 0, x === 'CT' ? 1 : 0]) });      // reference a-US
    const cell = B.fit(DTA.rows, { method, X: DTA.covs.map(x => ['CT', 'a-US', 'b-MRI'].map(l => (x === l ? 1 : 0))) }); // one mean per level, no intercept
    const perLevel = [page.coef[0], page.coef[0] + page.coef[1], page.coef[0] + page.coef[2]];
    near(other.coef[0] + other.coef[2], perLevel[0], 1e-6, `${method} CT`); near(other.coef[0], perLevel[1], 1e-6, `${method} a-US`); near(other.coef[0] + other.coef[1], perLevel[2], 1e-6, `${method} b-MRI`);
    perLevel.forEach((v, i) => near(cell.coef[i], v, 1e-6, `${method} cell mean ${i}`));
    assert.ok(perLevel.every(v => Math.abs(v) > 0.3), 'no level is forced to 0');
  }
});

test('dta-sroc covariate: all-numeric values are a slope, anything else is a category (also "NA"), as the page hint says', () => {
  assert.deepEqual(designFor(['0', '1', '1', '0'].map(c => ({ cov: c }))).names, ['(Intercept)', 'covariate']);
  assert.deepEqual(designFor(['1', '2', 'NA', '1', '2'].map(c => ({ cov: c }))).names, ['(Intercept)', 'covariate = 2', 'covariate = NA']);
  assert.match(designFor(['x', 'x', 'x'].map(c => ({ cov: c }))).error, /single category/);
  assert.match(html, /A numeric covariate enters as it is; text values are treated as categories/);
});

// ---------------- multi-outcome-nma: residual correlation must not be centred ----------------
const MON = require('../../../../shared/multi-outcome-nma.js');
const MON_D = [["S1","A","B",-0.12,-0.55,0.1,0.12],["S2","A","B",-0.48,-0.22,0.12,0.11],["S3","A","B",-0.25,-0.47,0.09,0.14],["S4","A","B",-0.41,-0.28,0.11,0.1],["S5","A","C",-0.62,-1.02,0.13,0.12],["S6","A","C",-0.97,-0.58,0.1,0.13],["S7","A","C",-0.74,-0.93,0.12,0.11],["S8","A","C",-0.92,-0.66,0.11,0.12],["S9","B","C",-0.18,-0.52,0.1,0.1],["S10","B","C",-0.53,-0.21,0.12,0.13]];
test('multi-outcome-nma: between-outcome correlation is the UNCENTRED residual correlation, unchanged when rows are entered the other way round', () => {
  const mk = (rows) => rows.map(r => ({ id: r[0], contrasts: [{ trtA: r[1], trtB: r[2], outcomes: [{ yi: r[3], sei: r[5] }, { yi: r[4], sei: r[6] }] }] }));
  const rho = (h) => h.Sigma_RE_outcomes[0][1] / (h.taus[0] * h.taus[1]);
  const f = MON.fit(mk(MON_D), ['A', 'B', 'C'], { K: 2 });
  // numpy: residuals of the per-outcome inverse-variance WLS contrast fit; uncentred sum(e1 e2)/sqrt(sum e1^2 sum e2^2)
  // = -0.8853849336 (centred Pearson would be -0.8950901074; correlation of the raw estimates +0.3549357276)
  near(rho(f), -0.8853849336, 1e-8, 'rho');
  const rev = MON_D.map((r, i) => i % 3 === 0 ? [r[0], r[2], r[1], -r[3], -r[4], r[5], r[6]] : r);
  const g = MON.fit(mk(rev), ['A', 'B', 'C'], { K: 2 });
  near(rho(g), rho(f), 1e-12, 'rho with reversed rows');
  g.taus.forEach((t, i) => near(t, f.taus[i], 1e-12, `tau ${i} with reversed rows`));
});
