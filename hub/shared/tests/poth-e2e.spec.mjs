// poth (ranking certainty: POTH from SUCRA / P-score values) end-to-end workflow suite: every control a user
// can touch, driven only by real user events (typing, clicks, keyboard, selects, a file upload), with every
// download read back and compared with what the page shows. No validation hook is called.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs.
//
// Reference values. The CRAN package poth is not installed in the repository's webR, so the reference is
// R code written for this suite (base R 4.5.1 on netmeta 3.4-0 output), following Wigle et al. 2025
// (Stat Med 44:e70176): POTH = variance of the ranking scores / the largest possible variance,
//   poth <- function(s) { n <- length(s); (sum((s - mean(s))^2) / n) / ((n + 1) / (12 * (n - 1))) }
// applied to
//   p1 <- pairwise(list(treat1, treat2, treat3), event = list(event1, event2, event3), n = list(n1, n2, n3),
//                  data = smokingcessation, sm = "OR");  n1 <- netmeta(p1, common = FALSE, random = TRUE)
//   netrank(n1, small.values = "undesirable")$ranking.random      -> SMOKING        POTH 0.669210015691945
//   netrank(n1, small.values = "desirable")$ranking.random        -> SMOKING_REV    POTH 0.669210015691945
//   n2 <- netmeta(TE, seTE, treat1.long, treat2.long, studlab, data = Senn2013, sm = "MD")
//   netrank(n2, small.values = "desirable")$ranking.random        -> SENN           POTH 0.668558660353419
//     (the same P-scores and POTH with reference.group = "Placebo" or "Metformin": a ranking has no reference)
//   set.seed(1909); rankogram(n2, nsim = 20000, small.values = "desirable")$ranking.random
//                                                                 -> SENN_SUCRA     POTH 0.669731620606061
//   round(SENN, 2)            -> mean 0.498; variance form 0.666615272727273; about 0.5 (the page) 0.666654545454545
//   round(100 * SENN, 1) / 100 -> 0.668818472727273
// The page's own "Download R script" (poth-check.R, base R) was run through the same R for SENN and for a
// decimal-comma list and ended with MATCH 14/14 and MATCH 6/6; "Verify in R (WebR)" gave MATCH 14/14 in the
// page. The "package R script" needs the poth package and was not run.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const APP = '/poth/index.html';
const SMOKING = `0.047887187049314245, A
0.404201861940131912, B
0.710328209170330238, C
0.837582741840223632, D`;
const SMOKING_REV = `0.95211281295068573, A
0.59579813805986803, B
0.28967179082966976, C
0.16241725815977634, D`;
const SENN = `0.520264415346933906, Acarbose
0.435817023500371770, Benfluorex
0.781776531582270673, Metformin
0.613655528194324451, Miglitol
0.774569730700625736, Pioglitazone
0.013895053808433607, Placebo
0.893368181255210114, Rosiglitazone
0.333099206416942351, Sitagliptin
0.210307659651169293, Sulfonylurea
0.423246669543718201, Vildagliptin`;
const SENN_SUCRA = `0.517583333333333284, Acarbose
0.435783333333333356, Benfluorex
0.783022222222222286, Metformin
0.612377777777777799, Miglitol
0.779127777777777752, Pioglitazone
0.013677777777777778, Placebo
0.891833333333333367, Rosiglitazone
0.332383333333333308, Sitagliptin
0.212177777777777771, Sulfonylurea
0.422033333333333316, Vildagliptin`;
const R = { smoking: 0.669210015691945, senn: 0.668558660353419, sennSucra: 0.669731620606061, sennRound2: 0.666654545454545, sennPct1: 0.668818472727273 };

async function open(page) {
  await page.goto(APP);
  await expect(page.locator('#out .big')).toHaveText('0.629');
  await expect(page.locator('#btn-rscript')).toBeVisible();
}
const big = page => page.locator('#out .big');
const out = page => page.locator('#out');
async function enter(page, text) { await page.locator('#data').fill(text); }
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
}
const exportJson = async page => JSON.parse((await download(page, page.locator('#export-json'))).text);
const tableRows = page => page.locator('#out tbody tr').evaluateAll(trs => trs.map(tr => [tr.cells[0].textContent, tr.cells[1].textContent]));

test.describe.configure({ timeout: 120_000 });

test('built-in example: POTH, band, table order, gauge and footnote', async ({ page }) => {
  await open(page);
  // base R: poth(c(.92, .74, .55, .41, .23, .15)) = 0.628571428571429
  await expect(big(page)).toHaveText('0.629');
  await expect(big(page)).toHaveClass(/\bmid\b/);
  await expect(out(page)).toContainText('Moderate certainty');
  expect(await tableRows(page)).toEqual([['Drug A', '0.920'], ['Drug B', '0.740'], ['Drug C', '0.550'], ['Drug D', '0.410'], ['Drug E', '0.230'], ['Drug F', '0.150']]);
  await expect(out(page)).toContainText('n = 6 treatments');
  await expect(out(page)).toContainText('mean SUCRA = 0.500');
  await expect(page.locator('#out .gauge .mark')).toHaveAttribute('style', /left:\s*calc\(62\.9% - 1px\)/);
  await expect(page.locator('#out .gauge .med')).toHaveAttribute('title', 'median 0.671 across 267 networks');
  // Clear the box, then bring the example back with its button
  await enter(page, '');
  await expect(out(page)).toHaveText('Enter at least 2 SUCRA values.');
  await expect(page.locator('#export-json')).toBeDisabled();
  await page.getByRole('button', { name: 'Example' }).click();
  await expect(big(page)).toHaveText('0.629');
  await expect(page.locator('#export-json')).toBeEnabled();
});

test('P-scores and SUCRAs from netmeta give the base-R POTH, to full precision in the export', async ({ page }) => {
  await open(page);
  for (const [text, ref, n] of [[SMOKING, R.smoking, 4], [SENN, R.senn, 10], [SENN_SUCRA, R.sennSucra, 10]]) {
    await enter(page, text);
    await expect(big(page)).toHaveText(ref.toFixed(3));
    await expect(out(page)).toContainText(`n = ${n} treatments`);
    await expect(out(page)).toContainText('mean SUCRA = 0.500');
    const j = await exportJson(page);
    expect(Math.abs(j.payload.results.poth - ref)).toBeLessThan(1e-12);
    expect(j.payload.results.n).toBe(n);
  }
  // table: descending score, names kept
  await enter(page, SENN);
  const rows = await tableRows(page);
  expect(rows.map(r => r[0])).toEqual(['Rosiglitazone', 'Metformin', 'Pioglitazone', 'Miglitol', 'Acarbose', 'Benfluorex', 'Vildagliptin', 'Sitagliptin', 'Sulfonylurea', 'Placebo']);
  expect(rows[0][1]).toBe('0.893'); expect(rows[9][1]).toBe('0.014');
  // 0.669 is below the 0.75 band and at the published median mark
  await expect(big(page)).toHaveClass(/\bmid\b/);
});

test('direction: P-scores with small values good or bad (p and 1 − p) give the same POTH; only the order flips', async ({ page }) => {
  await open(page);
  await enter(page, SMOKING);
  await expect(big(page)).toHaveText('0.669');
  const a = (await exportJson(page)).payload.results.poth;
  expect((await tableRows(page)).map(r => r[0])).toEqual(['D', 'C', 'B', 'A']);
  await enter(page, SMOKING_REV);
  await expect(big(page)).toHaveText('0.669');
  const b = (await exportJson(page)).payload.results.poth;
  expect(Math.abs(a - b)).toBeLessThan(1e-12);
  expect(Math.abs(a - R.smoking)).toBeLessThan(1e-12);
  expect((await tableRows(page)).map(r => r[0])).toEqual(['A', 'B', 'C', 'D']);
});

test('percent input (0–100, with or without %) and rounded input', async ({ page }) => {
  await open(page);
  const pct = '52, Acarbose\n43.6, Benfluorex\n78.2, Metformin\n61.4, Miglitol\n77.5, Pioglitazone\n1.4, Placebo\n89.3, Rosiglitazone\n33.3, Sitagliptin\n21, Sulfonylurea\n42.3, Vildagliptin';
  await enter(page, pct);
  await expect(big(page)).toHaveText(R.sennPct1.toFixed(3));
  await expect(out(page)).toContainText('values read as percentages (÷100)');
  expect(Math.abs((await exportJson(page)).payload.results.poth - R.sennPct1)).toBeLessThan(1e-12);
  await enter(page, pct.replace(/,/g, '%,'));
  await expect(big(page)).toHaveText(R.sennPct1.toFixed(3));
  const j = await exportJson(page);
  expect(j.payload.settings.inputScale).toBe('percent');
  expect(j.payload.inputs[0]).toMatchObject({ token: '52%', treatment: 'Acarbose', score: 0.52 });
  // some values marked %, others not: refused, not guessed
  await enter(page, '92%, A\n0.74, B\n8%, C');
  await expect(out(page)).toContainText('Not computed');
  await expect(out(page)).toContainText('mark every value with % or none of them');
  // P-scores rounded to two decimals: mean 0.498, POTH about 0.5 = 0.666654545454545
  await enter(page, '0.52, Acarbose\n0.44, Benfluorex\n0.78, Metformin\n0.61, Miglitol\n0.77, Pioglitazone\n0.01, Placebo\n0.89, Rosiglitazone\n0.33, Sitagliptin\n0.21, Sulfonylurea\n0.42, Vildagliptin');
  await expect(big(page)).toHaveText('0.667');
  await expect(out(page)).toContainText('mean SUCRA = 0.498');
  await expect(out(page)).not.toContainText('check inputs');
  expect(Math.abs((await exportJson(page)).payload.results.poth - R.sennRound2)).toBeLessThan(1e-12);
});

test('scores that do not average 0.5 are not given a certainty verdict', async ({ page }) => {
  await open(page);
  // three identical scores: no spread at all (variance 0), yet 0.960 about 0.5
  await enter(page, '0.9, A\n0.9, B\n0.9, C');
  await expect(out(page)).toContainText('mean SUCRA = 0.900');
  await expect(out(page)).not.toContainText('High certainty');
  await expect(out(page)).not.toContainText('well spread');
  await expect(out(page)).toContainText('Not interpretable');
  await expect(out(page)).toContainText('always average 0.5');
  await expect(big(page)).not.toHaveClass(/\b(hi|mid|lo)\b/);
  const j = await exportJson(page);
  expect(j.payload.warnings).toContain('Mean score differs from 0.5; check inputs.');
  // the top three of a larger network pasted as they are (the mistake the Subsets note warns about)
  await enter(page, '0.893, Rosiglitazone\n0.782, Metformin\n0.775, Pioglitazone');
  await expect(out(page)).toContainText('Not interpretable');
  await expect(out(page)).not.toContainText('certainty —');
  // a typo above 1 turns the list into percentages: the page says so and gives no verdict
  await enter(page, '0.92, A\n0.74, B\n5.5, C\n0.41, D');
  await expect(out(page)).toContainText('values read as percentages (÷100)');
  await expect(out(page)).toContainText('Not interpretable');
  // a proper list afterwards gets its verdict back
  await enter(page, SENN);
  await expect(out(page)).toContainText('Moderate certainty');
  await expect(big(page)).toHaveClass(/\bmid\b/);
});

test('decimal mark: Auto asks, Point and Comma compute their own reading, and the export records which one', async ({ page }) => {
  await open(page);
  const text = '0,92;Drug A\n0,5;Drug B\n0,08;Drug C';
  await enter(page, text);
  await expect(out(page)).toContainText('Not computed: the decimal mark is ambiguous');
  await expect(out(page)).toContainText('line 1 “0,92;Drug A” reads as 0 for treatment “92;Drug A” with a decimal point (Point), or as 0.92 for treatment “Drug A” with a decimal comma (Comma)');
  await expect(page.locator('#export-json')).toBeDisabled();
  await expect(page.locator('#btn-rscript')).toBeDisabled();
  await page.locator('#decimal-mark').selectOption('comma');
  // base R: poth(c(.92, .5, .08)) = 0.7056
  await expect(big(page)).toHaveText('0.706');
  expect(await tableRows(page)).toEqual([['Drug A', '0.920'], ['Drug B', '0.500'], ['Drug C', '0.080']]);
  const j = await exportJson(page);
  expect(j.payload.rawInput).toBe(text);
  expect(j.payload.inputs.map(r => [r.treatment, r.score])).toEqual([['Drug A', 0.92], ['Drug B', 0.5], ['Drug C', 0.08]]);
  expect(j.payload.settings.decimalMark).toBe('comma');
  await page.locator('#decimal-mark').selectOption('point');
  // decimal-point reading: three scores of 0 for "92;Drug A" ...: computed as asked, and flagged
  expect((await tableRows(page)).map(r => r[0])).toEqual(['92;Drug A', '5;Drug B', '08;Drug C']);
  await expect(out(page)).toContainText('mean SUCRA = 0.000');
  expect((await exportJson(page)).payload.settings.decimalMark).toBe('point');
  await page.locator('#decimal-mark').selectOption('auto');
  await expect(out(page)).toContainText('the decimal mark is ambiguous');
  await enter(page, SMOKING);
  expect((await exportJson(page)).payload.settings.decimalMark).toBe('auto');
});

test('pasted text: tabs, BOM, CRLF, comments, blank lines, names with hyphens, spaces and commas', async ({ page }) => {
  await open(page);
  await enter(page, '﻿# P-scores, random effects\r\n0.9\tDrug-A 10 mg\r\n\r\n0.5, beta-blocker, low dose\r\n0.1, placebo (sham)\r\n');
  await expect(big(page)).toHaveText('0.640');
  expect(await tableRows(page)).toEqual([['Drug-A 10 mg', '0.900'], ['beta-blocker, low dose', '0.500'], ['placebo (sham)', '0.100']]);
  const j = await exportJson(page);
  expect(j.payload.inputs.map(r => r.line)).toEqual([2, 4, 5]);
  // values only: generated names
  await enter(page, '0.9\n0.5\n0.1');
  expect((await tableRows(page)).map(r => r[0])).toEqual(['T1', 'T2', 'T3']);
  // markup in a name is shown as text
  await enter(page, '0.9, <b>x</b>\n0.1, B & C');
  expect((await tableRows(page)).map(r => r[0])).toEqual(['<b>x</b>', 'B & C']);
  await expect(page.locator('#out b')).toHaveCount(0);
});

test('refusals name the line: unreadable, negative, above 100, name first, U+2212, semicolons, duplicates, one value', async ({ page }) => {
  await open(page);
  const refused = async (text, ...needles) => {
    await enter(page, text);
    await expect(out(page).locator('.big')).toHaveCount(0);
    for (const n of needles) await expect(out(page)).toContainText(n);
    await expect(page.locator('#export-json')).toBeDisabled();
    await expect(page.locator('#export-csv')).toBeDisabled();
    await expect(page.locator('#export-r')).toBeDisabled();
    await expect(page.locator('#btn-rscript')).toBeDisabled();
    await expect(page.locator('#btn-verify-r')).toBeDisabled();
  };
  await refused('0.9, A\nabc, B\n0.1, C', 'Not computed: line 2 must hold one value');
  await refused('-0.1, A\n0.9, B', 'Not computed: line 1');
  await refused('−0.9, A\n0.1, B', 'Not computed: line 1');
  await refused('150, A\n50, B', 'Not computed: line 1');
  await refused('Drug A, 0.92\nDrug B, 0.08', 'Not computed: line 1, line 2');
  await refused('SUCRA, treatment\n0.92, A\n0.08, B', 'Not computed: line 1 must hold');
  await refused('0.92;Drug A\n0.08;Drug B', 'Not computed: line 1, line 2');
  await refused('0.92 Drug A\n0.08 Drug B', 'Not computed: line 1, line 2');
  await refused('0.9, A\n0.1, A', 'line 2 repeats the treatment name on line 1');
  await refused('0.9, T2\n0.1', 'line 2 repeats the treatment name on line 1');
  await refused('0,92\n0,74\n0,55', 'if these are decimal commas');
  await refused('1e-400, A\n0.9, B', 'too small to represent');
  await refused('0.5, A', 'Enter at least 2 SUCRA values.');
  await refused('', 'Enter at least 2 SUCRA values.');
  // ties and limits that are accepted
  await enter(page, '0.5, A\n0.5, B');
  await expect(big(page)).toHaveText('0.000');
  await expect(out(page)).toContainText('Low certainty');
  await enter(page, '1, A\n0, B');
  await expect(big(page)).toHaveText('1.000');
  await enter(page, '1, A\n1, B\n0, C\n0, D');
  await expect(big(page)).toHaveText('1.000');
  await expect(out(page)).toContainText('uncapped POTH = 1.800 > 1');
  await expect(out(page)).toContainText('shown capped at 1');
});

test('display rounding: ties in the table keep input order, order and band use unrounded values', async ({ page }) => {
  await open(page);
  await enter(page, '0.3349999, B\n0.335, A\n0.83, C');
  expect(await tableRows(page)).toEqual([['C', '0.830'], ['A', '0.335'], ['B', '0.335']]);
  await expect(out(page)).toContainText('values shown to 3 decimals; the order and the band use the unrounded values, and exact ties keep the input order');
  await enter(page, '0.7, B\n0.7, A\n0.1, C');
  expect((await tableRows(page)).map(r => r[0])).toEqual(['B', 'A', 'C']);
  // a long name is shown whole
  const long = 'Very long treatment name '.repeat(8).trim();
  await enter(page, `0.9, ${long}\n0.1, B`);
  await expect(page.locator('#out tbody tr').first().locator('td').first()).toHaveText(long);
});

test('Import CSV by paste: header, quoted commas, percent; refusals leave no result and say why', async ({ page }) => {
  await open(page);
  await page.locator('summary', { hasText: 'Import CSV' }).click();
  const status = page.locator('#transfer-status');
  const imp = async text => { await page.locator('#csv-paste').fill(text); await page.locator('#btn-import').click(); };
  await imp('score,treatment\n0.9,"Drug, A"\n0.5,B-2\n0.1,"say ""C"""');
  await expect(status).toHaveText('CSV imported and checked locally.');
  await expect(page.locator('#data')).toHaveValue('0.9\tDrug, A\n0.5\tB-2\n0.1\tsay "C"');
  expect(await tableRows(page)).toEqual([['Drug, A', '0.900'], ['B-2', '0.500'], ['say "C"', '0.100']]);
  await expect(big(page)).toHaveText('0.640');
  const csvSource = 'score,treatment\n0.9,"Drug, A"\n0.5,B-2\n0.1,"say ""C"""';
  expect((await exportJson(page)).payload.sourceCSV).toBe(csvSource);
  await imp('﻿SUCRA,Treatment\r\n92,A\r\n50,B\r\n8,C\r\n');
  await expect(big(page)).toHaveText('0.706');
  await expect(out(page)).toContainText('values read as percentages');
  for (const [text, why] of [
    ['0,92;A\n0,08;B', 'CSV line 1: score field uses a decimal comma'],
    ['treatment,score\nA,0.9\nB,0.1', 'CSV line 1: score field must be a representable number'],
    ['0.9;A\n0.1;B', 'CSV line 1: expected exactly two fields'],
    ['0.9,A,extra\n0.1,B', 'CSV line 1: expected exactly two fields'],
    ['0.9,"A\n0.1,B', 'CSV line 1: unclosed quote'],
    ['0.9,\n0.1,B', 'CSV line 1: treatment field is empty'],
    ['', 'CSV: no treatment rows found.'],
  ]) {
    await imp(text);
    await expect(status, text).toContainText(why);
    await expect(out(page)).toHaveText('CSV not imported. Correct the file or paste and retry.');
    await expect(page.locator('#export-json')).toBeDisabled();
    await expect(page.locator('#btn-rscript')).toBeDisabled();
  }
  // a CSV that parses but breaks a score rule: read into the box, refused there by line
  await imp('0.9,A\n0.1,A');
  await expect(status).toContainText('CSV read; correct the score errors above');
  await expect(out(page)).toContainText('line 2 repeats the treatment name on line 1');
  // the page's own results CSV is a record, not a score list: importing it is refused
  await enter(page, SMOKING);
  const results = (await download(page, page.locator('#export-csv'))).text;
  await imp(results);
  await expect(status).toContainText('CSV line 1');
  await expect(page.locator('#export-json')).toBeDisabled();
});

test('Import CSV by file: UTF-8 file with BOM and CRLF is read; a non-UTF-8 file is refused without a stale message', async ({ page }) => {
  await open(page);
  await page.locator('summary', { hasText: 'Import CSV' }).click();
  const csv = '﻿score,treatment\r\n0.95211281295068573,A\r\n0.59579813805986803,B\r\n0.28967179082966976,"C, high-dose"\r\n0.16241725815977634,D\r\n';
  await page.locator('#csv-file').setInputFiles({ name: 'pscores.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
  await expect(page.locator('#transfer-status')).toHaveText('CSV imported and checked locally.');
  await expect(big(page)).toHaveText('0.669');
  expect((await tableRows(page)).map(r => r[0])).toEqual(['A', 'B', 'C, high-dose', 'D']);
  const j = await exportJson(page);
  expect(Math.abs(j.payload.results.poth - R.smoking)).toBeLessThan(1e-12);
  expect(j.payload.sourceCSV).toBe(csv.slice(1));   // as decoded: without the byte-order mark
  // typing in the box afterwards: the export no longer claims the CSV as its source
  await page.locator('#data').press('End');
  await page.locator('#data').pressSequentially('\n');
  expect((await exportJson(page)).payload.sourceCSV).toBeNull();
  // Latin-1 bytes (0xE9) are not UTF-8
  await page.locator('#csv-file').setInputFiles({ name: 'latin1.csv', mimeType: 'text/csv', buffer: Buffer.from([0x30, 0x2e, 0x39, 0x2c, 0xe9, 0x0a, 0x30, 0x2e, 0x31, 0x2c, 0x42, 0x0a]) });
  await expect(page.locator('#transfer-status')).toContainText('File could not be read');
  await expect(page.locator('#transfer-status')).toContainText('UTF-8');
  await expect(out(page)).not.toContainText('Reading CSV');
  await expect(out(page)).toContainText('CSV not imported');
  await expect(page.locator('#export-json')).toBeDisabled();
});

test('JSON and CSV exports: same numbers, names, scale and count as the screen; checksum verifies', async ({ page }) => {
  await open(page);
  await enter(page, SENN);
  const shown = await tableRows(page);
  const json = await download(page, page.locator('#export-json'));
  expect(json.name).toBe('poth-results.json');
  const rec = JSON.parse(json.text), p = rec.payload;
  expect(p.schema).toBe('allmeta-poth-export-1');
  expect(p.rawInput).toBe(SENN);
  expect(p.results.poth.toFixed(3)).toBe(await big(page).textContent());
  expect(p.results.n).toBe(shown.length);
  expect(Math.abs(p.results.s2max - 11 / (12 * 9))).toBeLessThan(1e-15);
  expect(Math.abs(p.results.poth - p.results.s2 / p.results.s2max)).toBeLessThan(1e-15);
  const sorted = [...p.inputs].sort((a, b) => b.score - a.score).map(r => [r.treatment, r.score.toFixed(3)]);
  expect(sorted).toEqual(shown);
  expect(p.settings).toMatchObject({ inputScale: 'fraction', displayDecimals: 3, bands: { high: 0.75, moderate: 0.5 } });
  expect(p.warnings).toEqual([]);
  expect(rec.checksum).toBe(createHash('sha256').update(JSON.stringify(p), 'utf8').digest('hex'));
  await expect(page.locator('#transfer-status')).toHaveText('Downloaded poth-results.json. SHA-256: ' + rec.checksum);
  // CSV: field / JSON-value rows carrying the same record
  const csv = await download(page, page.locator('#export-csv'));
  expect(csv.name).toBe('poth-results.csv');
  const lines = csv.text.trim().split('\r\n');
  expect(lines[0]).toBe('field,json_value');
  const fields = Object.fromEntries(lines.slice(1).map(l => {
    const m = l.match(/^"([^"]*)","(.*)"$/s);
    return [m[1], JSON.parse(m[2].replace(/""/g, '"'))];
  }));
  expect(fields.results).toEqual(p.results);
  expect(fields.inputs).toEqual(p.inputs);
  expect(fields.settings).toEqual(p.settings);
  expect(fields.rawInput).toBe(SENN);
  expect(fields.checksum).toBe(rec.checksum);
  // change the data: the next export is the new analysis
  await enter(page, SMOKING);
  const p2 = (await exportJson(page)).payload;
  expect([p2.results.n, p2.results.poth.toFixed(3), p2.inputs.length]).toEqual([4, '0.669', 4]);
});

test('R scripts: the base-R check and the package replay carry the analysed scores, names and the page result', async ({ page }) => {
  await open(page);
  await enter(page, SENN);
  const j = (await exportJson(page)).payload;
  const chk = await download(page, page.locator('#btn-rscript'));
  expect(chk.name).toBe('poth-check.R');
  expect(chk.text).toContain('tok <- c("0.520264415346933906", "0.435817023500371770"');
  expect(chk.text).toContain('lab <- c("Acarbose", "Benfluorex", "Metformin", "Miglitol", "Pioglitazone", "Placebo", "Rosiglitazone", "Sitagliptin", "Sulfonylurea", "Vildagliptin")');
  expect(chk.text).toContain('S2 <- mean((s - 0.5)^2); S2max <- (n + 1) / (12 * (n - 1)); poth_raw <- S2 / S2max');
  expect(chk.text).toContain(`chk("POTH", ${j.results.poth}`);
  expect(chk.text).toContain('chk("n treatments", 10, n, 0)');
  await expect(page.locator('#rcheck-status')).toContainText('Downloaded poth-check.R');
  const pkg = await download(page, page.locator('#export-r'));
  expect(pkg.name).toBe('poth-results.R');
  expect(pkg.text).toContain('scores <- c(' + j.inputs.map(r => String(r.score)).join(', ') + ')');
  expect(pkg.text).toContain('names(scores) <- c("Acarbose", "Benfluorex"');
  expect(pkg.text).toContain('result <- poth::poth(x = scores)');
  expect(pkg.text).toContain(`poth = ${j.results.poth}, n = 10`);
  // names that need escaping in R strings; percent input
  await enter(page, '92%, Drug "A" 10 mg\n50%, beta\\blocker\n8%, C-3');
  const chk2 = (await download(page, page.locator('#btn-rscript'))).text;
  expect(chk2).toContain('tok <- c("92%", "50%", "8%")');
  expect(chk2).toContain('lab <- c("Drug \\"A\\" 10 mg", "beta\\\\blocker", "C-3")');
  expect(chk2).toContain('chk("percent input (1 = yes)", 1, as.numeric(pct), 0)');
  // editing the box removes the R-check result state: nothing to check until the input is valid again
  await enter(page, 'x');
  await expect(page.locator('#btn-rscript')).toBeDisabled();
  await expect(page.locator('#rcheck-status')).toHaveText('Run an analysis first: there is nothing to check in R yet.');
});

test('keyboard only: type scores, change the decimal mark, compute, load the example, open the import', async ({ page }) => {
  await open(page);
  await page.locator('#data').focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('0,9;A\n0,1;B');
  await expect(out(page)).toContainText('the decimal mark is ambiguous');
  await page.keyboard.press('Tab');
  await expect(page.locator('#decimal-mark')).toBeFocused();
  await page.locator('#decimal-mark').selectOption('comma');   // the keys that change a native select differ by platform
  await expect(big(page)).toHaveText('0.640');
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-run')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(big(page)).toHaveText('0.640');
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-example')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#data')).toHaveValue(/^0\.92, Drug A/);
  await expect(big(page)).toHaveText('0.629');
  await page.keyboard.press('Tab');
  await expect(page.locator('summary')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#csv-paste')).toBeVisible();
});

test('no page errors while every control is used', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors|favicon/i.test(m.text())) errors.push(m.text()); });
  await open(page);
  for (const text of [SENN, SMOKING, '0,9;A\n0,1;B', '92%, A\n8%, B', '0.9, A\n0.9, B\n0.9, C', 'x', '', '1, A\n1, B\n0, C\n0, D', SENN_SUCRA]) {
    await enter(page, text);
    for (const m of ['comma', 'point', 'auto']) await page.locator('#decimal-mark').selectOption(m);
    await page.locator('#btn-run').click();
  }
  for (const id of ['export-json', 'export-csv', 'export-r', 'btn-rscript']) await download(page, page.locator('#' + id));
  await page.locator('summary', { hasText: 'Import CSV' }).click();
  for (const text of ['score,treatment\n0.9,A\n0.1,B', 'bad', '']) { await page.locator('#csv-paste').fill(text); await page.locator('#btn-import').click(); }
  await page.locator('#csv-file').setInputFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('0.8,A\n0.2,B\n') });
  await expect(big(page)).toHaveText('0.360');
  await page.locator('#csv-file').setInputFiles({ name: 'b.csv', mimeType: 'text/csv', buffer: Buffer.from([0xff, 0xfe, 0x30]) });
  await expect(page.locator('#transfer-status')).toContainText('File could not be read');
  await page.getByRole('button', { name: 'Example' }).click();
  await expect(big(page)).toHaveText('0.629');
  expect(errors).toEqual([]);
});
