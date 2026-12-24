// Bug-bench, lane w2-bigapps, page level: the headline fault classes of the metafor and netmeta bug registers,
// driven through the shipped code of the large single-file apps in Chromium.
//   metafor M01/M02/M03/M11  tau^2 estimators and tau^2 intervals must scale with the square of the unit of the
//                            outcome (scales 1e-6 .. 1e5), Paule-Mandel must solve Q(tau^2) = k - 1, and the
//                            Q-profile limits must sit at tail areas 0.025 and 0.975
//   netmeta rows 1, 2        network estimates must scale with the unit (1e-6 .. 1e6)
//   netmeta rows 11-13       row order and unsorted study labels must not change the fit
//   netmeta rows 27, 28      arm order within a study, and the choice of reference, must not change the fit
//   netmeta row 40           separators and other special characters in treatment names
// These pins say only that the page does not show these specific faults on the tested inputs.
// Reference values: netmeta 3.4-0 and metafor 4.8-0 (R 4.5.1); the R calls are quoted next to each value.
import { test, expect } from '@playwright/test';

test.describe.configure({ timeout: 180000 });
const watch = (page) => { const errors = []; page.on('pageerror', e => errors.push(String(e))); return errors; };
// pages try to fetch optional CDN scripts; a refused fetch is not a page error of interest here
const own = errors => errors.filter(e => !/unpkg|cdn|Failed to fetch|NetworkError/i.test(e));

const SETS = {
  bcg: { yi: [-0.8893113339202054, -1.5853886572014306, -1.3480731482996933, -1.4415511900213054, -0.21754732221129558, -0.786115585818864, -1.6208982235983918, 0.011952333523840508, -0.4694176487381494, -1.3713448034727844, -0.3393588283383906, 0.44591340057137874, -0.017313948216879815], vi: [0.32558476500396133, 0.19458112139814385, 0.4153679653679654, 0.020010031902247573, 0.05121017216963086, 0.0069056184559087574, 0.22301724757231517, 0.0039615792978177295, 0.056434210463248966, 0.07302479361302891, 0.01241221397155972, 0.5325058452001528, 0.0714046596839863] },
  // twelve proportions near 0.03 with binomial variances: tau^2 is about 6e-5
  prop: { yi: [0.0225, 0.0395, 0.0185, 0.035, 0.048, 0.0225, 0.029, 0.03, 0.0325, 0.038, 0.042, 0.0255], vi: [1.0996875e-05, 1.8969875e-05, 9.078875e-06, 1.68875e-05, 2.2848e-05, 1.0996875e-05, 1.40795e-05, 1.4549999999999998e-05, 1.5721875e-05, 1.8278e-05, 2.0118e-05, 1.2424875e-05] },
  nearzero: { yi: [0.1704484448707816, 0.20132971845080835, 0.12417234514590675, 0.13186733253520957, 0.258924457801581, 0.15329243401633175, 0.2661802823106009, 0.23124588949723568, 0.19771385221469528], vi: [0.048378844805993144, 0.1064241296099499, 0.05666826704517007, 0.1424661297677085, 0.0854818450426683, 0.08306270901579411, 0.031157919890247285, 0.10694319509901108, 0.09184579140506687] },
  k3: { yi: [0.1, 0.9, 0.35], vi: [0.04, 0.09, 0.02] }
};
const SCALES = [1e-6, 1e-4, 1e-3, 1e-2, 1e2, 1e3, 1e5];

// Runs in the page: fn(y, v) returns an object of numbers; pows gives the power of c each one scales with.
// Returns the largest relative difference between the natural-scale result and the rescaled result.
const SWEEP = `
  const sweep = (fn, pows, SETS, SCALES) => { let worst = 0, where = '';
    for (const [name, s] of Object.entries(SETS)) { const base = fn(s.yi, s.vi);
      for (const c of SCALES) { const r = fn(s.yi.map(y => y * c), s.vi.map(v => v * c * c));
        for (const k of Object.keys(pows)) { const a = base[k], b = r[k] / Math.pow(c, pows[k]);
          if (!Number.isFinite(a) || !Number.isFinite(b)) { worst = Infinity; where = name + ' ' + k + ' @' + c + ' ' + a + ' vs ' + b; continue; }
          const d = (a === 0 && b === 0) ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), 1e-300);
          if (d > worst) { worst = d; where = name + ' ' + k + ' @' + c + ' ' + a + ' vs ' + b; } } } }
    return { worst, where }; };`;

// ---------------------------------------------------------------- nma-pro-v2
const NMA_ROWS = [
  ['s1', 'A', 'B', 10.2, 4.1, 60, 13.5, 4.4, 58], ['s2', 'A', 'B', 9.8, 3.9, 120, 10.1, 4.2, 118], ['s3', 'A', 'C', 10.5, 4.5, 45, 15.9, 4.8, 47],
  ['s4', 'B', 'C', 12.0, 4.0, 80, 12.2, 4.3, 82], ['s5', 'A', 'D', 10.0, 4.2, 70, 13.9, 4.1, 69], ['s6', 'C', 'D', 13.6, 4.6, 55, 10.2, 4.4, 54],
  ['s7', 'B', 'D', 12.3, 4.1, 90, 12.6, 4.0, 88], ['s8', 'A', 'C', 9.9, 4.3, 150, 11.2, 4.5, 149], ['s9', 'B', 'C', 11.7, 3.8, 40, 16.9, 4.9, 41],
  ['m1', 'A', 'B', 10.1, 4.0, 50, 12.4, 4.2, 52], ['m1', 'A', 'C', 10.1, 4.0, 50, 13.0, 4.4, 49], ['m1', 'B', 'C', 12.4, 4.2, 52, 13.0, 4.4, 49]];

test('nma-pro-v2 FrequentistNMA: unit-free 1e-6..1e6, row order, arm order, names with separators, reference (netmeta rows 1, 2, 11-13, 27, 28, 40)', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof FrequentistNMA !== 'undefined' && typeof FrequentistNMA.analyze === 'function');
  const out = await page.evaluate((base) => {
    const mk = (rows, c, ren = x => x) => rows.map(r => ({ name: r[0], treatment1: ren(r[1]), treatment2: ren(r[2]), mean1: r[3] * c, sd1: r[4] * c, n1: r[5], mean2: r[6] * c, sd2: r[7] * c, n2: r[8], events1: 5, events2: 6, year: 2000 }));
    const swap = r => [r[0], r[2], r[1], r[6], r[7], r[8], r[3], r[4], r[5]];
    const run = (studies, est, ref = 'A') => FrequentistNMA.analyze(studies, { reference: ref, effectMeasure: 'MD', estimator: est, smallStudyCorrection: 'none', predictionIntervals: true, zeroCellCorrection: 'haldane', rankingSimulations: 200, userRankingSeed: 1, direction: 'lower' });
    const pick = (r, c, ren = x => x) => { const o = { tau2: r.tau2 / c / c, Q: r.heterogeneity.Q, I2: r.heterogeneity.I2 };
      for (const t of ['B', 'C', 'D']) { const e = r.effects.effects[ren(t)]; o['e' + t] = e.estimate / c; o['s' + t] = e.se / c; o['pl' + t] = e.pi_lower / c; } return o; };
    const rel = (a, b) => { let m = 0; for (const k of Object.keys(a)) { const d = Math.abs(a[k] - b[k]) / Math.max(Math.abs(a[k]), 1e-12); if (!(d <= m)) m = d; } return m; };
    const res = { est: {} };
    for (const est of ['DL', 'REML', 'PM']) {
      const p0 = pick(run(mk(base, 1), est), 1); const o = { scale: 0 };
      for (const c of [1e-6, 1e-4, 1e-2, 1e2, 1e3, 1e5, 1e6]) o.scale = Math.max(o.scale, rel(p0, pick(run(mk(base, c), est), c)));
      const sh = [base[5], base[10], base[0], base[8], base[11], base[2], base[9], base[1], base[7], base[3], base[6], base[4]];
      o.order = Math.max(rel(p0, pick(run(mk([...base].reverse(), 1), est), 1)), rel(p0, pick(run(mk(sh, 1), est), 1)));
      o.armswap = Math.max(rel(p0, pick(run(mk(base.map((r, i) => i % 2 ? swap(r) : r), 1), est), 1)), rel(p0, pick(run(mk(base.map(swap), 1), est), 1)));
      o.rename = 0;
      for (const m of [{ A: 'A', B: 'B+x', C: 'C:y', D: 'D|z' }, { A: 'A', B: 'b.1', C: 'c-1 (new)', D: 'd/2_x*' }, { A: 'A', B: '10', C: '2', D: '1' }, { A: 'A', B: 'AB', C: 'ABC', D: 'A B' }]) {
        const ren = x => m[x]; o.rename = Math.max(o.rename, rel(p0, pick(run(mk(base, 1, ren), est), 1, ren))); }
      const rB = run(mk(base, 1), est, 'B');
      o.reference = Math.max(Math.abs(rB.effects.effects.A.estimate + p0.eB), Math.abs(rB.effects.effects.C.estimate - (p0.eC - p0.eB)), Math.abs(rB.tau2 - p0.tau2));
      res.est[est] = o; if (est === 'DL') res.dl = p0;
    }
    const rp = run(mk(base, 1), 'PM'); const df = rp.heterogeneity.df;
    res.pmQminusDf = FrequentistNMA.fitGLS(rp.matrices, rp.tau2).Q - df;
    res.tailLower = 1 - Stats.pchisq(FrequentistNMA.fitGLS(rp.matrices, rp.pmCI.lower).Q, df);
    res.tailUpper = 1 - Stats.pchisq(FrequentistNMA.fitGLS(rp.matrices, rp.pmCI.upper).Q, df);
    return res;
  }, NMA_ROWS);
  for (const [est, tol] of [['DL', 1e-8], ['PM', 1e-8], ['REML', 1e-5]]) {
    const o = out.est[est];
    expect(o.scale, est + ': estimates, standard errors, prediction limits and tau2 scale with the unit').toBeLessThan(tol);
    expect(o.order, est + ': reversed and shuffled rows').toBeLessThan(tol);
    expect(o.armswap, est + ': arms swapped within studies').toBeLessThan(1e-10);
    expect(o.rename, est + ': treatment names with + : | . / * spaces, numbers and shared prefixes').toBeLessThan(tol);
    expect(o.reference, est + ': reference B gives the same contrasts as reference A').toBeLessThan(tol * 10);
  }
  // netmeta(TE, seTE, treat1, treat2, studlab, sm = "MD", method.tau = "DL") on pairwise() of the rows above
  expect(Math.abs(out.dl.tau2 - 3.565684759191)).toBeLessThan(1e-8);
  expect(Math.abs(out.dl.eB - 1.826771212061)).toBeLessThan(1e-8);
  expect(Math.abs(out.dl.sB - 0.953383786472)).toBeLessThan(1e-8);
  expect(Math.abs(out.dl.Q - 62.668522462038)).toBeLessThan(1e-7);
  expect(Math.abs(out.pmQminusDf), 'Paule-Mandel solves Q(tau2) = df').toBeLessThan(1e-8);
  expect(Math.abs(out.tailLower - 0.025), 'Q-profile lower limit sits at tail area 0.025').toBeLessThan(1e-8);
  expect(Math.abs(out.tailUpper - 0.975), 'Q-profile upper limit sits at tail area 0.975').toBeLessThan(1e-8);
  expect(own(errors)).toEqual([]);
});

// ---------------------------------------------------------------- living-meta
test('living-meta LMA.metaAnalysis: six tau2 estimators unit-free 1e-6..1e5; Paule-Mandel on small proportions (metafor M01, M02)', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/living-meta/living-meta-complete.html');
  await page.waitForFunction(() => typeof LMA !== 'undefined' && typeof LMA.metaAnalysis === 'function');
  const out = await page.evaluate(([SETS, SCALES, SWEEP]) => {
    const sweep = new Function(SWEEP + 'return sweep;')();
    const res = {};
    for (const m of ['DL', 'REML', 'ML', 'PM', 'HE', 'SJ']) res[m] = sweep((y, v) => { const r = LMA.metaAnalysis(y, v, { method: m }); return { est: r.estimate, se: r.se, tau2: r.tau2, I2: r.I2, Q: r.Q }; }, { est: 1, se: 1, tau2: 2, I2: 0, Q: 0 }, SETS, SCALES);
    res.large = sweep((y, v) => { const r = LMA.metaAnalysisLarge(y, v, {}); return { est: r.estimate, se: r.se, tau2: r.tau2 }; }, { est: 1, se: 1, tau2: 2 }, SETS, SCALES);
    res.pmProp = LMA.metaAnalysis(SETS.prop.yi, SETS.prop.vi, { method: 'PM' }).tau2;
    res.remlBcg = LMA.metaAnalysis(SETS.bcg.yi, SETS.bcg.vi, { method: 'REML' }).tau2;
    return res;
  }, [SETS, SCALES, SWEEP]);
  for (const m of ['DL', 'REML', 'ML', 'PM', 'HE', 'SJ', 'large']) expect(out[m].worst, m + ' ' + out[m].where).toBeLessThan(1e-9);
  // metafor: rma(yi, vi, method = "PM", control = list(tol = 1e-12))$tau2 = 6.361340e-05 ; rma(yi, vi, data = dat.bcg)$tau2 = 0.3132433
  expect(Math.abs(out.pmProp - 6.361340370130195e-05) / 6.36134e-05).toBeLessThan(1e-8);
  expect(Math.abs(out.remlBcg - 0.3132432581364877)).toBeLessThan(1e-8);
  expect(own(errors)).toEqual([]);
});

// ---------------------------------------------------------------- Truthcert1
test('Truthcert1: Q-profile and profile-likelihood tau2 intervals unit-free 1e-6..1e5 (metafor M03, M11)', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/Truthcert1/TruthCert-PairwisePro-v1.0-production.html');
  await page.waitForFunction(() => typeof calculateTau2_CI_QProfile === 'function' && typeof profileLikelihoodTau2CI === 'function');
  const out = await page.evaluate(([SETS, SCALES, SWEEP]) => {
    const sweep = new Function(SWEEP + 'return sweep;')();
    const res = {};
    res.qp = sweep((y, v) => { const r = calculateTau2_CI_QProfile(y, v, estimateTau2_REML(y, v).tau2); return { lo: r.lower, hi: r.upper }; }, { lo: 2, hi: 2 }, SETS, SCALES);
    for (const m of ['REML', 'ML']) res['pl' + m] = sweep((y, v) => { const t = (m === 'ML' ? estimateTau2_ML : estimateTau2_REML)(y, v).tau2; const r = profileLikelihoodTau2CI(y, v, t, 0.05, m); return { lo: r.ci_profile.lower, hi: r.ci_profile.upper }; }, { lo: 2, hi: 2 }, SETS, SCALES);
    res.qpProp = calculateTau2_CI_QProfile(SETS.prop.yi, SETS.prop.vi, estimateTau2_REML(SETS.prop.yi, SETS.prop.vi).tau2);
    res.qpBcg = calculateTau2_CI_QProfile(SETS.bcg.yi, SETS.bcg.vi, estimateTau2_REML(SETS.bcg.yi, SETS.bcg.vi).tau2);
    res.qpK3big = calculateTau2_CI_QProfile(SETS.k3.yi.map(y => y * 1000), SETS.k3.vi.map(v => v * 1e6), estimateTau2_REML(SETS.k3.yi.map(y => y * 1000), SETS.k3.vi.map(v => v * 1e6)).tau2);
    return res;
  }, [SETS, SCALES, SWEEP]);
  expect(out.qp.worst, 'Q-profile ' + out.qp.where).toBeLessThan(1e-9);
  expect(out.plREML.worst, 'profile likelihood REML ' + out.plREML.where).toBeLessThan(1e-9);
  expect(out.plML.worst, 'profile likelihood ML ' + out.plML.where).toBeLessThan(1e-9);
  // metafor: confint(rma(yi, vi, method = "REML"), control = list(tol = 1e-12)) on the proportions: 2.4167e-05 to 2.1332e-04
  expect(Math.abs(out.qpProp.lower - 2.4167e-05)).toBeLessThan(1e-8);
  expect(Math.abs(out.qpProp.upper - 2.1332e-04)).toBeLessThan(1e-8);
  // confint(rma(yi, vi, data = dat.bcg)): tau^2 0.1197 to 1.1115
  expect(Math.abs(out.qpBcg.lower - 0.1197)).toBeLessThan(1e-4);
  expect(Math.abs(out.qpBcg.upper - 1.1115)).toBeLessThan(1e-4);
  // three studies in units 1000 times larger: the upper limit is the root 6.546e6, not the end of a search range
  expect(Math.abs(out.qpK3big.upper / 1e6 - 6.5462770604160365)).toBeLessThan(1e-6);
  expect(own(errors)).toEqual([]);
});

// ---------------------------------------------------------------- IPD-Meta-Pro
test('IPD-Meta-Pro pooling: tau2 estimators and random-effects pooling unit-free 1e-6..1e5 (metafor M01, M02)', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
  await page.waitForFunction(() => typeof estimateTau2DL === 'function' && typeof poolRandomEffects === 'function');
  const out = await page.evaluate(([SETS, SCALES, SWEEP]) => {
    const sweep = new Function(SWEEP + 'return sweep;')();
    const st = (y, v) => y.map((yi, i) => ({ yi, vi: v[i], effect: yi, variance: v[i], se: Math.sqrt(v[i]), study: 's' + i }));
    const num = x => (x && typeof x === 'object') ? (x.tau2 ?? x.tauSq) : x;
    const res = {};
    res.DL = sweep((y, v) => ({ t: num(estimateTau2DL(st(y, v))) }), { t: 2 }, SETS, SCALES);
    res.REML = sweep((y, v) => ({ t: num(estimateTau2REML(st(y, v))) }), { t: 2 }, SETS, SCALES);
    res.PM = sweep((y, v) => ({ t: num(estimateTau2PM(st(y, v))) }), { t: 2 }, SETS, SCALES);
    res.estimateREML = sweep((y, v) => ({ t: num(estimateREML(y, v)) }), { t: 2 }, SETS, SCALES);
    res.pool = sweep((y, v) => { const r = poolRandomEffects(y, v); return { p: r.pooled, lo: r.lower, t: r.tau2, I2: r.I2 }; }, { p: 1, lo: 1, t: 2, I2: 0 }, SETS, SCALES);
    const pm = num(estimateTau2PM(st(SETS.bcg.yi, SETS.bcg.vi)));
    const w = SETS.bcg.vi.map(v => 1 / (v + pm)), sw = w.reduce((a, b) => a + b, 0), mu = SETS.bcg.yi.reduce((s, y, i) => s + w[i] * y, 0) / sw;
    res.pmQ = SETS.bcg.yi.reduce((s, y, i) => s + w[i] * (y - mu) ** 2, 0);
    res.remlBcg = num(estimateTau2REML(st(SETS.bcg.yi, SETS.bcg.vi)));
    return res;
  }, [SETS, SCALES, SWEEP]);
  for (const k of ['DL', 'REML', 'PM', 'estimateREML', 'pool']) expect(out[k].worst, k + ' ' + out[k].where).toBeLessThan(1e-8);
  expect(Math.abs(out.pmQ - 12), 'Paule-Mandel solves Q(tau2) = k - 1 on the BCG data').toBeLessThan(1e-6);
  expect(Math.abs(out.remlBcg - 0.3132432581364877)).toBeLessThan(1e-6);
  expect(own(errors)).toEqual([]);
});

// ---------------------------------------------------------------- analyse-my-data, end to end
test('analyse-my-data end to end: the pooled mean difference follows the unit of the data and ignores row order', async ({ page }) => {
  const errors = watch(page);
  const rows = [['Alpha', 10.2, 4.1, 60, 13.5, 4.4, 58], ['Bravo', 9.8, 3.9, 120, 10.1, 4.2, 118], ['Charlie', 10.5, 4.5, 45, 15.9, 4.8, 47], ['Delta', 12.0, 4.0, 80, 12.2, 4.3, 82], ['Echo', 10.0, 4.2, 70, 13.9, 4.1, 69], ['Foxtrot', 13.6, 4.6, 55, 10.2, 4.4, 54], ['Golf', 12.3, 4.1, 90, 12.6, 4.0, 88]];
  const text = (c, rr = rows) => 'study,mean_t,sd_t,n_t,mean_c,sd_c,n_c\n' + rr.map(r => [r[0], r[1] * c, r[2] * c, r[3], r[4] * c, r[5] * c, r[6]].join(',')).join('\n');
  await page.goto('/analyse-my-data/index.html');
  const run = async (t) => {
    await page.locator('#data').fill(t);
    await page.locator('#go').click();
    await expect(page.locator('#out')).toContainText('Pooled');
    if (await page.locator('#mbin').count() && await page.locator('#mbin').inputValue() !== 'MD') await page.locator('#mbin').selectOption('MD');
    await expect(page.locator('#out')).toContainText('Pooled MD');
    const o = await page.locator('#out').innerText();
    const m = o.match(/Pooled MD:\s*(-?[\d.]+)\s*\(95% CI\s*(-?[\d.]+) to (-?[\d.]+)\)/);
    const i2 = o.match(/I[²2][^\d]{0,12}([\d.]+)\s*%/);
    return { est: m && Number(m[1]), lo: m && Number(m[2]), hi: m && Number(m[3]), i2: i2 && Number(i2[1]), raw: o.slice(0, 400) };
  };
  const base = await run(text(1));
  expect(base.est, base.raw).toBeCloseTo(-1.41, 2);
  expect(base.lo).toBeCloseTo(-4.12, 2);
  expect(base.hi).toBeCloseTo(1.30, 2);
  const rev = await run(text(1, [...rows].reverse()));
  expect([rev.est, rev.lo, rev.hi, rev.i2]).toEqual([base.est, base.lo, base.hi, base.i2]);
  for (const c of [100, 1e5]) {
    const r = await run(text(c));
    expect(Math.abs(r.est / c - (-1.4076)), 'scale ' + c + ' ' + r.raw).toBeLessThan(0.006);
    expect(Math.abs(r.lo / c - (-4.12))).toBeLessThan(0.006);
    expect(Math.abs(r.hi / c - 1.30)).toBeLessThan(0.006);
    expect(r.i2).toBe(base.i2);
  }
  expect(own(errors)).toEqual([]);
});
