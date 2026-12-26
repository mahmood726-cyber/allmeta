// Pins for the metaSEM 2.0 register classes on the three-level pages (lane C).
//
// The register lists faults of metaSEM's meta3L()/meta(): a missing effect whose sampling
// variance still enters I2 (rows 7, 8), variance components that collapse or drift when the
// outcome is in very large or very small units (rows 5, 6), missing cluster labels (row 31),
// boundary intervals (row 26) and likelihood-ratio tests with a wrong df. These tests feed
// fresh data through each page's own input box and compare with numbers computed outside
// the repo.
//
// HOW THE REFERENCE NUMBERS WERE COMPUTED
// A separate dense implementation written for this check (not shared with any page engine):
// V = diag(v) + s3 * [same study] + s2 * I; restricted log-likelihood
//   -0.5 * [ (k-1) log(2 pi) + log|V| + log|1'V^-1 1| + r'V^-1 r ]   (ML: k, no log|1'V^-1 1|)
// by Gaussian elimination, maximised over (log s3, log s2) by Nelder-Mead restarted until
// the estimates stopped changing in the 10th digit. Profile limits: bisection on
// 2 * (ll_max - ll_profile(s)) = 3.8415 with the other component re-maximised.
// I2 per level = s / (s3 + s2 + v_typ), v_typ = (k-1) * sum(w) / (sum(w)^2 - sum(w^2)),
// w = 1/v (Higgins-Thompson typical variance, as in Cheung 2014) - this is the definition
// multilevel-ma, its likelihood panel and crossed-ma all use.
// AIC = -2 ll + 2*3; BIC = -2 ll + 3 log(k - 1) under REML, 3 log(k) under ML.
import { test, expect } from '@playwright/test';

// study, effect, SE - 16 effects in 7 studies, invented for this check.
const D = [['A', 0.31, 0.14], ['A', 0.52, 0.17], ['A', 0.12, 0.21], ['B', -0.08, 0.11], ['B', 0.15, 0.19], ['C', 0.74, 0.25], ['C', 0.41, 0.13], ['C', 0.66, 0.16], ['C', 0.93, 0.3], ['D', 0.05, 0.09], ['E', 0.37, 0.22], ['E', -0.21, 0.18], ['F', 0.58, 0.12], ['F', 0.29, 0.15], ['G', 0.02, 0.2], ['G', 0.44, 0.24]];
// Strong heterogeneity, so both profile intervals stay away from 0.
const S = [['a', 0.1, 0.05], ['a', 0.9, 0.06], ['a', 0.5, 0.05], ['b', 1.6, 0.07], ['b', 2.3, 0.05], ['b', 1.9, 0.06], ['c', -0.7, 0.05], ['c', -0.1, 0.06], ['c', -1.2, 0.07], ['d', 0.8, 0.05], ['d', 1.5, 0.06], ['e', 3.0, 0.05], ['e', 2.2, 0.06], ['e', 3.6, 0.07], ['f', -1.5, 0.05], ['f', -0.8, 0.06]];
const REF = {
  REML: { mu: 0.2580732080, se: 0.0926069205, between: 0.0379817243, within: 0.0194625948, logLik: -2.1236053083, I2between: 0.463794, I2within: 0.237657, typicalV: 0.0244492065, AIC: 10.2472106, BIC: 12.3713612, lrtBetween: 2.4437255, pBetween: 0.117996, lrtWithin: 1.4503097, pWithin: 0.228478, upBetween: 0.2108638292, upWithin: 0.1111063975 },
  ML: { mu: 0.2601793379, se: 0.0862063123, between: 0.0303457949, within: 0.0189293964, logLik: -2.0127054660, AIC: 10.0254109, BIC: 12.3431771, lrtBetween: 2.0275051, lrtWithin: 1.4272517, upBetween: 0.1563970165, upWithin: 0.1066329281 },
  S: { between: [0.7501879351, 11.2933042308], within: [0.1193137465, 0.7337044950] },
};
const text = (d, c = 1) => d.map((r) => [r[0], r[1] * c, r[2] * c].join(', ')).join('\n');
const near = (got, want, rel = 2e-6) => expect(Math.abs(got - want), `${got} vs ${want}`).toBeLessThanOrEqual(rel * Math.max(Math.abs(want), 1e-12));

async function openMl(page) {
  await page.goto('/multilevel-ma/index.html');
  await page.waitForFunction(() => window._almLastMlma && window.AlmMultilevelLikelihood && window.AlmMultilevelLikelihood.panel && window.AlmMultilevelPlus);
}
// Types the data into the page's own box, presses Calculate and reads what the page computed.
function runMl(page, src, method = 'REML') {
  return page.evaluate(([src, method]) => {
    document.getElementById('src').value = src;
    document.getElementById('btn-run').click();
    const out = { res: window._almLastMlma(), msg: document.getElementById('parse-msg').textContent, summary: document.getElementById('summary').innerText };
    document.getElementById('lik-method').value = method;
    try { out.lik = window.AlmMultilevelLikelihood.panel.calculate(); } catch (e) { out.lik = null; }
    out.likStatus = document.getElementById('lik-status').textContent;
    out.likWarn = document.getElementById('lik-warn').textContent;
    return JSON.parse(JSON.stringify(out));
  }, [src, method]);
}

test.describe('multilevel-ma against the metaSEM register classes', () => {
  test('REML and ML fit, I2 per level, LRT, AIC/BIC and profile limits equal the independent reference', async ({ page }) => {
    await openMl(page);
    const o = await runMl(page, text(D));
    const R = REF.REML;
    near(o.res.mu, R.mu); near(o.res.seMu, R.se); near(o.res.sigma2_between, R.between); near(o.res.sigma2_within, R.within); near(o.res.logLik, R.logLik);
    near(o.res.reml_I2_between, R.I2between, 5e-6); near(o.res.reml_I2_within, R.I2within, 5e-6);
    near(o.lik.I2.typicalV, R.typicalV);
    // M8: three parameters (mean + two variances); each reduced model drops exactly one, df 1.
    expect(o.lik.fitStats.parms).toBe(3);
    near(o.lik.fitStats.AIC, R.AIC); near(o.lik.fitStats.BIC, R.BIC);
    near(o.lik.between.lrt, R.lrtBetween, 1e-5); near(o.lik.between.pLRT, R.pBetween, 1e-4);
    near(o.lik.within.lrt, R.lrtWithin, 1e-5); near(o.lik.within.pLRT, R.pWithin, 1e-4);
    // The boundary (50:50 mixture) p-value is half the chi-square(1) one and is shown separately.
    near(o.lik.between.pMixture, R.pBetween / 2, 1e-4);
    // M5: lower limits are exactly 0 here and the page says so.
    expect(o.lik.between.lower).toBe(0); expect(o.lik.within.lower).toBe(0);
    near(o.lik.between.upper, R.upBetween, 1e-5); near(o.lik.within.upper, R.upWithin, 1e-5);
    expect(o.likWarn).toContain('lower profile limit of the between-study variance is 0');

    const m = await runMl(page, text(D), 'ML');
    const L = REF.ML;
    expect(m.lik.method).toBe('ML');
    near(m.lik.estimate, L.mu); near(m.lik.se, L.se); near(m.lik.sigma2Between, L.between, 1e-5); near(m.lik.sigma2Within, L.within, 1e-5);
    near(m.lik.fitStats.logLik, L.logLik); near(m.lik.fitStats.AIC, L.AIC); near(m.lik.fitStats.BIC, L.BIC);
    // ML full model is compared with ML reduced models (never ML against REML).
    near(m.lik.between.lrt, L.lrtBetween, 1e-5); near(m.lik.within.lrt, L.lrtWithin, 1e-5);
    near(m.lik.between.upper, L.upBetween, 1e-5); near(m.lik.within.upper, L.upWithin, 1e-5);
  });

  test('M5: with strong heterogeneity both profile intervals are two-sided and match', async ({ page }) => {
    await openMl(page);
    const o = await runMl(page, text(S));
    near(o.lik.between.lower, REF.S.between[0], 1e-5); near(o.lik.between.upper, REF.S.between[1], 1e-5);
    near(o.lik.within.lower, REF.S.within[0], 1e-5); near(o.lik.within.upper, REF.S.within[1], 1e-5);
  });

  test('M1 (rows 7, 8): a row with a missing effect and a huge SE changes no number and is reported', async ({ page }) => {
    await openMl(page);
    const base = await runMl(page, text(D));
    const keys = ['mu', 'seMu', 'sigma2_between', 'sigma2_within', 'reml_I2_between', 'reml_I2_within', 'reml_I2_total', 'QE', 'logLik', 'tau2_study', 'tau2_within', 'I2_study', 'I2_within', 'I2_sampling', 'mom_mu', 'k', 'J'];
    for (const bad of ['NA', '', '-', '.', 'NaN', 'abc']) {
      // SE 2.236 is a sampling variance of 5 - two hundred times the typical variance.
      const lines = text(D).split('\n'); lines.splice(8, 0, `C, ${bad}, 2.236`);
      const o = await runMl(page, lines.join('\n'));
      for (const k of keys) expect(o.res[k], `${k} with effect "${bad}"`).toBe(base.res[k]);
      expect(o.lik.I2.typicalV).toBe(base.lik.I2.typicalV);
      expect(o.lik.I2.within).toBe(base.lik.I2.within);
      expect(o.msg).toContain('1 line(s) not used');
      expect(o.msg).toContain('line 9: effect is not a number');
    }
    // Register row 7 in miniature: five effects in three studies plus one missing effect with
    // v = 5. Reference within-study I2 = 0.76190962; it would be 0.7197 if v = 5 entered the
    // typical variance.
    const six = 's1, 0.1, 0.2236068\ns1, 0.5, 0.2\ns2, 0.9, 0.2449490\ns2, 0.2, 0.2236068\ns3, -0.3, 0.2';
    const a = await runMl(page, six), b = await runMl(page, six + '\ns3, NA, 2.236068');
    near(a.res.reml_I2_within, 0.76190962, 1e-5);
    expect(b.res.reml_I2_within).toBe(a.res.reml_I2_within);
  });

  test('M3 (rows 5, 6): REML fit and likelihood panel do not depend on the unit of the outcome', async ({ page }) => {
    await openMl(page);
    const base = await runMl(page, text(D));
    for (const c of [30000, 1e4, 1e6, 1e-5, 1e-6]) {
      const o = await runMl(page, text(D, c));
      near(o.res.mu / c, base.res.mu, 1e-8); near(o.res.seMu / c, base.res.seMu, 1e-8);
      near(o.res.sigma2_between / c / c, base.res.sigma2_between, 1e-7); near(o.res.sigma2_within / c / c, base.res.sigma2_within, 1e-7);
      near(o.res.reml_I2_between, base.res.reml_I2_between, 1e-7); near(o.res.reml_I2_within, base.res.reml_I2_within, 1e-7);
      near(o.res.QE, base.res.QE, 1e-8);
      near(o.lik.between.lrt, base.lik.between.lrt, 1e-6); near(o.lik.within.lrt, base.lik.within.lrt, 1e-6);
      near(o.lik.between.upper / c / c, base.lik.between.upper, 1e-6); near(o.lik.within.upper / c / c, base.lik.within.upper, 1e-6);
      near(o.lik.I2.between, base.lik.I2.between, 1e-7);
    }
  });

  test('M4 (row 31): missing study label, one study, one effect per study and too few rows are all announced', async ({ page }) => {
    await openMl(page);
    const base = await runMl(page, text(D));
    const blank = await runMl(page, text(D) + '\n , 0.4, 0.2');
    expect(blank.msg).toContain('line 17: no study label');
    expect(blank.res.k).toBe(16); expect(blank.res.mu).toBe(base.res.mu);

    const one = await runMl(page, text(D.slice(0, 3)));
    expect(one.res.J).toBe(1); expect(one.res.sigma2_between).toBe(0); expect(one.res.sigma2_between_fixed).toBe(true);
    expect(one.lik).toBeNull(); expect(one.likStatus).toContain('Need at least two studies');

    const single = await runMl(page, D.map((r, i) => ['s' + i, r[1], r[2]].join(', ')).join('\n'));
    expect(single.res.variance_split_identified).toBe(false);
    expect(single.likStatus).toContain('not separately identifiable');

    const two = await runMl(page, text(D.slice(0, 2)));
    expect(two.res).toBeNull(); expect(two.msg).toContain('Need at least 3 valid rows');
  });
});

// ---------------------------------------------------------------- crossed-ma (study/esid = three-level)
async function openCrossed(page) {
  await page.goto('/crossed-ma/index.html');
  await page.waitForFunction(() => window.AlmCrossedMa && document.getElementById('btn-run'));
}
function runCrossed(page, data, opt = {}) {
  return page.evaluate(async ([data, opt]) => {
    window.__almCrossedMa = null;
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
    set('f-data', data); set('f-terms', 'study/esid'); set('f-mods', ''); set('f-method', opt.method || 'REML'); set('f-profile', opt.profile || 'no');
    document.getElementById('btn-run').click();
    for (let i = 0; i < 300; i++) { await new Promise((r) => setTimeout(r, 100)); if (window.__almCrossedMa || document.getElementById('input-issues').innerText.trim()) break; }
    const L = window.__almCrossedMa;
    return JSON.parse(JSON.stringify({ fit: L ? L.fit : null, issues: document.getElementById('input-issues').innerText }));
  }, [data, opt]);
}
const csv = (d, c = 1, head = 'study,esid,yi,sei') => head + '\n' + d.map((r, i) => [r[0], i + 1, r[1] * c, r[2] * c].join(',')).join('\n');

test.describe('crossed-ma (study/esid) against the metaSEM register classes', () => {
  test('nested model equals the same independent reference, with REML profile limits and per-term I2', async ({ page }) => {
    test.setTimeout(90_000);
    await openCrossed(page);
    const o = await runCrossed(page, csv(D), { profile: 'yes' });
    const R = REF.REML, f = o.fit;
    near(f.beta[0], R.mu); near(f.se[0], R.se); near(f.sigma2[0], R.between); near(f.sigma2[1], R.within); near(f.logLik, R.logLik);
    near(f.terms[0].I2, 100 * R.I2between, 5e-6); near(f.terms[1].I2, 100 * R.I2within, 5e-6);
    near(f.AIC, R.AIC); near(f.BIC, R.BIC);
    expect(f.terms[0].lower).toBe(0); near(f.terms[0].upper, R.upBetween, 1e-5); near(f.terms[1].upper, R.upWithin, 1e-5);
    const m = (await runCrossed(page, csv(D), { method: 'ML' })).fit;
    near(m.beta[0], REF.ML.mu); near(m.sigma2[0], REF.ML.between, 1e-5); near(m.sigma2[1], REF.ML.within, 1e-5); near(m.logLik, REF.ML.logLik); near(m.BIC, REF.ML.BIC);
  });

  test('M3: estimates, I2 and QE do not depend on the unit of the outcome', async ({ page }) => {
    test.setTimeout(90_000);
    await openCrossed(page);
    const base = (await runCrossed(page, csv(D))).fit;
    for (const c of [30000, 1e4, 1e6, 1e-5, 1e-6]) {
      const f = (await runCrossed(page, csv(D, c))).fit;
      near(f.beta[0] / c, base.beta[0], 1e-7); near(f.se[0] / c, base.se[0], 1e-7);
      near(f.sigma2[0] / c / c, base.sigma2[0], 1e-6); near(f.sigma2[1] / c / c, base.sigma2[1], 1e-6);
      near(f.terms[0].I2, base.terms[0].I2, 1e-6); near(f.terms[1].I2, base.terms[1].I2, 1e-6);
      near(f.QE.statistic, base.QE.statistic, 1e-8);
    }
  });

  test('M1, M4, M9: missing effect, missing label and two columns read as the effect are refused by name', async ({ page }) => {
    await openCrossed(page);
    const miss = await runCrossed(page, csv(D) + '\nC,17,NA,2.236');
    expect(miss.fit).toBeNull(); expect(miss.issues).toContain('Nothing is left out silently'); expect(miss.issues).toContain('line 18: "NA" is not a number (yi)');
    const blankStudy = await runCrossed(page, csv(D) + '\n,17,0.4,0.2');
    expect(blankStudy.fit).toBeNull(); expect(blankStudy.issues).toContain('line 18');
    const clash = await runCrossed(page, 'study,esid,d,yi,sei\n' + D.map((r, i) => [r[0], i + 1, r[1], r[1] + 1, r[2]].join(',')).join('\n'));
    expect(clash.fit).toBeNull(); expect(clash.issues).toContain('two columns are both read as "yi" (d and yi)');
  });
});

// ---------------------------------------------------------------- rve-meta (cluster handling only)
test.describe('rve-meta cluster handling (row 31)', () => {
  const rows = (d) => d.map((r) => [r[0], r[1], +(r[2] ** 2).toFixed(6)].join(', ')).join('\n');
  async function runRve(page, src, model) {
    return page.evaluate(async ([src, model]) => {
      document.getElementById('src').value = src; document.getElementById('f-model').value = model; document.getElementById('f-names').value = '';
      document.getElementById('fit-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      await new Promise((r) => setTimeout(r, 1200));
      return document.getElementById('meta-row').innerText;
    }, [src, model]);
  }
  test('an empty cluster label and a single cluster are refused with the reason', async ({ page }) => {
    await page.goto('/rve-meta/index.html');
    await page.waitForFunction(() => window.__almRveRun);
    for (const model of ['CORR', 'HIER']) {
      expect(await runRve(page, rows(D) + '\n, 0.9, 0.01', model)).toContain('Line 17: empty cluster label');
      expect(await runRve(page, rows(D) + '\n   , 0.9, 0.01', model)).toContain('Line 17: empty cluster label');
      const one = await runRve(page, rows(D.slice(0, 3)), model);
      expect(one).toMatch(/cluster|not estimable/i);
      expect(one).not.toMatch(/k = 3/);
    }
  });
});
