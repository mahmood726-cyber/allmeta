// allmeta vs metaSEM 2.0 register, lane B (meta-regression pages), classes M2 / M1 / M3 / M4 / M10: page-level pins.
// Each test types into the real page and reads what the page shows. Data and reference: unit/_rbug-msem-b-ref.mjs
// (30 simulated studies, 8 with no moderator value; hand GLS + score bisection, no allmeta code).
//   R2 (a) = null model on the 22 studies that have x; R2 (b) = null model on all 30 (the metaSEM fault, row 2):
//   PM .7181 / .9526, REML .7631 / .9616, DL .7597 / .9657, ML .7962 / .9676.
// All tests pass on main 0426cb1: these pages do not show the fault on these inputs.
// Run from hub/shared/tests/:  npx playwright test rbug-msem-b-metareg-pages.spec.mjs --reporter=list
import { test, expect } from '@playwright/test';
import { makeData, r2pair } from './unit/_rbug-msem-b-ref.mjs';

const all = makeData(), cc = all.filter((r) => r.x !== null);
const R2A = { PM: '0.7181', REML: '0.7631', DL: '0.7597', ML: '0.7962' }, R2B = { PM: '0.9526', REML: '0.9616', DL: '0.9657', ML: '0.9676' };
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } }); });

test.describe('meta-regression page', () => {
  const text = (blank, cx = 1, cy = 1) => all.map((r) => `${r.label}, ${r.y * cy}, ${r.se * cy}, ${r.x === null ? blank : r.x * cx}`).join('\n');
  const run = async (page, t) => { await page.fill('#f-data', t); await page.click('#btn-run'); await expect(page.locator('#stats-wrap')).toContainText('R²'); };

  test('M2 / M1: 8 studies with a blank, NA, "-" or text moderator are set aside with their line numbers; k, R2 and every panel use the same 22', async ({ page }) => {
    await page.goto('/meta-regression/index.html');
    for (const blank of ['', 'NA', '-', 'abc']) {
      await run(page, text(blank));
      const m = await page.evaluate(() => window.__almResults());
      expect(m.k).toBe(22);
      expect(m.R2_tau2.toFixed(4)).toBe(R2A.PM);            // definition (a); (b) would be 0.9526
      expect(m.R2_tau2.toFixed(4)).not.toBe(R2B.PM);
      const ref = r2pair(all, 'PM');
      expect(rel(m.tau2_pm, ref.tau2_mod)).toBeLessThan(1e-8);
      expect(rel(m.slope, ref.fit.beta[1])).toBeLessThan(1e-8);
      expect(rel(m.QE, ref.fit.QE)).toBeLessThan(1e-9);
      await expect(page.locator('#stats-wrap')).toContainText('71.8%');
      const warn = await page.locator('#warn-banner').innerText();
      for (const line of [3, 6, 10, 14, 18, 22, 26, 29]) expect(warn).toContain('Line ' + line + ':');
    }
    // the tau2-estimator panel and the factor panel fit the same 22 studies, with the null model on the same 22
    for (const method of ['REML', 'DL', 'ML', 'PM']) {
      await page.selectOption('#mrest-method', method); await page.selectOption('#mrest-test', 'z');
      await page.getByRole('button', { name: 'Fit model', exact: true }).click();
      await expect(page.locator('#mrest-status')).toContainText('k = 22');
      await expect(page.locator('[data-mrest="R2"]')).toContainText((100 * Number(R2A[method])).toFixed(2) + '%');
      const r = await page.evaluate(() => AlmMetaRegEstimators.last().result);
      const ref = r2pair(all, method);
      expect(rel(r.tau2_0, ref.tau2_null_cc)).toBeLessThan(1e-8);
      expect((r.R2 / 100).toFixed(4)).toBe(R2A[method]);
    }
    await page.click('#mrfac-run');
    await expect(page.locator('#mrfac-status')).toContainText('k = 22');
    await expect(page.locator('[data-mrfac="R2"]')).toContainText('76.31%');
  });

  test('M3: moderator x 1e6 / 1e-6 and outcome x 1e6 / 1e-6 change only the slope unit (main fit, R2, Q_E, slope p, location-scale model)', async ({ page }) => {
    await page.goto('/meta-regression/index.html');
    await page.check('#f-scale');
    const get = async (cx, cy) => {
      await run(page, cc.map((r) => `${r.label}, ${r.y * cy}, ${r.se * cy}, ${r.x * cx}`).join('\n'));
      return page.evaluate(([cx, cy]) => { const m = window.__almResults(), l = window.__almLocScale();
        return [m.k, m.slope * cx / cy, m.slope_se * cx / cy, m.intercept / cy, m.tau2_pm / cy / cy, m.R2_tau2, m.QE, m.slope_p,
          l.beta[1] * cx / cy, l.alpha[1] * cx, l.alpha[0] - 2 * Math.log(cy), l.alphaSE[1] * cx]; }, [cx, cy]);
    };
    const base = await get(1, 1);
    for (const [cx, cy] of [[1e6, 1], [1e-6, 1], [1, 1e6], [1, 1e-6], [1e-6, 1e6]]) {
      const b = await get(cx, cy);
      b.forEach((v, i) => expect(rel(v, base[i]), `x${cx} y${cy} item ${i}`).toBeLessThan(1e-6));
    }
  });

  test('M10 / M9: factor panel: a number among categories, a blank cell and reserved names are refused; trailing spaces do not make a level', async ({ page }) => {
    await page.goto('/meta-regression/index.html');
    await run(page, cc.map((r) => `${r.label}, ${r.y}, ${r.se}, ${r.x}`).join('\n'));
    const g = (i) => ['drug', 'placebo', 'usual'][i % 3];
    const fit = async (cols) => { await page.fill('#mrfac-cols', cols); await page.click('#mrfac-run'); return page.locator('#mrfac-status'); };
    await expect(await fit('grp\n' + cc.map((_, i) => g(i)).join('\n'))).toContainText('4 coefficients');
    await expect(await fit('grp\n' + cc.map((_, i) => (i === 4 ? 'drug ' : g(i))).join('\n'))).toContainText('4 coefficients');   // "drug " = "drug"
    await expect(await fit('dose\n' + cc.map((_, i) => (i === 4 ? '5 mg' : i * 100)).join('\n'))).toContainText('"5 mg" is not a number but 21 other values are');
    await expect(await fit('dose\n' + cc.map((_, i) => (i === 4 ? 'NA' : i * 100)).join('\n'))).toContainText('the value is missing');
    await expect(await fit('yi\n' + cc.map((_, i) => i * 100).join('\n'))).toContainText('not usable as a moderator name');
  });
});

test('nma-meta-reg page, M1 / M3: contrast rows with a blank or NA covariate are excluded and counted; the fit equals the rows deleted', async ({ page }) => {
  const pairs = [['A', 'B'], ['A', 'C'], ['B', 'C'], ['A', 'B'], ['A', 'C'], ['B', 'C'], ['A', 'B'], ['A', 'C'], ['B', 'C'], ['A', 'B'], ['A', 'C'], ['B', 'C'], ['A', 'D'], ['A', 'B'], ['A', 'D'], ['B', 'D'], ['A', 'D']];
  const num = [[-0.4512, 0.149, 44.3], [-0.1423, 0.182, 61.2], [-0.5361, 0.121, 49.8], [-0.0127, 0.163, 57.5], [-0.9034, 0.137, 41.1], [0.1846, 0.176, 66.5], [-0.6218, 0.112, 52.4], [-0.3377, 0.158, 58.9],
    [-0.4489, 0.191, 45.7], [0.2214, 0.134, 63.0], [-1.0342, 0.127, 43.6], [-0.0915, 0.169, 55.2], [-0.7126, 0.143, 50.9], [-0.2548, 0.155, 60.4], [-1.2261, 0.118, 40.3], [-0.3312, 0.172, 62.7], [-0.5874, 0.139, 56.1]];
  const miss = new Set([3, 8, 12]);
  const txt = (blank, c = 1) => pairs.map(([a, b], i) => (blank === undefined && miss.has(i) ? null : `T${i + 1}, ${a}, ${b}, ${num[i][0]}, ${num[i][1]}, ${miss.has(i) && blank !== undefined ? blank : num[i][2] * c}`)).filter(Boolean).join('\n');
  await page.goto('/nma-meta-reg/index.html');
  const run = async (t) => { await page.fill('#src', t); await page.click('#btn-run'); await expect(page.locator('#summary')).toContainText('n rows');
    return page.evaluate(() => { const f = window.__almLastNmaMetaReg(); return { tau2: f.tau2, QE: f.QE, n: f.n, xMean: f.xMean, gamma: f.gamma, tile: document.getElementById('summary').innerText.replace(/\s+/g, ' ') }; }); };
  const del = await run(txt(undefined));
  expect(del.n).toBe(14); expect(del.tile).toMatch(/Invalid rows excluded 0/i);
  for (const blank of ['', 'NA', 'NaN']) {
    const f = await run(txt(blank));
    expect(f.tile).toMatch(/Invalid rows excluded 3/i);
    expect(f.n).toBe(14);
    expect(JSON.stringify([f.tau2, f.QE, f.xMean, f.gamma])).toBe(JSON.stringify([del.tau2, del.QE, del.xMean, del.gamma]));
  }
  // a word that is not a missing-value marker is refused with its line, never read as a number
  await page.fill('#src', txt('5 mg')); await page.click('#btn-run');
  await expect(page.locator('#summary')).toContainText("line 4: covariate '5 mg' is not a number");
  for (const c of [1e6, 1e-6]) {
    await page.fill('#src', pairs.map(([a, b], i) => (miss.has(i) ? null : `T${i + 1}, ${a}, ${b}, ${num[i][0]}, ${num[i][1]}, ${num[i][2] * c}`)).filter(Boolean).join('\n'));
    await page.click('#btn-run'); await expect(page.locator('#summary')).toContainText('n rows');
    const s = await page.evaluate(() => { const f = window.__almLastNmaMetaReg(); return { tau2: f.tau2, QE: f.QE, gamma: f.gamma }; });
    expect(rel(s.tau2, del.tau2)).toBeLessThan(1e-7); expect(rel(s.QE, del.QE)).toBeLessThan(1e-9);
    for (const t of Object.keys(del.gamma)) { expect(rel(s.gamma[t].estimate * c, del.gamma[t].estimate)).toBeLessThan(1e-7); expect(rel(s.gamma[t].se * c, del.gamma[t].se)).toBeLessThan(1e-7); }
  }
});

test('rve-meta, dose-response-ma, pet-peese, pubbias-tests, M4 / M10: a blank or text predictor / effect / SE refuses the run and names the line', async ({ page }) => {
  // rve-meta: one predictor cell blank, NA or text
  await page.goto('/rve-meta/index.html');
  const rve = (bad) => 'cluster,yi,vi,dose\n' + cc.map((r, i) => `St${1 + (i >> 1)},${r.y},${(r.se ** 2).toFixed(6)},${i === 3 ? bad : r.x}`).join('\n');
  for (const bad of ['', 'NA', '5 mg']) {
    await page.fill('#src', rve(bad)); await page.click('#btn-run');
    await expect(page.locator('main')).toContainText(`Line 5: predictor 'dose' (column 4) value '${bad}' is not a number. Missing values are not imputed`);
  }
  // pet-peese and pubbias-tests: a blank effect or SE
  await page.goto('/pet-peese/index.html');
  await page.fill('#src', cc.map((r, i) => `${i === 3 ? '' : r.y}, ${r.se}, ${r.label}`).join('\n')); await page.click('#btn-run');
  await expect(page.locator('main')).toContainText('Input refused, nothing was computed. Line 4: effect is missing');
  await page.goto('/pubbias-tests/index.html');
  await page.fill('#src', cc.map((r, i) => `${r.label}, ${r.y}, ${i === 3 ? 'NA' : r.se}`).join('\n')); await page.click('#btn-run');
  await expect(page.locator('main')).toContainText('Input not used. 1 line could not be read');
  // dose-response-ma: meta-regression on the covariate column needs a number in every study, constant within a study
  await page.goto('/dose-response-ma/index.html');
  const dr = (cov3, cov3b) => [1, 2, 3, 4].map((s) => [[0, 40, 400, 0, ''], [5, 46 + s, 410, (0.10 + 0.02 * s).toFixed(4), 0.21], [10, 55 + s, 395, (0.25 + 0.03 * s).toFixed(4), 0.2], [20, 70 + s, 405, (0.5 + 0.04 * s).toFixed(4), 0.19]]
    .map((q, j) => `S${s}, ${q[0]}, ${q[1]}, ${q[2]}, ${q[3]}, ${q[4]}, ci, ${s === 3 ? (j === 2 ? cov3b : cov3) : 40 + 5 * s}`).join('\n')).join('\n');
  await page.check('#f-mod');
  await page.fill('#f-data', dr('', '')); await page.click('#btn-run');
  await expect(page.locator('#msgs')).toContainText('(study S3), covariate: a number is required for meta-regression');
  await page.fill('#f-data', dr(55, 56)); await page.click('#btn-run');
  await expect(page.locator('#msgs')).toContainText('(study S3), covariate: must be the same throughout this study');
});

test('IPD-Meta-Pro meta-regression, M2 / M1: trials with no number for the moderator are left out and counted; R2 76.3% is against the REML null on the same 22', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
  await page.waitForFunction(() => typeof runMetaRegression === 'function' && typeof MetaAnalysis === 'object' && document.getElementById('metaregR2'));
  const out = await page.evaluate((d) => ['', 'NA', null, 'abc'].map((blank) => {
    APP.config = APP.config || {}; APP.config.studyVar = 'study_id';
    APP.data = []; d.forEach((r) => { for (let j = 0; j < 3; j++) APP.data.push({ study_id: r.label, mod: r.x === null ? blank : r.x + (j - 1) }); });
    APP.results = { studies: d.map((r) => ({ study: r.label, effect: r.y, se: r.se, variance: r.se * r.se })) };
    const notes = [], keep = window.showNotification; window.showNotification = (m) => notes.push(m);
    runMetaRegression('mod'); window.showNotification = keep;
    const cc = d.filter((r) => r.x !== null), y = cc.map((r) => r.y), v = cc.map((r) => r.se * r.se), g = MetaAnalysis.metaRegression(y, v, cc.map((r) => r.x), 'REML');
    return { R2: document.getElementById('metaregR2').textContent, tau2: document.getElementById('metaregTau2').textContent, coef: document.getElementById('metaregCoefBody').innerText.replace(/\s+/g, ' '), notes,
      engine: [g.k, g.slope, g.seSlope, g.tau2, MetaAnalysis.metaRegressionR2(y, v, g.tau2)] };
  }), all);
  const ref = r2pair(all, 'REML');
  for (const o of out) {
    expect(o.R2).toBe('76.3%');                               // (a) 0.7631; (b) would be 96.2%
    expect(o.tau2).toBe('0.0239');
    expect(o.coef).toContain('mod 0.0990 0.0155');
    expect(o.notes.join(' ')).toContain('8 trial(s) left out: no number for mod');
    expect(o.engine[0]).toBe(22);
    expect(rel(o.engine[1], ref.fit.beta[1])).toBeLessThan(1e-8); expect(rel(o.engine[2], ref.fit.se[1])).toBeLessThan(1e-8);
    expect(rel(o.engine[3], ref.tau2_mod)).toBeLessThan(1e-8); expect(o.engine[4].toFixed(4)).toBe(R2A.REML);
  }
});

test('Truthcert1 Pairwise Pro meta-regression, M2 / M4: a missing year or sample size refuses the run; R2 is against the null model on the same studies', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/Truthcert1/TruthCert-PairwisePro-v1.0-production.html');
  await page.waitForFunction(() => typeof window.runMetaRegression === 'function' && typeof metaRegression === 'function' && document.getElementById('metaregCovariateSelect'));
  const out = await page.evaluate((d) => {
    const year = (r) => 1990 + Math.round(2 * r.x), mk = (rows, miss) => rows.map((r) => ({ name: r.label, yi: r.y, vi: r.se * r.se, sei: r.se,
      year: r.x === null ? (miss ? null : 2000) : year(r), n: r.x === null ? (miss ? undefined : 500) : Math.round(100 * r.x) }));
    const sel = document.getElementById('metaregCovariateSelect'), box = document.getElementById('metaregResults'), res = {};
    const go = (studies, cov) => { AppState.results = { studies }; sel.value = cov; box.innerHTML = ''; window.runMetaRegression(); return box.innerText.replace(/\s+/g, ' '); };
    res.yearMissing = go(mk(d, true), 'year'); res.nMissing = go(mk(d, true), 'n_total');
    const cc = d.filter((r) => r.x !== null);
    res.yearComplete = go(mk(cc, false), 'year');
    const a = metaRegression(d.map((r) => r.y), d.map((r) => r.se * r.se), d.map((r) => (r.x === null ? NaN : Math.round(100 * r.x))), 'Sample Size', 'REML');
    res.auto = [a.k, a.slope, a.tau2_residual, a.R2, a.Q_E];
    return res;
  }, all);
  expect(out.yearMissing).toContain('Not run: not every study has a year');
  expect(out.nMissing).toContain('Not run: not every study has this value');
  // year = 1990 + round(2x) on the 22 complete studies, DerSimonian-Laird for both models (as the page says):
  // reference slope 0.048330, tau2 0.020445, null tau2 0.078259, R2 0.7388 (hand GLS; null on all 30 would give 0.9627)
  expect(out.yearComplete).toContain('Year 0.0483 0.0073 6.64');
  expect(out.yearComplete).toContain('R²: 73.9% of heterogeneity explained');
  // the automatic sample-size regression drops the 8 studies with no n and compares with the REML null on the same 22
  const ref = r2pair(all, 'REML');
  expect(out.auto[0]).toBe(22);
  expect(rel(out.auto[1] * 100, ref.fit.beta[1])).toBeLessThan(1e-8);
  expect(rel(out.auto[2], ref.tau2_mod)).toBeLessThan(1e-8);
  expect((out.auto[3] / 100).toFixed(4)).toBe(R2A.REML);
  expect(rel(out.auto[4], ref.fit.QE)).toBeLessThan(1e-9);
});
