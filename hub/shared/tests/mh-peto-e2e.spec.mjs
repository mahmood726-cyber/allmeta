// mh-peto end-to-end workflow suite: every control a user can touch, driven only by real user events (typing,
// clicks, keyboard, selects, file uploads) in the served page, with every download read back and compared with
// what the page shows. No validation hook (__mhValidation, __mhPetoLoo, __almLoad) produces a result here.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs.
//
// R reference values (pinned below) were produced in the repository's webR harness (R 4.5.1, metafor 4.8-0,
// meta 8.3-0, metadat) on metadat::dat.nielweise2007 (18 trials, 6 with a zero cell, 1 with no events at all):
//   rma.mh(ai, n1i = n1i, ci, n2i = n2i, data = dat, measure = M, add = c(0.5, 0), to = c("only0", "none"),
//          drop00 = c(FALSE, FALSE), correct = FALSE)                          # M = "OR", "RR", "RD"
//   rma.peto(ai, n1i = n1i, ci, n2i = n2i, data = dat, add = 0, to = "none", drop00 = TRUE)
//   leave1out(<those fits>);  rma(measure = M, ..., method = "EE");  escalc(measure = M, ...)
//   meta::metabin(ai, n1i, ci, n2i, data = dat, sm = M, method = "MH", method.tau = T, method.random.ci = C,
//                 prediction = TRUE, control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000))
// The page's own exported R script was also run there for OR, RR and RD: 24/24, 9/9 and 9/9 quantities PASS at 1e-9.
import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NIEL = `Bach, 0, 116, 3, 117
George, 1, 44, 3, 35
Maki, 2, 208, 9, 195
Raad, 0, 130, 7, 136
Heard, 5, 151, 6, 157
Collin, 1, 98, 4, 139
Hannan, 1, 174, 3, 177
Marik, 1, 74, 2, 39
Pierce, 1, 97, 19, 103
Sheng, 1, 113, 2, 122
Chatzinikolaou, 0, 66, 7, 64
Corral, 0, 70, 1, 58
Brun-Buisson, 3, 188, 5, 175
Leon, 6, 187, 11, 180
Yucel, 0, 118, 0, 105
Moretti, 0, 252, 1, 262
Rupp, 1, 345, 3, 362
Osma, 4, 64, 1, 69`;
const SMALL = 'A, 3, 500, 8, 500\nB, 1, 200, 5, 200\nC, 2, 100, 3, 100';
const SMALL_POOLED = ['MH OR', '0.370', '[0.144, 0.951]', '-2.06', '0.039']; // rma.mh on SMALL: 0.3699 [0.1439, 0.9509], z -2.06, p 0.0390

const errorsOf = (page) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return errors;
};
async function open(page) {
  await page.goto('/mh-peto/index.html');
  await expect(page.locator('#pooled-body tr')).toHaveCount(2);
  await expect(page.locator('#alm-export-mount button[data-action=json]')).toBeVisible();
}
async function enter(page, text) {
  await page.locator('#src').fill(text);
  await page.locator('#btn-run').click();
}
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return { name: d.suggestedFilename(), buf: readFileSync(await d.path()) };
}
const cellsOf = (locator) => locator.evaluateAll(trs => trs.map(tr => [...tr.cells].map(c => c.textContent.trim())));
const exportBtn = (page, action) => page.locator(`#alm-export-mount button[data-action=${action}]`);
const reRow = (page, i) => page.locator('#mhre-body tr').nth(i).locator('td');
async function forestGeometry(page) {
  return page.locator('#forest').evaluate(svg => {
    const num = (e, a) => Number(e.getAttribute(a));
    const axis = svg.querySelector('line.forest-axis');
    const left = num(axis, 'x1'), right = num(axis, 'x2');
    const xs = [];
    svg.querySelectorAll('line:not(.forest-axis):not(.forest-tick)').forEach(l => { if (num(l, 'y1') === num(l, 'y2')) xs.push(num(l, 'x1'), num(l, 'x2')); });
    svg.querySelectorAll('rect').forEach(r => xs.push(num(r, 'x') + num(r, 'width') / 2));
    svg.querySelectorAll('polygon:not(.forest-arrow)').forEach(p => p.getAttribute('points').trim().split(/\s+/).forEach(q => xs.push(Number(q.split(',')[0]))));
    const labels = [...svg.querySelectorAll('text')].map(t => { const b = t.getBBox(); return { text: t.textContent, x: b.x, right: b.x + b.width }; });
    return { left, right, min: Math.min(...xs), max: Math.max(...xs), labels };
  });
}

test.describe.configure({ timeout: 120_000 });

test('Mantel-Haenszel OR, RR, RD and Peto OR: pooled, heterogeneity and association tables match metafor', async ({ page }) => {
  await open(page);
  await enter(page, NIEL);
  await expect(page.locator('#k-note')).toHaveText('18 tables entered and pooled; 6 with a zero cell, 1 with no events (or no non-events) in both groups.');
  // rma.mh OR: 0.298584 [0.193072, 0.461755], z -5.4337, p 5.5e-8; rma.peto: 0.330964 [0.227353, 0.481793], z -5.7715
  expect(await cellsOf(page.locator('#pooled-body tr'))).toEqual([
    ['MH OR', '0.299', '[0.193, 0.462]', '-5.43', '<0.001'],
    ['Peto OR', '0.331', '[0.227, 0.482]', '-5.77', '<0.001']]);
  // QE 17.1607 (p 0.4435, I2 0.94, H2 1.0095); Peto QE 18.7345 on 16 df (p 0.2827, I2 14.60, H2 1.1709)
  expect(await cellsOf(page.locator('#het-body tr'))).toEqual([
    ['MH OR', '17.16 (17)', '0.444', '0.9%', '1.01'],
    ['Peto OR', '18.73 (16)', '0.283', '14.6%', '1.17']]);
  // CMH 33.3101 (p 7.9e-9), Tarone 25.6795 (p 0.0587), Breslow-Day 25.6874 (p 0.0586), 16 df
  expect(await cellsOf(page.locator('#assoc-body tr'))).toEqual([
    ['Cochran-Mantel-Haenszel (association)', '33.31', '1', '<0.001'],
    ['Tarone (homogeneity of OR)', '25.68', '16', '0.059'],
    ['Breslow-Day (homogeneity of OR)', '25.69', '16', '0.059']]);
  await page.locator('#measure').selectOption('RR');
  // rma.mh RR: 0.307964 [0.200815, 0.472286], z -5.3985; QE 16.6714 (p 0.4768, I2 0, H2 0.9807)
  expect(await cellsOf(page.locator('#pooled-body tr'))).toEqual([['MH RR', '0.308', '[0.201, 0.472]', '-5.40', '<0.001']]);
  expect(await cellsOf(page.locator('#het-body tr'))).toEqual([['MH RR', '16.67 (17)', '0.477', '0.0%', '0.98']]);
  await expect(page.locator('#assoc-body')).toContainText('Defined for the odds ratio only');
  await page.locator('#measure').selectOption('RD');
  // rma.mh RD: -0.024262 [-0.032542, -0.015983], z -5.7435; QE 63.3492 (p 2.9e-7, I2 73.165, H2 3.7264)
  expect(await cellsOf(page.locator('#pooled-body tr'))).toEqual([['MH RD', '-0.024', '[-0.033, -0.016]', '-5.74', '<0.001']]);
  expect(await cellsOf(page.locator('#het-body tr'))).toEqual([['MH RD', '63.35 (17)', '<0.001', '73.2%', '3.73']]);
});

test('rare-event conventions table matches meta::metabin (MH) and metafor rma(method = "EE") for each measure', async ({ page }) => {
  await open(page);
  await enter(page, NIEL);
  const conv = async () => (await cellsOf(page.locator('#conv-body tr'))).map(r => r.slice(1));
  // metabin(sm = "OR", method = "MH") common: 0.317088 [0.208284, 0.482728]; rma EE: 0.384897 [0.243017, 0.609610]
  expect(await conv()).toEqual([['0.299', '[0.193, 0.462]', '<0.001'], ['0.317', '[0.208, 0.483]', '<0.001'], ['0.331', '[0.227, 0.482]', '<0.001'], ['0.385', '[0.243, 0.610]', '<0.001']]);
  await expect(page.locator('#conv-note')).toContainText('differ by more than 10%');
  await page.locator('#measure').selectOption('RR');
  // metabin RR common: 0.326833 [0.216488, 0.493420]; rma EE: 0.400498 [0.255768, 0.627127]
  expect(await conv()).toEqual([['0.308', '[0.201, 0.472]', '<0.001'], ['0.327', '[0.216, 0.493]', '<0.001'], ['0.400', '[0.256, 0.627]', '<0.001']]);
  await page.locator('#measure').selectOption('RD');
  // metabin RD common: -0.024287 [-0.032642, -0.015932]; rma EE: -0.010027 [-0.015732, -0.004322]
  expect(await conv()).toEqual([['-0.024', '[-0.033, -0.016]', '<0.001'], ['-0.024', '[-0.033, -0.016]', '<0.001'], ['-0.010', '[-0.016, -0.004]', '<0.001']]);
  await expect(page.locator('#conv-note')).toHaveText('The conventions agree on direction and significance.');
});

test('per-study table, captions and plots follow the measure; every table is in the forest and the L\'Abbe plot', async ({ page }) => {
  await open(page);
  await enter(page, NIEL);
  await expect(page.locator('#per-body tr')).toHaveCount(18);
  await expect(page.locator('#per-effect-h')).toHaveText('OR (0.5 if zero cell)');
  // summary(escalc(measure = "OR", ...), transf = exp): Bach 0.1404 [0.0072, 2.7488]; George 0.2481 [0.0246, 2.4965]
  expect((await cellsOf(page.locator('#per-body tr'))).slice(0, 2)).toEqual([
    ['Bach', '0/116', '3/117', '0.140', '[0.007, 2.749]'], ['George', '1/44', '3/35', '0.248', '[0.025, 2.497]']]);
  await expect(page.locator('#forest rect')).toHaveCount(18);
  await expect(page.locator('#forest polygon:not(.forest-arrow)')).toHaveCount(2);
  await expect(page.locator('#forest .forest-axis-label')).toHaveText('Odds ratio (log scale); dashed line: no difference');
  await expect(page.locator('#forest .forest-tick-label', { hasText: /^1$/ })).toHaveCount(1);
  await expect(page.locator('#labbe circle')).toHaveCount(18);
  await page.locator('#measure').selectOption('RR');
  await expect(page.locator('#per-caption')).toHaveText('Per-study risk ratios with 95% CIs (0.5 added to every cell of a table with a zero)');
  // escalc(measure = "RR"): Bach 0.1441 [0.0075, 2.7586]; George 0.2652 [0.0288, 2.4394]
  expect((await cellsOf(page.locator('#per-body tr'))).slice(0, 2).map(r => r.slice(3))).toEqual([['0.144', '[0.008, 2.759]'], ['0.265', '[0.029, 2.439]']]);
  await expect(page.locator('#forest polygon:not(.forest-arrow)')).toHaveCount(1);
  await expect(page.locator('#forest .forest-axis-label')).toContainText('Risk ratio (log scale)');
  await page.locator('#measure').selectOption('RD');
  await expect(page.locator('#per-effect-h')).toHaveText('RD');
  await expect(page.locator('#per-caption')).toHaveText('Per-study risk differences with 95% CIs (counts as entered; the interval adds 0.5 to every cell of a table with a zero)');
  await expect(page.locator('#forest .forest-axis-label')).toHaveText('Risk difference; dashed line: no difference');
  await expect(page.locator('#forest rect')).toHaveCount(18);
  await expect(page.locator('#zero-note')).toContainText('add a risk difference of 0');
});

test('Load example gives the Yusuf 1985 table 6 result of metafor; zero-event tables are counted, not dropped', async ({ page }) => {
  await open(page);
  await page.locator('#measure').selectOption('RD');
  await page.locator('#btn-example').click();
  await expect(page.locator('#measure')).toHaveValue('OR');
  await expect(page.locator('#k-note')).toHaveText('21 tables entered and pooled; 4 with a zero cell, 3 with no events (or no non-events) in both groups.');
  // dat.yusuf1985, table == "6": rma.mh OR 0.9334 [0.7389, 1.1790], p 0.5629; rma.peto 0.9332 [0.7385, 1.1792], p 0.5623, Q on 17 df
  expect(await cellsOf(page.locator('#pooled-body tr'))).toEqual([
    ['MH OR', '0.933', '[0.739, 1.179]', '-0.58', '0.563'], ['Peto OR', '0.933', '[0.738, 1.179]', '-0.58', '0.562']]);
  expect((await cellsOf(page.locator('#het-body tr')))[1][1]).toBe('10.83 (17)');
  await expect(page.locator('#per-body tr')).toHaveCount(21);
});

test('leave-one-out: rows match metafor leave1out, the filter hides unflagged rows, the CSV holds the rows on screen', async ({ page }) => {
  await open(page);
  await enter(page, NIEL);
  await expect(page.locator('#btn-loo-csv')).toBeDisabled();
  await page.locator('#btn-loo').click();
  await expect(page.locator('#loo-status')).toHaveText('Leave-one-out complete: 18 omissions; 0 flagged (p-value crosses 0.05).');
  const rows = await cellsOf(page.locator('#loo-body tr'));
  expect(rows).toHaveLength(19);
  // leave1out(rma.mh): 0.3093 [0.1997, 0.4793] I2 3.53; 0.3006 [0.1928, 0.4686] I2 6.29. leave1out(rma.peto): 0.3395 [0.2320, 0.4967] I2 17.18; 0.3332 [0.2274, 0.4883] I2 19.79
  expect(rows[0]).toEqual(['none (all 18 tables)', '0.299 [0.193, 0.462]', '<0.001', '0.9%', '0.331 [0.227, 0.482]', '<0.001', '14.6%', '']);
  expect(rows[1]).toEqual(['1: Bach', '0.309 [0.200, 0.479]', '<0.001', '3.5%', '0.339 [0.232, 0.497]', '<0.001', '17.2%', '']);
  expect(rows[2]).toEqual(['2: George', '0.301 [0.193, 0.469]', '<0.001', '6.3%', '0.333 [0.227, 0.488]', '<0.001', '19.8%', '']);
  const csv = await download(page, page.locator('#btn-loo-csv'));
  expect(csv.name).toBe('mh-peto-leave-one-out.csv');
  const lines = csv.buf.toString('utf8').trim().split('\n');
  expect(lines).toHaveLength(20);
  const head = lines[0].split(','), bach = lines[2].split(',');
  expect(bach.slice(0, 2)).toEqual(['1', '"Bach"']);
  const v = (name) => Number(bach[head.indexOf(name)]);
  expect(Math.exp(v('mh_beta')).toFixed(3) + ' [' + Math.exp(v('mh_lo')).toFixed(3) + ', ' + Math.exp(v('mh_hi')).toFixed(3) + ']').toBe(rows[1][1]);
  expect(v('mh_I2').toFixed(1) + '%').toBe(rows[1][3]);
  expect(Math.exp(v('peto_beta')).toFixed(3)).toBe('0.339');
  expect(v('peto_p')).toBeCloseTo(2.6706040e-8, 14);
  // A dataset where single omissions change significance: flags and the filter.
  await enter(page, SMALL);
  await expect(page.locator('#loo-body tr')).toHaveCount(0); // the earlier table is not left under new results
  await expect(page.locator('#loo-status')).toContainText('press Run leave-one-out again');
  await page.locator('#btn-loo').click();
  await expect(page.locator('#loo-status')).toHaveText('Leave-one-out complete: 3 omissions; 2 flagged (p-value crosses 0.05).');
  await page.locator('#loo-only-flagged').check();
  await expect(page.locator('#loo-body tr:visible')).toHaveCount(3);
  await page.locator('#loo-only-flagged').uncheck();
  await expect(page.locator('#loo-body tr:visible')).toHaveCount(4);
  await page.locator('#measure').selectOption('RR');
  await expect(page.locator('#loo-body tr')).toHaveCount(0);
  await expect(page.locator('#btn-loo-csv')).toBeDisabled();
  await enter(page, 'A, 3, 500, 8, 500\nB, 1, 200, 5, 200');
  await page.locator('#btn-loo').click();
  await expect(page.locator('#loo-status')).toContainText('needs at least 3 tables');
});

test('leave-one-out pressed after an edit re-runs the analysis, so the page never shows two datasets at once', async ({ page }) => {
  await open(page);
  await page.locator('#btn-example').click();
  await page.locator('#src').fill(SMALL);
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await page.locator('#btn-loo').click();
  await expect(page.locator('#loo-body tr').first()).toContainText('none (all 3 tables)');
  await expect(page.locator('#k-note')).toContainText('3 tables entered and pooled');
  expect((await cellsOf(page.locator('#pooled-body tr')))[0]).toEqual(SMALL_POOLED);
  await expect(page.locator('#loo-body tr').first()).toContainText('0.370 [0.144, 0.951]');
  await expect(page.locator('#analysis-stale')).toBeHidden();
});

test('random-effects panel: estimator and interval choices match meta::metabin; CSV and R call match the screen', async ({ page }) => {
  await open(page);
  await enter(page, NIEL);
  await expect(page.locator('#mhre-csv')).toBeDisabled();
  const fit = async (sm, tau, ci) => {
    await page.locator('#mhre-sm').selectOption(sm);
    await page.locator('#mhre-tau').selectOption(tau);
    await page.locator('#mhre-ci').selectOption(ci);
    await expect(page.locator('#mhre-body tr')).toHaveCount(0); // a changed option clears the previous fit
    await page.locator('#mhre-run').click();
    const t = async (i) => (await reRow(page, i).first().textContent()).trim();
    return { est: await t(0), ci: await t(1), tau2: await t(4), i2: await t(6), q: await t(8), pi: await t(9) };
  };
  // metabin values (4 significant figures), with the control shown in the page's R call.
  const ref = [
    ['OR', 'REML', 'classic', '0.3752', '0.2328 to 0.6046', '0.03557', '0.0%', '15.81 (16)', '0.1953 to 0.7207'],
    ['OR', 'REML', 'HK', '0.3752', '0.2267 to 0.6209', '0.03557', '0.0%', '15.81 (16)', '0.1953 to 0.7207'],
    ['OR', 'DL', 'classic', '0.3766', '0.2346 to 0.6045', '0.02521', '2.5%', '16.41 (16)', '0.2041 to 0.6949'],
    ['OR', 'SJ', 'classic', '0.3393', '0.1830 to 0.6290', '0.5408', '0.0%', '15.81 (16)', '0.06224 to 1.850'],
    ['OR', 'PM', 'HK', '0.3804', '0.2312 to 0.6259', '0.000', '0.0%', '15.81 (16)', '0.2306 to 0.6277'],
    ['RR', 'REML', 'classic', '0.3947', '0.2504 to 0.6223', '0.008594', '0.0%', '15.19 (16)', '0.2323 to 0.6707'],
    ['RR', 'SJ', 'HK', '0.3538', '0.2114 to 0.5923', '0.4864', '0.0%', '15.19 (16)', '0.07047 to 1.777'],
    ['RD', 'REML', 'classic', '-0.01611', '-0.02550 to -0.006714', '0.0001312', '57.3%', '39.80 (17)', '-0.04231 to 0.01009'],
    ['RD', 'DL', 'HK', '-0.02060', '-0.03760 to -0.003589', '0.0004846', '73.4%', '63.87 (17)', '-0.06931 to 0.02812'],
    ['RD', 'ML', 'classic', '-0.01411', '-0.02217 to -0.006041', '0.00006558', '57.3%', '39.80 (17)', '-0.03327 to 0.005058'],
    ['RD', 'HE', 'classic', '-0.02502', '-0.04637 to -0.003679', '0.001634', '57.3%', '39.80 (17)', '-0.1133 to 0.06330'],
    ['RD', 'HS', 'classic', '-0.01722', '-0.02746 to -0.006970', '0.0001847', '57.3%', '39.80 (17)', '-0.04794 to 0.01351'],
    ['RD', 'EB', 'classic', '-0.02333', '-0.04107 to -0.005586', '0.001018', '57.3%', '39.80 (17)', '-0.09331 to 0.04665'],
  ];
  for (const [sm, tau, ci, est, cint, tau2, i2, q, pi] of ref)
    expect(await fit(sm, tau, ci), `${sm}/${tau}/${ci}`).toEqual({ est, ci: cint, tau2, i2, q, pi });
  await expect(page.locator('#mhre-excl')).toContainText('All 18 tables used.');
  // Read back the CSV and the R call for the fit on screen (RD, EB, classic).
  const csv = await download(page, page.locator('#mhre-csv'));
  expect(csv.name).toBe('mh-random-effects.csv');
  const [h, r] = csv.buf.toString('utf8').trim().split('\n').map(l => l.split(','));
  const c = Object.fromEntries(h.map((k, i) => [k, r[i]]));
  expect([c.sm, c['method.tau'], c['method.random.ci'], c.k]).toEqual(['RD', 'EB', 'classic', '18']);
  expect(Number(c['TE.random']).toPrecision(4)).toBe('-0.02333');
  expect(Number(c['lower.random']).toPrecision(4) + ' to ' + Number(c['upper.random']).toPrecision(4)).toBe('-0.04107 to -0.005586');
  expect(Number(c.tau2).toPrecision(4)).toBe('0.001018');
  const call = await page.locator('#mhre-rcall').textContent();
  expect(call).toContain('e1 = c(0, 1, 2, 0, 5, 1, 1, 1, 1, 1, 0, 0, 3, 6, 0, 0, 1, 4)');
  expect(call).toContain('n2 = c(117, 35, 195, 136, 157, 139, 177, 39, 103, 122, 64, 58, 175, 180, 105, 262, 362, 69)');
  expect(call).toContain('sm = "RD", method = "MH"');
  expect(call).toContain('method.tau = "EB", method.random.ci = "classic"');
  // OR leaves the table with no events out, and says so.
  await fit('OR', 'REML', 'classic');
  await expect(page.locator('#mhre-status')).toHaveText('Random-effects model for 17 tables: OR, τ² REML, classic z interval.');
  await expect(page.locator('#mhre-excl')).toContainText('1 of 18 tables left out as meta::metabin does: Yucel');
  // The main measure selector moves the panel's measure and clears the fit; an edit clears it too.
  await page.locator('#measure').selectOption('RR');
  await expect(page.locator('#mhre-sm')).toHaveValue('RR');
  await expect(page.locator('#mhre-body tr')).toHaveCount(0);
  await page.locator('#mhre-run').click();
  await expect(page.locator('#mhre-body tr')).toHaveCount(10);
  await page.locator('#src').fill(SMALL);
  await expect(page.locator('#mhre-body tr')).toHaveCount(0);
  await expect(page.locator('#mhre-csv')).toBeDisabled();
});

test('exports: JSON, CSV, Markdown and both reports carry the numbers, measure and table count on screen', async ({ page }) => {
  await open(page);
  await enter(page, NIEL);
  const json = await download(page, exportBtn(page, 'json'));
  expect(json.name).toBe('mhpeto-results.json');
  const j = JSON.parse(json.buf.toString('utf8'));
  expect(j).toMatchObject({ measure: 'OR', k: 18, k_double_zero: 1, mh_Q_df: 17, peto_Q_df: 16, bd_tarone_df: 16 });
  const pooled = await cellsOf(page.locator('#pooled-body tr'));
  const f3 = (x) => x.toFixed(3);
  const p3 = (p) => p < 0.001 ? '<0.001' : f3(p);
  expect(['MH OR', f3(j.mh_est), `[${f3(j.mh_lo)}, ${f3(j.mh_hi)}]`, j.mh_z.toFixed(2), p3(j.mh_p)]).toEqual(pooled[0]);
  expect(['Peto OR', f3(j.peto_est), `[${f3(j.peto_lo)}, ${f3(j.peto_hi)}]`, j.peto_z.toFixed(2), p3(j.peto_p)]).toEqual(pooled[1]);
  const het = await cellsOf(page.locator('#het-body tr'));
  expect([`${j.mh_QE.toFixed(2)} (${j.mh_Q_df})`, f3(j.mh_QEp), j.mh_I2.toFixed(1) + '%', j.mh_H2.toFixed(2)]).toEqual(het[0].slice(1));
  expect([`${j.peto_QE.toFixed(2)} (${j.peto_Q_df})`, f3(j.peto_QEp), j.peto_I2.toFixed(1) + '%', j.peto_H2.toFixed(2)]).toEqual(het[1].slice(1));
  const conv = await cellsOf(page.locator('#conv-body tr'));
  expect(f3(Math.exp(j.metamh_beta))).toBe(conv[1][1]);
  expect(f3(Math.exp(j.ivfe_beta))).toBe(conv[3][1]);
  expect(j.mh_p).toBeCloseTo(5.5193e-8, 11); // full precision in the export although the table prints <0.001
  await expect(page.locator('#fragility-note')).toContainText(`DL fragility index = ${j.fragility_index} event modifications`);
  const csv = (await download(page, exportBtn(page, 'csv'))).buf.toString('utf8');
  for (const line of ['measure,OR', 'k,18', 'mh_est,' + j.mh_est, 'peto_est,' + j.peto_est, 'mh_QE,' + j.mh_QE, 'cmh,' + j.cmh]) expect(csv).toContain(line);
  expect((await download(page, exportBtn(page, 'md'))).buf.toString('utf8')).toContain(String(j.mh_est));
  for (const action of ['report-md', 'report-txt']) {
    const rep = (await download(page, exportBtn(page, action))).buf.toString('utf8');
    expect(rep).toMatch(/measure\W+OR/);
    expect(rep).toContain(String(j.peto_est));
    expect(rep).toMatch(/Release: v\d+\.\d+\.\d+/);
  }
  // No stale export after a change of measure: RD has no Peto or association fields.
  await page.locator('#measure').selectOption('RD');
  const j2 = JSON.parse((await download(page, exportBtn(page, 'json'))).buf.toString('utf8'));
  expect(j2.measure).toBe('RD');
  expect(j2.peto_est).toBeUndefined();
  expect(j2.cmh).toBeUndefined();
  expect(f3(j2.mh_est)).toBe((await cellsOf(page.locator('#pooled-body tr')))[0][1]);
});

test('self-checking R script holds the data on screen, the metafor calls and the page numbers', async ({ page }) => {
  await open(page);
  await enter(page, NIEL);
  const j = JSON.parse((await download(page, exportBtn(page, 'json'))).buf.toString('utf8'));
  const r = await download(page, page.locator('#btn-r-script'));
  expect(r.name).toBe('mhpeto-check-OR.R');
  const s = r.buf.toString('utf8');
  expect(s).toContain('ai = c(0, 1, 2, 0, 5, 1, 1, 1, 1, 1, 0, 0, 3, 6, 0, 0, 1, 4)');
  expect(s).toContain('n1i = c(116, 44, 208, 130, 151, 98, 174, 74, 97, 113, 66, 70, 188, 187, 118, 252, 345, 64)');
  expect(s).toContain('ci = c(3, 3, 9, 7, 6, 4, 3, 2, 19, 2, 7, 1, 5, 11, 0, 1, 3, 1)');
  expect(s).toContain('"Chatzinikolaou"');
  expect(s).toContain('measure <- "OR"');
  expect(s).toContain('add = c(0.5, 0), to = c("only0", "none"), drop00 = c(FALSE, FALSE), correct = FALSE)');
  expect(s).toContain('rma.peto(ai = ai, bi = bi, ci = ci, di = di, data = dat, slab = study, add = 0, to = "none", drop00 = TRUE)');
  expect(s).toContain('`est` = ' + j.mh_est.toPrecision(17));
  expect(s).toContain('`QE` = ' + j.peto_QE.toPrecision(17));
  await page.locator('#measure').selectOption('RD');
  const rd = await download(page, page.locator('#btn-r-script'));
  expect(rd.name).toBe('mhpeto-check-RD.R');
  expect(rd.buf.toString('utf8')).toContain('measure <- "RD"');
  expect(rd.buf.toString('utf8')).not.toContain('rma.peto(');
  // Refused input: no script, and the reason is shown.
  await page.locator('#src').fill('A, 3, 500, 8, 500');
  await page.locator('#btn-r-script').click();
  await expect(page.locator('#input-errors')).toContainText('No R script was exported');
});

test('plot downloads: forest and L\'Abbe as SVG with every study; PNG, TIFF and PDF are real files', async ({ page }) => {
  await open(page);
  await enter(page, NIEL);
  const pick = (label) => page.locator('#alm-plot-mount select').first().selectOption({ label });
  const forest = page.getByRole('button', { name: 'Download Forest plot' }), labbe = page.getByRole('button', { name: /Download L'Abb/ });
  await pick('SVG');
  const f = await download(page, forest);
  expect(f.name).toBe('mhpeto-forest-forest.svg');
  const s = f.buf.toString('utf8');
  for (const label of ['Bach', 'Chatzinikolaou', 'Osma', 'MH OR', 'Peto OR', 'Odds ratio (log scale)']) expect(s).toContain(label);
  expect((s.match(/<rect/g) || []).length).toBeGreaterThanOrEqual(18);
  const l = await download(page, labbe);
  expect(l.name).toBe('mhpeto-forest-labbe.svg');
  expect((l.buf.toString('utf8').match(/<circle/g) || []).length).toBe(18);
  await pick('PNG');
  expect((await download(page, forest)).buf.subarray(1, 4).toString()).toBe('PNG');
  await pick('TIFF');
  expect(['II*', 'MM\u0000']).toContain((await download(page, labbe)).buf.subarray(0, 3).toString('latin1'));
  await pick('PDF');
  expect((await download(page, forest)).buf.subarray(0, 5).toString()).toBe('%PDF-');
});

test('share link and saved draft: the address reopens the same analysis; a reload offers the draft back', async ({ page, context }) => {
  await open(page);
  await enter(page, NIEL);
  await page.locator('#measure').selectOption('RR');
  const shown = await cellsOf(page.locator('#pooled-body tr'));
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.locator('#measure')).toHaveValue('RR');
  await expect(second.locator('#src')).toHaveValue(NIEL);
  await expect(second.locator('#per-body tr')).toHaveCount(18);
  expect(await cellsOf(second.locator('#pooled-body tr'))).toEqual(shown);
  await expect.poll(() => page.evaluate(() => (localStorage.getItem('alm-autosave:mh-peto') || '').includes('Chatzinikolaou'))).toBe(true);
  const third = await context.newPage();
  await third.goto('/mh-peto/index.html');
  await third.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(third.locator('#src')).toHaveValue(NIEL);
  await expect(third.locator('#per-body tr')).toHaveCount(18);
  expect(await cellsOf(third.locator('#pooled-body tr'))).toEqual(shown);
});

test('CSV upload: the sample file round-trips; a bad row refuses the file; the corrected file with the same name loads', async ({ page }) => {
  await open(page);
  const before = await page.locator('#src').inputValue();
  const dir = mkdtempSync(join(tmpdir(), 'mhpeto-'));
  const sample = await download(page, page.locator('#alm-csv-mount button[data-action=sample]'));
  expect(sample.buf.toString('utf8')).toBe('study,e1,n1,e2,n2\nSmith 2024,3,500,8,500');
  const file = join(dir, 'trials.csv');
  const input = page.locator('#alm-csv-mount input[type=file]');
  writeFileSync(file, 'study,e1,n1,e2,n2\n"Smith, J",3,500,8,500\nB,1.5,200,5,200\nC,2,100,3,100\n');
  await input.setInputFiles(file);
  await expect(page.locator('#input-errors')).toContainText('CSV not loaded: row 2: not int: 1.5');
  await expect(page.locator('#src')).toHaveValue(before);
  await expect(page.locator('#pooled-body tr')).toHaveCount(2);
  // The user corrects the file and chooses it again (same name): it must be read again.
  writeFileSync(file, 'study,e1,n1,e2,n2\n"Smith, J",3,500,8,500\nB,1,200,5,200\nC,2,100,3,100\n');
  await input.setInputFiles(file);
  await expect(page.locator('#k-note')).toContainText('3 tables entered and pooled');
  await expect(page.locator('#input-errors')).toBeHidden();
  await expect(page.locator('#per-body tr').first().locator('td').first()).toHaveText('Smith, J');
  expect((await cellsOf(page.locator('#pooled-body tr')))[0]).toEqual(SMALL_POOLED);
  // Paste box.
  await page.locator('#alm-csv-mount textarea').fill('study,e1,n1,e2,n2\nP1,3,500,8,500\nP2,1,200,5,200');
  await page.locator('#alm-csv-mount button[data-action=parse-paste]').click();
  await expect(page.locator('#k-note')).toContainText('2 tables entered and pooled');
  await expect(page.locator('#per-body tr').first()).toContainText('P1');
});

test('uploads whose count columns cannot be found are refused with the reason; the input and results stay', async ({ page }) => {
  await open(page);
  const before = await page.locator('#src').inputValue();
  const pooled = await cellsOf(page.locator('#pooled-body tr'));
  const dir = mkdtempSync(join(tmpdir(), 'mhpeto-'));
  const input = page.locator('#alm-csv-mount input[type=file]');
  const cases = [
    ['excel.csv', '﻿study;e1;n1;e2;n2\r\nA;3;500;8;500\r\nB;1;200;5;200\r\n', /semicolon/],
    ['tabs.csv', 'study\te1\tn1\te2\tn2\nA\t3\t500\t8\t500\nB\t1\t200\t5\t200\n', /tab/],
    ['metafor-names.csv', 'author,ai,n1i,ci,n2i\nA,3,500,8,500\nB,1,200,5,200\n', /e2/], // "ci" is not mapped to e2
  ];
  for (const [name, text, reason] of cases) {
    writeFileSync(join(dir, name), text);
    await input.setInputFiles(join(dir, name));
    await expect(page.locator('#input-errors'), name).toContainText('CSV not loaded');
    await expect(page.locator('#input-errors'), name).toContainText(reason);
    await expect(page.locator('#input-errors'), name).toContainText('Existing input and results are unchanged');
    await expect(page.locator('#src'), name).toHaveValue(before);
    expect(await cellsOf(page.locator('#pooled-body tr')), name).toEqual(pooled);
  }
});

test('typed input: tab, semicolon, header, counts-first, BOM and CRLF are read; unusable lines are named, never dropped', async ({ page }) => {
  await open(page);
  for (const text of [SMALL, SMALL.replace(/, /g, '\t'), SMALL.replace(/, /g, ';'), '﻿study,e1,n1,e2,n2\r\n' + SMALL.replace(/\n/g, '\r\n\r\n') + '\r\n',
    '3, 500, 8, 500, A\n1, 200, 5, 200, B\n2, 100, 3, 100, C', '"A", 3, 500, 8, 500\n"B", 1, 200, 5, 200\n"C", 2, 100, 3, 100']) {
    await enter(page, text);
    expect((await cellsOf(page.locator('#pooled-body tr')))[0], JSON.stringify(text)).toEqual(SMALL_POOLED);
    expect((await cellsOf(page.locator('#per-body tr'))).map(r => r[0])).toEqual(['A', 'B', 'C']);
  }
  await enter(page, 'study,e1,n1,e2,n2\n' + SMALL);
  await expect(page.locator('#k-note')).toContainText('Line 1 looks like a header row and was ignored.');
  await enter(page, '"Smith, J (2001)", 3, 500, 8, 500\n<b>x</b>, 1, 200, 5, 200');
  expect((await cellsOf(page.locator('#per-body tr'))).map(r => r[0])).toEqual(['Smith, J (2001)', '<b>x</b>']);
  await expect(page.locator('#per-body b')).toHaveCount(0);
  const refused = [
    ['A, 3.5, 500, 8, 500\nB, 1, 200, 5, 200', 'Line 1 (A): e1 = "3.5" is not a whole number (decimals are not rounded or truncated).'],
    ['A, 3, 500, 8, 500\nB, −1, 200, 5, 200', 'Line 2 (B): e1 = "−1" is not a whole number'],
    ['A, 600, 500, 8, 500\nB, 1, 200, 5, 200', 'Line 1 (A): e1 (600) is larger than n1 (500).'],
    ['A, 3, 500, 8\nB, 1, 200, 5, 200', 'Line 1: expected 5 values (study, e1, n1, e2, n2) but found 4.'],
    ['Study,Events T,Total T,Events C,Total C\nA,3,500,8,500\nB,1,200,5,200', 'Line 1 (Study): e1 = "Events T" is not a whole number'],
    ['A, 3, 0, 8, 500\nB, 1, 200, 5, 200', 'n1 must be at least 1'],
  ];
  for (const [text, message] of refused) {
    await enter(page, text);
    await expect(page.locator('#input-errors')).toContainText('No analysis was run.');
    await expect(page.locator('#input-errors')).toContainText(message);
    await expect(page.locator('#pooled-body tr')).toHaveCount(0);
    await expect(page.locator('#per-body tr')).toHaveCount(0);
    await expect(page.locator('#forest rect')).toHaveCount(0);
    await expect(page.locator('#analysis-status')).toBeHidden();
  }
  await enter(page, 'A, 3, 500, 8, 500');
  await expect(page.locator('#fragility-note')).toContainText('Only one table was entered; a pooled estimate needs two or more.');
  await expect(page.locator('#pooled-body tr')).toHaveCount(0);
});

test('a thousands separator is named as such, in a tab-separated row and in a comma-separated row', async ({ page }) => {
  await open(page);
  await enter(page, 'A\t3\t1,500\t8\t1,500\nB\t1\t200\t5\t200');
  await expect(page.locator('#input-errors')).toContainText('n1 = "1,500" is not a whole number (it looks like a thousands separator: write 1500)');
  await expect(page.locator('#input-errors')).not.toContainText('decimals are not rounded');
  await enter(page, 'A, 3, 1,500, 8, 1,500\nB, 1, 200, 5, 200');
  await expect(page.locator('#input-errors')).toContainText('expected 5 values (study, e1, n1, e2, n2) but found 7');
  await expect(page.locator('#input-errors')).toContainText('thousands separator');
  await expect(page.locator('#pooled-body tr')).toHaveCount(0);
});

test('refused input: the export buttons write no file and say why (no script error, no "null" file)', async ({ page }) => {
  const errors = errorsOf(page);
  const downloads = [];
  page.on('download', d => downloads.push(d.suggestedFilename()));
  await open(page);
  await enter(page, 'A, 3, 500, 8, 500'); // one table: nothing is pooled
  await expect(page.locator('#pooled-body tr')).toHaveCount(0);
  for (const action of ['json', 'csv', 'md', 'report-md', 'report-txt']) {
    await exportBtn(page, action).click();
    await expect(page.locator('#input-errors'), action).toContainText('Nothing was exported');
  }
  await enter(page, 'A, 3.5, 500, 8, 500\nB, 1, 200, 5, 200'); // a refused line
  await exportBtn(page, 'csv').click();
  await expect(page.locator('#input-errors')).toContainText('No analysis was run.');
  await expect(page.locator('#input-errors')).toContainText('Nothing was exported');
  // A valid run clears the notice and exports again.
  await enter(page, SMALL);
  await expect(page.locator('#input-errors')).toBeHidden();
  expect((await download(page, exportBtn(page, 'csv'))).buf.toString('utf8')).toContain('k,3');
  expect(downloads).toEqual(['mhpeto-results.csv']);
  expect(errors).toEqual([]);
});

test('zero cells: not-estimable results are stated with the reason and exported as null, never as a number', async ({ page }) => {
  await open(page);
  await enter(page, 'A, 0, 500, 0, 500\nB, 0, 200, 0, 200');
  await expect(page.locator('#pooled-body tr.not-estimable')).toHaveCount(2);
  await expect(page.locator('#pooled-body')).toContainText('not estimable: no study has an event in either group');
  await expect(page.locator('#estimability-note')).toContainText('MH OR and Peto OR are not estimable');
  const j = JSON.parse((await download(page, exportBtn(page, 'json'))).buf.toString('utf8'));
  expect(j.mh_est).toBeNull();
  expect(j.peto_est).toBeUndefined();
  expect(j.k_double_zero).toBe(2);
  await enter(page, 'A, 0, 500, 8, 500\nB, 0, 200, 5, 200');
  await expect(page.locator('#pooled-body tr').first()).toContainText('not estimable');
  // rma.peto on these two tables: 0.1332 [0.0447, 0.3970]
  expect((await cellsOf(page.locator('#pooled-body tr')))[1].slice(0, 3)).toEqual(['Peto OR', '0.133', '[0.045, 0.397]']);
  await expect(page.locator('#forest polygon:not(.forest-arrow)')).toHaveCount(1);
});

test('Undo after Run analysis goes back to the previous run in one press', async ({ page }) => {
  await open(page);
  const start = await page.locator('#src').inputValue();
  await enter(page, NIEL);
  await page.locator('#measure').selectOption('RR');
  await enter(page, SMALL);
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#src')).toHaveValue(NIEL);
  await expect(page.locator('#measure')).toHaveValue('RR');
  await expect(page.locator('#per-body tr')).toHaveCount(18);
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#src')).toHaveValue(start);
  await expect(page.locator('#per-body tr')).toHaveCount(5);
});

test('Clear all empties the data after confirmation and can itself be undone', async ({ page }) => {
  await open(page);
  const start = await page.locator('#src').inputValue();
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=cancel]').click();
  await expect(page.locator('#src')).toHaveValue(start);
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=confirm]').click();
  await expect(page.locator('#src')).toHaveValue('');
  await expect(page.locator('#pooled-body tr')).toHaveCount(0);
  await expect(page.locator('#per-body tr')).toHaveCount(0);
  await expect(page.locator('#fragility-note')).toContainText('Enter at least two valid studies.');
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#src')).toHaveValue(start);
  await expect(page.locator('#per-body tr')).toHaveCount(5);
});

test('axis controls: nothing is drawn outside the plot area, cut intervals are marked; log, linear and RD scales', async ({ page }) => {
  await open(page);
  await page.locator('#btn-example').click();
  const min = page.locator('#alm-axis-mount input[data-edge=min]'), max = page.locator('#alm-axis-mount input[data-edge=max]'), log = page.locator('#alm-axis-mount input[data-edge=log]');
  await expect(log).toBeChecked();
  await min.fill('0.5'); await min.press('Tab');
  await max.fill('2'); await max.press('Tab');
  const g = await forestGeometry(page);
  expect(g.min).toBeGreaterThanOrEqual(g.left - 0.5);
  expect(g.max).toBeLessThanOrEqual(g.right + 0.5);
  expect(await page.locator('#forest .forest-arrow').count()).toBeGreaterThan(0);
  // Gupta (0/25 v 3/25, OR 0.126) lies below 0.5: its estimate is named at the edge instead of vanishing.
  expect(await page.locator('#forest text.forest-offscale').allTextContents()).toContain('◄ 0.126');
  expect(await page.locator('#forest .forest-tick-label').allTextContents()).toEqual(['0.5', '1', '2']);
  expect((await cellsOf(page.locator('#pooled-body tr')))[0][1]).toBe('0.933'); // numbers do not move with the axis
  await log.uncheck();
  await expect(page.locator('#forest .forest-axis-label')).toHaveText('Odds ratio; dashed line: no difference');
  expect(await page.locator('#forest .forest-tick-label').allTextContents()).toEqual(['0.5', '1', '1.5', '2']);
  const g2 = await forestGeometry(page);
  expect(g2.min).toBeGreaterThanOrEqual(g2.left - 0.5);
  expect(g2.max).toBeLessThanOrEqual(g2.right + 0.5);
  await min.fill('3'); await min.press('Tab');
  await expect(page.locator('#alm-axis-mount [data-error]')).toContainText('min must be < max');
  await page.locator('#measure').selectOption('RD');
  await expect(min).toHaveValue('');
  await expect(log).toBeDisabled();
  await expect(log).not.toBeChecked();
  await expect(page.locator('#forest .forest-axis-label')).toHaveText('Risk difference; dashed line: no difference');
  await expect(page.locator('#forest text.forest-offscale')).toHaveCount(0);
  await expect(page.locator('#forest rect')).toHaveCount(21);
});

test('forest plot: a long study label is not cut off at the left edge and does not run into the plot', async ({ page }) => {
  await open(page);
  await enter(page, 'Okafor Lindqvist and Brennan (2021) sample 2, 3, 500, 8, 500\nB, 1, 200, 5, 200');
  const g = await forestGeometry(page);
  const label = g.labels.find(l => /Okafor/.test(l.text));
  expect(label.text).toContain('Okafor Lindqvist and Brennan (2021) sample 2');
  expect(label.x).toBeGreaterThanOrEqual(0);
  expect(label.right).toBeLessThanOrEqual(g.left);
  const long = 'A very long registry name that goes on well past any reasonable column width (2019-2024)';
  await enter(page, `${long}, 3, 500, 8, 500\nB, 1, 200, 5, 200`);
  const g2 = await forestGeometry(page);
  expect(g2.labels.find(l => /A very long/.test(l.text)).x).toBeGreaterThanOrEqual(0);
  await expect(page.locator('#forest title').first()).toHaveText(long);
  await expect(page.locator('#per-body tr').first().locator('td').first()).toHaveText(long);
});

test('editing the data marks the results out of date until Run; the measure selector re-runs at once', async ({ page }) => {
  await open(page);
  await page.locator('#src').fill(NIEL);
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await expect(page.locator('#analysis-status')).toBeHidden();
  await expect(page.locator('#per-body tr')).toHaveCount(5);
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-stale')).toBeHidden();
  await expect(page.locator('#analysis-status')).toBeVisible();
  await expect(page.locator('#per-body tr')).toHaveCount(18);
  await page.locator('#src').fill(SMALL);
  await page.locator('#measure').selectOption('RR');
  await expect(page.locator('#analysis-stale')).toBeHidden();
  await expect(page.locator('#per-body tr')).toHaveCount(3);
  await expect(page.locator('#pooled-body tr').first()).toContainText('MH RR');
});

test('cross-tool actions and keyboard: bus payload is the per-study effect; main controls work without a mouse', async ({ page }) => {
  await open(page);
  await enter(page, NIEL);
  await page.locator('#btn-bus-save').click();
  const bus = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')));
  expect(bus.studies).toHaveLength(18);
  // escalc(measure = "OR"): Bach yi = log(0.1404) = -1.9636, sqrt(vi) = 1.5176
  expect(bus.studies[0].label).toBe('Bach');
  expect(Math.exp(bus.studies[0].est)).toBeCloseTo(0.1404, 4);
  expect(bus.studies[0].se).toBeCloseTo(1.5176, 3);
  await page.locator('#btn-truthcert-key').click();
  await expect(page.locator('#truthcert-overlay')).toBeVisible();
  await page.locator('#truthcert-overlay').getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('#truthcert-overlay')).toHaveCount(0);
  // Keyboard: measure -> example button -> data -> Run.
  await page.locator('#measure').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-example')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#per-body tr')).toHaveCount(21);
  await page.keyboard.press('Tab');
  await expect(page.locator('#src')).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(SMALL);
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-run')).toBeFocused();
  await page.keyboard.press('Enter');
  expect((await cellsOf(page.locator('#pooled-body tr')))[0]).toEqual(SMALL_POOLED);
});

test('no page errors or uncaught exceptions while every control is used', async ({ page }) => {
  test.setTimeout(600_000);   // every control and every download in one test; WebKit in CI needs more than the suite's 120 s
  const errors = errorsOf(page);
  page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  await open(page);
  await enter(page, NIEL + '\n<b>x</b>, 1, 20, 2, 20');
  const min = page.locator('#alm-axis-mount input[data-edge=min]'), max = page.locator('#alm-axis-mount input[data-edge=max]'), log = page.locator('#alm-axis-mount input[data-edge=log]');
  for (const m of ['RR', 'RD', 'OR']) {
    await page.locator('#measure').selectOption(m);
    await page.locator('#btn-loo').click();
    await page.locator('#loo-only-flagged').check();
    await page.locator('#loo-only-flagged').uncheck();
    await download(page, page.locator('#btn-loo-csv'));
    for (const tau of ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'HS', 'EB']) for (const ci of ['classic', 'HK']) {
      await page.locator('#mhre-tau').selectOption(tau); await page.locator('#mhre-ci').selectOption(ci); await page.locator('#mhre-run').click();
    }
    await download(page, page.locator('#mhre-csv'));
    await download(page, page.locator('#btn-r-script'));
    for (const action of ['json', 'csv', 'md', 'report-md', 'report-txt']) await download(page, exportBtn(page, action));
    for (const [a, b] of [['0.2', '5'], ['5', '0.2'], ['-1', '1'], ['0', '0'], ['', '']]) { await min.fill(a); await min.press('Tab'); await max.fill(b); await max.press('Tab'); }
  }
  await log.uncheck(); await log.check();
  await page.getByRole('button', { name: 'Select none' }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.locator('#alm-csv-mount summary').click();
  await page.locator('#alm-csv-mount textarea').fill('nonsense');
  await page.locator('#alm-csv-mount button[data-action=parse-paste]').click();
  await page.locator('#btn-bus-save').click();
  await page.locator('#btn-example').click();
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=confirm]').click();
  await page.locator('#btn-loo').click();
  await page.locator('#mhre-run').click();
  await page.locator('#btn-r-script').click();
  for (const action of ['json', 'csv', 'md', 'report-md', 'report-txt']) await exportBtn(page, action).click(); // nothing to export
  await enter(page, 'A, 0, 10, 0, 10\nB, 10, 10, 10, 10\nC, 0, 10, 10, 10');
  for (const m of ['RR', 'RD', 'OR']) { await page.locator('#measure').selectOption(m); await page.locator('#btn-loo').click(); await page.locator('#mhre-run').click(); }
  await expect(page.locator('#per-body b')).toHaveCount(0);
  expect(errors).toEqual([]);
});
