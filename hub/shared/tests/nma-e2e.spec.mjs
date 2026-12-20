// nma (frequentist network meta-analysis) end-to-end workflow suite: every control a user can touch, driven only by
// real user events (typing, clicks, keyboard, selects, file chooser) in the served page, with every download read
// back and compared with what the page shows. No validation hook (__almNmaCompute, AlmNmaValidateAdapter) is called.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs.
//
// Reference numbers are R netmeta 3.4-0 (the repo's bundled webR, R 4.5.1), rounded as the page displays them.
// The R calls are given beside each block of constants. "smokingcessation" is
//   p <- pairwise(list(treat1, treat2, treat3), event = list(event1, event2, event3), n = list(n1, n2, n3),
//                 data = smokingcessation, sm = "OR")
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.describe.configure({ timeout: 120_000 });

async function open(page) {
  await page.goto('/nma/index.html');
  await expect(page.locator('#stats-wrap .stat')).toHaveCount(5); // the built-in generic network has been analysed
}
async function example(page, key) {
  await page.locator('#f-example').selectOption(key);
  await page.locator('#btn-example').click();
  await expect(page.locator('#f-title')).toHaveValue(new RegExp('^' + key));
}
async function enter(page, text) { await page.locator('#f-data').fill(text); }
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return { name: d.suggestedFilename(), buf: readFileSync(await d.path()) };
}
const cards = (page) => page.locator('#stats-wrap .stat').evaluateAll((els) =>
  Object.fromEntries(els.map((s) => [s.querySelector('.k').textContent.trim(), s.querySelector('.v').textContent.trim()])));
const table = (page, host) => page.locator(host + ' tr').evaluateAll((trs) =>
  trs.map((tr) => [...tr.children].map((c) => c.textContent.trim()).join(' | ')));
// Ranking panel: [treatment, P-score, P(best)] in the order shown (best first).
const ranking = (page) => page.locator('#sucra-host .sucra-row').evaluateAll((rows) =>
  rows.slice(1).map((r) => [r.children[0].textContent.trim(), r.children[2].textContent.trim(), r.children[3].textContent.trim()]));
const pscores = async (page) => Object.fromEntries((await ranking(page)).map(([t, p]) => [t, p]));
// League table as { row: { column: "estimate [lo, hi]" } }.
const league = (page) => page.locator('#league-host table').evaluate((t) => {
  const head = [...t.querySelectorAll('thead th')].slice(1).map((th) => th.textContent);
  const out = {};
  for (const tr of t.querySelectorAll('tbody tr')) {
    const row = tr.querySelector('th').textContent;
    out[row] = {};
    [...tr.querySelectorAll('td')].forEach((td, j) => { out[row][head[j]] = td.innerText.replace(/\s+/g, ' ').trim(); });
  }
  return out;
});
const notes = (page) => page.locator('#warn-banner');
const HOSTS = ['#stats-wrap', '#svg-host', '#het-host', '#ref-host', '#sucra-host', '#league-host'];
async function expectRefused(page, message) {
  await expect(notes(page)).toContainText(message);
  for (const h of HOSTS.filter((x) => x !== '#stats-wrap' && x !== '#svg-host')) await expect(page.locator(h + ' table, ' + h + ' .sucra-row')).toHaveCount(0);
}

// netmeta(p, reference.group = "A"): Q, df.Q, tau2, tau, I2 (lower.I2, upper.I2); decomp.design(.)$Q.decomp
const SMOKE_HET = [
  'τ² (DerSimonian–Laird), τ | 0.5989, 0.7739',
  'I² (95% CI) | 88.6% (84.4% to 91.7%)',
  'Total | Q = 202.62, df = 23, p < 0.0001',
  'Within designs (heterogeneity) | Q = 187.40, df = 16, p < 0.0001',
  'Between designs (inconsistency) | Q = 15.22, df = 7, p = 0.0333',
];
// exp(TE.random[, "A"]), exp(lower.random), exp(upper.random), exp(lower.predict), exp(upper.predict), pval.random
const SMOKE_RE_VS_A = [
  'B | 1.52 (0.74 to 3.12) | 0.26 to 8.93 | 0.2582',
  'C | 2.08 (1.36 to 3.20) | 0.39 to 10.99 | 0.0008',
  'D | 2.47 (1.10 to 5.52) | 0.40 to 15.11 | 0.0284',
];
// netrank(., small.values = "undesirable")$ranking.random, then "desirable"; $ranking.common for "desirable"
const SMOKE_P_LARGER = { A: '4.8%', B: '40.4%', C: '71.0%', D: '83.8%' };
const SMOKE_P_SMALLER = { A: '95.2%', B: '59.6%', C: '29.0%', D: '16.2%' };
const SMOKE_P_SMALLER_COMMON = { A: '98.1%', B: '68.4%', C: '21.2%', D: '12.3%' };

test('built-in examples: each loads the network its menu entry names and is analysed', async ({ page }) => {
  await open(page);
  expect(await cards(page)).toMatchObject({ Studies: '10', Contrasts: '10', Treatments: '5', Reference: 'DrugA', 'I²': '0.0%' });
  const options = await page.locator('#f-example option').evaluateAll((os) => os.map((o) => [o.value, o.textContent]));
  expect(options).toHaveLength(12);
  for (const [key, label] of options) {
    if (key === 'generic') continue;
    await example(page, key);
    const [, studies, treatments] = label.match(/\((\d+) studies, (\d+)/);
    const c = await cards(page);
    expect(c.Studies, key).toBe(studies);
    expect(c.Treatments, key).toBe(treatments);
    expect(c['τ²'], key).toMatch(/^\d\.\d{4}$/);
    await expect(page.locator('#svg-host svg circle')).toHaveCount(Number(treatments));
    await expect(page.locator('#league-host tbody tr')).toHaveCount(Number(treatments));
    await expect(page.locator('#ref-host tbody tr')).toHaveCount(Number(treatments) - 1);
    await expect(page.locator('#analysis-status')).toBeVisible();
  }
  await example(page, 'Senn2013');
  expect((await cards(page)).Reference).toBe('plac'); // a placebo arm becomes the reference
});

test('smoking cessation, random effects: heterogeneity, Q decomposition, estimates, prediction intervals and P-scores equal netmeta', async ({ page }) => {
  await open(page);
  await example(page, 'smokingcessation');
  expect(await cards(page)).toEqual({ Studies: '24', Contrasts: '28', Treatments: '4', Reference: 'A', 'τ²': '0.5989', 'I²': '88.6%' });
  expect(await table(page, '#het-host')).toEqual(SMOKE_HET);
  expect(await table(page, '#ref-host')).toEqual(['Treatment | vs A (95% CI) | 95% prediction interval | p', ...SMOKE_RE_VS_A]);
  expect(await pscores(page)).toEqual(SMOKE_P_LARGER);
  expect((await ranking(page)).map((r) => r[0])).toEqual(['D', 'C', 'B', 'A']);
  await expect(page.locator('#sucra-host')).toContainText('with larger estimates better');
  await expect(notes(page)).toContainText('Multi-arm correction applied to 2 studies (1, 2)');
  // league cell (row, column) is row versus column: netmeta TE.random[row, column]
  const lg = await league(page);
  expect(lg.B.A).toBe('1.52 [0.74, 3.12]');
  expect(lg.A.B).toBe('0.66 [0.32, 1.36]');
  expect(lg.D.C).toBe('1.18 [0.55, 2.55]');
});

test('study identifiers: the paper values 15.22 with identifiers and 3.59 without; rows without an identifier are refused', async ({ page }) => {
  await open(page);
  await example(page, 'smokingcessation');
  expect((await table(page, '#het-host'))[4]).toBe('Between designs (inconsistency) | Q = 15.22, df = 7, p = 0.0333');
  const rows = (await page.locator('#f-data').inputValue()).split('\n');
  // The same 28 rows as 28 separate two-arm studies: netmeta(TE, seTE, treat1, treat2, studlab = seq_along(TE)),
  // decomp.design(.)$Q.decomp -> Total 205.52 (25), Within 201.93 (22), Between 3.59 (3), p 0.3095
  let n = 0;
  await enter(page, rows.map((l) => (l.startsWith('#') ? l : l.replace(/^[^,]*/, 'row' + ++n))).join('\n'));
  expect(await cards(page)).toMatchObject({ Studies: '28', Contrasts: '28', 'τ²': '0.5775' });
  expect((await table(page, '#het-host')).slice(2)).toEqual([
    'Total | Q = 205.52, df = 25, p < 0.0001',
    'Within designs (heterogeneity) | Q = 201.93, df = 22, p < 0.0001',
    'Between designs (inconsistency) | Q = 3.59, df = 3, p = 0.3095',
  ]);
  await expect(notes(page)).not.toContainText('Multi-arm correction');
  // Identifier cell left empty: refused, every row named, nothing analysed.
  await enter(page, rows.map((l) => (l.startsWith('#') ? l : l.replace(/^[^,]*/, ''))).join('\n'));
  await expectRefused(page, 'Row 2: study is required.');
  await expect(notes(page).locator('li')).toHaveCount(28);
  // Identifier column left out altogether: refused as well.
  await enter(page, rows.map((l) => (l.startsWith('#') ? l : l.replace(/^[^,]*,\s*/, ''))).join('\n'));
  await expectRefused(page, 'need 5 columns: study, treatment1, treatment2, estimate, SE');
  await expect(page.locator('#stats-wrap .stat')).toHaveCount(0);
});

test('τ² estimators: DL, REML and ML as netmeta, and with the full multi-arm covariance', async ({ page }) => {
  await open(page);
  await example(page, 'smokingcessation');
  // netmeta(p$TE, p$seTE, p$treat1, p$treat2, p$studlab, sm = "OR", method.tau = m, reference.group = r)$tau2
  //   REML: r = "A" 0.427462, r = "D" 0.461430;  ML: r = "A" 0.356143, r = "D" 0.384896
  // netmeta(p, method.tau = m)$tau2 (pairwise object: full covariance)  REML 0.450230, ML 0.376392
  const cases = [['REML', 'A', '0.4275'], ['REML', 'D', '0.4614'], ['ML', 'A', '0.3561'], ['ML', 'D', '0.3849'],
    ['REML-exact', 'A', '0.4502'], ['REML-exact', 'D', '0.4502'], ['ML-exact', 'A', '0.3764'], ['ML-exact', 'D', '0.3764']];
  for (const [tau, ref, expected] of cases) {
    await page.locator('#f-tau').selectOption(tau);
    await page.locator('#f-ref').selectOption(ref);
    expect((await cards(page))['τ²'], tau + ' ' + ref).toBe(expected);
    const het = await table(page, '#het-host');
    expect(het[0]).toContain(tau.startsWith('REML') ? 'REML' : 'ML');
    expect(het[0]).toContain(/exact/.test(tau) ? 'full multi-arm covariance' : 'as netmeta from estimates and SEs');
    expect(het[0]).toContain(expected);
    expect(het.slice(1)).toEqual(SMOKE_HET.slice(1)); // Q, I² and the decomposition do not depend on the estimator
    if (/exact/.test(tau)) await expect(notes(page)).not.toContainText('treats each multi-arm study');
    else await expect(notes(page)).toContainText('This ' + tau + ' τ² treats each multi-arm study');
  }
  // REML as netmeta, reference A: exp(TE.random), CI, prediction interval, p
  await page.locator('#f-tau').selectOption('REML');
  await page.locator('#f-ref').selectOption('A');
  expect((await table(page, '#ref-host')).slice(1)).toEqual([
    'B | 1.48 (0.79 to 2.79) | 0.33 to 6.70 | 0.2216',
    'C | 2.02 (1.39 to 2.94) | 0.49 to 8.28 | 0.0002',
    'D | 2.37 (1.16 to 4.85) | 0.50 to 11.16 | 0.0182',
  ]);
  await page.locator('#f-tau').selectOption('DL');
  expect((await table(page, '#ref-host')).slice(1)).toEqual(SMOKE_RE_VS_A);
});

test('model and CI method: common effect, random effects with normal and with t intervals', async ({ page }) => {
  await open(page);
  await example(page, 'smokingcessation');
  await page.locator('#f-ci').selectOption('t-dist');
  // n1 <- netmeta(p, reference.group = "A"); q <- qt(0.975, n1$df.Q)
  // exp(TE.random -/+ q * seTE.random)[, "A"]; 2 * pt(-abs(TE.random / seTE.random), df.Q)[, "A"]   (netmeta >= 3.5: method.random.ci = "t")
  expect((await table(page, '#ref-host')).slice(1)).toEqual([
    'B | 1.52 (0.71 to 3.25) | 0.26 to 8.93 | 0.2698',
    'C | 2.08 (1.32 to 3.27) | 0.39 to 10.99 | 0.0028',
    'D | 2.47 (1.05 to 5.78) | 0.40 to 15.11 | 0.0387',
  ]);
  // netrank on the fit with those t-based p-values, small.values = "undesirable"
  expect(await pscores(page)).toEqual({ A: '5.2%', B: '40.6%', C: '70.9%', D: '83.3%' });
  expect((await league(page)).B.A).toBe('1.52 [0.71, 3.25]');
  // Common effect: TE.common[, "A"], lower.common, upper.common, pval.common (analysis scale); the CI method does not apply.
  await page.locator('#f-model').selectOption('fe');
  await page.locator('#f-scale').selectOption('log');
  const common = ['B | 0.200 (-0.047 to 0.447) | 0.1128', 'C | 0.652 (0.537 to 0.768) | < 0.0001', 'D | 0.717 (0.349 to 1.085) | 0.0001'];
  expect(await table(page, '#ref-host')).toEqual(['Treatment | vs A (95% CI) | p', ...common]);
  await page.locator('#f-ci').selectOption('classic');
  expect((await table(page, '#ref-host')).slice(1)).toEqual(common);
  expect(Object.keys(await cards(page))).not.toContain('τ²');
  await page.locator('#f-dir').selectOption('desirable');
  expect(await pscores(page)).toEqual(SMOKE_P_SMALLER_COMMON);
});

test('reference treatment: estimates, card and graph follow; league table, P-scores and Q do not move', async ({ page }) => {
  await open(page);
  await example(page, 'smokingcessation');
  const leagueA = await league(page), pA = await pscores(page);
  await page.locator('#f-ref').selectOption('C');
  // exp(TE.random[, "C"]) etc. from the same netmeta fit
  expect(await table(page, '#ref-host')).toEqual(['Treatment | vs C (95% CI) | 95% prediction interval | p',
    'A | 0.48 (0.31 to 0.74) | 0.09 to 2.54 | 0.0008',
    'B | 0.73 (0.35 to 1.53) | 0.12 to 4.33 | 0.4027',
    'D | 1.18 (0.55 to 2.55) | 0.20 to 7.11 | 0.6655']);
  expect((await cards(page)).Reference).toBe('C');
  expect(await league(page)).toEqual(leagueA);
  expect(await pscores(page)).toEqual(pA);
  expect(await table(page, '#het-host')).toEqual(SMOKE_HET);
  const yellow = await page.locator('#svg-host svg circle').evaluateAll((cs) => cs.map((c) => c.getAttribute('fill')));
  expect(yellow).toEqual(['#2c5e8a', '#2c5e8a', '#e6a919', '#2c5e8a']); // A, B, C, D in order: C is the yellow node
  // the reference survives a data edit that keeps the treatment
  await enter(page, (await page.locator('#f-data').inputValue()) + '\n99, C, D, 0.1, 0.5');
  await expect(page.locator('#f-ref')).toHaveValue('C');
  expect((await cards(page)).Studies).toBe('25');
});

test('direction of benefit and display scale: P-scores flip as netrank, estimates switch between log and ratio', async ({ page }) => {
  await open(page);
  await example(page, 'smokingcessation');
  await expect(page.locator('#f-dir')).toHaveValue('undesirable'); // quitting: larger is better
  await page.locator('#f-dir').selectOption('desirable');
  expect(await pscores(page)).toEqual(SMOKE_P_SMALLER);
  expect((await ranking(page)).map((r) => r[0])).toEqual(['A', 'B', 'C', 'D']);
  await expect(page.locator('#sucra-host')).toContainText('with smaller estimates better');
  expect((await table(page, '#ref-host')).slice(1)).toEqual(SMOKE_RE_VS_A); // estimates do not depend on the direction
  await page.locator('#f-scale').selectOption('log');
  // TE.random[, "A"], lower.random, upper.random, lower.predict, upper.predict
  expect((await table(page, '#ref-host')).slice(1)).toEqual([
    'B | 0.416 (-0.305 to 1.138) | -1.357 to 2.189 | 0.2582',
    'C | 0.733 (0.304 to 1.162) | -0.930 to 2.397 | 0.0008',
    'D | 0.902 (0.096 to 1.709) | -0.911 to 2.716 | 0.0284',
  ]);
  const lg = await league(page);
  expect(lg.A.C).toBe('-0.733 [-1.162, -0.304]');
  expect(lg.C.A).toBe('0.733 [0.304, 1.162]');
});

test('loading another example resets the direction of benefit: Baker2009 after smoking cessation ranks as netmeta', async ({ page }) => {
  await open(page);
  await example(page, 'smokingcessation');   // sets "larger estimates are better"
  await example(page, 'Baker2009');          // COPD exacerbations: fewer is better
  await expect(page.locator('#f-dir')).toHaveValue('desirable');
  // pb <- pairwise(treatment, exac, total, studlab = study, data = Baker2009, sm = "OR"); nb <- netmeta(pb, reference.group = "Placebo")
  // netrank(nb, small.values = "desirable")$ranking.random; decomp.design(nb)
  const p = await pscores(page);
  expect(p).toMatchObject({ Tiotropium: '87.2%', 'Budesonide+Formoterol': '85.4%', 'Fluticasone+Salmeterol': '68.6%', Placebo: '8.7%', Formoterol: '11.3%' });
  expect((await ranking(page))[0][0]).toBe('Tiotropium');
  expect((await table(page, '#het-host')).slice(2)).toEqual([
    'Total | Q = 60.86, df = 46, p = 0.0700',
    'Within designs (heterogeneity) | Q = 43.20, df = 34, p = 0.1340',
    'Between designs (inconsistency) | Q = 17.66, df = 12, p = 0.1264',
  ]);
  expect(await table(page, '#ref-host')).toContain('Tiotropium | 0.69 (0.61 to 0.77) | 0.54 to 0.87 | < 0.0001');
  for (const key of ['Senn2013', 'Franchini2012', 'dietaryfat']) {
    await example(page, 'Linde2015');        // response: larger is better
    await expect(page.locator('#f-dir')).toHaveValue('undesirable');
    await example(page, key);
    await expect(page.locator('#f-dir'), key).toHaveValue('desirable');
  }
});

test('mean-difference examples equal netmeta: Senn2013 (random) and Franchini2012 (common)', async ({ page }) => {
  await open(page);
  await example(page, 'Senn2013');
  // netmeta(TE, seTE, treat1, treat2, studlab, data = Senn2013, sm = "MD", reference.group = "plac")
  expect(await table(page, '#het-host')).toEqual([
    'τ² (DerSimonian–Laird), τ | 0.1087, 0.3297',
    'I² (95% CI) | 81.4% (72.0% to 87.7%)',
    'Total | Q = 96.99, df = 18, p < 0.0001',
    'Within designs (heterogeneity) | Q = 74.46, df = 11, p < 0.0001',
    'Between designs (inconsistency) | Q = 22.53, df = 7, p = 0.0021',
  ]);
  const senn = await table(page, '#ref-host');
  expect(senn).toContain('acar | -0.842 (-1.324 to -0.360) | -1.706 to 0.022 | 0.0006');
  expect(senn).toContain('rosi | -1.233 (-1.484 to -0.983) | -1.976 to -0.491 | < 0.0001');
  expect(senn).toContain('sulf | -0.417 (-0.889 to 0.056) | -1.274 to 0.441 | 0.0838');
  expect(await pscores(page)).toMatchObject({ rosi: '89.3%', metf: '78.2%', plac: '1.4%' }); // netrank(., "desirable")$ranking.random
  await example(page, 'Franchini2012');
  await page.locator('#f-model').selectOption('fe');
  // pf <- pairwise(list(Treatment1, Treatment2, Treatment3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3),
  //                studlab = Study, data = Franchini2012, sm = "MD"); nf <- netmeta(pf, reference.group = "Placebo")
  const fr = await table(page, '#ref-host');
  expect(fr).toContain('Pramipexole | -1.812 (-2.464 to -1.160) | < 0.0001');
  expect(fr).toContain('Bromocriptine | -0.524 (-1.462 to 0.414) | 0.2736');
  expect((await table(page, '#het-host')).slice(2)).toEqual([
    'Total | Q = 2.29, df = 4, p = 0.6830',
    'Within designs (heterogeneity) | Q = 1.61, df = 2, p = 0.4473',
    'Between designs (inconsistency) | Q = 0.68, df = 2, p = 0.7121',
  ]);
  expect(await pscores(page)).toEqual({ Pramipexole: '98.7%', Cabergoline: '68.1%', Bromocriptine: '37.5%', Ropinirole: '36.8%', Placebo: '8.9%' });
});

const NAMED = ['S 1, Drug A-1, Plac ebo, 0.5, 0.1', 'S-2, Drug A-1, Plac ebo, 0.3, 0.1', 'S3, Plac ebo, B+C (10 mg), 0.2, 0.1',
  'S4, Drug A-1, B+C (10 mg), 0.6, 0.15', 'S5, Drug A-1, B+C (10 mg), 0.9, 0.2', 'S5, Drug A-1, Plac ebo, 0.5, 0.2', 'S5, Plac ebo, B+C (10 mg), 0.4, 0.2'].join('\n');

test('treatment names with hyphens, spaces, plus signs and brackets: reference, estimates, ranking and league as netmeta', async ({ page }) => {
  await open(page);
  await enter(page, NAMED);
  await page.locator('#f-model').selectOption('re');
  await page.locator('#f-dir').selectOption('undesirable');
  expect(await page.locator('#f-ref option').allTextContents()).toEqual(['B+C (10 mg)', 'Drug A-1', 'Plac ebo']);
  await page.locator('#f-ref').selectOption('Plac ebo');
  // netmeta(est, se, t2, t1, studlab, data = h, sm = "MD", reference.group = "Plac ebo"): TE.random[, "Plac ebo"], CI; Q; decomp; netrank "undesirable"
  expect(await table(page, '#ref-host')).toEqual(['Treatment | vs Plac ebo (95% CI) | 95% prediction interval | p',
    'B+C (10 mg) | 0.242 (0.089 to 0.395) | 0.025 to 0.458 | 0.0019',
    'Drug A-1 | -0.415 (-0.537 to -0.292) | -0.588 to -0.242 | < 0.0001']);
  expect((await table(page, '#het-host')).slice(2)).toEqual([
    'Total | Q = 3.89, df = 4, p = 0.4216',
    'Within designs (heterogeneity) | Q = 2.00, df = 1, p = 0.1573',
    'Between designs (inconsistency) | Q = 1.89, df = 3, p = 0.5963',
  ]);
  expect(await pscores(page)).toEqual({ 'B+C (10 mg)': '100.0%', 'Plac ebo': '50.0%', 'Drug A-1': '0.0%' });
  await expect(notes(page)).toContainText('Multi-arm correction applied to 1 study (S5)');
  await page.locator('#f-ref').selectOption('Drug A-1');   // TE.random[, "Drug A-1"]
  expect((await table(page, '#ref-host')).slice(1).map((r) => r.split(' | ')[1].split(' ')[0])).toEqual(['0.657', '0.415']);
  await expect(page.locator('#svg-host svg text', { hasText: 'Drug A-1' })).toHaveCount(1);
  // quoted labels with commas and quotes stay one treatment; markup in a label is shown as text
  await enter(page, '"Smith, 2001", "Drug A, low", <b>B</b>, 0.5, 0.1\n"Jones ""J"" 2002", "Drug A, low", <b>B</b>, 0.3, 0.1');
  expect(await page.locator('#f-ref option').allTextContents()).toEqual(['<b>B</b>', 'Drug A, low']);
  expect(await cards(page)).toMatchObject({ Studies: '2', Treatments: '2' });
  await expect(page.locator('#ref-host b')).toHaveCount(0);
});

test('a treatment name containing a vertical bar is analysed and drawn', async ({ page }) => {
  await open(page);
  await enter(page, 'S1, A|x, B, 0.5, 0.1\nS2, A|x, B, 0.3, 0.1\nS3, B, C, 0.3, 0.1');
  await expect(notes(page)).not.toContainText('could not be completed');
  expect(await cards(page)).toMatchObject({ Studies: '3', Contrasts: '3', Treatments: '3', Reference: 'A|x' });
  // common effect, vs A|x: B = (0.5 + 0.3) / 2 = 0.400, SE 0.1/sqrt(2)
  expect((await table(page, '#ref-host'))[1]).toBe('B | 0.400 (0.261 to 0.539) | < 0.0001');
  await expect(page.locator('#svg-host svg circle')).toHaveCount(3);
  await expect(page.locator('#svg-host svg line')).toHaveCount(2);
});

// Corners of each label's box and the frame of the picture, both in screen pixels (getBoundingClientRect). Screen
// rectangles are compared, not SVG matrices: Firefox and Chromium disagree on getCTM() of the outermost <svg>, which
// made an earlier version of this check report a label 23 px below the picture in Firefox only.
const LABEL_GEOMETRY = () => {
  const svg = document.querySelector('#svg-host svg'), f = svg.getBoundingClientRect();
  const circles = [...svg.querySelectorAll('circle')];
  const labels = circles.map((c) => {
    const t = c.nextElementSibling, b = t.getBoundingClientRect(), cr = c.getBoundingClientRect();
    return { name: t.textContent, fill: t.getAttribute('fill'), width: b.width, r: cr.width / 2,
      box: [[b.left, b.top], [b.right, b.top], [b.right, b.bottom], [b.left, b.bottom]] };
  });
  return { vb: [f.left, f.top, f.width, f.height], labels };
};
function overlap(a, b) { // separating-axis test for two convex quadrilaterals
  for (const poly of [a, b]) for (let i = 0; i < 4; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % 4], nx = y2 - y1, ny = x1 - x2;
    const pa = a.map(([x, y]) => x * nx + y * ny), pb = b.map(([x, y]) => x * nx + y * ny);
    if (Math.max(...pa) <= Math.min(...pb) + 0.5 || Math.max(...pb) <= Math.min(...pa) + 0.5) return false;
  }
  return true;
}

test('network graph: one node per treatment, study counts on the edges, labels readable and not clipped', async ({ page }) => {
  await open(page);
  await example(page, 'smokingcessation');
  const svg = page.locator('#svg-host svg');
  await expect(svg.locator('circle')).toHaveCount(4);
  await expect(svg.locator('line')).toHaveCount(6);
  // direct comparisons in pairwise(): A-B 3, A-C 15, A-D 2, B-C 2, B-D 2, C-D 4 (28 contrasts)
  const counts = await svg.locator('line + text').allTextContents();
  expect(counts.map(Number).sort((a, b) => a - b)).toEqual([2, 2, 2, 3, 4, 15]);
  await expect(svg.locator('text').first()).toHaveText('smokingcessation: Smoking cessation (Dias et al. 2013)');
  await page.locator('#f-title').fill('Quit rates <2024> & "more"');
  await expect(svg.locator('text').first()).toHaveText('Quit rates <2024> & "more"');
  for (const key of ['Baker2009', 'Linde2016']) {   // long treatment names; 22 treatments in Linde2016
    await example(page, key);
    const g = await page.evaluate(LABEL_GEOMETRY);
    const [x0, y0, w, h] = g.vb;
    for (const l of g.labels) {
      for (const [x, y] of l.box) {
        expect(x, `${key}: "${l.name}" is cut off at the edge of the graph`).toBeGreaterThanOrEqual(x0 - 0.5);
        expect(x, `${key}: "${l.name}" is cut off at the edge of the graph`).toBeLessThanOrEqual(x0 + w + 0.5);
        expect(y).toBeGreaterThanOrEqual(y0 - 0.5);
        expect(y).toBeLessThanOrEqual(y0 + h + 0.5);
      }
      // white text is only readable on the node itself
      if (l.width > 2 * l.r) expect(l.fill, `${key}: "${l.name}" is wider than its node but drawn in white`).not.toMatch(/^#fff(fff)?$/i);
    }
    const clashes = [];
    for (let i = 0; i < g.labels.length; i++) for (let j = i + 1; j < g.labels.length; j++) {
      if (overlap(g.labels[i].box, g.labels[j].box)) clashes.push(g.labels[i].name + ' / ' + g.labels[j].name);
    }
    expect(clashes, key + ': overlapping treatment labels').toEqual([]);
  }
  // ranking panel: a long name without spaces must not run under its bar
  await example(page, 'Baker2009');
  const spill = await page.locator('#sucra-host .sucra-row').evaluateAll((rows) => rows.slice(1)
    .filter((r) => r.children[0].scrollWidth > r.children[0].clientWidth + 1).map((r) => r.children[0].textContent));
  expect(spill).toEqual([]);
});

test('league CSV: same cells as the screen, and the file says which model and scale it holds', async ({ page }) => {
  await open(page);
  await example(page, 'smokingcessation');
  const parse = (text) => text.split('\n').map((line) => {
    const cells = []; line.replace(/("((?:[^"]|"")*)"|[^,]*)(,|$)/g, (m, raw, quoted) => { if (m !== '' || cells.length === 0) cells.push(quoted !== undefined ? quoted.replace(/""/g, '"') : raw); return ''; });
    return cells;
  });
  const check = async (decimals) => {
    const f = await download(page, page.locator('#btn-league'));
    expect(f.name).toBe('nma-league.csv');
    const rows = parse(f.buf.toString('utf8')), shown = await league(page), names = Object.keys(shown);
    expect(rows[0].slice(1, names.length + 1)).toEqual(names);
    names.forEach((row, i) => {
      expect(rows[i + 1][0]).toBe(row);
      names.forEach((col, j) => {
        const cell = rows[i + 1][j + 1];
        if (row === col) { expect(cell).toBe('-'); return; }
        const round = cell.replace(/-?\d+\.\d+/g, (x) => Number(x).toFixed(decimals)); // file has 4 decimals, screen 2 or 3
        const onScreen = shown[row][col].replace(/-?\d+\.\d+/g, (x) => Number(x).toFixed(decimals));
        // rounding a 4-decimal value again can move the last digit by one: compare numerically
        const a = round.match(/-?\d+\.\d+/g).map(Number), b = onScreen.match(/-?\d+\.\d+/g).map(Number);
        a.forEach((v, k) => expect(Math.abs(v - b[k]), `${row} vs ${col}: ${cell} against ${shown[row][col]}`).toBeLessThanOrEqual(10 ** -decimals + 1e-9));
      });
    });
    return rows[0][0];
  };
  let corner = await check(2);
  expect(corner).toMatch(/row vs column/);
  expect(corner).toMatch(/random effects/i);
  expect(corner).toMatch(/DerSimonian/);
  expect(corner).toMatch(/exponentiated/i);
  expect(corner).toMatch(/95% CI/);
  await page.locator('#f-tau').selectOption('REML-exact');
  await page.locator('#f-ci').selectOption('t-dist');
  corner = await check(2);
  expect(corner).toMatch(/REML, full multi-arm covariance/);
  expect(corner).toMatch(/t distribution/i);
  await page.locator('#f-model').selectOption('fe');
  await page.locator('#f-scale').selectOption('log');
  corner = await check(3);
  expect(corner).toMatch(/common effect/i);
  expect(corner).not.toMatch(/exponentiated|REML|t distribution/i);
  expect(corner).toMatch(/analysis scale/i);
  // labels that need quoting survive the file
  await enter(page, NAMED + '\nS6, "Drug A, low", Plac ebo, 0.1, 0.2');
  const f = parse((await download(page, page.locator('#btn-league'))).buf.toString('utf8'));
  expect(f[0].slice(1)).toEqual(['B+C (10 mg)', 'Drug A, low', 'Drug A-1', 'Plac ebo']);
  expect(f).toHaveLength(5);
});

test('JSON state: download, Reset to defaults, import restores the same analysis; odd files are reported', async ({ page }, testInfo) => {
  await open(page);
  await example(page, 'smokingcessation');
  await page.locator('#f-ref').selectOption('C');
  await page.locator('#f-tau').selectOption('ML-exact');
  await page.locator('#f-ci').selectOption('t-dist');
  await page.locator('#f-title').fill('Saved project');
  const before = { cards: await cards(page), het: await table(page, '#het-host'), ref: await table(page, '#ref-host'), rank: await ranking(page), league: await league(page) };
  const file = await download(page, page.locator('#btn-json'));
  expect(file.name).toBe('nma-state.json');
  const state = JSON.parse(file.buf.toString('utf8'));
  expect(state).toMatchObject({ _schema: 'nma-v1', ref: 'C', model: 're', tau: 'ML-exact', ci: 't-dist', dir: 'undesirable', scale: 'exp', title: 'Saved project' });
  expect(state.data).toBe(await page.locator('#f-data').inputValue());
  expect(state.data.split('\n').filter((l) => l && !l.startsWith('#'))).toHaveLength(Number(before.cards.Contrasts));

  page.once('dialog', (d) => d.accept());
  await page.locator('#btn-reset').click();
  await expect(page.locator('#f-data')).toHaveValue('');
  await expect(notes(page)).toContainText('Enter contrasts to run the analysis.');
  for (const h of HOSTS) await expect(page.locator(h)).toBeEmpty();
  // every option is back at its default, and no treatment of the cleared network is still offered as reference
  for (const [id, value] of [['f-model', 'fe'], ['f-tau', 'DL'], ['f-ci', 'classic'], ['f-dir', 'desirable'], ['f-scale', 'log'], ['f-title', '']]) {
    await expect(page.locator('#' + id), id + ' after Reset').toHaveValue(value);
  }
  await expect(page.locator('#f-ref option')).toHaveCount(0);

  const path = testInfo.outputPath('nma-state.json');
  (await import('node:fs')).writeFileSync(path, file.buf);
  await page.locator('#file-import').setInputFiles(path);
  await expect(page.locator('#f-title')).toHaveValue('Saved project');
  await expect(page.locator('#f-ref')).toHaveValue('C');
  expect({ cards: await cards(page), het: await table(page, '#het-host'), ref: await table(page, '#ref-host'), rank: await ranking(page), league: await league(page) }).toEqual(before);

  // a file whose option values this page does not have: the setting is kept and the reader is told
  await page.locator('#file-import').setInputFiles({ name: 'odd.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ data: 'S1, A, B, 0.5, 0.1\nS2, A, B, 0.3, 0.1', model: 'random', tau: 'PM', scale: 'OR' })) });
  await expect(page.locator('#f-data')).toHaveValue(/^S1, A, B/);
  await expect(page.locator('#f-model')).toHaveValue('re');
  await expect(page.locator('#f-tau')).toHaveValue('ML-exact');
  await expect(page.locator('#f-scale')).toHaveValue('exp');
  await expect(notes(page)).toContainText(/Imported file.*model.*tau.*scale/);
  // not JSON at all: an alert, and the analysis stays
  const alert = page.waitForEvent('dialog');
  await page.locator('#file-import').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{not json') });
  const d = await alert;
  expect(d.message()).toContain('Could not parse JSON');
  await d.accept();
  expect((await cards(page)).Studies).toBe('2');
});

test('network graph downloads: SVG matches the screen and follows the reference; PNG, TIFF and PDF are real files', async ({ page }) => {
  await open(page);
  await example(page, 'Senn2013');
  await page.locator('#f-ref').selectOption('metf');
  const bar = page.locator('#alm-plot-mount');
  const format = bar.locator('select').first();
  const one = bar.getByRole('button', { name: 'Download Network graph' });
  await format.selectOption('svg');
  const svg = await download(page, one);
  expect(svg.name).toBe('nma-network.svg');
  const text = svg.buf.toString('utf8');
  expect((text.match(/<circle/g) || []).length).toBe(10);
  expect((text.match(/fill="#e6a919"/g) || []).length).toBe(1);
  const screen = await page.locator('#svg-host svg').evaluate((s) => ({ labels: [...s.querySelectorAll('text')].map((t) => t.textContent), ref: s.querySelector('circle[fill="#e6a919"]').nextElementSibling.textContent }));
  expect(screen.ref).toBe('metf');
  for (const label of screen.labels) expect(text).toContain('>' + label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</text>');
  expect(text).toMatch(/fill="#e6a919"[^>]*\/>\s*<text[^>]*>metf</);
  expect(text).toContain('Senn2013: Diabetes: HbA1c, % (Senn et al. 2013)');
  await format.selectOption('png');
  const png = await download(page, one);
  expect(png.name).toBe('nma-network.png');
  expect(png.buf.subarray(1, 4).toString()).toBe('PNG');
  await format.selectOption('tiff');
  const tiff = await download(page, one);
  expect(['II*', 'MM\u0000']).toContain(tiff.buf.subarray(0, 3).toString('latin1'));
  await format.selectOption('pdf');
  const pdf = await download(page, one);
  expect(pdf.buf.subarray(0, 5).toString()).toBe('%PDF-');
  // "Download selected" with the plot ticked gives the same file
  await format.selectOption('svg');
  await bar.getByRole('checkbox', { name: 'Network graph' }).check();
  const again = await download(page, bar.getByRole('button', { name: 'Download selected' }));
  expect(again.buf.toString('utf8')).toBe(text);
});

test('pasted input: CRLF, BOM, tabs, header rows and netmeta pairwise() output are read; ambiguous rows are refused, never guessed', async ({ page }) => {
  await open(page);
  await page.locator('#f-model').selectOption('re');
  const three = ['S1, A, B, 0.5, 0.1', 'S2, A, B, 0.3, 0.1', 'S3, B, C, 0.2, 0.1'];
  // RE (DL): B vs A = 0.400, tau2 = 0.0100; C vs A = 0.600
  const expected = ['B | 0.400 (0.204 to 0.596) | -- | < 0.0001', 'C | 0.600 (0.261 to 0.939) | -- | 0.0005'];
  for (const [what, text] of [
    ['CRLF line ends', three.join('\r\n') + '\r\n'],
    ['byte-order mark and header', '﻿study,treatment1,treatment2,estimate,SE\n' + three.join('\n')],
    ['tab separated', three.join('\n').replace(/, /g, '\t')],
    ['blank lines, comments, exponent notation', '# my data\n\nS1, A, B, 5e-1, 1E-1\n\nS2, A, B, +.3, .1\nS3, B, C, 0.2, 0.1\n\n'],
    ['non-breaking spaces around a label', 'S1, A , B, 0.5, 0.1\nS2, A, B, 0.3, 0.1\nS3, B, C, 0.2, 0.1'],
  ]) {
    await enter(page, text);
    expect((await table(page, '#ref-host')).slice(1), what).toEqual(expected);
    expect(await cards(page), what).toMatchObject({ Studies: '3', Contrasts: '3', Treatments: '3', 'τ²': '0.0100' });
  }
  // netmeta pairwise() header: TE is treat1 - treat2, so the page reverses it and says so
  await enter(page, '"studlab","treat1","treat2","TE","seTE"\n' + three.map((l) => l.replace(/^(\w+), (\w), (\w)/, '"$1","$2","$3"')).join('\n'));
  await expect(notes(page)).toContainText('every estimate was reversed');
  expect((await table(page, '#ref-host')).slice(1)).toEqual(['B | -0.400 (-0.596 to -0.204) | -- | < 0.0001', 'C | -0.600 (-0.939 to -0.261) | -- | 0.0005']);
  for (const [text, message] of [
    ['S1, A, B, 0,5, 0,1\nS2, A, B, 0.3, 0.1', 'Row 1 (study "S1"): need 5 columns'],                    // decimal commas
    ['S1; A; B; 0,5; 0,1\nS2; A; B; 0,3; 0,1', 'need 5 columns'],                                         // semicolon separated
    ['S1, A, B, "0,5", "0,1"\nS2, A, B, 0.3, 0.1', 'Row 1 (study "S1"): estimate, SE must be a finite number'],
    ['S1, A, B, −0.5, 0.1\nS2, A, B, 0.3, 0.1', 'Row 1 (study "S1"): estimate must be a finite number'], // U+2212 minus
    ['S1, A, B, 1,234.5, 0.1', 'need 5 columns'],                                                          // thousands separator
    ['S1, A, B, 0.5, 0.1,\nS2, A, B, 0.3, 0.1,', 'need 5 columns'],                                        // trailing separator
    ['S1, A, B, 0.5, 0.1\nS2, A, B, x, 0.1\nS3, A, B, 0.3, 0.1', 'Row 2 (study "S2"): estimate must be a finite number'],
    ['S1, A, B, 0.5, -0.1\nS2, A, B, 0.3, 0.1', 'Row 1 (study "S1"): SE must be greater than 0'],
    ['S1, A, B, 0.5, 0\nS2, A, B, 0.3, 0.1', 'SE must be greater than 0'],
    ['S1, A, A, 0.5, 0.1', 'treatment2 must differ from treatment1'],
    ['Study,Arm A,Arm B,logOR,SE\nS1, A, B, 0.5, 0.1', 'Row 1 (study "Study"): estimate, SE must be a finite number'], // unknown header is not skipped silently
    ['S1, A, B, 0.5, 0.1\nS1, A, B, 0.3, 0.1', "study 'S1' has a duplicated comparison"],
    ['S1, A, B, 0.5, 0.1\nS1, A, C, 0.3, 0.1\nS2, B, C, 0.1, 0.1', "study 'S1' has an incomplete set of comparisons (2 of 3 for 3 arms)"],
    ['S1, A, B, 0.5, 0.1\nS1, A, C, 0.3, 0.1\nS1, B, C, 0.9, 0.1', "study 'S1' has inconsistent treatment effects"],
    ['S1, A, B, 0.5, 0.1\nS2, C, D, 0.3, 0.1', 'Network is DISCONNECTED'],
    ['S1, A, B, 1e300, 1e-300\nS2, A, B, 0.3, 0.1\nS3, B, C, 1, 1e200', 'numerical range exceeded'],
  ]) {
    await enter(page, text);
    await expectRefused(page, message);
    // nothing can be exported from a refused analysis
    let got = false;
    const onDownload = () => { got = true; };
    page.on('download', onDownload);
    const dialogs = (d) => d.accept();
    page.on('dialog', dialogs);
    await page.locator('#btn-league').click();
    await page.locator('#btn-json').click();
    await expect(notes(page)).toContainText('No valid results to export');
    page.off('download', onDownload); page.off('dialog', dialogs);
    expect(got, text).toBe(false);
  }
  await enter(page, three.join('\n'));
  expect((await table(page, '#ref-host')).slice(1)).toEqual(expected); // and it recovers
});

test('small networks: one study and two studies are analysed with the limits stated, not with invented heterogeneity', async ({ page }) => {
  await open(page);
  await page.locator('#f-model').selectOption('re');
  await enter(page, 'S1, A, B, 0.5, 0.1');
  expect(await cards(page)).toEqual({ Studies: '1', Contrasts: '1', Treatments: '2', Reference: 'A', 'τ²': '--', 'I²': '--' });
  await expect(notes(page)).toContainText('No degrees of freedom for heterogeneity');
  expect(await table(page, '#het-host')).toEqual(['τ² (DerSimonian–Laird), τ | not estimable', 'I² (95% CI) | not estimable', 'Total | Q = 0.00, df = 0, p --']);
  expect((await table(page, '#ref-host'))[1]).toBe('B | 0.500 (0.304 to 0.696) | -- | < 0.0001'); // 0.5 +/- 1.96 * 0.1
  await enter(page, 'S1, A, B, 0.5, 0.1\nS2, A, B, 0.3, 0.1');
  // metafor::rma(c(0.5, 0.3), sei = c(0.1, 0.1), method = "DL"): Q = 2, tau2 = 0.01, I2 = 50%, estimate 0.4 [0.204, 0.596]
  expect(await cards(page)).toMatchObject({ Studies: '2', 'τ²': '0.0100', 'I²': '50.0%' });
  await expect(notes(page)).toContainText('Prediction intervals need at least 2 degrees of freedom');
  expect((await table(page, '#ref-host'))[1]).toBe('B | 0.400 (0.204 to 0.596) | -- | < 0.0001');
  expect((await table(page, '#het-host'))[2]).toBe('Total | Q = 2.00, df = 1, p = 0.1573');
  await expect(page.locator('#het-host tr')).toHaveCount(3); // one design: no within/between split is shown
});

test('status line and saved session: picking an example does not mark results stale; a reload restores the analysis', async ({ page }) => {
  await open(page);
  await expect(page.locator('#analysis-status')).toBeVisible();
  await page.locator('#f-example').selectOption('Senn2013');   // not loaded yet: the analysis on screen is still current
  await expect(page.locator('#analysis-stale')).toBeHidden();
  await expect(page.locator('#analysis-status')).toBeVisible();
  await page.locator('#btn-example').click();
  await expect(page.locator('#f-title')).toHaveValue(/^Senn2013/);
  await page.locator('#f-ref').selectOption('rosi');
  await page.locator('#f-tau').selectOption('REML');
  await page.locator('#f-ci').selectOption('t-dist');
  await page.locator('#f-scale').selectOption('exp');
  const before = { cards: await cards(page), ref: await table(page, '#ref-host'), rank: await ranking(page) };
  await page.reload();
  await expect(page.locator('#f-ref')).toHaveValue('rosi');
  await expect(page.locator('#f-tau')).toHaveValue('REML');
  expect({ cards: await cards(page), ref: await table(page, '#ref-host'), rank: await ranking(page) }).toEqual(before);
  // an edit that breaks the data clears every result instead of leaving the previous run on screen
  await enter(page, (await page.locator('#f-data').inputValue()).replace('0.', 'x.'));
  for (const h of HOSTS) await expect(page.locator(h)).toBeEmpty();
  await expect(page.locator('#analysis-status')).toBeHidden();
});

test('keyboard only: from the data box to Run, the options and the downloads', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').focus();
  const order = [];
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => document.activeElement.id));
  }
  expect(order).toEqual(['btn-run', 'f-example', 'f-ref', 'f-model', 'f-tau', 'f-ci', 'f-dir', 'f-scale', 'f-title']);
  await page.locator('#f-title').focus();
  await page.keyboard.type('Typed title');
  await expect(page.locator('#svg-host svg text').first()).toHaveText(/Typed title$/);
  await page.locator('#btn-league').focus();
  const [d] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  expect(d.suggestedFilename()).toBe('nma-league.csv');
  await page.locator('#btn-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#analysis-status')).toBeVisible();
});

test('Validate in R with t intervals: the live netmeta check agrees with the page', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the bundled webR runtime is exercised in Chromium only (it takes about a minute)');
  test.setTimeout(300_000);
  await open(page);
  await example(page, 'smokingcessation');
  await page.locator('#f-ci').selectOption('t-dist');
  const widget = page.locator('#alm-validate');
  await widget.getByRole('button', { name: 'Validate this analysis in R' }).click();
  await expect(widget.getByRole('status')).toHaveText(/live R quantities passed|Validation refused/, { timeout: 280_000 });
  const failed = await widget.locator('tbody tr').evaluateAll((trs) => trs.filter((tr) => tr.lastElementChild.textContent !== 'PASS').map((tr) => tr.firstElementChild.textContent));
  expect(failed).toEqual([]);
  await expect(widget.getByRole('status')).toHaveText('31/31 live R quantities passed.');
  // the table shows the page's own numbers: B versus A upper limit 3.25 (t), not 3.12 (normal)
  await expect(widget.locator('tbody tr', { hasText: 'B versus A: upper' }).locator('td').nth(1)).toHaveText(/^3\.2469/);
  // changing an option afterwards withdraws the R table
  await page.locator('#f-ci').selectOption('classic');
  await expect(widget.getByRole('status')).toContainText('out of date');
  await expect(widget.locator('tbody tr')).toHaveCount(0);
});

test('no page errors or unexpected dialogs while every control is used', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // console errors are engine-specific in wording (each engine reports the <meta> CSP differently): checked in Chromium
  if (browserName === 'chromium') page.on('console', (m) => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push('console: ' + m.text()); });
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  await open(page);
  for (const key of await page.locator('#f-example option').evaluateAll((os) => os.map((o) => o.value))) {
    await page.locator('#f-example').selectOption(key);
    await page.locator('#btn-example').click();
    for (const [id, values] of [['f-model', ['fe', 're']], ['f-tau', ['REML', 'ML', 'REML-exact', 'ML-exact', 'DL']], ['f-ci', ['t-dist', 'classic']],
      ['f-dir', ['undesirable', 'desirable']], ['f-scale', ['exp', 'log']]]) {
      if (key === 'Linde2016' && id === 'f-tau') continue; // 22 treatments: the likelihood fits are slow, covered on the other networks
      for (const v of values) await page.locator('#' + id).selectOption(v);
    }
    const refs = await page.locator('#f-ref option').evaluateAll((os) => os.map((o) => o.value));
    await page.locator('#f-ref').selectOption(refs[refs.length - 1]);
    await expect(page.locator('#stats-wrap')).toContainText(refs[refs.length - 1]);
    await expect(notes(page)).not.toContainText('could not be completed');
  }
  await page.locator('#f-title').fill('');
  await page.locator('#btn-run').click();
  await enter(page, 'nonsense');
  await page.locator('#btn-league').click();
  await page.locator('#btn-json').click();
  await page.locator('#alm-plot-mount').getByRole('button', { name: 'Select all' }).click();
  await page.locator('#alm-plot-mount').getByRole('button', { name: 'Download selected' }).click();
  await page.locator('#alm-plot-mount').getByRole('button', { name: 'Select none' }).click();
  await page.locator('#btn-bus').click();        // nothing on the extraction bus: one explanatory alert
  await page.locator('#btn-reset').click();      // confirm
  await page.locator('#btn-example').click();
  await expect(page.locator('#stats-wrap .stat').first()).toBeVisible();
  expect(errors).toEqual([]);
  expect(dialogs).toHaveLength(2);
  expect(dialogs[0]).toContain('No arm-level contrasts on the extraction bus yet');
  expect(dialogs[1]).toBe('Clear inputs?');
});

// webkit-timeouts probe: this line only makes the three-browser check run this spec on its own.
