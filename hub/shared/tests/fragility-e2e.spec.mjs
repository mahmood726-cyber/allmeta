// fragility end-to-end workflow suite: every control of the page, driven only by real user events (typing,
// clicks, keyboard, selects) in the served page, with every download read back and compared with what the
// page shows. No validation hook (__alm...) is used to produce or to read a result.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs.
//
// Reference numbers. The CRAN package fragility is not available in the repository's bundled webR, so the
// reference was written for this suite in base R with metafor 4.8-0 (R 4.5.1), in two independent parts:
//   greedy     the documented frag.ma rule (each step tries one single-event change toward the null in every
//              study, control arms first and then treatment arms, keeps the change that moves the watched
//              confidence limit furthest, and stops at the first change that removes significance), with
//              every pooled fit made by metafor::rma.uni(measure, method, test, level, add, to, drop00, tau2);
//   exhaustive a brute-force search over every combination of m toward-null single-event changes, m = 1, 2, ...,
//              again fitted by rma.uni: the minimum number of toward-null changes. It was run on the small data sets
//              (k = 2 and k = 3); there the greedy count equals that minimum. Changes away from the null can
//              remove significance sooner by raising heterogeneity (k = 2 OR/RR: study B treatment 5 -> 1, four
//              changes); the published rule, and this page, count toward-null changes only.
// It is a reimplementation of the published rule, not the fragility package itself: agreement shows the page
// and an independent metafor-based search agree, FI by FI and step by step.
// The non-significant cases (the index that creates significance) were added after the page gained them; their
// reference is fragility::frag.ma itself, the CRAN 2.0 source (R/frag.ma.R) run with metafor 4.8-0 in webR.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const URL = '/fragility/index.html';
const BENIGN = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/;

const EXAMPLE_ROWS = [[8, 100, 18, 100, 'Study A'], [5, 90, 14, 95, 'Study B'], [11, 120, 21, 118, 'Study C'], [3, 60, 9, 62, 'Study D'], [7, 110, 16, 108, 'Study E']];
// the optional panels show numbers to 6 significant digits (the JSON exports keep full precision)
const six = (x) => String(Number(x.toPrecision(6)));
const text = (rows) => rows.map((r) => r.join(', ')).join('\n');
const K2 = '8, 100, 18, 100, A\n5, 90, 14, 95, B';
const DZ = '0, 100, 0, 100, A\n5, 90, 24, 95, B\n3, 50, 12, 50, C';

test.describe.configure({ timeout: 180_000 });

async function open(page) {
  await page.goto(URL);
  await expect(page.locator('#tbody tr')).toHaveCount(6);
  await expect(page.locator('#b3-run')).toBeAttached();
}
const row = (page, name) => page.locator('#tbody tr').filter({ has: page.locator('th', { hasText: name }) }).locator('td');
async function compute(page, data, measure) {
  await page.locator('#data').fill(data);
  await expect(page.locator('#tbody')).toHaveText('Input changed. Press Compute fragility index.');
  if (measure) await page.locator('#measure').selectOption(measure);
  await page.locator('#btn-run').click();
}
// the list of modifications as [text, repeat count] runs
async function path(page) {
  const items = await page.locator('#mods li').allTextContents();
  const out = [];
  for (const t of items) { if (out.length && out[out.length - 1][0] === t) out[out.length - 1][1]++; else out.push([t, 1]); }
  return out;
}
// Headless Chromium sometimes ignores a download that starts within a few milliseconds of the previous one (about 3 in
// 100 at automation speed in the last test's loop, none with 250 ms between clicks). One retry, then the test fails.
async function download(page, locator) {
  for (let attempt = 1; ; attempt++) {
    try {
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), locator.click()]);
      return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
    } catch (e) { if (attempt === 2) throw e; }
  }
}
const panel = (page, title) => page.locator('details').filter({ has: page.locator('summary', { hasText: title }) });

test('built-in example: pooled estimate, prediction interval, FI, FQ and the path equal the R reference for OR, RR and RD', async ({ page }) => {
  await open(page);
  // R greedy(e1=c(8,5,11,3,7), n1=c(100,90,120,60,110), e0=c(18,14,21,9,16), n0=c(100,95,118,62,108), "OR"):
  //   est=0.395117 [0.257957, 0.605208] FI=17 path: study 3 treatment +1 x14, study 3 control -1 x3
  //   exp(b -/+ qt(.975, 4) * sqrt(tau2 + se^2)) = 0.2159756, 0.7228479
  await expect(row(page, 'Studies / total participants')).toHaveText('5 / 963');
  await expect(row(page, 'Pooled OR (DL)')).toHaveText('0.395 (95% CI 0.258–0.605)');
  await expect(row(page, '95% prediction interval')).toHaveText('0.216–0.723');
  await expect(row(page, 'Fragility index')).toHaveText('17');
  await expect(row(page, 'Fragility quotient')).toHaveText('0.01765');          // 17 / 963
  await expect(row(page, 'Direction')).toHaveText('significance altered to non-significance');
  expect(await path(page)).toEqual([['Row 3 · Study C · treatment arm · +1 event', 14], ['Row 3 · Study C · control arm · −1 event', 3]]);
  // RR: est=0.440248 [0.300246, 0.645531] FI=16 path: study 3 treatment +1 x15, study 3 control -1 x1
  await page.locator('#measure').selectOption('RR');
  await expect(page.locator('#tbody')).toHaveText('Input changed. Press Compute fragility index.');
  await expect(page.locator('#mods li')).toHaveCount(0);
  await page.locator('#btn-run').click();
  await expect(row(page, 'Pooled RR (DL)')).toHaveText('0.440 (95% CI 0.300–0.646)');
  await expect(row(page, 'Fragility index')).toHaveText('16');
  await expect(row(page, 'Fragility quotient')).toHaveText('0.01661');
  //   exp(b -/+ qt(.975, 4) * sqrt(tau2 + se^2)) = 0.255996, 0.757113
  await expect(row(page, '95% prediction interval')).toHaveText('0.256–0.757');
  expect(await path(page)).toEqual([['Row 3 · Study C · treatment arm · +1 event', 15], ['Row 3 · Study C · control arm · −1 event', 1]]);
  // RD: est=-0.090902 [-0.130606, -0.051197] FI=21 (15 single-event changes over all five studies, then study 4 control -1 x6)
  await page.locator('#measure').selectOption('RD');
  await page.locator('#btn-run').click();
  await expect(row(page, 'Pooled RD (DL)')).toHaveText('-0.091 (95% CI -0.131–-0.051)');
  //   b -/+ qt(.975, 4) * sqrt(tau2 + se^2) = -0.147147, -0.034657
  await expect(row(page, '95% prediction interval')).toHaveText('-0.147–-0.035');
  await expect(row(page, 'Fragility index')).toHaveText('21');
  const p = await path(page);
  expect(p.slice(0, 2)).toEqual([['Row 4 · Study D · treatment arm · +1 event', 1], ['Row 2 · Study B · treatment arm · +1 event', 2]]);
  expect(p[p.length - 1]).toEqual(['Row 4 · Study D · control arm · −1 event', 6]);
  await expect(page.locator('#mods li')).toHaveCount(21);
});

test('direction of effect: with the arms swapped the estimate inverts and the changes go the other way', async ({ page }) => {
  await open(page);
  await compute(page, text(EXAMPLE_ROWS.map(([a, b, c, d, l]) => [c, d, a, b, l])));
  // R greedy with the arms swapped: est=2.530896 [1.652323, 3.876622] FI=17 path: 3 control +1 x14, 3 treatment -1 x2, 3 control +1 x1
  await expect(row(page, 'Pooled OR (DL)')).toHaveText('2.531 (95% CI 1.652–3.877)');
  await expect(row(page, 'Fragility index')).toHaveText('17');
  expect(await path(page)).toEqual([['Row 3 · Study C · control arm · +1 event', 14], ['Row 3 · Study C · treatment arm · −1 event', 2], ['Row 3 · Study C · control arm · +1 event', 1]]);
});

test('two studies: FI equals the exhaustive toward-null minimum for OR, RR and RD', async ({ page }) => {
  await open(page);
  // R greedy / exhaustive on e1=c(8,5), n1=c(100,90), e0=c(18,14), n0=c(100,95):
  //   OR est=0.372346 [0.188537, 0.735354] FI=5 (minimum 5)   RR est=0.416720 [0.225806, 0.769046] FI=5 (minimum 5)
  //   RD est=-0.095602 [-0.158312, -0.032892] FI=6 (minimum 6)
  for (const [m, pooled, fi, fq] of [['OR', '0.372 (95% CI 0.189–0.735)', '5', '0.01299'], ['RR', '0.417 (95% CI 0.226–0.769)', '5', '0.01299'], ['RD', '-0.096 (95% CI -0.158–-0.033)', '6', '0.01558']]) {
    await compute(page, K2, m);
    await expect(row(page, 'Studies / total participants')).toHaveText('2 / 385');
    await expect(row(page, `Pooled ${m} (DL)`)).toHaveText(pooled);
    await expect(row(page, 'Fragility index')).toHaveText(fi);
    await expect(row(page, 'Fragility quotient')).toHaveText(fq);
    await expect(page.locator('#mods li')).toHaveCount(Number(fi));
  }
});

test('zero cells and double-zero studies: half-cell correction as metafor, the double-zero study is kept', async ({ page }) => {
  await open(page);
  // R: e1=c(0,0), n1=c(100,90), e0=c(18,14), n0=c(100,95): est=0.026231 [0.003547, 0.193975] FI=4 (minimum 4), path 2 treatment +1 x4
  await compute(page, '0, 100, 18, 100, A\n0, 90, 14, 95, B', 'OR');
  await expect(row(page, 'Pooled OR (DL)')).toHaveText('0.026 (95% CI 0.004–0.194)');
  await expect(row(page, 'Fragility index')).toHaveText('4');
  expect(await path(page)).toEqual([['Row 2 · B · treatment arm · +1 event', 4]]);
  // R: e1=c(0,5,3), n1=c(100,90,50), e0=c(0,24,12), n0=c(100,95,50) (drop00 = FALSE):
  //   OR est=0.196866 [0.089264, 0.434174] FI=2 (minimum 2), path 1 treatment +1 x2;  RR est=0.242251 [0.118149, 0.496709] FI=2
  //   RD est=-0.117608 [-0.271912, 0.036696]: not significant. fragility::frag.ma 2.0 (CRAN source, metafor 4.8-0):
  //   non-significance altered to significance, FI=4, FQ=0.00824742, path study 1 control +1 x4
  await compute(page, DZ, 'OR');
  await expect(row(page, 'Studies / total participants')).toHaveText('3 / 485');
  await expect(row(page, 'Pooled OR (DL)')).toHaveText('0.197 (95% CI 0.089–0.434)');
  await expect(row(page, 'Fragility index')).toHaveText('2');
  expect(await path(page)).toEqual([['Row 1 · A · treatment arm · +1 event', 2]]);
  await compute(page, DZ, 'RR');
  await expect(row(page, 'Pooled RR (DL)')).toHaveText('0.242 (95% CI 0.118–0.497)');
  await expect(row(page, 'Fragility index')).toHaveText('2');
  await compute(page, DZ, 'RD');
  await expect(row(page, 'Pooled RD (DL)')).toHaveText('-0.118 (95% CI -0.272–0.037)');
  // a non-significant result gets the number of changes that create significance, as frag.ma reports it
  await expect(row(page, 'Fragility index')).toHaveText('4');
  await expect(row(page, 'Fragility quotient')).toHaveText('0.00825');
  await expect(row(page, 'Direction')).toHaveText('non-significance altered to significance (pooled effect moved below the null)');
  expect(await path(page)).toEqual([['Row 1 · A · control arm · +1 event', 4]]);
});

test('too little data: nothing, one study and one study after a bad row are refused in words that say what is needed', async ({ page }) => {
  await open(page);
  // the page needs two studies (frag.ma stops for one): the empty-box message must not ask for "at least one"
  await compute(page, '');
  await expect(page.locator('#tbody')).toHaveText('Paste at least two valid 2×2 studies.');
  await expect(page.locator('#btn-export')).toBeDisabled();
  await compute(page, '# only a comment\n\n');
  await expect(page.locator('#tbody')).toHaveText('Paste at least two valid 2×2 studies.');
  await compute(page, '8, 100, 18, 100, A');
  await expect(row(page, 'Fragility index')).toHaveText('n/a');
  await expect(row(page, 'Direction')).toContainText('at least two studies are needed');
  await expect(row(page, 'Pooled OR (DL)')).toHaveText('— (95% CI —–—)');
  // with one study nothing was tested: the list must not say the result "is not significant or cannot be flipped"
  await expect(page.locator('#mods li')).toHaveText(['(none: no fragility index was computed)']);
  await expect(page.locator('#btn-export')).toBeDisabled();
  await page.locator('#rcheck-dl').click();
  await expect(page.locator('#rcheck-status')).toHaveText('Nothing to check: enter at least two valid 2x2 studies.');
});

test('rows the page cannot read are refused by line and nothing is analysed', async ({ page }) => {
  await open(page);
  const cases = [
    '8,5, 100, 18, 100',            // decimal comma shifts the columns: events 5 of 100, then 18 > ... refused or mis-shaped
    '8.0, 100, 18, 100, A',         // decimal point
    '8, 1,000, 18, 1,000, A',       // thousands separator
    '8; 100; 18; 100; A',           // semicolons
    '8 100 18 100 A',               // spaces only
    '-1, 100, 18, 100, A',
    '−1, 100, 18, 100, A',     // U+2212 minus
    '+8, 100, 18, 100, A',
    '1e1, 100, 18, 100, A',
    '101, 100, 18, 100, A',         // more events than participants
    '8, 0, 18, 100, A',             // empty arm
    '8, 100, 18',                   // a count missing
    ', 100, 18, 100, A',
    'A, 8, 100, 18, 100',           // label first (the rare-events page's order)
    'treatEvents, treatTotal, ctrlEvents, ctrlTotal, label',   // header row without #
    '9007199254740993, 9007199254740993, 1, 2, A',
  ];
  for (const bad of cases) {
    await compute(page, K2 + '\n' + bad);
    await expect(page.locator('#tbody')).toHaveText('Not computed: correct line 3; no rows were analysed.');
    await expect(page.locator('#mods li')).toHaveCount(0);
    await expect(page.locator('#btn-export')).toBeDisabled();
  }
  await compute(page, 'x\n' + K2 + '\n\n# note\ny');
  await expect(page.locator('#tbody')).toHaveText('Not computed: correct line 1, line 6; no rows were analysed.');
});

test('tabs, CRLF, BOM, non-breaking spaces, comments, quoted labels and trailing commas give the same analysis', async ({ page }) => {
  await open(page);
  const variants = [K2, K2.replace(/, /g, '\t'), '﻿' + K2, K2.replace(/\n/g, '\r\n') + '\r\n', K2.replace(/, /g, ', '),
    '# e1, n1, e0, n0, label\n\n' + K2.replace('\n', '\n\n# second\n'), '  ' + K2.replace('\n', '  \n   ')];
  for (const v of variants) {
    await compute(page, v);
    await expect(row(page, 'Pooled OR (DL)')).toHaveText('0.372 (95% CI 0.189–0.735)');
    await expect(row(page, 'Fragility index')).toHaveText('5');
    expect(await path(page)).toEqual([['Row 1 · A · treatment arm · +1 event', 5]]);
  }
  // labels: a quoted label keeps its comma, an unquoted one keeps everything after the fourth comma, a missing one is numbered
  await compute(page, '8, 100, 18, 100, "Smith, 2010"\n5, 90, 14, 95,');
  expect(await path(page)).toEqual([['Row 1 · Smith, 2010 · treatment arm · +1 event', 5]]);
  await compute(page, '8, 100, 18, 100,\n5, 90, 14, 95, B');
  expect(await path(page)).toEqual([['Row 1 · Study 1 · treatment arm · +1 event', 5]]);
  await compute(page, '8, 100, 18, 100, <img src=x onerror=alert(1)>\n5, 90, 14, 95, B');
  await expect(page.locator('#mods li').first()).toHaveText('Row 1 · <img src=x onerror=alert(1)> · treatment arm · +1 event');
  await expect(page.locator('#mods img')).toHaveCount(0);
});

test('result JSON: read back, it holds the inputs, the numbers on screen and the counts after the listed changes', async ({ page }) => {
  await open(page);
  const d = await download(page, page.locator('#btn-export'));
  expect(d.name).toBe('fragility-result.json');
  const j = JSON.parse(d.text);
  expect(j).toMatchObject({ measure: 'OR', method: 'DL', level: 0.95, k: 5, N: 963 });
  expect(j.source).toBe(await page.locator('#data').inputValue());
  expect(j.rows.map((r) => [r.counts.e1, r.counts.n1, r.counts.e0, r.counts.n0, r.label])).toEqual(EXAMPLE_ROWS);
  const r = j.results;
  await expect(row(page, 'Pooled OR (DL)')).toHaveText(`${r.est.toFixed(3)} (95% CI ${r.lo.toFixed(3)}–${r.hi.toFixed(3)})`);
  await expect(row(page, 'Fragility index')).toHaveText(String(r.FI));
  await expect(row(page, 'Fragility quotient')).toHaveText(r.FQ.toFixed(5));
  await expect(row(page, 'Direction')).toHaveText(r.dir);
  expect(r.sig).toBe(true);
  expect(r.mods).toHaveLength(r.FI);
  const shown = await page.locator('#mods li').allTextContents();
  expect(r.mods.map((m) => `Row ${m.study} · ${j.rows[m.study - 1].label} · ${m.arm} arm · ${m.dir > 0 ? '+1' : '−1'} event`)).toEqual(shown);
  // counts after the changes: study 3 treatment 11 + 14, control 21 - 3; everything else untouched
  expect(j.modified).toEqual([{ e1: 8, n1: 100, e0: 18, n0: 100 }, { e1: 5, n1: 90, e0: 14, n0: 95 }, { e1: 25, n1: 120, e0: 18, n0: 118 }, { e1: 3, n1: 60, e0: 9, n0: 62 }, { e1: 7, n1: 110, e0: 16, n0: 108 }]);
  // changing the measure disables the export until the new analysis exists; the new file is the new analysis
  await page.locator('#measure').selectOption('RD');
  await expect(page.locator('#btn-export')).toBeDisabled();
  await page.locator('#btn-run').click();
  const j2 = JSON.parse((await download(page, page.locator('#btn-export'))).text);
  expect(j2.measure).toBe('RD');
  expect(j2.results.FI).toBe(21);
  await expect(row(page, 'Pooled RD (DL)')).toHaveText(`${j2.results.est.toFixed(3)} (95% CI ${j2.results.lo.toFixed(3)}–${j2.results.hi.toFixed(3)})`);
  // a non-significant result exports too, with the changes that create significance.
  // fragility::frag.ma 2.0 (e1=c(8,5), n1=c(100,90), e0=c(9,6), n0=c(100,95), "OR"): non-significance altered to
  //   significance, FI=8, FQ=0.02077922; sid 1 1 2 1 2 1 1 1; control +1 +1 then treatment -1 x6
  await compute(page, '8, 100, 9, 100, A\n5, 90, 6, 95, B', 'OR');
  await expect(row(page, 'Fragility index')).toHaveText('8');
  const j3 = JSON.parse((await download(page, page.locator('#btn-export'))).text);
  expect(j3.results).toMatchObject({ sig: false, FI: 8, dir: 'non-significance altered to significance' });
  expect(j3.results.FQ).toBeCloseTo(8 / 385, 12);
  expect(j3.results.mods.map((m) => `${m.study}:${m.arm}:${m.dir}`)).toEqual(['1:control:1', '1:control:1', '2:treatment:-1',
    '1:treatment:-1', '2:treatment:-1', '1:treatment:-1', '1:treatment:-1', '1:treatment:-1']);
  expect(j3.rows.map((x) => x.counts)).toEqual([{ e1: 8, n1: 100, e0: 9, n0: 100 }, { e1: 5, n1: 90, e0: 6, n0: 95 }]);
  expect(j3.modified).toEqual([{ e1: 4, n1: 100, e0: 11, n0: 100 }, { e1: 3, n1: 90, e0: 6, n0: 95 }]);
});

test('R script download: inputs, measure, displayed numbers and path are those on screen; stale input gives no script', async ({ page }) => {
  await open(page);
  await compute(page, DZ.replace('A', 'O\'Brien "x" \\ é'), 'RR');
  const d = await download(page, page.locator('#rcheck-dl'));
  expect(d.name).toBe('fragility-r-check.R');
  await expect(page.locator('#rcheck-status')).toContainText('R script downloaded');
  expect(d.text).toContain('measure <- "RR"');
  expect(d.text).toContain('e1 <- c(0, 5, 3); n1 <- c(100, 90, 50)');
  expect(d.text).toContain('e0 <- c(0, 24, 12); n0 <- c(100, 95, 50)');
  expect(d.text).toContain('label <- c("O\'Brien \\"x\\" \\\\ é", "B", "C")');
  expect(d.text).toContain('method = "DL", add = 1/2, to = "only0", drop00 = FALSE');
  const m = /^page <- list\(est = ([\d.e-]+), lo = ([\d.e-]+), hi = ([\d.e-]+), sig = (TRUE|FALSE), FI = (\d+|NA), FQ = ([\d.e-]+|NA), dir = "([^"]*)"\)$/m.exec(d.text);
  expect(m).not.toBeNull();
  await expect(row(page, 'Pooled RR (DL)')).toHaveText(`${Number(m[1]).toFixed(3)} (95% CI ${Number(m[2]).toFixed(3)}–${Number(m[3]).toFixed(3)})`);
  await expect(row(page, 'Fragility index')).toHaveText(m[5]);
  await expect(row(page, 'Fragility quotient')).toHaveText(Number(m[6]).toFixed(5));
  await expect(row(page, 'Direction')).toHaveText(m[7]);
  expect(d.text).toContain('page_path <- as.character(c("1:treatment:+1", "1:treatment:+1"))');
  // an edit makes the analysis stale: no script is offered for numbers that are no longer on screen
  await page.locator('#data').press('End');
  await page.locator('#data').pressSequentially(' ');
  await expect(page.locator('#rcheck-status')).toHaveText('');
  await page.locator('#rcheck-dl').click();
  await expect(page.locator('#rcheck-status')).toHaveText('Nothing to check: enter at least two valid 2x2 studies.');
});

test('sensitivity panel: every estimator, alpha and null value gives the FI of the R reference; JSON equals the panel', async ({ page }) => {
  await open(page);
  const p = panel(page, 'Optional fragility sensitivity analysis');
  await p.locator('summary').click();
  const out = page.locator('#parity-result');
  await expect(out).toHaveText('Choose settings and run.');
  await expect(page.locator('#parity-method option')).toHaveText(['PM', 'EB', 'SJ', 'HS', 'HE', 'DL', 'FE']);
  await expect(page.locator('#parity-method')).toHaveValue('DL');
  // R greedy(..., "OR", method = M) on the built-in example: PM 18, EB 18, SJ 18 (tau2 = 0.00167302), HS 19, HE 20, DL 17, FE 21
  for (const [method, fi] of [['PM', 18], ['EB', 18], ['SJ', 18], ['HS', 19], ['HE', 20], ['DL', 17], ['FE', 21]]) {
    await page.locator('#parity-method').selectOption(method);
    await expect(out).toHaveText('Input changed. Run sensitivity analysis.');
    await expect(page.locator('#parity-export')).toBeDisabled();
    await page.locator('#parity-run').click();
    await expect(out).toContainText(`${method}; OR; 95% confidence interval; null 1`);
    await expect(out).toContainText(`FI: ${fi}; FQ: ${six(fi / 963)}`);
    await expect(out).toContainText('Significance altered to non-significance.');
    expect((await out.textContent()).split('\n').filter((l) => /event$/.test(l))).toHaveLength(fi);
  }
  await page.locator('#parity-method').selectOption('SJ');
  await page.locator('#parity-run').click();
  expect(Number(/Tau²: ([\d.e-]+);/.exec(await out.textContent())[1])).toBeCloseTo(0.00167302, 7);
  await page.locator('#parity-method').selectOption('DL');
  // alpha. R greedy(level = 99): CI [0.225610, 0.691978] FI=12;  level = 90: CI [0.276260, 0.565110] FI=20
  for (const [alpha, level, lo, hi, fi] of [['0.01', '99%', 0.225610, 0.691978, 12], ['0.1', '90%', 0.276260, 0.565110, 20], ['0.001', '99.9%', null, null, null]]) {
    await page.locator('#parity-alpha').fill(alpha);
    await page.locator('#parity-run').click();
    await expect(out).toContainText(`DL; OR; ${level} confidence interval; null 1`);
    if (fi == null) continue;
    const m = /Pooled: ([\d.e-]+) \[([\d.e-]+), ([\d.e-]+)\]/.exec(await out.textContent());
    expect(Number(m[1])).toBeCloseTo(0.395117, 6);
    expect(Number(m[2])).toBeCloseTo(lo, 6);
    expect(Number(m[3])).toBeCloseTo(hi, 6);
    await expect(out).toContainText(`FI: ${fi};`);
  }
  for (const [bad, message] of [['5', 'alpha: 5 must be between 0 and 1 (exclusive)'], ['0', 'alpha: 0 must be between 0 and 1 (exclusive)'], ['', 'alpha: empty value']]) {
    await page.locator('#parity-alpha').fill(bad);
    await page.locator('#parity-run').click();
    await expect(out).toHaveText('Not computed: ' + message);
    await expect(page.locator('#parity-export')).toBeDisabled();
  }
  // null value. R greedy(null = 0.8): FI=10;  null = 0.5 lies inside the interval: no FI
  await page.locator('#parity-alpha').fill('0.05');
  await page.locator('#parity-null').fill('0.8');
  await page.locator('#parity-run').click();
  await expect(out).toContainText('DL; OR; 95% confidence interval; null 0.8');
  await expect(out).toContainText('FI: 10;');
  await page.locator('#parity-null').fill('0.5');
  await page.locator('#parity-run').click();
  await expect(out).toContainText('FI: not computed; FQ: not computed');
  await expect(out).toContainText('Initially non-significant; reverse fragility is not offered.');
  // RD with a null of -0.02. R greedy(measure = "RD", null = -0.02): FI=14
  await page.locator('#measure').selectOption('RD');
  await page.locator('#parity-null').fill('-0.02');
  await page.locator('#parity-run').click();
  await expect(out).toContainText('DL; RD; 95% confidence interval; null -0.02');
  await expect(out).toContainText('FI: 14;');
  // JSON
  const d = await download(page, page.locator('#parity-export'));
  expect(d.name).toBe('fragility-sensitivity.json');
  const j = JSON.parse(d.text);
  expect(j).toMatchObject({ schema: 'fragility-sensitivity-v1', FI: 14, options: { measure: 'RD', method: 'DL', alpha: 0.05, nullValue: -0.02 } });
  expect(j.sourceText).toBe(await page.locator('#data').inputValue());
  expect(j.studies.map((s) => [s.e1, s.n1, s.e0, s.n0])).toEqual(EXAMPLE_ROWS.map((r) => r.slice(0, 4)));
  expect(j.labels).toEqual(EXAMPLE_ROWS.map((r) => r[4]));
  expect(j.modifications).toHaveLength(14);
  await expect(out).toContainText(`Pooled: ${six(j.pooled.est)} [${six(j.pooled.lo)}, ${six(j.pooled.hi)}]`);
  await expect(out).toContainText(`FQ: ${six(j.FQ)}`);
});

test('interval panel: z, t and Knapp-Hartung tests and the zero-cell options give the FI of the R reference', async ({ page }) => {
  await open(page);
  const p = panel(page, 'Optional interval and data handling sensitivity');
  await p.locator('summary').click();
  const out = page.locator('#b2-result');
  const run = async () => { await page.locator('#b2-run').click(); return out.textContent(); };
  const ci = (t) => /Pooled: ([\d.e-]+) \[([\d.e-]+), ([\d.e-]+)\]/.exec(t).slice(1).map(Number);
  // R greedy(..., "OR", test = T) on the built-in example:
  //   z [0.257957, 0.605208] p=1.96957e-05 FI=17;  t [0.215976, 0.722848] p=0.0129675 FI=11;
  //   knha [0.328688, 0.474971] p=0.000150754 FI=12;  adhoc = t here (the Knapp-Hartung factor is below 1) FI=11
  for (const [t, lo, hi, pval, fi] of [['z', 0.257957, 0.605208, 1.96957e-5, 17], ['t', 0.215976, 0.722848, 0.0129675, 11], ['knha', 0.328688, 0.474971, 0.000150754, 12], ['adhoc', 0.215976, 0.722848, 0.0129675, 11]]) {
    await page.locator('#b2-test').selectOption(t);
    await expect(out).toHaveText('Input changed. Run alternate analysis.');
    const s = await run();
    expect(s).toContain(`DL; OR; test ${t}; 95% confidence interval`);
    const c = ci(s);
    expect(c[0]).toBeCloseTo(0.395117, 6);
    expect(c[1]).toBeCloseTo(lo, 6);
    expect(c[2]).toBeCloseTo(hi, 6);
    expect(Number(/Original pooled p-value: ([\d.e-]+)/.exec(s)[1]) / pval).toBeCloseTo(1, 4);
    expect(s).toContain(`FI: ${fi}; FQ: ${six(fi / 963)}`);
    expect(s.split('\n').filter((l) => /event$/.test(l))).toHaveLength(fi);
  }
  await page.locator('#b2-test').selectOption('z');
  // zero-cell handling on a data set with a double-zero study. R greedy(e1=c(0,5,3), n1=c(100,90,50), e0=c(0,24,12), n0=c(100,95,50), "OR", ...):
  //   default est=0.196866 FI=2;  drop00=TRUE est=0.183811 FI=2;  to="all" est=0.213950 FI=2;  to="if0all" est=0.213950 FI=2;
  //   to="none" est=0.183811 FI=5;  add=0.1 est=0.186447 FI=6;  tau2=0.2 est=0.205203 [0.075880, 0.554932] FI=7;  tau2=0 FI=11
  await page.locator('#data').fill(DZ);
  await expect(out).toHaveText('Input changed. Run alternate analysis.');
  const set = async (o) => {
    await page.locator('#b2-drop').selectOption(o.drop || 'false');
    await page.locator('#b2-to').selectOption(o.to || 'only0');
    await page.locator('#b2-add').fill(o.add || '0.5');
    await page.locator('#b2-tau').fill(o.tau || '');
  };
  for (const [o, est, fi, audit] of [
    [{}, 0.196866, 2, 'Row 1 (A): Continuity correction applied to all four cells; correction 0.5'],
    [{ drop: 'true' }, 0.183811, 2, 'Row 1 (A): Excluded double-zero/all-event row; correction 0'],
    [{ to: 'all' }, 0.213950, 2, 'Row 2 (B): Continuity correction applied to all four cells; correction 0.5'],
    [{ to: 'if0all' }, 0.213950, 2, 'Row 3 (C): Continuity correction applied to all four cells; correction 0.5'],
    [{ to: 'none' }, 0.183811, 5, 'Row 1 (A): Omitted non-finite effect or variance; correction 0'],
    [{ add: '0.1' }, 0.186447, 6, 'Row 1 (A): Continuity correction applied to all four cells; correction 0.1'],
    [{ tau: '0.2' }, 0.205203, 7, 'Tau squared: 0.2;'],
    [{ tau: '0' }, 0.196866, 11, 'Tau squared: 0;'],
    [{ tau: '-1' }, 0.196866, 11, 'tau2: -1 constrained to 0, as in metafor.'],
  ]) {
    await set(o);
    const s = await run();
    expect(ci(s)[0]).toBeCloseTo(est, 6);
    expect(s).toContain(`FI: ${fi}; FQ: ${six(fi / 485)}`);
    expect(s).toContain(audit);
  }
  // R path for add = 0.1: 3 treatment +1 x2, 1 treatment +1, 3 treatment +1 x2, 3 control -1
  await set({ add: '0.1' });
  expect((await run()).split('\n').filter((l) => /event$/.test(l))).toEqual(['Row 3 (C): treatment +1 event', 'Row 3 (C): treatment +1 event',
    'Row 1 (A): treatment +1 event', 'Row 3 (C): treatment +1 event', 'Row 3 (C): treatment +1 event', 'Row 3 (C): control -1 event']);
  const d = await download(page, page.locator('#b2-export'));
  expect(d.name).toBe('fragility-alternate.json');
  const j = JSON.parse(d.text);
  expect(j).toMatchObject({ schema: 'fragility-alternate-v2', FI: 6, labels: ['A', 'B', 'C'], options: { measure: 'OR', method: 'DL', test: 'z', drop00: false, add: 0.1, to: 'only0' } });
  expect(j.sourceText).toBe(DZ);
  expect(j.modifications).toHaveLength(6);
  const shown = ci(await out.textContent());     // exp() of the exported log-scale values (engines differ in the last digit of exp)
  expect(Math.abs(shown[0] / Math.exp(j.pooled.est) - 1)).toBeLessThan(1e-5);
  expect(Math.abs(shown[1] / Math.exp(j.pooled.lo) - 1)).toBeLessThan(1e-5);
  expect(Math.abs(shown[2] / Math.exp(j.pooled.hi) - 1)).toBeLessThan(1e-5);
  for (const [bad, message] of [['', 'add: empty value'], ['-0.5', 'sampling variance']]) {
    await page.locator('#b2-add').fill(bad);
    await page.locator('#b2-run').click();
    await expect(out).toContainText('Not computed: ');
    await expect(out).toContainText(message);
    await expect(page.locator('#b2-export')).toBeDisabled();
  }
});

test('trajectory panel: one step per change, ending where significance is lost; the plot and JSON hold the same steps', async ({ page }) => {
  await open(page);
  const p = panel(page, 'Optional modification trajectory and heterogeneity');
  await p.locator('summary').click();
  const out = page.locator('#b3-result');
  await page.locator('#b3-run').click();
  let s = await out.textContent();
  expect(s).toContain('DL; OR; log OR / log RR or raw RD; 95% z confidence limits');
  // R: rma(measure="OR", ..., method="DL") on the built-in example: tau2=0, Q=0.3714831, I2=0
  expect(Number(/Q: ([\d.e-]+);/.exec(s)[1])).toBeCloseTo(0.3714831, 6);
  expect(s).toContain('Original tau squared: 0;');
  expect(s).toContain('FI: 17; Significance altered to non-significance.');
  const steps = s.split('\n').filter((l) => /^\d+\t/.test(l)).map((l) => l.split('\t').map(Number));
  expect(steps.map((x) => x[0])).toEqual(Array.from({ length: 17 }, (_, i) => i + 1));
  for (const x of steps.slice(0, 16)) expect(x[3]).toBeLessThan(0);        // still significant (upper limit of log OR below 0)
  expect(steps[16][3]).toBeGreaterThanOrEqual(0);                           // the 17th change removes significance
  // the last line of the event trajectory is the modified study of the main result (control 18, treatment 25)
  expect(s).toContain('Step 17, Study C: 18 / 25');
  expect(s).toContain('Step 17, Study A: 18 / 8');
  // plot: one point per step, study and arm; tooltips name them
  await expect(page.locator('#b3-plot svg circle')).toHaveCount(17 * 5 * 2);
  await expect(page.locator('#b3-plot svg polyline')).toHaveCount(10);
  await expect(page.locator('#b3-plot svg circle title').first()).toHaveText('Study A; control; step 1; events 18');
  await expect(page.locator('#b3-plot svg')).toHaveAttribute('aria-label', 'Event counts by study and arm after each modification');
  const d = await download(page, page.locator('#b3-export'));
  expect(d.name).toBe('fragility-trajectory.json');
  const j = JSON.parse(d.text);
  expect(j).toMatchObject({ schema: 'fragility-trajectory-v3', FI: 17, source: { kind: 'page' } });
  expect(j.steps).toHaveLength(17);
  expect(j.steps.map((x) => [x.step, Number(six(x.est)), Number(six(x.lo)), Number(six(x.hi))])).toEqual(steps);
  expect(j.steps[16].events[2]).toEqual({ e0: 18, e1: 25 });
  // named-column JSON rows
  await page.locator('#b3-source').selectOption('named');
  await expect(out).toHaveText('Input changed. Run trajectory analysis.');
  await expect(page.locator('#b3-plot svg')).toHaveCount(0);
  await expect(page.locator('#b3-export')).toBeDisabled();
  await page.locator('#b3-run').click();
  await expect(out).toContainText('Not computed: ');
  await page.locator('#b3-data').fill('[{"te":8,"tn":100,"ce":18,"cn":100},{"te":5,"tn":90,"ce":14,"cn":95}]');
  await page.locator('#b3-run').click();
  await expect(out).toHaveText('Not computed: row 1, column e1: missing value for e1');
  for (const [k, v] of [['e1', 'te'], ['n1', 'tn'], ['e0', 'ce'], ['n0', 'cn']]) await page.locator('#b3-' + k).fill(v);
  await page.locator('#b3-run').click();
  s = await out.textContent();
  expect(s).toContain('FI: 5; Significance altered to non-significance.');   // the two-study data: R FI=5
  expect(s).toContain('Step 5, Row 1: 18 / 13');
  await expect(page.locator('#b3-plot svg circle')).toHaveCount(5 * 2 * 2);
});

test('changing the data, the measure: clears every panel and disables every export; the example recomputes the main result and keeps the main export enabled', async ({ page }) => {
  await open(page);
  for (const t of ['Optional fragility sensitivity analysis', 'Optional interval and data handling sensitivity', 'Optional modification trajectory and heterogeneity']) await panel(page, t).locator('summary').click();
  const runAll = async () => {
    await page.locator('#btn-run').click();
    for (const id of ['parity-run', 'b2-run', 'b3-run']) await page.locator('#' + id).click();
    for (const id of ['btn-export', 'parity-export', 'b2-export', 'b3-export']) await expect(page.locator('#' + id)).toBeEnabled();
    await expect(page.locator('#b3-plot svg')).toHaveCount(1);
  };
  const expectCleared = async (main) => {
    if (main) await expect(page.locator('#tbody')).toHaveText('Input changed. Press Compute fragility index.');
    if (main) await expect(page.locator('#mods li')).toHaveCount(0);
    await expect(page.locator('#parity-result')).toHaveText('Input changed. Run sensitivity analysis.');
    await expect(page.locator('#b2-result')).toHaveText('Input changed. Run alternate analysis.');
    await expect(page.locator('#b3-result')).toHaveText('Input changed. Run trajectory analysis.');
    await expect(page.locator('#b3-plot svg')).toHaveCount(0);
    for (const id of main ? ['btn-export', 'parity-export', 'b2-export', 'b3-export'] : ['parity-export', 'b2-export', 'b3-export']) await expect(page.locator('#' + id)).toBeDisabled();
  };
  await runAll();
  await page.locator('#data').press('End');
  await page.locator('#data').pressSequentially('\n1, 50, 9, 50, F');
  await expectCleared(true);
  await runAll();
  await expect(row(page, 'Studies / total participants')).toHaveText('6 / 1063');
  await page.locator('#measure').selectOption('RR');
  await expectCleared(true);
  await runAll();
  await expect(page.locator('#parity-result')).toContainText('DL; RR;');
  await expect(page.locator('#b2-result')).toContainText('DL; RR;');
  await expect(page.locator('#b3-result')).toContainText('DL; RR;');
  // Load example recomputes the main result at once (with the measure still selected) and clears the panels
  await page.locator('#btn-example').click();
  await expect(row(page, 'Studies / total participants')).toHaveText('5 / 963');
  await expect(row(page, 'Pooled RR (DL)')).toHaveText('0.440 (95% CI 0.300–0.646)');
  await expectCleared(false);
  await expect(page.locator('#btn-export')).toBeEnabled();
});

test('keyboard only: data box, measure, Compute, export and Load example are reached in order and work', async ({ page }) => {
  await open(page);
  await page.locator('#data').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#measure')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-run')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-export')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-example')).toBeFocused();
  await page.locator('#data').fill(K2);
  await page.locator('#data').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-run')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(row(page, 'Fragility index')).toHaveText('5');
  // the list of changes can be focused (it scrolls) and has a name
  await expect(page.locator('#mods')).toHaveAttribute('tabindex', '0');
  await expect(page.locator('#mods')).toHaveAttribute('aria-label', 'Applied event modifications');
});

test('Check in R in the browser (WebR): pooled estimate, limits and significance agree; the verdict clears on change', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'WebR start-up is slow; one engine is enough for the in-page R run');
  test.setTimeout(420_000);
  await open(page);
  await page.locator('#rcheck-webr').click();
  await expect(page.locator('#rcheck-status')).toContainText('MATCH 4/4 (partial: pooled estimate only; FI/FQ NOT checked, package fragility unavailable)', { timeout: 360_000 });
  await expect(page.locator('#rcheck-out')).toContainText('pooled OR (DL)');
  await expect(page.locator('#rcheck-out')).toContainText("PACKAGE NOT AVAILABLE: 'fragility'");
  await page.locator('#measure').selectOption('RR');
  await expect(page.locator('#rcheck-status')).toHaveText('');
  await expect(page.locator('#rcheck-out')).toBeHidden();
});

test('no page errors while every control is used', async ({ page }) => {
  test.setTimeout(900_000);   // many fragility searches in one test; WebKit in CI ran out of the suite's 180 s
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  await open(page);
  for (const t of ['Optional fragility sensitivity analysis', 'Optional interval and data handling sensitivity', 'Optional modification trajectory and heterogeneity']) await panel(page, t).locator('summary').click();
  const data = [text(EXAMPLE_ROWS), K2, DZ, '', 'x', '8, 100, 18, 100, A', '0, 3, 3, 3, A\n0, 3, 3, 3, B', '3, 3, 0, 3, A\n3, 3, 0, 3, B',
    '100, 100, 100, 100, A\n90, 90, 95, 95, B', '8.5, 100, 18, 100, A\n5, 90, 14, 95, B', '100, 10000, 900, 10000, A\n120, 10000, 800, 10000, B'];
  for (const d of data) for (const m of ['OR', 'RR', 'RD']) {
    await page.locator('#data').fill(d);
    await page.locator('#measure').selectOption(m);
    await page.locator('#btn-run').click();
    for (const id of ['parity-run', 'b2-run', 'b3-run']) await page.locator('#' + id).click();
    // every download is awaited before the next click (a browser may drop a download started while another is still starting)
    const analysed = await page.locator('#btn-export').isEnabled();
    if (analysed) await download(page, page.locator('#btn-export'));
    for (const id of ['parity-export', 'b2-export', 'b3-export']) if (await page.locator('#' + id).isEnabled()) await download(page, page.locator('#' + id));
    if (analysed) await download(page, page.locator('#rcheck-dl'));
    else { await page.locator('#rcheck-dl').click(); await expect(page.locator('#rcheck-status')).toContainText('Nothing to check'); }
  }
  await page.locator('#btn-example').click();
  await page.locator('#measure').selectOption('OR');
  for (const method of ['PM', 'EB', 'SJ', 'HS', 'HE', 'DL', 'FE']) { await page.locator('#parity-method').selectOption(method); await page.locator('#parity-run').click(); }
  for (const t of ['z', 't', 'knha', 'adhoc']) for (const drop of ['false', 'true']) for (const to of ['only0', 'all', 'if0all', 'none']) {
    await page.locator('#b2-test').selectOption(t);
    await page.locator('#b2-drop').selectOption(drop);
    await page.locator('#b2-to').selectOption(to);
    await page.locator('#b2-run').click();
    await expect(page.locator('#b2-result')).toContainText('FI: ');
  }
  await page.locator('#b3-source').selectOption('named');
  await page.locator('#b3-data').fill('not json');
  await page.locator('#b3-run').click();
  await page.locator('#b3-source').selectOption('page');
  await page.locator('#b3-run').click();
  await expect(page.locator('#b3-plot svg')).toHaveCount(1);
  expect(errors).toEqual([]);
});
