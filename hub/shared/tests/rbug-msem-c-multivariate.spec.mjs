// Pins for the metaSEM 2.0 register classes on the multivariate pages (lane C).
//
// Register faults looked for: a missing effect whose sampling variance still enters the
// result (rows 7, 8), between-study variances that collapse when an outcome is in very
// large or very small units (rows 5, 6), results that change when the outcomes are listed
// in the other order (row 104), wrong parameter counts in AIC/BIC, invalid within-study
// covariance accepted, and boundary estimates shown as ordinary ones (row 26). Fresh data
// go through each page's own input box.
//
// HOW THE REFERENCE NUMBERS WERE COMPUTED
// A separate dense implementation written for this check (not shared with any page engine).
// Each study contributes the outcomes it reports; marginal covariance of a study is
// S_i (its own sampling covariance, sub-setted) + G (unstructured between-study covariance,
// sub-setted). Restricted log-likelihood
//   -0.5 * [ (N - p) log(2 pi) + sum log|S_i + G| + log|sum X_i'(S_i+G)^-1 X_i| + sum r_i'(S_i+G)^-1 r_i ]
// (N observed effects, p = 2 means; ML: N and no third term), maximised over the Cholesky
// factor of G by Nelder-Mead restarted until estimates stopped changing in the 9th digit.
// Profile limits: bisection on 2 * (ll_max - ll_profile) = 3.8415, the other parameters
// re-maximised. AIC = -2 ll + 2 * 5 (2 means, 2 variances, 1 correlation);
// BIC = -2 ll + 5 log(N - p); AICc = AIC + 2*5*6 / (N - p - 5 - 1).
// multivariate-ma I2 per outcome is max(0, (Q - df) / Q) with Q the Cochran statistic at the
// multivariate fixed-effect means (mvmeta's qtest); it has no missing-outcome path because
// that page analyses complete rows only and lists every row it leaves out.
import { test, expect } from '@playwright/test';

const near = (got, want, rel = 2e-6) => expect(Math.abs(got - want), `${got} vs ${want}`).toBeLessThanOrEqual(rel * Math.max(Math.abs(want), 1e-12));

// ---------------------------------------------------------------- multivariate-ma
// label, y1, v1, y2, v2, cov12 - ten invented studies.
const D2 = [['S1', 0.42, 0.031, -0.61, 0.044, 0.012], ['S2', 0.11, 0.052, -0.15, 0.038, 0.019], ['S3', 0.63, 0.024, 0.05, 0.061, 0.010], ['S4', -0.07, 0.045, -0.11, 0.029, 0.015], ['S5', 0.35, 0.066, -0.93, 0.072, 0.030], ['S6', 0.88, 0.038, 0.22, 0.050, 0.017], ['S7', 0.20, 0.027, -0.80, 0.033, 0.008], ['S8', 0.51, 0.059, 0.32, 0.047, 0.022], ['S9', -0.15, 0.041, -0.45, 0.066, 0.020], ['S10', 0.71, 0.03, -0.52, 0.04, 0.011]];
const REF2 = { mu: [0.3690962204, -0.2897062903], se: [0.1076920238, 0.1340298974], G11: 0.0761757345, G12: 0.0278274382, G22: 0.1328691125, rho: 0.27660045, logLik: -7.7027959487, AIC: 25.4055919, BIC: 29.8574507, AICc: 30.4055919, ML: { G11: 0.0646292885, G12: 0.0233007501, G22: 0.1146157234, mu: [0.3701971442, -0.2888486886], logLik: -7.5033788 } };
const mvText = (d, c = [1, 1]) => d.map((r) => [r[0], r[1] * c[0], r[2] * c[0] * c[0], r[3] * c[1], r[4] * c[1] * c[1], r[5] * c[0] * c[1]].join(', ')).join('\n');
async function openMv(page) {
  await page.goto('/multivariate-ma/index.html');
  await page.waitForFunction(() => window._almLastMultivariate && window._almLastMvInference && window._almLastMvEstimators);
}
function runMv(page, src, mode = 'cov') {
  return page.evaluate(async ([src, mode]) => {
    const sel = document.getElementById('f-mode'); sel.value = mode; sel.dispatchEvent(new Event('change', { bubbles: true }));
    const ta = document.getElementById('f-data'); ta.value = src; ta.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 900));
    return JSON.parse(JSON.stringify({ last: window._almLastMultivariate(), inf: window._almLastMvInference(), est: window._almLastMvEstimators(), omitted: document.getElementById('omitted').textContent, main: document.querySelector('main').innerText }));
  }, [src, mode]);
}

test.describe('multivariate-ma against the metaSEM register classes', () => {
  test('REML and ML fit and AIC/BIC parameter count equal the independent reference', async ({ page }) => {
    await openMv(page);
    const o = await runMv(page, mvText(D2));
    near(o.last.mu[0], REF2.mu[0]); near(o.last.mu[1], REF2.mu[1]); near(o.last.muSE[0], REF2.se[0]); near(o.last.muSE[1], REF2.se[1]);
    near(o.last.G[0][0], REF2.G11, 1e-5); near(o.last.G[0][1], REF2.G12, 1e-5); near(o.last.G[1][1], REF2.G22, 1e-5);
    near(o.last.rho, REF2.rho, 1e-5); near(o.last.logLik, REF2.logLik, 1e-7);
    expect(o.inf.fitstats.parms).toBe(5);
    // Reference Q per outcome 27.08897 and 34.40394 (df 9 each), overall 64.414 (df 18): I2 66.776 %, 73.840 %, 72.056 %.
    near(o.inf.het.Q[1], 27.08897, 1e-6); near(o.inf.het.Q[2], 34.40394, 1e-6); near(o.inf.het.I2[1], 66.776, 1e-5); near(o.inf.het.I2[2], 73.840, 1e-5); near(o.inf.het.I2[0], 72.056, 1e-5);
    near(o.inf.fitstats.AIC, REF2.AIC, 1e-7); near(o.inf.fitstats.BIC, REF2.BIC, 1e-7); near(o.inf.fitstats.AICc, REF2.AICc, 1e-7);
    const ml = o.est.estimators.ML;
    near(ml.G[0][0], REF2.ML.G11, 1e-5); near(ml.G[0][1], REF2.ML.G12, 1e-4); near(ml.G[1][1], REF2.ML.G22, 1e-5); near(ml.mu[0], REF2.ML.mu[0], 1e-6); near(ml.logLik, REF2.ML.logLik, 1e-7);
  });

  test('M1: an incomplete row never enters the fit, and is listed as left out', async ({ page }) => {
    await openMv(page);
    const base = await runMv(page, mvText(D2));
    const pick = (o) => JSON.stringify([o.last.k, o.last.mu, o.last.muSE, o.last.G, o.last.logLik, o.inf.het]);
    for (const row of ['X, NA, 5, 0.3, 0.04, 0.01', 'X, , 5, 0.3, 0.04, 0.01', 'X, 0.3, 0.04, -, 5, 0.01', 'X, 0.3, 0.04, 0.2, 0, 0.01', 'X, 0.3, 0.04, 0.2, -0.05, 0.01', 'X, 0.3, 0.04, 0.2, 0.05']) {
      const lines = mvText(D2).split('\n'); lines.splice(3, 0, row);
      const o = await runMv(page, lines.join('\n'));
      expect(pick(o), row).toBe(pick(base));
      expect(o.omitted, row).toContain('k used = 10; 1 row omitted: line 4');
    }
  });

  test('M3 (rows 5, 6): nothing depends on the units, also when only one outcome is rescaled', async ({ page }) => {
    test.setTimeout(120_000);
    await openMv(page);
    const base = await runMv(page, mvText(D2));
    for (const c of [[30000, 30000], [1e4, 1e4], [1e6, 1e6], [1e-5, 1e-5], [1e-6, 1e-6], [30000, 1], [1, 1e6], [1e-5, 1], [1, 1e-6], [1e6, 1e-6]]) {
      const o = await runMv(page, mvText(D2, c));
      for (const j of [0, 1]) {
        near(o.last.mu[j] / c[j], base.last.mu[j], 1e-7); near(o.last.muSE[j] / c[j], base.last.muSE[j], 1e-7);
        near(o.last.G[j][j] / c[j] / c[j], base.last.G[j][j], 1e-6);
        near(o.inf.het.Q[j + 1], base.inf.het.Q[j + 1], 1e-7); near(o.inf.het.I2[j + 1], base.inf.het.I2[j + 1], 1e-7);
      }
      near(o.inf.het.Q[0], base.inf.het.Q[0], 1e-7); // het arrays are [overall, outcome 1, outcome 2]
      near(o.last.rho, base.last.rho, 1e-6);
      // The log-likelihood moves by exactly the Jacobian, (k - 1) * log(c) per outcome under REML.
      near(o.last.logLik + 9 * (Math.log(c[0]) + Math.log(c[1])), base.last.logLik, 1e-6);
    }
  });

  test('M9 (row 104): listing the outcomes in the other order gives the same answer', async ({ page }) => {
    await openMv(page);
    const base = await runMv(page, mvText(D2));
    const swapped = await runMv(page, D2.map((r) => [r[0], r[3], r[4], r[1], r[2], r[5]].join(', ')).join('\n'));
    near(swapped.last.rho, base.last.rho, 1e-6);
    near(swapped.last.mu[0], base.last.mu[1], 1e-7); near(swapped.last.mu[1], base.last.mu[0], 1e-7);
    near(swapped.last.G[0][0], base.last.G[1][1], 1e-6); near(swapped.last.G[1][1], base.last.G[0][0], 1e-6);
    near(swapped.inf.het.I2[1], base.inf.het.I2[2], 1e-7); near(swapped.inf.het.I2[2], base.inf.het.I2[1], 1e-7); near(swapped.inf.het.I2[0], base.inf.het.I2[0], 1e-7);
    near(swapped.inf.contrast.est, -base.inf.contrast.est, 1e-7);
  });

  test('M4: a within-study covariance that is not positive definite is refused', async ({ page }) => {
    await openMv(page);
    const lines = mvText(D2).split('\n'); lines[9] = 'S10, 0.71, 0.03, -0.52, 0.04, 0.05'; // cov^2 > v1 * v2
    const o = await runMv(page, lines.join('\n'));
    expect(o.main).toContain('Within-study covariance must be positive definite');
  });
});

// ---------------------------------------------------------------- multivariate-outcomes
// label, y1, v1, y2, v2, r12 - twelve invented studies; three report only one outcome.
const M = [['T1', 0.42, 0.031, -0.61, 0.044, 0.3], ['T2', 0.11, 0.052, -0.15, 0.038, 0.4], ['T3', 0.63, 0.024, 0.05, 0.061, 0.25], ['T4', -0.07, 0.045, 'NA', 'NA', 'NA'], ['T5', 0.35, 0.066, -0.93, 0.072, 0.45], ['T6', 0.88, 0.038, 0.22, 0.050, 0.4], ['T7', 'NA', 'NA', -0.80, 0.033, 'NA'], ['T8', 0.51, 0.059, 0.32, 0.047, 0.42], ['T9', -0.15, 0.041, -0.45, 0.066, 0.38], ['T10', 0.71, 0.03, -0.52, 0.04, 0.3], ['T11', 0.02, 0.05, 'NA', 'NA', 'NA'], ['T12', 0.44, 0.036, -0.3, 0.055, 0.35]];
const REFM = { mu: [0.3494215899, -0.3503094906], se: [0.1021627305, 0.1332957476], S11: 0.0751048757, S12: 0.0454543395, S22: 0.1331888482, rho: 0.45447, logLik: -7.6858185266, kj: [11, 10] };
const num = (x, f) => (x === 'NA' ? 'NA' : x * f);
const mvoText = (d, c = [1, 1], order = [0, 1], names = ['A', 'B']) => 'outcomes: ' + order.map((j) => names[j]).join(', ') + '\n' + d.map((r) => [r[0]].concat(order.flatMap((j) => [num(r[1 + 2 * j], c[j]), num(r[2 + 2 * j], c[j] * c[j])]), [r[5]]).join(', ')).join('\n');
async function openMvo(page) {
  await page.goto('/multivariate-outcomes/index.html');
  await page.waitForFunction(() => window.__almMVO);
}
function runMvo(page, src, method = 'REML', wait = 1500) {
  return page.evaluate(async ([src, method, wait]) => {
    const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
    window.__almMVO.last = undefined;
    set('src', src); set('method', method); set('wmode', 'given');
    document.getElementById('btn-run').click();
    await new Promise((r) => setTimeout(r, wait));
    return JSON.parse(JSON.stringify({ last: window.__almMVO.last || null, text: document.getElementById('result').innerText }));
  }, [src, method, wait]);
}

test.describe('multivariate-outcomes against the metaSEM register classes', () => {
  test('REML fit with missing outcomes equals the independent reference, with profile limits', async ({ page }) => {
    await openMvo(page);
    const o = await runMvo(page, mvoText(M), 'REML', 4500);
    const L = o.last;
    expect(L.kj).toEqual(REFM.kj); expect(L.k).toBe(12); expect(L.N).toBe(21);
    near(L.mu[0], REFM.mu[0], 1e-6); near(L.mu[1], REFM.mu[1], 1e-6); near(L.outcomes[0].se, REFM.se[0], 1e-6); near(L.outcomes[1].se, REFM.se[1], 1e-6);
    near(L.Sigma[0][0], REFM.S11, 1e-6); near(L.Sigma[0][1], REFM.S12, 1e-6); near(L.Sigma[1][1], REFM.S22, 1e-6);
    near(L.logLik, REFM.logLik, 1e-8);
    // Reference profile limits: tau_A [0.1171031, 0.5305635], tau_B [0.1789798, 0.7088840],
    // rho [-0.6505047, 0.9496968]; the page prints four decimals.
    expect(o.text).toContain('0.1171 to 0.5306'); expect(o.text).toContain('0.1790 to 0.7089'); expect(o.text).toContain('-0.6505 to 0.9497');
  });

  test('M1 (rows 7, 8): an effect given as NA with a variance beside it is refused; an all-NA study is not counted', async ({ page }) => {
    await openMvo(page);
    const base = await runMvo(page, mvoText(M));
    const withV = await runMvo(page, mvoText(M.map((r) => (r[0] === 'T4' ? ['T4', -0.07, 0.045, 'NA', 5, 'NA'] : r))));
    expect(withV.last.ok).toBe(false); expect(withV.last.mu).toBeUndefined();
    expect(withV.text).toContain('give both the effect and its variance, or NA for both');
    const allNA = await runMvo(page, mvoText(M.concat([['T13', 'NA', 'NA', 'NA', 'NA', 'NA']])));
    expect(allNA.last.k).toBe(12);
    expect(allNA.last.mu).toEqual(base.last.mu); expect(allNA.last.Sigma).toEqual(base.last.Sigma);
  });

  test('M3 (rows 5, 6): estimates do not depend on the units, also when one outcome is rescaled', async ({ page }) => {
    test.setTimeout(120_000);
    await openMvo(page);
    const base = (await runMvo(page, mvoText(M))).last;
    for (const c of [[30000, 30000], [1e4, 1e4], [1e6, 1e6], [1e-5, 1e-5], [1e-6, 1e-6], [30000, 1], [1, 1e-6], [1e6, 1e-6]]) {
      const L = (await runMvo(page, mvoText(M, c))).last;
      for (const j of [0, 1]) { near(L.mu[j] / c[j], base.mu[j], 2e-6); near(L.outcomes[j].se / c[j], base.outcomes[j].se, 2e-6); near(L.outcomes[j].tau / c[j], base.outcomes[j].tau, 2e-6); }
      near(L.rho[0][1], base.rho[0][1], 2e-6);
    }
  });

  test('M9 (row 104): reversing the outcome order keeps the correlation and swaps the rest', async ({ page }) => {
    await openMvo(page);
    const base = (await runMvo(page, mvoText(M))).last;
    const rev = (await runMvo(page, mvoText(M, [1, 1], [1, 0]))).last;
    near(rev.rho[0][1], base.rho[0][1], 1e-6); near(rev.mu[0], base.mu[1], 1e-6); near(rev.mu[1], base.mu[0], 1e-6);
    near(rev.Sigma[0][0], base.Sigma[1][1], 1e-6); expect(rev.kj).toEqual([10, 11]);
  });
});

// ---------------------------------------------------------------- multi-outcome-ma
// label, y1, se1, y2, se2 ; within-study correlation 0.5 from the page's own field.
const MO = [['T1', 0.42, 0.18, -0.61, 0.21], ['T2', 0.11, 0.23, -0.15, 0.19], ['T3', 0.63, 0.15, 0.05, 0.25], ['T4', -0.07, 0.21, 'NA', 'NA'], ['T5', 0.35, 0.26, -0.93, 0.27], ['T6', 0.88, 0.19, 0.22, 0.22], ['T7', 'NA', 'NA', -0.80, 0.18], ['T8', 0.51, 0.24, 0.32, 0.22], ['T9', -0.15, 0.2, -0.45, 0.26], ['T10', 0.71, 0.17, -0.52, 0.2], ['T11', 0.02, 0.22, 'NA', 'NA'], ['T12', 0.44, 0.19, -0.3, 0.23]];
const REFMO = { mu: [0.3495323942, -0.3521745501], se: [0.1027652910, 0.1330029736], S11: 0.0771996925, S12: 0.0416661568, S22: 0.1327515145, rho: 0.41158157 };
const moText = (d, c = [1, 1], order = [0, 1]) => d.map((r) => [r[0]].concat(order.flatMap((j) => [num(r[1 + 2 * j], c[j]), num(r[2 + 2 * j], c[j])])).join(', ')).join('\n');
function runMo(page, src) {
  return page.evaluate((src) => {
    document.getElementById('src').value = src; document.getElementById('f-rho-within').value = '0.5';
    document.getElementById('btn-run').click();
    const L = window.__almLastMultiOutcome ? window.__almLastMultiOutcome() : null;
    return JSON.parse(JSON.stringify({ fit: L ? L.bivariate : null, text: document.getElementById('bivariate-summary').innerText }));
  }, src);
}

test.describe('multi-outcome-ma against the metaSEM register classes', () => {
  test('fit, missing-effect handling, units and outcome order', async ({ page }) => {
    await page.goto('/multi-outcome-ma/index.html');
    await page.waitForFunction(() => window.AlmMultiOutcome);
    const base = (await runMo(page, moText(MO))).fit;
    near(base.mu[0], REFMO.mu[0], 1e-6); near(base.mu[1], REFMO.mu[1], 1e-6); near(base.se[0], REFMO.se[0], 1e-6); near(base.se[1], REFMO.se[1], 1e-6);
    near(base.Sigma_RE[0][0], REFMO.S11, 1e-6); near(base.Sigma_RE[0][1], REFMO.S12, 1e-6); near(base.Sigma_RE[1][1], REFMO.S22, 1e-6); near(base.rho_between, REFMO.rho, 1e-6);
    expect(base.k_complete).toBe(9); expect(base.k_studies).toBe(12);
    // M1: an SE standing beside a missing effect is not used.
    const withSe = (await runMo(page, moText(MO.map((r) => (r[0] === 'T4' ? ['T4', -0.07, 0.21, 'NA', 5] : r))))).fit;
    expect(withSe.mu).toEqual(base.mu); expect(withSe.Sigma_RE).toEqual(base.Sigma_RE); expect(withSe.se).toEqual(base.se);
    // M3
    for (const c of [[30000, 30000], [1e6, 1e6], [1e-5, 1e-5], [1e-6, 1e-6], [30000, 1], [1, 1e-6]]) {
      const f = (await runMo(page, moText(MO, c))).fit;
      for (const j of [0, 1]) { near(f.mu[j] / c[j], base.mu[j], 2e-6); near(f.se[j] / c[j], base.se[j], 2e-6); near(f.tau[j] / c[j], base.tau[j], 2e-6); }
      near(f.rho_between, base.rho_between, 2e-6);
    }
    // M9
    const rev = (await runMo(page, moText(MO, [1, 1], [1, 0]))).fit;
    near(rev.rho_between, base.rho_between, 1e-6); near(rev.mu[0], base.mu[1], 1e-6); near(rev.tau[1], base.tau[0], 1e-6);
  });
});

// ---------------------------------------------------------------- multi-outcome-nma (M1 and M3 basics)
const N = [['s1', 'A', 'B', 0.42, 0.18, -0.61, 0.21], ['s2', 'A', 'B', 0.11, 0.23, -0.15, 0.19], ['s3', 'A', 'C', 0.63, 0.15, 0.05, 0.25], ['s4', 'A', 'C', -0.07, 0.21, 'NA', 'NA'], ['s5', 'B', 'C', 0.35, 0.26, -0.93, 0.27], ['s6', 'B', 'C', 0.88, 0.19, 0.22, 0.22], ['s7', 'A', 'B', 'NA', 'NA', -0.80, 0.18], ['s8', 'A', 'C', 0.51, 0.24, 0.32, 0.22], ['s9', 'B', 'C', -0.15, 0.2, -0.45, 0.26], ['s10', 'A', 'B', 0.71, 0.17, -0.52, 0.2]];
const nText = (d, c = [1, 1]) => d.map((r) => [r[0], r[1], r[2], num(r[3], c[0]), num(r[4], c[0]), num(r[5], c[1]), num(r[6], c[1])].join(', ')).join('\n');
function runN(page, src) {
  return page.evaluate((src) => {
    document.getElementById('src').value = src; document.getElementById('btn-run').click();
    return JSON.parse(JSON.stringify({ L: window.__almLastMultiOutcomeNMA ? window.__almLastMultiOutcomeNMA() : null, meta: document.getElementById('meta').innerText }));
  }, src);
}
test.describe('multi-outcome-nma against the metaSEM register classes', () => {
  test('M1 and M3: missing effect with an SE is refused; results do not depend on units', async ({ page }) => {
    await page.goto('/multi-outcome-nma/index.html');
    await page.waitForFunction(() => window.AlmMultiOutcomeNMA);
    const base = (await runN(page, nText(N))).L;
    expect(base.n_studies).toBe(10);
    const bad = await runN(page, nText(N.map((r) => (r[0] === 's4' ? ['s4', 'A', 'C', -0.07, 0.21, 'NA', 5] : r))));
    expect(bad.L).toBeNull();
    expect(bad.meta).toContain('Nothing was calculated. Line 4: outcome 2 needs a number and an SE above 0 (or NA for both)');
    for (const c of [[30000, 30000], [1e6, 1e6], [1e-5, 1e-5], [1e-6, 1e-6], [30000, 1], [1, 1e-6]]) {
      const L = (await runN(page, nText(N, c))).L;
      for (const k of [0, 1]) {
        for (const t of ['B', 'C']) { near(L.effects[k][t].estimate / c[k], base.effects[k][t].estimate, 1e-9); near(L.effects[k][t].se / c[k], base.effects[k][t].se, 1e-9); }
        near(L.taus[k] / c[k], base.taus[k], 1e-9);
      }
    }
  });
});
