// cumulative-subgroup end-to-end workflow suite: every control a user can touch, driven only by real user events
// (typing, clicks, keyboard, selects, checkboxes, file inputs) in the served page, with every download read back and
// compared with what the page shows. No validation hooks (__almCumSubValidation*, __almLoad, _almLastCumSub) are
// called here.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs.
//
// Reference numbers are R values for dat.bcg (metadat; 13 trials, log risk ratios from escalc(measure = "RR"),
// yi and sqrt(vi) rounded to 6 decimals as pasted below, year, allocation as the subgroup), computed with
// metafor 4.8-0 and meta 8.3-0 in the repo's webR (R 4.5.1). Each constant names the call that made it.
import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = '/cumulative-subgroup/index.html';
const BCG_ROWS = [
  ['Aronson 1948', -0.889311, 0.5706, 1948, 'random'], ['Ferguson & Simes 1949', -1.585389, 0.441114, 1949, 'random'],
  ['Rosenthal et al 1960', -1.348073, 0.64449, 1960, 'random'], ['Hart & Sutherland 1977', -1.441551, 0.141457, 1977, 'random'],
  ['Frimodt-Moller et al 1973', -0.217547, 0.226297, 1973, 'alternate'], ['Stein & Aronson 1953', -0.786116, 0.0831, 1953, 'alternate'],
  ['Vandiviere et al 1973', -1.620898, 0.472247, 1973, 'random'], ['TPT Madras 1980', 0.011952, 0.062941, 1980, 'random'],
  ['Coetzee & Berjak 1968', -0.469418, 0.237559, 1968, 'random'], ['Rosenthal et al 1961', -1.371345, 0.270231, 1961, 'systematic'],
  ['Comstock et al 1974', -0.339359, 0.11141, 1974, 'systematic'], ['Comstock & Webster 1969', 0.445913, 0.72973, 1969, 'systematic'],
  ['Comstock et al 1976', -0.017314, 0.267217, 1976, 'systematic']];
const BCG = BCG_ROWS.map(r => r.join(', ')).join('\n');
// order(year), ties in row order: the order of entry of the cumulative view, metafor cumul(order = year) and meta metacum(sortvar = year)
const BY_YEAR = ['Aronson 1948', 'Ferguson & Simes 1949', 'Stein & Aronson 1953', 'Rosenthal et al 1960', 'Rosenthal et al 1961', 'Coetzee & Berjak 1968',
  'Comstock & Webster 1969', 'Frimodt-Moller et al 1973', 'Vandiviere et al 1973', 'Comstock et al 1974', 'Comstock et al 1976', 'Hart & Sutherland 1977', 'TPT Madras 1980'];

// R: res <- rma(yi, sei = sei, method = "PM", control = list(tol = 1e-12)); cu <- cumul(res, order = year)
const R_PM_CUM = { // cu$estimate, cu$ci.lb, cu$ci.ub, cu$tau2 (steps 1..13)
  est: [-0.889311, -1.325002960954, -0.944445573424, -0.912631461838, -1.037374035376, -0.958429477198, -0.904660147937, -0.790799501007, -0.868954100643, -0.790618671084, -0.712840692448, -0.795416322691, -0.714968267094],
  lb: [-2.00766644958, -2.00900871013, -1.36669555646, -1.21792730584, -1.34399494185, -1.29530886745, -1.32263267837, -1.19832815663, -1.2710550486, -1.16143275828, -1.07969138001, -1.15334512146, -1.06951038581],
  ub: [0.229044449579, -0.640997211782, -0.522195590385, -0.60733561784, -0.730753128902, -0.621550086947, -0.4866876175, -0.383270845383, -0.466853152682, -0.419804583888, -0.345990004891, -0.437487523923, -0.360426148373],
  tau2: [0, 0, 0.0596853366161, 0.0248091249142, 0.0374663474826, 0.0786227814354, 0.1710357711448, 0.2084340444039, 0.2304646168076, 0.2297728576185, 0.2598462600198, 0.2840953115405, 0.3180682762311],
};
// R: m <- metagen(yi, sei, subgroup = alloc, method.tau = "PM", tau.common = FALSE, method.random.ci = "classic", control = list(tol = 1e-12))
//    m$TE.random.w, m$lower.random.w, m$upper.random.w (3 decimals, as the plot prints); m$Q.b.random, m$pval.Q.b.random
const R_PM_SUB = { alternate: '-0.541 [-1.093, 0.011]', random: '-0.958 [-1.458, -0.457]', systematic: '-0.423 [-1.138, 0.292]', Qb: 1.91728689478, pQb: 0.383412652784 };
// R: res$beta -/+ qt(.975, 12) * sqrt(res$se^2 + res$tau2) for the PM fit above (the page's t(k-1) prediction interval)
const R_PM_PI = [-2.00542569187, 0.575489157687];
// R: mc <- metacum(metagen(yi, sei, method.tau = "REML", method.random.ci = "HK", common = FALSE, prediction = TRUE), sortvar = year)
//    step 13: mc$TE, mc$lower, mc$upper, mc$tau2, mc$lower.predict, mc$upper.predict, mc$pval; cumul(rma(..., "REML", test = "knha"))$I2; rma QE
const R_REML_HK_13 = { est: -0.714532, lo: -1.10844, hi: -0.320621, tau2: 0.313243, piLo: -1.99534, piHi: 0.566277, p: 0.00192001, I2tau: 92.2214, Q: 152.232954122 };
// R: m <- metagen(yi, sei, subgroup = alloc, method.tau = "REML", tau.common = TRUE, method.random.ci = "HK", control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000))
//    by subgroup name: m$TE.random.w, m$seTE.random.w, m$lower.random.w, m$upper.random.w; m$Q.b.random, m$pval.Q.b.random; m$tau2.resid
//    r <- rma(yi, vi, mods = ~ factor(alloc), method = "REML", test = "knha", control = same): r$QM (F), r$QMp, r$QE
const R_SGT = { alternate: [-0.517956, 0.283827, -4.12432, 3.08841], random: [-0.965774, 0.253995, -1.58728, -0.344271], systematic: [-0.428918, 0.362485, -1.58251, 0.724672],
  Qb: 2.06439, pQb: 0.356224, tau2: 0.361504, F: 0.96622, pF: 0.413384, QE: 132.367 };
// R, studies 1..6 by year, method = "ML", test = "knha": the likelihood has two maxima.
//   rma(yi[j], sei = sei[j], method = "ML", test = "knha")                                      -> tau2 1.83e-06, estimate -0.829904, logLik -3.553996
//   rma(..., control = list(tau2.init = 0.059646853))  (the panel's tau2 as the start)          -> tau2 0.059647, estimate -0.943798 [-1.377292, -0.510304], logLik -3.368637
const R_ML_STEP6 = { default_est: -0.829904, est: -0.943798, lo: -1.377292, hi: -0.510304, tau2: 0.059647 };

async function open(page) {
  await page.goto(APP);
  await expect(page.locator('#svg-host svg')).toBeVisible();
  await expect(page.locator('#alm-export-mount button[data-action=csv]')).toBeVisible();
}
async function enter(page, text) { await page.locator('#f-data').fill(text); }
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  const buf = readFileSync(await d.path());
  return { name: d.suggestedFilename(), buf, text: buf.toString('utf8') };
}
async function noDownload(page, locator) {
  let got = false; const on = () => { got = true; };
  page.on('download', on); await locator.click(); await page.waitForTimeout(400); page.off('download', on);
  return !got;
}
// For the final sweep: click a download button and wait for its file, without failing the sweep when a slow machine
// delays an image conversion (each download is verified by its own test above).
async function clickDownload(page, locator) {
  await Promise.all([page.waitForEvent('download', { timeout: 20_000 }).catch(() => null), locator.click()]);
}
const card = (page, label) => page.locator('#stats-wrap .stat').filter({ has: page.locator('.k', { hasText: label }) }).locator('.v');
const banner = page => page.locator('#warn-banner');
const exportBtn = (page, action) => page.locator(`#alm-export-mount button[data-action="${action}"]`);
const quotedCsv = text => { const rows = text.trim().split('\r\n').map(l => l.slice(1, -1).split('","')); return rows.slice(1).map(r => Object.fromEntries(rows[0].map((h, i) => [h, r[i]]))); };
const close = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
function tmpFile(name, content) { const p = join(mkdtempSync(join(tmpdir(), 'cumsub-e2e-')), name); writeFileSync(p, content); return p; }

test.describe.configure({ timeout: 120_000 });

test('cumulative view on dat.bcg: cards, plot and every results export carry the metafor PM numbers, ordered by year', async ({ page }) => {
  await open(page);
  await enter(page, BCG);
  await expect(page.locator('#preview-heading')).toHaveText('Cumulative meta-analysis');
  await expect(card(page, 'k')).toHaveText('13');
  await expect(card(page, 'Final pooled')).toHaveText('-0.715 [-1.070, -0.360]');
  await expect(card(page, 'Final τ²')).toHaveText('0.3181');
  await expect(banner(page)).toBeHidden();
  const svg = page.locator('#svg-host svg');
  await expect(svg.locator('circle')).toHaveCount(13);
  await expect(svg.locator('text.cum-step-label')).toHaveText(BY_YEAR.map((l, i) => `+ ${l} (${BCG_ROWS.find(r => r[0] === l)[3]})`));
  await expect(svg.locator('text.cum-axis-title')).toHaveText(['Cumulative study count', 'Pooled effect (95% CI)']);

  const json = await download(page, exportBtn(page, 'json'));
  expect(json.name).toBe('cumsub-results.json');
  const r = JSON.parse(json.text);
  expect(r).toMatchObject({ view: 'cumulative', k: 13 });
  expect(r.series.map(s => s.label)).toEqual(BY_YEAR);
  r.series.forEach((s, i) => {
    expect(close(s.mu, R_PM_CUM.est[i], 1e-9), `estimate step ${i + 1}`).toBe(true);
    expect(close(s.lo, R_PM_CUM.lb[i], 1e-9), `ci.lb step ${i + 1}`).toBe(true);
    expect(close(s.hi, R_PM_CUM.ub[i], 1e-9), `ci.ub step ${i + 1}`).toBe(true);
    expect(close(s.tau2, R_PM_CUM.tau2[i], 1e-6), `tau2 step ${i + 1}`).toBe(true);
  });
  // the exported final values are the ones on the cards
  expect(`${r.mu_final.toFixed(3)} [${r.lo_final.toFixed(3)}, ${r.hi_final.toFixed(3)}]`).toBe('-0.715 [-1.070, -0.360]');
  expect(r.tau2_final.toFixed(4)).toBe('0.3181');

  const csv = await download(page, exportBtn(page, 'csv'));
  expect(csv.name).toBe('cumsub-results.csv');
  expect(csv.text).toContain('k,13');
  expect(csv.text).toContain('mu_final,' + r.mu_final);
  expect(csv.text).toContain('tau2_final,' + r.tau2_final);
  const md = await download(page, exportBtn(page, 'md'));
  expect(md.text).toMatch(new RegExp('\\| mu_final\\s+\\| ' + String(r.mu_final).replace(/[.-]/g, '\\$&')));
  for (const [action, name, head] of [['report-md', 'cumsub-results-report.md', '## Results'], ['report-txt', 'cumsub-results-report.txt', 'RESULTS']]) {
    const rep = await download(page, exportBtn(page, action));
    expect(rep.name).toBe(name);
    expect(rep.text).toContain('Paule-Mandel');
    expect(rep.text).toContain(head);
    expect(rep.text).toContain(String(r.lo_final));
    expect(rep.text).toContain('TPT Madras 1980');
  }
});

test('subgroup view on dat.bcg: subgroup estimates, Q between subgroups and prediction interval equal meta::metagen; exports agree', async ({ page }) => {
  await open(page);
  await enter(page, BCG);
  await page.locator('#f-view').selectOption('subgroup');
  await expect(page.locator('#preview-heading')).toHaveText('Subgroup analysis');
  await expect(card(page, 'Groups')).toHaveText('3');
  await expect(card(page, 'Overall pooled')).toHaveText('-0.715 [-1.070, -0.360]');
  await expect(card(page, '95% prediction interval')).toHaveText(`[${R_PM_PI[0].toFixed(3)}, ${R_PM_PI[1].toFixed(3)}]`);
  await expect(card(page, 'Q_bw (df=2)')).toHaveText(`${R_PM_SUB.Qb.toFixed(2)}, p=${R_PM_SUB.pQb.toFixed(3)}`);
  const texts = await page.locator('#svg-host svg text').allTextContents();
  for (const [g, k] of [['alternate', 2], ['random', 7], ['systematic', 4]]) {
    const i = texts.indexOf(`${g} (k=${k})`);
    expect(i, g).toBeGreaterThan(-1);
    expect(texts[i + 1]).toBe(R_PM_SUB[g]);
  }
  expect(texts).toContain('All (k=13)');
  expect(texts).toContain('Pooled [95% CI]');
  expect(texts.at(-1)).toBe('Between-subgroup Q = 1.92 (df=2), p = 0.383   |   I² diff = 0.0%');
  await expect(page.locator('#svg-host svg rect[fill="#2c5e8a"]')).toHaveCount(3);

  const r = JSON.parse((await download(page, exportBtn(page, 'json'))).text);
  expect(r).toMatchObject({ view: 'subgroup', k: 13, groups: 3, df_bw: 2 });
  expect(close(r.Q_bw, R_PM_SUB.Qb, 1e-9)).toBe(true);
  expect(close(r.pQ, R_PM_SUB.pQb, 1e-9)).toBe(true);
  expect(close(r.overall_pi_lo, R_PM_PI[0], 1e-9) && close(r.overall_pi_hi, R_PM_PI[1], 1e-9)).toBe(true);
  const csv = (await download(page, exportBtn(page, 'csv'))).text;
  expect(csv).toContain('view,subgroup');
  expect(csv).toContain('Q_bw,' + r.Q_bw);
});

test('Export R script: both views write the studies on screen and the metafor calls for the Paule-Mandel analysis', async ({ page }) => {
  await open(page);
  await enter(page, BCG);
  let r = await download(page, page.locator('#btn-rscript'));
  expect(r.name).toBe('cumsub-validate.R');
  expect(r.text).toContain('yi <- c(' + BCG_ROWS.map(x => x[1]).join(', ') + ')');
  expect(r.text).toContain('se <- c(' + BCG_ROWS.map(x => x[2]).join(', ') + ')');
  expect(r.text).toContain('year <- c(' + BCG_ROWS.map(x => x[3]).join(', ') + ')');
  expect(r.text).toContain('"Ferguson & Simes 1949"');
  expect(r.text).toContain('res <- rma(yi, sei = se, method = "PM", control=list(tol=1e-12), slab = labels)');
  expect(r.text).toContain('cum <- cumul(res, order = year)');   // run in webR: prints the 13 steps of R_PM_CUM
  await page.locator('#f-view').selectOption('subgroup');
  r = await download(page, page.locator('#btn-rscript'));
  expect(r.text).toContain('grp <- c(' + BCG_ROWS.map(x => JSON.stringify(x[4])).join(', ') + ')');
  expect(r.text).toContain('method="PM"');
  expect(r.text).toContain('between <- rma(mu, vi=vars, method="FE")');   // run in webR: Q_bw 1.9172869, p 0.3834127
  // a parser note travels with the script
  await enter(page, BCG + '\nSmith, 2020, 0.22, 0.11');
  await expect(banner(page)).toContainText('the estimate looks like a year');
  r = await download(page, page.locator('#btn-rscript'));
  expect(r.text).toContain('# Input notes: check these rows before using this analysis.');
  expect(r.text).toMatch(/# Line 14: read as est 2020/);
});

test('plot downloads: SVG holds the title and one mark per study; PNG and PDF are real files; the title names the file', async ({ page }) => {
  await open(page);
  await enter(page, BCG);
  await page.locator('#f-title').fill('BCG trials by year');
  const own = await download(page, page.locator('#btn-svg'));
  expect(own.name).toBe('cumsub-bcg-trials-by-year.svg');
  expect(own.text).toContain('>BCG trials by year</text>');
  expect((own.text.match(/<circle /g) || []).length).toBe(13);
  expect(own.text).toContain('+ TPT Madras 1980 (1980)');
  const png = await download(page, page.locator('#btn-png'));
  expect(png.name).toBe('cumsub-bcg-trials-by-year.png');
  expect(png.buf.subarray(1, 4).toString()).toBe('PNG');
  const chart = page.locator('#alm-chart-mount');
  const svg2 = await download(page, chart.locator('button[data-fmt=svg]'));
  expect(svg2.name).toBe('cumsub-plot.svg');
  expect((svg2.text.match(/<circle /g) || []).length).toBe(13);
  expect((await download(page, chart.locator('button[data-fmt=png]'))).buf.subarray(1, 4).toString()).toBe('PNG');
  expect((await download(page, chart.locator('button[data-fmt=pdf]'))).buf.subarray(0, 5).toString()).toBe('%PDF-');
  // subgroup plot: one square per subgroup and the numbers shown on screen
  await page.locator('#f-view').selectOption('subgroup');
  const sub = await download(page, page.locator('#btn-svg'));
  expect((sub.text.match(/fill="#2c5e8a"/g) || []).length).toBe(3);
  expect(sub.text).toContain(R_PM_SUB.random);
});

test('save and restore: Download JSON then Import JSON, the share link, Reset and Undo', async ({ page, context }) => {
  await open(page);
  await enter(page, BCG);
  await page.locator('#f-view').selectOption('subgroup');
  await page.locator('#f-title').fill('BCG <by> "allocation" & more');
  const state = await download(page, page.locator('#btn-json'));
  expect(state.name).toBe('cumsub-state.json');
  expect(JSON.parse(state.text)).toMatchObject({ _schema: 'cumulative-subgroup-v1', data: BCG, view: 'subgroup', title: 'BCG <by> "allocation" & more' });
  const cards = await page.locator('#stats-wrap').innerText();

  // the address bar carries the state: opening it elsewhere shows the same analysis
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.locator('#f-title')).toHaveValue('BCG <by> "allocation" & more');
  await expect(other.locator('#f-view')).toHaveValue('subgroup');
  expect(await other.locator('#stats-wrap').innerText()).toBe(cards);
  await other.close();

  await page.locator('#btn-reset').click();
  await expect(card(page, 'k')).toHaveText('0');
  await expect(page.locator('#f-data')).toHaveValue('');
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#f-data')).toHaveValue(BCG);
  await page.locator('#btn-reset').click();
  await page.locator('#file-import').setInputFiles(tmpFile('cumsub-state.json', state.text));
  await expect(page.locator('#f-data')).toHaveValue(BCG);
  await expect(page.locator('#f-view')).toHaveValue('subgroup');
  await expect(page.locator('#f-title')).toHaveValue('BCG <by> "allocation" & more');
  expect(await page.locator('#stats-wrap').innerText()).toBe(cards);
});

test('Import JSON refuses a file that is not a saved state (the results JSON, an array, broken JSON) and says so', async ({ page }) => {
  // Fault: the page offers two JSON downloads. Importing the results one changed at most the view, with no message;
  // an unknown "view" left the view selector blank.
  await open(page);
  await enter(page, BCG);
  await page.locator('#f-view').selectOption('subgroup');
  const results = await download(page, exportBtn(page, 'json'));
  await page.locator('#f-view').selectOption('cumulative');
  const cards = await page.locator('#stats-wrap').innerText();
  for (const [name, text] of [['cumsub-results.json', results.text], ['array.json', '[1, 2]'], ['view.json', '{"view":"forest"}']]) {
    await page.locator('#file-import').setInputFiles(tmpFile(name, text));
    await expect(page.getByText('is not a saved state of this page').last(), name).toBeVisible();
    await expect(page.locator('#f-view')).toHaveValue('cumulative');
    await expect(page.locator('#f-data')).toHaveValue(BCG);
    expect(await page.locator('#stats-wrap').innerText()).toBe(cards);
  }
  await page.locator('#file-import').setInputFiles(tmpFile('broken.json', '{not json'));
  await expect(page.getByText('Could not parse JSON').last()).toBeVisible();
  await expect(page.locator('#f-data')).toHaveValue(BCG);
});

test('CSV upload: quoted labels, BOM and CRLF load; pasted CSV and the sample file work; warnings are shown', async ({ page }) => {
  await open(page);
  const input = page.locator('#alm-csv-mount input[type=file]');
  const csv = '﻿label,estimate,SE,year,group\r\n' + BCG_ROWS.map(r => `"${r[0].replace(' ', ', ')}",${r[1]},${r[2]},${r[3]},${r[4]}`).join('\r\n') + '\r\n';
  await input.setInputFiles(tmpFile('bcg.csv', csv));
  await expect(card(page, 'k')).toHaveText('13');
  await expect(card(page, 'Final pooled')).toHaveText('-0.715 [-1.070, -0.360]');
  await expect(page.locator('#f-data')).toHaveValue(/^"Aronson, 1948", -0.889311, 0.5706, 1948, random\n/);
  await expect(banner(page)).toBeHidden();
  await page.locator('#f-view').selectOption('subgroup');
  await expect(card(page, 'Groups')).toHaveText('3');
  // other column names of the same quantities are mapped, and the mapping is shown
  await input.setInputFiles(tmpFile('yi.csv', 'study,yi,sei,year\nA,-0.2,0.1,2001\nB,-0.3,0.12,2002\nC,,0.1,2003\n'));
  await expect(page.locator('#alm-csv-mount [data-section=warnings]')).toContainText('Header "yi" mapped to "estimate"');
  await expect(page.locator('#alm-csv-mount [data-section=warnings]')).toContainText('row 3: missing float');
  await expect(card(page, 'k')).toHaveText('2');
  await expect(banner(page)).toContainText('Line 3: non-numeric est or SE');
  // paste path and the sample file
  await page.locator('#alm-csv-mount textarea').fill('label,estimate,SE\nA,-0.2,0.1\nB,-0.3,0.12\nC,-0.1,0.1');
  await page.locator('#alm-csv-mount button[data-action=parse-paste]').click();
  await expect(card(page, 'k')).toHaveText('3');
  const sample = await download(page, page.locator('#alm-csv-mount button[data-action=sample]'));
  expect(sample.text).toBe('label,estimate,SE,year,group\nTrial A,-0.30,0.14,2015,Low-risk');
  await input.setInputFiles(tmpFile('sample.csv', sample.text));
  await expect(page.locator('#f-data')).toHaveValue('Trial A, -0.3, 0.14, 2015, Low-risk');
  await expect(card(page, 'k')).toHaveText('1');
});

test('CSV upload that cannot be read keeps the studies on the page and says why (semicolons, tabs, variances, empty file)', async ({ page }) => {
  // Fault: a rejected file said "nothing was loaded" but emptied the data box; a semicolon- or tab-separated file was
  // "loaded" as rows of empty cells (", , ").
  await open(page);
  await enter(page, BCG);
  const input = page.locator('#alm-csv-mount input[type=file]');
  const warn = page.locator('#alm-csv-mount [data-section=warnings]');
  for (const [name, text, message] of [
    ['semicolon.csv', 'label;estimate;SE\nA;-0.2;0.1\nB;-0.3;0.12\n', 'no row has both an estimate and an SE'],
    ['tabs.csv', 'label\testimate\tSE\nA\t-0.2\t0.1\nB\t-0.3\t0.12\n', 'no row has both an estimate and an SE'],
    ['decimal-comma.csv', 'label;estimate;SE\nA;-0,2;0,1\nB;-0,3;0,12\n', 'CSV rejected: row 1 has more cells than the header'],
    ['variances.csv', 'study,yi,vi\nA,-0.2,0.01\nB,-0.3,0.0144\n', 'CSV rejected: header "vi" is not the "SE" column'],
    ['empty.csv', '', 'empty CSV'],
  ]) {
    await input.setInputFiles(tmpFile(name, text));
    await expect(warn, name).toContainText(message);
    await expect(warn, name).toContainText('the studies already on the page were kept');
    await expect(page.locator('#f-data'), name).toHaveValue(BCG);
    await expect(card(page, 'k'), name).toHaveText('13');
  }
});

test('decimal commas, semicolons, a Unicode minus and thousands separators are never pooled silently', async ({ page }) => {
  // Fault: "Trial A, -0,22, 0,14" (and the same row pasted from a spreadsheet with tabs) was read as estimate -0, SE 22
  // with no note: k = 3, pooled 0.000 [-24.765, 24.765].
  await open(page);
  await enter(page, 'Trial A, -0,22, 0,14\nTrial B, -0,30, 0,12\nTrial C, -0,18, 0,10');
  await expect(banner(page)).toContainText('Line 1: "-0,22" looks like a number written with a decimal comma');
  await expect(banner(page)).toContainText('read as est -0, SE 22');
  await expect(banner(page).locator('li')).toHaveCount(3);
  await enter(page, 'A\t-0,22\t0,14\nB\t-0,30\t0,12\nC\t-0,18\t0,10');
  await expect(banner(page)).toContainText('Line 3: "-0,18" looks like a number written with a decimal comma');
  // the note travels with the exports
  const r = JSON.parse((await download(page, exportBtn(page, 'json'))).text);
  expect(r.input_warnings.join(' ')).toContain('decimal comma');
  // the same numbers written with points: no note, and the right answer
  await enter(page, 'Trial A, -0.22, 0.14\nTrial B, -0.30, 0.12\nTrial C, -0.18, 0.10');
  await expect(banner(page)).toBeHidden();
  await expect(card(page, 'Final pooled')).toHaveText('-0.227 [-0.359, -0.095]');
  // integer cells written without spaces are ordinary CSV, not decimal commas
  await enter(page, 'A,1,2,2001,G1\nB,2,1,2002,G2\nC,3,2,2003,G1');
  await expect(banner(page)).toBeHidden();
  // semicolon-separated rows are refused on their line; with decimal commas the misread is named
  await enter(page, 'A; -0.22; 0.14\nB; -0.30; 0.12');
  await expect(card(page, 'k')).toHaveText('0');
  await expect(banner(page)).toContainText('Line 1: <3 columns');
  await enter(page, 'A;-0,22;0,14\nB;-0,30;0,12');
  await expect(banner(page)).toContainText('decimal comma');
  // U+2212 minus: the row is skipped and named; a thousands separator is named
  await enter(page, 'A, −0.22, 0.14\nB, -0.30, 0.12\nC, -0.1, 0.1');
  await expect(card(page, 'k')).toHaveText('2');
  await expect(banner(page)).toContainText('Line 1: non-numeric est or SE');
  await enter(page, 'A, -0.22, 0.14\nB, 1,234.5, 0.12\nC, -0.1, 0.1');
  await expect(banner(page)).toContainText('Line 2: 4 fields where most rows have 3; read as est 1, SE 234.5');
  // BOM, CRLF, a header row, non-breaking spaces and a trailing comma are read without a note
  await enter(page, '﻿label,est,se\r\nA, -0.22, 0.14\r\nB,-0.3,0.12,\r\n');
  await expect(card(page, 'k')).toHaveText('2');
  await expect(card(page, 'Final pooled')).toHaveText('-0.266 [-0.445, -0.088]');
  await expect(banner(page)).toBeHidden();
});

test('edge cases: one study, zero or negative SE, duplicates, missing groups; a failed computation never leaves the previous result', async ({ page }) => {
  await open(page);
  await enter(page, 'A, -0.22, 0.14');
  await expect(card(page, 'k')).toHaveText('1');
  await expect(page.locator('#svg-host svg')).toContainText('Need ≥2 studies.');
  await expect(page.locator('#stats-wrap .stat')).toHaveCount(1);
  await enter(page, 'A, -0.22, 0.14\nB, 0.3, 0\nC, 0.3, -1\n\n\nA, -0.22, 0.14');
  await expect(card(page, 'k')).toHaveText('2');
  await expect(banner(page).locator('li')).toHaveText(['Line 2: SE≤0', 'Line 3: SE≤0']);
  await expect(card(page, 'Final pooled')).toHaveText('-0.220 [-0.414, -0.026]');
  // subgroup view: without groups it is refused; rows without a group form "(ungrouped)"
  await page.locator('#f-view').selectOption('subgroup');
  await expect(banner(page)).toContainText('No group column detected');
  await expect(page.locator('#stats-wrap .stat')).toHaveCount(1);
  await enter(page, 'A, -0.2, 0.1, 2001, X\nB, -0.3, 0.1, 2002, X\nC, -0.1, 0.1, 2003,\nD, 0.1, 0.1, 2004, Y');
  await expect(card(page, 'Groups')).toHaveText('3');
  await expect(page.locator('#svg-host svg')).toContainText('(ungrouped) (k=1)');
  await page.locator('#f-view').selectOption('cumulative');
  // Fault: an input the Paule-Mandel solver cannot handle threw inside the render, and the cards, plot and exports of
  // the PREVIOUS input stayed on screen under the new data.
  await enter(page, BCG);
  await expect(card(page, 'k')).toHaveText('13');
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await enter(page, 'A, 1e200, 1\nB, 2, 1\nC, 3, 1');
  await expect(card(page, 'k')).toHaveText('3');
  await expect(page.locator('#stats-wrap .stat')).toHaveCount(1);
  await expect(banner(page)).toContainText('The analysis could not be computed for this input');
  await expect(page.locator('#svg-host svg circle')).toHaveCount(0);
  expect(await noDownload(page, exportBtn(page, 'csv'))).toBe(true);
  expect(errors).toEqual([]);
});

test('"Clear all" empties the page after confirmation, Cancel keeps it, and Undo brings the studies back', async ({ page }) => {
  // Fault: confirming "Clear all data?" left the data, the view and the title exactly as they were.
  await open(page);
  await enter(page, BCG);
  await page.locator('#f-title').fill('BCG');
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=cancel]').click();
  await expect(page.locator('#f-data')).toHaveValue(BCG);
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=confirm]').click();
  await expect(page.locator('#f-data')).toHaveValue('');
  await expect(page.locator('#f-title')).toHaveValue('');
  await expect(card(page, 'k')).toHaveText('0');
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#f-data')).toHaveValue(BCG);
  await expect(page.locator('#f-title')).toHaveValue('BCG');
  await expect(card(page, 'k')).toHaveText('13');
});

test('with no result on screen every export button says so and downloads nothing', async ({ page }) => {
  // Fault: with fewer than 2 studies (or a subgroup view without groups) CSV, Data (.md) and both reports threw a
  // TypeError and did nothing, and JSON downloaded a file holding the word null.
  await open(page);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await enter(page, 'A, -0.22, 0.14');
  for (const action of ['report-md', 'report-txt', 'json', 'csv', 'md']) {
    expect(await noDownload(page, exportBtn(page, action)), action).toBe(true);
    await expect(page.getByText('No results to export').last()).toBeVisible();
  }
  for (const id of ['#btn-svg', '#btn-png']) {
    expect(await noDownload(page, page.locator(id)), id).toBe(true);
    await expect(page.getByText('No plot to export.').last()).toBeVisible();
  }
  expect(errors).toEqual([]);
  // with a result again, the same button downloads it
  await enter(page, BCG);
  expect((await download(page, exportBtn(page, 'csv'))).text).toContain('k,13');
});

test('the address bar never keeps an earlier analysis: a data set too long for a link clears it, and a reload shows the data typed last', async ({ page }) => {
  // Fault: past about 70 rows the state no longer fits the link; the link silently stayed at the previous analysis,
  // and on reload that old link replaced the studies the user had entered.
  await open(page);
  await enter(page, BCG);
  await expect.poll(() => page.evaluate(() => location.hash.length)).toBeGreaterThan(100);
  const big = Array.from({ length: 150 }, (_, i) => `Study number ${i + 1}, ${(0.1 + i / 1000).toFixed(3)}, 0.${10 + i % 50}, ${1990 + i % 30}, G${i % 3}`).join('\n');
  await enter(page, big);
  await expect(card(page, 'k')).toHaveText('150');
  await expect.poll(() => page.evaluate(() => location.hash.replace('#', ''))).toBe('');
  await page.reload();
  await expect(card(page, 'k')).toHaveText('150');
  await expect(page.locator('#f-data')).toHaveValue(big);
  // a plot of 150 steps: every study has its mark and its key row
  await expect(page.locator('#svg-host svg circle')).toHaveCount(150);
  await expect(page.locator('#svg-host svg text.cum-step-label')).toHaveCount(150);
});

test('effect-axis limits: applied to both plots; limits that cut marks off clip them to the plot and say so; a reversed pair is refused', async ({ page }) => {
  await open(page);
  await enter(page, BCG);
  const min = page.locator('#alm-axis-mount input[data-edge=min]'), max = page.locator('#alm-axis-mount input[data-edge=max]');
  const note = page.locator('#alm-axis-mount [data-error]');
  await expect(page.locator('#alm-axis-mount input[data-edge=log]')).toBeDisabled();
  // wider than the data: ticks follow, nothing is hidden, no note
  await min.fill('-3'); await min.press('Tab'); await max.fill('1'); await max.press('Tab');
  await expect(page.locator('#svg-host svg text.cum-tick').first()).toHaveText('-3.00');
  await expect(note).toHaveText('');
  // Fault: narrower than the data. The band, line and points were drawn over the tick numbers, the title and the
  // step key (and, in the subgroup plot, the CI lines ran through the subgroup names and squares landed on the
  // numbers), with no notice that anything lay outside the axis.
  await min.fill('-1'); await min.press('Tab'); await max.fill('-0.8'); await max.press('Tab');
  await expect(note).toContainText('Effect axis limits hide part of the plot');
  await expect(note).toContainText('of 13 intervals');
  const clipped = page.locator('#svg-host svg g[clip-path]');
  await expect(clipped.locator('circle')).toHaveCount(13);
  await expect(clipped.locator('polygon')).toHaveCount(1);
  await expect(page.locator('#svg-host svg clipPath rect')).toHaveAttribute('width', '510');
  await expect(card(page, 'Final pooled')).toHaveText('-0.715 [-1.070, -0.360]');   // results are unchanged
  await page.locator('#f-view').selectOption('subgroup');
  await expect(note).toContainText('Effect axis limits hide part of the plot');
  await expect(page.locator('#svg-host svg g[clip-path] rect[fill="#2c5e8a"]')).toHaveCount(3);
  await expect(page.locator('#svg-host svg g[clip-path] polygon')).toHaveCount(1);
  expect((await download(page, page.locator('#btn-svg'))).text).toContain('clip-path="url(#');
  // clearing the limits removes the clip and the note
  await min.fill(''); await min.press('Tab'); await max.fill(''); await max.press('Tab');
  await expect(note).toHaveText('');
  await expect(page.locator('#svg-host svg clipPath')).toHaveCount(0);
  // reversed pair: the plot is refused with a reason and no plot export is offered
  await max.fill('-2'); await max.press('Tab'); await min.fill('-1'); await min.press('Tab');
  await expect(note).toHaveText('Effect axis min must be < max');
  await expect(page.locator('#svg-host svg')).toContainText('Plot cannot be displayed: effect-axis limits are invalid.');
  await expect(banner(page)).toContainText('Computed results are retained');
  expect(await noDownload(page, page.locator('#btn-svg'))).toBe(true);
  await expect(card(page, 'Groups')).toHaveText('3');
});

test('cumulative panel: REML with Hartung-Knapp by year equals meta metacum and metafor cumul; CSV and R code match the table; options and data changes clear it', async ({ page }) => {
  await open(page);
  await enter(page, BCG);
  await page.locator('#cme-panel > summary').click();
  await expect(page.locator('#cme-csv')).toBeDisabled();
  await page.locator('#cme-method').selectOption('REML');
  await page.locator('#cme-ci').selectOption('HK');
  await page.locator('#cme-order').selectOption('year');
  await page.locator('#cme-run').click();
  await expect(page.locator('#cme-message')).toContainText('Computed 13 cumulative steps; REML, Hartung-Knapp (t), ordered by year. Final estimate -0.7145 [-1.1084, -0.3206].');
  const rows = page.locator('#cme-steps tbody tr');
  await expect(rows).toHaveCount(13);
  await expect(rows.locator('th')).toHaveText(BY_YEAR.map(l => `${l} (${BCG_ROWS.find(r => r[0] === l)[3]})`));
  const last = (await rows.nth(12).locator('td').allTextContents()).map(Number);
  // k, estimate, SE, CI, p, tau2, I2 (Q), I2 (tau2), Q, Q p, PI: R with its default convergence tolerance agrees to about 1e-5
  expect(last[0]).toBe(13);
  for (const [i, ref] of [[1, R_REML_HK_13.est], [3, R_REML_HK_13.lo], [4, R_REML_HK_13.hi], [5, R_REML_HK_13.p], [6, R_REML_HK_13.tau2], [8, R_REML_HK_13.I2tau], [9, R_REML_HK_13.Q], [11, R_REML_HK_13.piLo], [12, R_REML_HK_13.piHi]])
    expect(Math.abs(last[i] - ref), `column ${i}: ${last[i]} vs R ${ref}`).toBeLessThan(2e-4 * Math.max(1, Math.abs(ref)));
  // k = 1: tau2, I2 and the prediction interval are not estimable
  expect((await rows.nth(0).locator('td').allTextContents()).slice(6, 8)).toEqual(['n/a', 'n/a']);
  const csv = quotedCsv((await download(page, page.locator('#cme-csv'))).text);
  expect(csv).toHaveLength(13);
  expect(csv.map(r => r.label)).toEqual(BY_YEAR);
  expect(csv[12]).toMatchObject({ k: '13', method: 'REML', ci: 'HK', order: 'year', dist: 't', df: '12' });
  expect(Number(csv[12].est).toFixed(4)).toBe('-0.7145');
  expect(Number(csv[12].ci_lo).toFixed(4)).toBe('-1.1084');
  expect(Number(csv[12].pi_hi).toFixed(4)).toBe(last[12].toFixed(4));
  const code = await page.locator('#cme-r').textContent();
  expect(code).toContain('yi    <- c(' + BCG_ROWS.map(x => x[1]).join(', ') + ')');
  expect(code).toContain('method.tau = "REML", method.random.ci = "HK"');
  expect(code).toContain('metacum(m, sortvar = year)');
  expect(code).toContain('rma(yi, sei = sei, slab = study, method = "REML", test = "knha")');
  // Paule-Mandel with Wald equals the cumulative view above
  await page.locator('#cme-method').selectOption('PM');
  await expect(page.locator('#cme-message')).toHaveText('Inputs changed. Run the cumulative meta-analysis to update results.');
  await expect(page.locator('#cme-steps')).toBeHidden();
  await expect(page.locator('#cme-csv')).toBeDisabled();
  await page.locator('#cme-ci').selectOption('classic');
  await page.locator('#cme-order').selectOption('view');
  await page.locator('#cme-run').click();
  await expect(page.locator('#cme-message')).toContainText('PM, Wald (z), ordered by year. Final estimate -0.7150 [-1.0695, -0.3604].');
  // as entered: the last step is the last row; equal effects with Hartung-Knapp is refused
  await page.locator('#cme-order').selectOption('row');
  await page.locator('#cme-run').click();
  await expect(rows.nth(12).locator('th')).toHaveText('Comstock et al 1976 (1976)');
  await page.locator('#cme-method').selectOption('EE'); await page.locator('#cme-ci').selectOption('HK');
  await page.locator('#cme-run').click();
  await expect(page.locator('#cme-message')).toHaveText('Cumulative meta-analysis refused: Hartung-Knapp needs a random-effects model; choose Wald (z) with EE.');
  await page.locator('#cme-ci').selectOption('classic');
  await page.locator('#cme-run').click();
  await expect(page.locator('#cme-message')).toContainText('EE, Wald (z), in entered order. Final estimate -0.4303 [-0.5097, -0.3509].');   // metacum(pooled = "common")
  // a change of the main data clears the panel
  await enter(page, BCG_ROWS.slice(0, 5).map(r => r.join(', ')).join('\n'));
  await expect(page.locator('#cme-message')).toHaveText('Inputs changed. Run the cumulative meta-analysis to update results.');
  await expect(rows).toHaveCount(0);
  for (const m of ['DL', 'ML', 'HE', 'SJ', 'HS', 'EB']) {
    await page.locator('#cme-method').selectOption(m);
    await page.locator('#cme-run').click();
    await expect(page.locator('#cme-message')).toContainText(`Computed 5 cumulative steps; ${m}, Wald (z)`);
  }
});

test('cumulative panel, maximum likelihood: a step whose likelihood has two maxima is named, and the R code restarts R there', async ({ page }) => {
  // Fault: for the first six BCG trials (by year) the ML likelihood has two maxima. The panel reports the higher one
  // (estimate -0.9438, tau2 0.0596; logLik -3.3686), R from its default start stops at the lower (estimate -0.8299,
  // tau2 0; logLik -3.5540), so the R code shown under the table did not reproduce that row, and nothing said so.
  await open(page);
  await enter(page, BCG);
  await page.locator('#cme-panel > summary').click();
  await page.locator('#cme-method').selectOption('ML');
  await page.locator('#cme-ci').selectOption('HK');
  await page.locator('#cme-run').click();
  const cells = (await page.locator('#cme-steps tbody tr').nth(5).locator('td').allTextContents()).map(Number);
  expect(cells[0]).toBe(6);
  for (const [i, ref] of [[1, R_ML_STEP6.est], [3, R_ML_STEP6.lo], [4, R_ML_STEP6.hi], [6, R_ML_STEP6.tau2]])
    expect(Math.abs(cells[i] - ref), `column ${i}: ${cells[i]} vs R (started at the panel's tau2) ${ref}`).toBeLessThan(2e-4);
  expect(Math.abs(cells[1] - R_ML_STEP6.default_est)).toBeGreaterThan(0.1);   // R's default start gives the other maximum
  await expect(page.locator('#cme-message')).toContainText('Step 6, 7: the ML likelihood has two maxima');   // at step 7 R's default start reaches the higher one
  const code = await page.locator('#cme-r').textContent();
  expect(code).toContain('two maxima');
  expect(code).toMatch(/list\(c\(6, 0\.05964\d+\), c\(7, 0\.06343\d+\)\)/);
  expect(code).toContain('control = list(tau2.init = s[2])');
  expect(quotedCsv((await download(page, page.locator('#cme-csv'))).text).map(r => r.lik_maxima)).toEqual(['', '1', '1', '1', '1', '2', '2', '1', '1', '1', '1', '1', '1']);
  // REML on the same data has one maximum at every step: no note, no extra code
  await page.locator('#cme-method').selectOption('REML');
  await page.locator('#cme-run').click();
  await expect(page.locator('#cme-message')).not.toContainText('two maxima');
  expect(await page.locator('#cme-r').textContent()).not.toContain('tau2.init');
});

test('subgroup-difference panel: REML, common tau2, Hartung-Knapp equals meta and metafor; CSV, JSON and R code match; PM separate Wald equals the subgroup view', async ({ page }) => {
  await open(page);
  await enter(page, BCG);
  await page.locator('#sgt-panel > summary').click();
  await page.locator('#sgt-method').selectOption('REML');
  await page.locator('#sgt-tau').selectOption('common');
  await page.locator('#sgt-ci').selectOption('HK');
  await page.locator('#sgt-run').click();
  await expect(page.locator('#sgt-message')).toHaveText('Computed: 3 subgroups, k = 13; REML, common tau squared = 0.3615, Hartung-Knapp.');
  const groups = page.locator('#sgt-groups tbody tr');
  await expect(groups.locator('th')).toHaveText(['alternate', 'random', 'systematic']);
  for (const [i, g] of ['alternate', 'random', 'systematic'].entries()) {
    const c = (await groups.nth(i).locator('td').allTextContents()).map(Number);   // k, tau2, estimate, SE, CI lower, CI upper
    expect(c[0]).toBe({ alternate: 2, random: 7, systematic: 4 }[g]);
    [c[2], c[3], c[4], c[5]].forEach((v, j) => expect(Math.abs(v - R_SGT[g][j]), `${g} ${j}: ${v} vs R ${R_SGT[g][j]}`).toBeLessThan(2e-4));
    expect(Math.abs(c[1] - R_SGT.tau2)).toBeLessThan(2e-4);
  }
  const tests = page.locator('#sgt-tests tbody tr');
  await expect(tests.locator('th')).toHaveText(['Between subgroups, Q (meta Q.b.random, Hartung-Knapp subgroup SEs; chi-square)', 'Moderator test (metafor QM, test = "knha"; F)', 'Residual heterogeneity (metafor QE)']);
  expect((await tests.nth(0).locator('td').allTextContents()).slice(0, 3)).toEqual([R_SGT.Qb.toFixed(4), '2', R_SGT.pQb.toFixed(4)]);
  expect((await tests.nth(1).locator('td').allTextContents()).slice(0, 3)).toEqual([R_SGT.F.toFixed(4), '2, 10', R_SGT.pF.toFixed(4)]);
  expect((await tests.nth(2).locator('td').allTextContents()).slice(0, 2)).toEqual(['132.3674', '10']);

  const csv = quotedCsv((await download(page, page.locator('#sgt-csv'))).text);
  expect(csv.filter(r => r.scope === 'subgroup').map(r => [r.name, r.k])).toEqual([['alternate', '2'], ['random', '7'], ['systematic', '4']]);
  expect(csv.every(r => r.method === 'REML' && r.tau === 'common' && r.ci === 'HK')).toBe(true);
  const bq = csv.find(r => r.scope === 'between_Q'), mf = csv.find(r => r.scope === 'moderator_F');
  expect(Number(bq.statistic).toFixed(4)).toBe(R_SGT.Qb.toFixed(4));
  expect([Number(mf.statistic).toFixed(4), mf.stat_df1, mf.stat_df2]).toEqual([R_SGT.F.toFixed(4), '2', '10']);
  const json = JSON.parse((await download(page, page.locator('#sgt-json'))).text);
  expect(json).toMatchObject({ schema: 'cumsub-subgroup-tests-v1', method: 'REML', tau: 'common', ci: 'HK', k: 13, levels: ['alternate', 'random', 'systematic'] });
  expect(json.studies).toHaveLength(13);
  expect(json.between.Q.toFixed(4)).toBe(R_SGT.Qb.toFixed(4));
  expect(json.groups.map(g => g.est.toFixed(4))).toEqual(await groups.locator('td:nth-child(4)').allTextContents());
  const code = await page.locator('#sgt-r').textContent();
  expect(code).toContain('method.tau = "REML", tau.common = TRUE, method.random.ci = "HK"');
  expect(code).toContain('rma(yi, vi, mods = ~ factor(g), method = "REML", test = "knha", control = ctl)');
  expect(code).toContain('"random", "random", "random", "random", "alternate"');

  // Paule-Mandel, separate tau2, Wald is the subgroup view above (same Q as its card) and the plot's subgroup numbers
  await page.locator('#sgt-method').selectOption('PM');
  await expect(page.locator('#sgt-groups')).toBeHidden();
  await expect(page.locator('#sgt-json')).toBeDisabled();
  await page.locator('#sgt-tau').selectOption('separate');
  await page.locator('#sgt-ci').selectOption('classic');
  await page.locator('#sgt-run').click();
  expect((await tests.nth(0).locator('td').allTextContents()).slice(0, 3)).toEqual([R_PM_SUB.Qb.toFixed(4), '2', R_PM_SUB.pQb.toFixed(4)]);
  await expect(tests).toHaveCount(1);
  expect((await groups.nth(1).locator('td').allTextContents()).slice(2)).toEqual(['-0.9578', '0.2553', '-1.4582', '-0.4575']);
  // every estimator runs; equal effects is labelled as the common-effect Q
  for (const m of ['DL', 'EB', 'ML', 'HE', 'HS', 'HSk', 'SJ', 'EE']) {
    await page.locator('#sgt-method').selectOption(m);
    await page.locator('#sgt-run').click();
    await expect(page.locator('#sgt-message')).toContainText(`Computed: 3 subgroups, k = 13; ${m}, separate tau squared, Wald (z).`);
  }
  await expect(tests.nth(0).locator('th')).toHaveText('Between subgroups, Q (meta Q.b.common; chi-square)');
  // without groups the panel refuses; a main-data change clears it
  await enter(page, BCG_ROWS.map(r => r.slice(0, 4).join(', ')).join('\n'));
  await expect(page.locator('#sgt-message')).toHaveText('Inputs changed. Run the test of subgroup differences to update results.');
  await page.locator('#sgt-run').click();
  await expect(page.locator('#sgt-message')).toHaveText('Test of subgroup differences refused: No group column detected in the main input; add a group to every study.');
});

test('extended-analysis panel: formats, ordering, exclusion, estimators; JSON, CSV and R script carry the table; bad input is refused by row', async ({ page }) => {
  await open(page);
  await page.locator('#csx-panel > summary').click();
  const msg = page.locator('#csx-message'), steps = page.locator('#csx-steps tbody tr');
  const data = 'label,est,se,year,group,exclude\n' + BCG_ROWS.map((r, i) => `"${r[0]}",${r[1]},${r[2]},${r[3]},${r[4]},${i === 7 ? 1 : ''}`).join('\n');
  await page.locator('#csx-data').fill(data);
  await expect(page.locator('#csx-tau2')).toBeDisabled();
  await page.locator('#csx-run').click();
  await expect(msg).toHaveText('Computed 12 cumulative steps; PM, z interval, 95%. Excluded rows: 8 (TPT Madras 1980). cumsub-ext-v1.');
  await expect(steps).toHaveCount(12);
  // step 12 = the first 12 trials by year: metafor cumul step 12 above (PM)
  expect((await steps.nth(11).locator('td').allTextContents()).slice(1, 8)).toEqual(['Hart & Sutherland 1977', '12', R_PM_CUM.est[11].toFixed(4), '0.1826', R_PM_CUM.lb[11].toFixed(4), R_PM_CUM.ub[11].toFixed(4), R_PM_CUM.tau2[11].toFixed(4)]);
  const json = JSON.parse((await download(page, page.locator('#csx-json'))).text);
  expect(json.settings).toMatchObject({ format: 'se', view: 'cumulative', order: 'year', desc: false, collapse: false, method: 'PM' });
  expect(json.rows).toHaveLength(13); expect(json.excluded).toEqual([7]); expect(json.steps).toHaveLength(12);
  expect(close(json.steps[11].est, R_PM_CUM.est[11], 1e-9)).toBe(true);
  const csv = quotedCsv((await download(page, page.locator('#csx-csv'))).text);
  expect(csv).toHaveLength(12);
  expect(csv[11]).toMatchObject({ view: 'cumulative', method: 'PM', order: 'year', scope: 'step', id: 'step12', k: '12', label: 'Hart & Sutherland 1977' });
  expect(Number(csv[11].est)).toBe(json.steps[11].est);
  const rs = await download(page, page.locator('#csx-r'));
  expect(rs.name).toBe('cumsub-extended.R');
  expect(rs.text).toContain('excluded = c(' + BCG_ROWS.map((_, i) => i === 7 ? 'TRUE' : 'FALSE').join(', ') + ')');
  expect(rs.text).toContain('rma(yi, vi, method = "PM"');
  expect(rs.text).toContain('o <- order(d$key)');
  // precision order, descending, DL
  await page.locator('#csx-order').selectOption('vi'); await page.locator('#csx-desc').check(); await page.locator('#csx-method').selectOption('DL');
  await expect(msg).toHaveText('Inputs changed. Run the extended analysis to update results.');
  await expect(page.locator('#csx-csv')).toBeDisabled();
  await page.locator('#csx-run').click();
  await expect(steps.nth(0).locator('td').nth(1)).toHaveText('Comstock & Webster 1969');   // largest variance first
  // tied years enter together: 12 retained rows, one tie (1973) -> 11 steps
  await page.locator('#csx-order').selectOption('year'); await page.locator('#csx-desc').uncheck(); await page.locator('#csx-collapse').check(); await page.locator('#csx-method').selectOption('SJ');
  await page.locator('#csx-run').click();
  await expect(steps).toHaveCount(11);
  await expect(steps.nth(7).locator('td').nth(1)).toHaveText('Frimodt-Moller et al 1973; Vandiviere et al 1973');
  expect(await (await download(page, page.locator('#csx-r'))).text).toContain('ends <- which(c(diff(d$key[o]) != 0, TRUE))');
  // refusals name the reason
  await page.locator('#csx-order').selectOption('row'); await page.locator('#csx-run').click();
  await expect(msg).toHaveText('Extended analysis refused: To collapse tied keys, choose an order key other than row order.');
  await page.locator('#csx-collapse').uncheck(); await page.locator('#csx-order').selectOption('custom'); await page.locator('#csx-run').click();
  await expect(msg).toHaveText('Extended analysis refused: Custom order needs an order column.');
  await page.locator('#csx-order').selectOption('effect'); await page.locator('#csx-method').selectOption('FIXED');
  await expect(page.locator('#csx-tau2')).toBeEnabled();
  await page.locator('#csx-tau2').fill('0,3'); await page.locator('#csx-run').click();
  await expect(msg).toHaveText('Extended analysis refused: Fixed tau2 must be a number of 0 or more.');
  await page.locator('#csx-tau2').fill('0.3'); await page.locator('#csx-run').click();
  await expect(msg).toContainText('FIXED (tau2 = 0.3)');
  await expect(steps.nth(0).locator('td').nth(1)).toHaveText('Vandiviere et al 1973');   // smallest effect first
  // subgroup view, every other estimator
  await page.locator('#csx-view').selectOption('subgroup');
  for (const m of ['HE', 'HS', 'HSk', 'EB', 'FE', 'PM']) {
    await page.locator('#csx-method').selectOption(m); await page.locator('#csx-run').click();
    await expect(msg).toContainText(`Computed 3 groups and the overall fit; ${m}, z interval, 95%.`);
  }
  const g = page.locator('#csx-groups tbody tr');
  await expect(g).toHaveCount(4);
  expect((await g.nth(0).locator('td').allTextContents()).slice(0, 4)).toEqual(['alternate', '2', '2', '-0.5408']);   // metagen PM, as R_PM_SUB
  const gcsv = quotedCsv((await download(page, page.locator('#csx-csv'))).text);
  expect(gcsv.map(r => [r.scope, r.id, r.k])).toEqual([['group', 'alternate', '2'], ['group', 'random', '6'], ['group', 'systematic', '4'], ['overall', 'overall', '12']]);
  // confidence limits (with a missing estimate), p-values with df, variances
  await page.locator('#csx-view').selectOption('cumulative'); await page.locator('#csx-order').selectOption('row');
  await page.locator('#csx-format').selectOption('ci');
  await page.locator('#csx-data').fill('label,est,lower,upper\nA,-0.2,-0.4,0\nB,,-0.6,-0.1\nC,-0.1,-0.3,0.1');
  await page.locator('#csx-run').click();
  await expect(msg).toContainText('Missing estimates were set to the midpoint of their limits.');
  await expect(steps.nth(0).locator('td').nth(4)).toHaveText('0.1020');   // 0.2 / qnorm(0.975)
  await page.locator('#csx-level-ci').fill('0.90'); await page.locator('#csx-run').click();
  await expect(steps.nth(0).locator('td').nth(4)).toHaveText('0.1216');   // 0.2 / qnorm(0.95)
  await page.locator('#csx-level-ci').fill('95'); await page.locator('#csx-run').click();
  await expect(msg).toHaveText('Extended analysis refused: The level of the supplied limits must be between 0.5 and 0.999.');
  await page.locator('#csx-format').selectOption('p');
  await page.locator('#csx-data').fill('label,est,pval,df\nA,-0.2,0.04,\nB,-0.3,0.01,20\nC,-0.1,0.3,');
  await page.locator('#csx-run').click();
  await expect(steps.nth(0).locator('td').nth(4)).toHaveText('0.0974');   // 0.2 / qnorm(0.98)
  await page.locator('#csx-format').selectOption('vi');
  for (const [text, reason] of [
    ['label;est;vi\nA;-0.2;0.01\nB;-0.3;0.02', "Unknown column 'label;est;vi' for format vi."],
    ['﻿label,est,vi\r\nA,-0.2,0.01\r\nB,"-0,3",0.02\r\n', "Row 2: est is not a finite number ('-0,3')."],
    ['label,est,vi\nA,-0.2,0.01\nB,−0.3,0.02', "Row 2: est is not a finite number ('−0.3')."],
    ['label,est,vi\nA,-0.2,0.01\nB,-0.3,0', 'Row 2: vi must be greater than 0.'],
    ['label,est,vi\nA,-0.2,0.01', 'Fewer than 2 rows remain after exclusion.'],
    ['label,est,vi', 'No data: paste a header row and at least two rows.'],
  ]) {
    await page.locator('#csx-data').fill(text); await page.locator('#csx-run').click();
    await expect(msg).toHaveText('Extended analysis refused: ' + reason);
    await expect(page.locator('#csx-json')).toBeDisabled();
  }
  await page.locator('#csx-data').fill('﻿label,est,vi\r\nA,-0.2,0.01\r\nA,-0.2,0.01\r\n');
  await page.locator('#csx-run').click();
  await expect(msg).toContainText('Computed 2 cumulative steps');
});

test('year-block panel (P14): FE, DL and REML with Hartung-Knapp; the JSON and CSV carry the table; bad input is refused', async ({ page }) => {
  await open(page);
  await page.locator('#p14-panel > summary').click();
  const rows = BCG_ROWS.map(r => ({ label: r[0], yi: r[1], sei: r[2], year: r[3], n: 100 }));
  await page.locator('#p14-data').fill(JSON.stringify(rows));
  await expect(page.locator('#p14-ci')).toBeDisabled();   // FE: Wald only
  await page.locator('#p14-run').click();
  await expect(page.locator('#p14-message')).toContainText('Primary: CONCLUSIVE; sensitivity (first passing k >= 10): CONCLUSIVE.');
  await expect(page.locator('#p14-message')).toContainText('FE / wald.');
  const blocks = page.locator('#p14-steps tr');
  await expect(blocks).toHaveCount(12);   // 13 trials, two in 1973
  // final block, FE: metacum(pooled = "common") step 13 = -0.430285 [-0.509661, -0.350909]
  const fe = await blocks.nth(11).locator('td').allTextContents();
  expect(fe.slice(0, 3)).toEqual(['1980', '1', '13']);
  expect([Number(fe[3]).toFixed(6), Number(fe[5]).toFixed(6), Number(fe[6]).toFixed(6), fe[8]]).toEqual(['-0.430285', '-0.509661', '-0.350909', 'BELOW']);
  await expect(blocks.nth(0).locator('td').nth(8)).toHaveText('not evaluated (k<2)');
  await page.locator('#p14-model').selectOption('REML');
  await expect(page.locator('#p14-message')).toHaveText('Inputs changed. Evaluate P14 to update results.');
  await expect(page.locator('#p14-json')).toBeDisabled();
  await page.locator('#p14-ci').selectOption('hk');
  await page.locator('#p14-run').click();
  const re = await blocks.nth(11).locator('td').allTextContents();
  // REML with Hartung-Knapp, all 13: R_REML_HK_13
  expect(Math.abs(Number(re[3]) - R_REML_HK_13.est)).toBeLessThan(2e-4);
  expect(Math.abs(Number(re[5]) - R_REML_HK_13.lo)).toBeLessThan(2e-4);
  expect(Math.abs(Number(re[7]) - R_REML_HK_13.tau2)).toBeLessThan(2e-4);
  const json = JSON.parse((await download(page, page.locator('#p14-json'))).text);
  expect(json.settings).toEqual({ model: 'REML', ci: 'hk', level: 0.95, null: 0 });
  expect(json.blocks).toHaveLength(12);
  expect(String(json.blocks[11].estimate)).toBe(re[3]);
  expect(json.primary.result).toBe('CONCLUSIVE');
  await expect(page.locator('#p14-summary dl').first()).toContainText(String(json.primary.year_star));
  const csv = quotedCsv((await download(page, page.locator('#p14-csv'))).text);
  expect(csv).toHaveLength(12);
  expect(csv[11]).toMatchObject({ model: 'REML', ci: 'hk', year: '1980', k: '13', estimate: re[3], status: 'BELOW', 'primary.result': 'CONCLUSIVE' });
  await page.locator('#p14-model').selectOption('DL'); await page.locator('#p14-ci').selectOption('wald');
  await page.locator('#p14-run').click();
  await expect(page.locator('#p14-message')).toContainText('DL / wald.');
  for (const [text, reason] of [['label,yi\nA,1', 'P14 refused: '], ['[{"yi":0.1,"sei":0.1}]', 'P14 refused: Row 1: a valid integer year (1 through 9999) is required.'],
    ['[{"yi":0.1,"sei":0,"year":2000}]', 'P14 refused: Row 1: vi or sei must be finite and strictly positive.']]) {
    await page.locator('#p14-data').fill(text); await page.locator('#p14-run').click();
    await expect(page.locator('#p14-message')).toContainText(reason);
    await expect(blocks).toHaveCount(0);
  }
});

test('built-in data: "Load example" and the benchmark picker load their studies, and the plot title names the data shown', async ({ page }) => {
  await open(page);
  await page.locator('#btn-reset').click();
  await page.locator('#btn-example').click();
  await expect(card(page, 'k')).toHaveText('9');
  await expect(card(page, 'Final pooled')).toHaveText('-0.290 [-0.385, -0.195]');
  await expect(page.locator('#f-title')).toHaveValue('Example cumulative + subgroup MA');
  await page.locator('#f-view').selectOption('subgroup');
  await expect(card(page, 'Q_bw (df=1)')).toHaveText('9.76, p=0.002');
  await page.locator('#f-view').selectOption('cumulative');
  // Fault: picking the BCG benchmark kept the plot title (and so the exported plot and its file name) "Example
  // cumulative + subgroup MA".
  await page.locator('#alm-hero-mount select').selectOption('bcg');
  await expect(card(page, 'k')).toHaveText('13');
  await expect(page.locator('#f-data')).toHaveValue(/^Aronson 1948, -0.8893, 0.5706\n/);
  await expect(page.locator('#f-title')).toHaveValue('BCG vaccine (Berkey 1995, log-RR)');
  await expect(page.locator('#svg-host svg text').first()).toHaveText('BCG vaccine (Berkey 1995, log-RR)');
  expect((await download(page, page.locator('#btn-svg'))).name).toBe('cumsub-bcg-vaccine-berkey-1995-log-rr.svg');
});

test('keyboard only: load the example, change the view, run a panel and reach its downloads without a mouse', async ({ page }) => {
  await open(page);
  await page.locator('#btn-reset').click();
  await page.locator('#btn-example').focus();
  await page.keyboard.press('Enter');
  await expect(card(page, 'k')).toHaveText('9');
  await page.locator('#f-view').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#f-view')).toHaveValue('subgroup');
  await expect(page.locator('#preview-heading')).toHaveText('Subgroup analysis');
  await page.keyboard.press('Tab');
  await expect(page.locator('#f-title')).toBeFocused();
  await page.keyboard.type(' (typed)');
  await expect(page.locator('#svg-host svg text').first()).toContainText('(typed)');
  // the panels open from their summary with Enter and their controls follow in tab order
  await page.locator('#sgt-panel > summary').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sgt-method')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.locator('#sgt-method')).toBeFocused();
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  await expect(page.locator('#sgt-run')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sgt-message')).toContainText('Computed: 2 subgroups, k = 9; REML, common tau squared');
  await page.keyboard.press('Tab');
  await expect(page.locator('#sgt-csv')).toBeFocused();
  const [d] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  expect(d.suggestedFilename()).toBe('cumsub-subgroup-tests.csv');
});

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors|favicon|Failed to load resource/i.test(m.text())) errors.push('console: ' + m.text()); });
  return errors;
}

// Split in two so that neither half comes near its time limit: as one test, WebKit in CI once used the full 600 s.
test('no page errors or console errors while every main-page control is used', async ({ page }) => {
  test.setTimeout(600_000);   // WebKit in CI needs more than the suite's 120 s
  const errors = collectErrors(page);
  await open(page);
  await page.locator('#btn-example').click();
  await page.locator('#alm-hero-mount select').selectOption('bcg');
  await enter(page, BCG);
  await page.locator('#f-title').fill('Every control');
  const min = page.locator('#alm-axis-mount input[data-edge=min]'), max = page.locator('#alm-axis-mount input[data-edge=max]');
  for (const view of ['subgroup', 'cumulative']) {
    await page.locator('#f-view').selectOption(view);
    await min.fill('-2'); await min.press('Tab'); await max.fill('1'); await max.press('Tab');
    await min.fill('-0.9'); await min.press('Tab'); await max.fill('-0.8'); await max.press('Tab');
    await max.fill('-3'); await max.press('Tab');
    await min.fill(''); await min.press('Tab'); await max.fill(''); await max.press('Tab');
    for (const action of ['report-md', 'report-txt', 'json', 'csv', 'md']) await clickDownload(page, exportBtn(page, action));
    for (const id of ['#btn-svg', '#btn-png', '#btn-json', '#btn-rscript']) await clickDownload(page, page.locator(id));
    for (const f of ['png', 'svg']) await clickDownload(page, page.locator(`#alm-chart-mount button[data-fmt=${f}]`));
  }
  await page.locator('#btn-bus-save').click();
  await page.locator('#btn-reset').click();
  await page.locator('#btn-bus-load').click();
  await expect(card(page, 'k')).toHaveText('13');
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=confirm]').click();
  for (const action of ['report-md', 'json', 'csv']) await exportBtn(page, action).click();
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await enter(page, 'A, 1e200, 1\nB, 2, 1\nC, 3, 1');
  await enter(page, 'A, -0,22, 0,14\nB; 1; 2\n"C, D", x, 1\nE, 1, 0\n, ,\n');
  await enter(page, BCG);
  await page.locator('#alm-csv-mount textarea').fill('label;estimate;SE\nA;1;2');
  await page.locator('#alm-csv-mount button[data-action=parse-paste]').click();
  await page.locator('#file-import').setInputFiles(tmpFile('x.json', '{"view":"forest"}'));
  expect(errors).toEqual([]);
});

test('no page errors or console errors while every option of the four extra panels is used', async ({ page }) => {
  test.setTimeout(600_000);   // several hundred option combinations; WebKit in CI needs more than the suite's 120 s
  const errors = collectErrors(page);
  await open(page);
  await enter(page, BCG);
  for (const id of ['cme', 'sgt', 'csx', 'p14']) await page.locator(`#${id}-panel > summary`).click();
  for (const m of ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'HS', 'EB', 'EE']) for (const ci of ['classic', 'HK']) for (const order of ['view', 'row', 'year']) {
    await page.locator('#cme-method').selectOption(m); await page.locator('#cme-ci').selectOption(ci); await page.locator('#cme-order').selectOption(order);
    await page.locator('#cme-run').click();
    await expect(page.locator('#cme-message')).toContainText(m === 'EE' && ci === 'HK' ? 'refused' : 'Computed 13 cumulative steps');
  }
  await page.locator('#cme-ci').selectOption('classic'); await page.locator('#cme-run').click(); await clickDownload(page, page.locator('#cme-csv'));
  for (const m of ['REML', 'DL', 'PM', 'EB', 'ML', 'HE', 'HS', 'HSk', 'SJ', 'EE']) for (const tau of ['common', 'separate']) for (const ci of ['classic', 'HK']) {
    await page.locator('#sgt-method').selectOption(m); await page.locator('#sgt-tau').selectOption(tau); await page.locator('#sgt-ci').selectOption(ci);
    await page.locator('#sgt-run').click();
    await expect(page.locator('#sgt-message')).toContainText('Computed: 3 subgroups, k = 13');
  }
  await clickDownload(page, page.locator('#sgt-csv')); await clickDownload(page, page.locator('#sgt-json'));
  await page.locator('#csx-data').fill('label,est,se,year,group,order,exclude\nA,-0.2,0.1,2001,X,3,\nB,-0.3,0.12,2001,Y,2,\nC,-0.1,0.1,2003,X,1,\nD,0.4,0.2,2004,Y,4,1');
  for (const view of ['cumulative', 'subgroup']) for (const order of ['year', 'row', 'vi', 'effect', 'custom']) for (const m of ['PM', 'DL', 'HE', 'HS', 'HSk', 'SJ', 'EB', 'FE', 'FIXED']) {
    await page.locator('#csx-view').selectOption(view); await page.locator('#csx-order').selectOption(order); await page.locator('#csx-method').selectOption(m);
    if (m === 'FIXED') await page.locator('#csx-tau2').fill('0.05');
    await page.locator('#csx-desc').setChecked(order === 'vi'); await page.locator('#csx-collapse').setChecked(order === 'year');
    await page.locator('#csx-run').click();
    await expect(page.locator('#csx-message')).toContainText('Computed');
  }
  for (const a of ['json', 'csv', 'r']) await clickDownload(page, page.locator('#csx-' + a));
  for (const f of ['vi', 'ci', 'p', 'se']) { await page.locator('#csx-format').selectOption(f); await page.locator('#csx-run').click(); }
  await page.locator('#p14-data').fill(JSON.stringify(BCG_ROWS.map(r => ({ yi: r[1], vi: r[2] * r[2], year: r[3] }))));
  for (const [m, ci] of [['FE', null], ['DL', 'wald'], ['DL', 'hk'], ['REML', 'wald'], ['REML', 'hk']]) {
    await page.locator('#p14-model').selectOption(m); if (ci) await page.locator('#p14-ci').selectOption(ci);
    await page.locator('#p14-run').click();
    await expect(page.locator('#p14-message')).toContainText('Primary:');
  }
  await clickDownload(page, page.locator('#p14-json')); await clickDownload(page, page.locator('#p14-csv'));
  expect(errors).toEqual([]);
});

// webkit-timeouts probe: this line only makes the three-browser check run this spec on its own.
