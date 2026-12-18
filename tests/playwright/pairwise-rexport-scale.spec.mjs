import { test, expect } from '@playwright/test';

// Requirement: the Pairwise AI bundle's R export (the Code tab's main script and its forest-plot options)
// back-transforms the pooled estimate, its CI and PI, the leave-one-out table and the forest plots only where yi
// are on a transformed scale, and the way this page displays the measure: exp() for a ratio measure (OR, RR, HR),
// the page's inverse for a logit / arcsine / Freeman-Tukey proportion, and nothing for MD, SMD, RD, PR and GEN
// (lane pwrest4, follow-up to #572).
// Defect guarded: the export applied exp() to every measure, so BP_REDUCTION (MD -7.77 mmHg, 95% CI -9.16 to
// -6.38) was printed as "MD: 4e-04, 95% CI: 1e-04 - 0.0017" and MORTALITY_RATE (PLO) as the odds 0.1509 instead
// of the proportion 0.1311; the forest plots used a log axis with ratio tick marks for every measure.
// R check (R 4.6.0, metafor 5.2.1): all 9 demos run (exit 0) and the printed estimate and 95% CI equal the
// page's pooled estimate and HKSJ CI on the measure's scale (lane evidence item2_R_compare.txt).
// Freeman-Tukey (#906): the page's PFT yi are twice metafor's and are back-transformed as metafor does, with the
// Miller inverse at the study's own n for a study and at the harmonic mean of the n for a pooled value. So the
// export has two functions: bt() for pooled values (transf.ipft.hm) and bts() for per-study values (transf.ipft);
// for every other measure bts <- bt. R check (R 4.6.0, metafor 5.2.1), MORTALITY_RATE as PFT: the page's pooled
// 0.130499807686921 and HKSJ CI 0.111467560892152 - 0.150772571554006 equal transf.ipft.hm in R to 1e-15, and
// the exported script prints 0.1305, 95% CI 0.1115 - 0.1508.
// Freeman-Tukey forests (review of #906): forest(res, atransf = bt) back-transforms every row with one n, so the
// studies were annotated at the harmonic mean n. For PFT the studies are drawn at their own n (bts) with the pooled
// row added at the harmonic mean n (bt), a cumulative step at the n of its studies (btc) and a leave-one-out row
// without the study left out (btl). R check (R 4.6.0, metafor 5.2.1), MORTALITY_RATE as PFT: the exported script
// runs (exit 0, every forest drawn); bts(yi), bts(yi -/+ 1.96 * sei) equal the page's study values and CIs to
// 5e-13, bt(coef(res)) and the HKSJ CI equal the page, and btl(leave1out(res)$estimate) = 0.128565045736
// 0.129643935652 0.131499454877 0.129151157979 0.135494663435 0.129556513108 equal the page's leave-one-out values.

const PATH = '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
const EXP = /(?<![A-Za-z._])exp\(/;
const DEMOS = {
  SGLT2_ACM: ['OR', 'bt <- exp'], BINARY_RR: ['RR', 'bt <- exp'], SGLT2_HR: ['HR', 'bt <- exp'], BCG: ['OR', 'bt <- exp'],
  BINARY_RD: ['RD', 'bt <- identity'], BP_REDUCTION: ['MD', 'bt <- identity'], CONTINUOUS_SMD: ['SMD', 'bt <- identity'],
  GENERIC_EFFECTS: ['GEN', 'bt <- identity'], MORTALITY_RATE: ['PLO', 'bt <- transf.ilogit'],
};

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', d => d.dismiss());
  await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  await page.goto(PATH, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof loadDemoDataset === 'function' && typeof runAnalysis === 'function');
  return errors;
}

test('the R export back-transforms on the scale of each measure', async ({ page }) => {
  test.setTimeout(180000);
  const errors = await open(page);
  for (const [demo, [measure, def]] of Object.entries(DEMOS)) {
    const g = await page.evaluate(async demo => {
      loadDemoDataset(demo); await new Promise(r => setTimeout(r, 400));
      const prev = AppState.results; runAnalysis();
      for (let i = 0; i < 300 && (!AppState.results || AppState.results === prev || !AppState.results.pooled); i++) await new Promise(r => setTimeout(r, 100));
      const e = AppState.results;
      return { measure: e.measure, main: generateRCode(e, { method: AppState.settings.tau2Method, hksj: AppState.settings.hksj }),
        forest: generateRCodeForestOptions(e) };
    }, demo);
    expect(g.measure, demo).toBe(measure);
    for (const [part, code] of [['main', g.main], ['forest options', g.forest]]) {
      expect(code, `${demo} ${part}: defines bt()`).toContain(def);
      expect(code, `${demo} ${part}: defines bts()`).toContain('bts <- bt\n');
      expect(code, `${demo} ${part}`).not.toContain('atransf = exp');
      if (def === 'bt <- exp') {
        // the only exp() left is bt itself and the NNT section's ratio <- exp(est)
        const left = code.split('\n').filter(l => EXP.test(l) && !/ratio <- exp\(est\)/.test(l));
        expect(left, `${demo} ${part}: exp() outside bt`).toEqual([]);
      } else {
        expect(code.split('\n').filter(l => EXP.test(l)), `${demo} ${part}: no exp() for a ${measure}`).toEqual([]);
        expect(code, `${demo} ${part}: no log axis for a ${measure}`).not.toMatch(/scale_x_log10|at = log\(c\(|xlim = c\(0\.25, 4\)/);
      }
    }
    expect(g.main).toContain(`--- On the ${measure} scale`);
    // bt() is applied to every reported / plotted estimate, not only defined (agy review of #573)
    for (const use of ['round(bt(coef(res)), 4)', 'round(bt(res$ci.lb), 4)', 'round(bt(res$ci.ub), 4)', 'round(bt(pred$pi.lb), 4)',
      'round(bt(pred$pi.ub), 4)', 'Estimate = round(bt(loo$estimate), 4)', 'CI_Lower = round(bt(loo$ci.lb), 4)', 'yi_bt = bts(yi)',
      'ci_lower = bts(yi - 1.96 * sei)', 'estimate = bt(coef(res))', 'pi_lower = bt(pred$pi.lb)'])
      expect(g.main, `${demo}: ${use}`).toContain(use);
    // the five forest() calls and the regplot() example the script prints
    expect(g.main.split('atransf = bt').length - 1, `${demo}: every forest plot back-transforms`).toBe(6);
    for (const use of ['Effect = paste0(round(bts(yi), 2)', 'est = c(bts(yi), bt(coef(res)))', 'estimate = c(bts(yi), bt(coef(res)))', 'xmin = bt(pred$pi.lb)'])
      expect(g.forest, `${demo} forest options: ${use}`).toContain(use);
    if (def !== 'bt <- exp') expect(g.main).not.toContain('exponentiated');
    if (def === 'bt <- identity') expect(g.main).toContain('geom_vline(xintercept = 0');
    if (def === 'bt <- transf.ilogit') expect(g.main).not.toContain('geom_vline(xintercept');
  }
  // the proportion measures the demos do not cover: the same inverse as the page's backTransformProportion
  const bt = await page.evaluate(() => ['PAS', 'PFT', 'PR'].map(m => [m, rExportBackTransform(m)]));
  expect(bt[0][1].def).toContain('bt <- transf.iarcsin');
  expect(bt[1][1].def).toContain('bt <- function(x) transf.ipft.hm(x / 2, targs = list(ni = ni))');
  expect(bt[1][1].def).toContain('bts <- function(x) transf.ipft(x / 2, ni)');
  expect(bt[2][1].def).toContain('bt <- identity');
  for (const [, b] of bt) { expect(b.ratio).toBe(false); expect(b.nul).toBeNull(); }
  const page2 = await page.evaluate(() => [backTransformProportion(0.7, 'PAS'), Math.pow(Math.sin(0.7), 2)]);
  expect(page2[0]).toBeCloseTo(page2[1], 12);
  // PFT on the page equals metafor: MORTALITY_RATE run as PFT, pooled estimate and HKSJ CI against transf.ipft.hm
  // (values from R 4.6.0 / metafor 5.2.1), and one study against transf.ipft(0.7719984454540186 / 2, 320) = 0.140625
  const pft = await page.evaluate(async () => {
    loadDemoDataset('MORTALITY_RATE'); AppState.settings.effectMeasure = 'PFT'; await new Promise(r => setTimeout(r, 400));
    const prev = AppState.results; runAnalysis();
    for (let i = 0; i < 300 && (!AppState.results || AppState.results === prev || !AppState.results.pooled); i++) await new Promise(r => setTimeout(r, 100));
    const e = AppState.results;
    return { measure: e.measure, est: [e.pooled.theta, e.hksj.ci_lower, e.hksj.ci_upper].map(x => backTransformProportion(x, 'PFT')),
      study: pwIpft(e.yi[0], e.studies[0].n), code: generateRCode(e, { method: AppState.settings.tau2Method, hksj: AppState.settings.hksj }) };
  });
  expect(pft.measure).toBe('PFT');
  [0.130499807686921, 0.111467560892152, 0.150772571554006].forEach((r, i) => expect(pft.est[i]).toBeCloseTo(r, 12));
  expect(pft.study).toBeCloseTo(0.140625, 12);
  expect(pft.code).toContain('ni <- c(320, 280, 410, 195, 520, 240)');
  expect(pft.code).toContain('yi_bt = bts(yi)');
  // the forests: no single back-transformation for all rows (only the printed regplot() example keeps atransf)
  expect(pft.code.split('atransf = bt').length - 1).toBe(1);
  expect(pft.code.split('pft_forest(res').length - 1).toBe(3);
  for (const use of ['forest(bts(yi), ci.lb = bts(yi - 1.96 * sei), ci.ub = bts(yi + 1.96 * sei)',
    'addpoly(bt(coef(res)), ci.lb = bt(res$ci.lb), ci.ub = bt(res$ci.ub)',
    'forest(btc(res_cum$estimate), ci.lb = btc(res_cum$ci.lb), ci.ub = btc(res_cum$ci.ub)',
    'forest(btl(res_loo$estimate)', 'ci.lb = btl(res_loo$ci.lb), ci.ub = btl(res_loo$ci.ub)', 'refline = bt(coef(res)))', 'Estimate = round(btl(loo$estimate), 4)',
    'btl <- function(x) sapply(seq_along(x), function(i) transf.ipft.hm(x[i] / 2, targs = list(ni = ni[-i])))',
    'btc <- function(x) sapply(seq_along(x), function(i) transf.ipft.hm(x[i] / 2, targs = list(ni = ni[seq_len(i)])))'])
    expect(pft.code, use).toContain(use);
  expect(pft.code).not.toContain('round(bt(loo$estimate)');
  // the leave-one-out rows are leave1out()'s CIs, on the fit's test (review of #906, round 8: they were
  // btl(estimate -/+ 1.96 * se), a z interval under HKSJ)
  expect(pft.code).not.toMatch(/res_loo\$estimate [-+] 1\.96|sei = res_loo\$se/);
  expect(errors).toEqual([]);
});
