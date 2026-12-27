// proportion-ma end-to-end workflow suite: every control a user can touch, driven only by real user events
// (typing, clicks, keyboard, selects, file uploads) in the served page, with every download read back and
// compared with what the page shows. No validation hook (__almPropValidation, __almLoad) produces a result here.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs.
//
// R reference values (pinned below) were produced in the repository's webR harness (R 4.5.1, metafor 4.8-0,
// meta 8.3-0, metadat) on metadat::dat.pritz1997 (14 studies):
//   es <- escalc(measure = M, xi = xi, ni = ni, data = dat.pritz1997)        # M = "PLO", "PFT", "PR"
//   f  <- rma(yi, vi, data = es, method = E, test = "z")                     # E = "PM", "DL", "REML", "ML", "EE"
//   predict(f, transf = transf.ilogit | transf.ipft.hm(targs = list(ni = ni)) | identity)
//   prediction interval: transf(coef(f) -/+ qt(.975, k - 1) * sqrt(f$se^2 + f$tau2))   (meta's method.predict = "V")
//   I2 = max(0, 100 * (QE - (k - 1)) / QE)   (Q-based, as meta::metaprop reports it)
// and, for the binomial-normal GLMM, metafor::rma.glmm(measure = "PLO", xi, ni, nAGQ = 7 | 1) and
// meta::metaprop(event, n, method = "GLMM").
import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PRITZ = `16, 17, Giannotta et al.
10, 12, Haraguchi and Ebina
4, 8, Swift and Solomon
43, 58, Kassell et al.
10, 10, Tanabe et al.
25, 42, Awad et al.
13, 14, Finn et al.
12, 12, Hadeishi et al.
22, 41, Otsubo et al.
4, 5, Muizelaar and Becker
5, 6, Rosenstein et al.
18, 23, Levy et al.
58, 68, Shimoda et al.
6, 10, Solomon et al.`;

// [transform, estimator, pooled %, CI low %, CI high %, tau2, Q, PI low %, PI high %] from the R calls above.
const R_PRITZ = [
  ['logit', 'PM', '75.9%', '66.0%', '83.6%', '0.3859', '29.79', '42.6%', '93.0%'],
  ['logit', 'DL', '75.7%', '66.1%', '83.3%', '0.3616', '29.79', '43.5%', '92.7%'],
  ['logit', 'REML', '75.7%', '66.1%', '83.4%', '0.3646', '29.79', '43.4%', '92.7%'],
  ['logit', 'ML', '75.4%', '66.1%', '82.7%', '0.3007', '29.79', '45.9%', '91.7%'],
  ['logit', 'FE', '71.9%', '66.3%', '77.0%', '0.0000', '29.79', null, null],
  ['ft', 'PM', '80.3%', '70.3%', '88.9%', '0.0254', '40.57', '43.1%', '100.0%'],
  ['ft', 'DL', '80.2%', '70.5%', '88.7%', '0.0235', '40.57', '44.4%', '100.0%'],
  ['ft', 'REML', '80.3%', '70.2%', '88.9%', '0.0258', '40.57', '42.8%', '100.0%'],
  ['ft', 'ML', '80.2%', '70.6%', '88.6%', '0.0227', '40.57', '45.0%', '100.0%'],
  ['ft', 'FE', '78.2%', '73.1%', '82.9%', '0.0000', '40.57', null, null],
  ['raw', 'PM', '79.7%', '71.6%', '87.9%', '0.0156', '48.35', '51.3%', '100.0%'],
  ['raw', 'DL', '79.8%', '71.8%', '87.8%', '0.0149', '48.35', '52.0%', '100.0%'],
  ['raw', 'REML', '79.7%', '71.4%', '88.0%', '0.0166', '48.35', '50.3%', '100.0%'],
  ['raw', 'ML', '79.8%', '71.8%', '87.8%', '0.0149', '48.35', '52.0%', '100.0%'],
  ['raw', 'FE', '83.1%', '79.3%', '86.9%', '0.0000', '48.35', null, null],
];

const errorsOf = (page) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return errors;
};
async function open(page) {
  await page.goto('/proportion-ma/index.html');
  await expect(page.locator('#res-body tr.pooled-row')).toHaveCount(1);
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
const pooledRow = (page) => page.locator('#res-body tr.pooled-row');
const exportBtn = (page, action) => page.locator(`#alm-export-mount button[data-action=${action}]`);
const pct = (x) => (100 * x).toFixed(1) + '%';
// Geometry of the forest plot as drawn: the plot area is the extent of the x-axis line.
async function forestGeometry(page) {
  return page.locator('#forest').evaluate(svg => {
    const num = (e, a) => Number(e.getAttribute(a));
    const axis = svg.querySelector('line.forest-axis') || svg.querySelector('line');
    const left = num(axis, 'x1'), right = num(axis, 'x2'), axisY = num(axis, 'y1');
    const xs = [];
    svg.querySelectorAll('line:not(.forest-axis):not(.forest-tick)').forEach(l => { if (num(l, 'y1') === num(l, 'y2')) xs.push(num(l, 'x1'), num(l, 'x2')); });
    svg.querySelectorAll('rect').forEach(r => xs.push(num(r, 'x'), num(r, 'x') + num(r, 'width')));
    const poly = svg.querySelector('polygon:not(.forest-arrow)');
    const pts = poly ? poly.getAttribute('points').trim().split(/\s+/).map(p => p.split(',').map(Number)) : [];
    pts.forEach(p => xs.push(p[0]));
    const labels = [...svg.querySelectorAll('text')].map(t => { const b = t.getBBox(); return { text: t.textContent, x: b.x, right: b.x + b.width }; });
    return { left, right, axisY, min: Math.min(...xs), max: Math.max(...xs), diamondBottom: pts.length ? Math.max(...pts.map(p => p[1])) : null, labels,
      width: Number(svg.getAttribute('viewBox').split(' ')[2]) };
  });
}

test.describe.configure({ timeout: 120_000 });

test('every transformation x estimator gives the metafor numbers on dat.pritz1997', async ({ page }) => {
  await open(page);
  await enter(page, PRITZ);
  for (const [trans, est, p, lo, hi, tau2, q, piLo, piHi] of R_PRITZ) {
    await page.locator('#trans').selectOption(trans);
    await page.locator('#tau-est').selectOption(est);
    const cells = await pooledRow(page).locator('td').allTextContents();
    expect(cells, `${trans}/${est}`).toEqual(['Pooled', '—', p, `${lo} – ${hi}`, '100%']);
    const het = page.locator('#het');
    await expect(het).toContainText(`τ² = ${tau2}`);
    await expect(het).toContainText(`Q = ${q} (df=13)`);
    if (piLo) await expect(het).toContainText(`95% prediction interval = ${piLo} – ${piHi}`);
    await expect(page.locator('#analysis-status')).toBeVisible();
  }
  // Q-based I2 (meta::metaprop "Calculation of I^2 based on Q"): 56.4% on the logit scale.
  await page.locator('#trans').selectOption('logit');
  await expect(page.locator('#het')).toContainText('I² = 56.4%');
});

test('study table: one row per study with Clopper-Pearson limits, weights sum to 100%, forest shows every study', async ({ page }) => {
  await open(page);
  await enter(page, PRITZ);
  await page.locator('#tau-est').selectOption('REML');
  const rows = page.locator('#res-body tr');
  await expect(rows).toHaveCount(15);
  // binom.test(16, 17)$conf.int = 0.7131, 0.9985; binom.test(10, 12): 0.5159, 0.9791; binom.test(4, 8): 0.1570, 0.8430
  await expect(rows.nth(0)).toContainText('16/17');
  await expect(rows.nth(0)).toContainText('94.1%');
  await expect(rows.nth(0)).toContainText('71.3% – 99.9%');
  await expect(rows.nth(1)).toContainText('51.6% – 97.9%');
  await expect(rows.nth(2)).toContainText('15.7% – 84.3%');
  // weights(rma(..., method = "REML")) as meta prints them: 4.1, 6.0, 6.7, 12.8, ...
  const w = await rows.evaluateAll(trs => trs.slice(0, -1).map(tr => parseFloat(tr.cells[4].textContent)));
  expect(w.slice(0, 4)).toEqual([4.1, 6.0, 6.7, 12.8]);
  expect(Math.abs(w.reduce((a, b) => a + b, 0) - 100)).toBeLessThan(0.5);
  await expect(page.locator('#forest rect')).toHaveCount(14);
  await expect(page.locator('#forest polygon:not(.forest-arrow)')).toHaveCount(1);
  for (const label of ['Giannotta et al.', 'Muizelaar and Becker', 'Solomon et al.']) await expect(page.locator('#forest text', { hasText: label }).first()).toBeVisible();
});

test('studies with no events or all events: pooled values match metafor (0.5 added to those studies only)', async ({ page }) => {
  await open(page);
  await enter(page, '0,50\n0,60\n3,40\n5,45\n12,12');
  // escalc(measure, xi = c(0,0,3,5,12), ni = c(50,60,40,45,12)) + rma(method): metafor/meta values
  const ref = [['logit', 'REML', '10.2%', '0.8% – 60.7%'], ['ft', 'REML', '16.6%', '0.0% – 63.5%'], ['ft', 'FE', '5.0%', '2.1% – 8.8%'], ['raw', 'DL', '22.6%', '5.2% – 40.0%'], ['raw', 'FE', '3.9%', '2.2% – 5.5%']];
  for (const [trans, est, p, ci] of ref) {
    await page.locator('#trans').selectOption(trans);
    await page.locator('#tau-est').selectOption(est);
    expect((await pooledRow(page).locator('td').allTextContents()).slice(2, 4), `${trans}/${est}`).toEqual([p, ci]);
  }
  await expect(page.locator('#res-body tr').first()).toContainText('Study 1');
  await expect(page.locator('#res-body tr').first()).toContainText('0.0% – 7.1%');
});

test('editing the data marks the results out of date until Run; changing an option re-runs at once', async ({ page }) => {
  await open(page);
  await page.locator('#src').fill(PRITZ);
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await expect(page.locator('#analysis-status')).toBeHidden();
  await expect(page.locator('#res-body tr')).toHaveCount(8); // still the example: 7 studies + pooled
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-stale')).toBeHidden();
  await expect(page.locator('#res-body tr')).toHaveCount(15);
  await page.locator('#tau-est').selectOption('DL');
  await expect(page.locator('#het')).toContainText('τ² = 0.3616');
  await expect(page.locator('#k-warn')).toBeHidden(); // k = 14: no small-k note
  await enter(page, '5, 50, A\n10, 60, B\n3, 40, C');
  await expect(page.locator('#k-warn')).toContainText('k = 3');
  await page.locator('#tau-est').selectOption('PM');
  await expect(page.locator('#k-warn')).toBeHidden();
});

test('exports: JSON, CSV, Markdown and both reports carry the numbers, options and study count on screen', async ({ page }) => {
  await open(page);
  await enter(page, PRITZ);
  await page.locator('#tau-est').selectOption('REML');
  const json = await download(page, exportBtn(page, 'json'));
  expect(json.name).toBe('propma-results.json');
  const j = JSON.parse(json.buf.toString('utf8'));
  expect(j).toMatchObject({ transform: 'logit', tauEstimator: 'REML', k: 14, df: 13 });
  const cells = await pooledRow(page).locator('td').allTextContents();
  expect([pct(j.poolP), `${pct(j.poolLo)} – ${pct(j.poolHi)}`]).toEqual(cells.slice(2, 4));
  await expect(page.locator('#het')).toContainText(`τ² = ${j.tau2.toFixed(4)}`);
  await expect(page.locator('#het')).toContainText(`Q = ${j.Q.toFixed(2)}`);
  await expect(page.locator('#het')).toContainText(`I² = ${j.i2.toFixed(1)}%`);
  await expect(page.locator('#het')).toContainText(`${pct(j.poolPiLo)} – ${pct(j.poolPiHi)}`);
  // metafor: rma(yi, vi, method = "REML") on PLO: beta 1.138909, se 0.241478, tau2 0.364588
  expect(j.mu_re).toBeCloseTo(1.138909, 5);
  expect(j.seRE).toBeCloseTo(0.241478, 5);
  expect(j.tau2).toBeCloseTo(0.364588, 5);
  const csv = (await download(page, exportBtn(page, 'csv'))).buf.toString('utf8');
  for (const key of ['transform,logit', 'tauEstimator,REML', 'k,14', 'poolP,' + j.poolP, 'poolLo,' + j.poolLo, 'poolHi,' + j.poolHi, 'tau2,' + j.tau2]) expect(csv).toContain(key);
  const md = (await download(page, exportBtn(page, 'md'))).buf.toString('utf8');
  expect(md).toContain(String(j.poolP));
  for (const action of ['report-md', 'report-txt']) {
    const rep = (await download(page, exportBtn(page, action))).buf.toString('utf8');
    expect(rep).toContain(String(j.poolP));
    expect(rep).toContain('REML');
    expect(rep).toMatch(/Release: v\d+\.\d+\.\d+/);
  }
  // No stale export: a changed option is in the next download.
  await page.locator('#trans').selectOption('ft');
  await page.locator('#tau-est').selectOption('ML');
  const j2 = JSON.parse((await download(page, exportBtn(page, 'json'))).buf.toString('utf8'));
  expect(j2).toMatchObject({ transform: 'ft', tauEstimator: 'ML', k: 14 });
  expect(pct(j2.poolP)).toBe((await pooledRow(page).locator('td').allTextContents())[2]);
});

test('nothing is exported as a result when the input is refused', async ({ page }) => {
  await open(page);
  for (const [text, message] of [
    ['5, 50, A', 'Need at least 2 studies.'],
    ['events,total,label\n5,50,A\n10,60,B', 'Row 1: counts must be safe integers'],
    ['5.5, 50, A\n10, 60, B', 'Row 1: counts must be safe integers'],
    ['5, 50, A\n70, 60, B', 'Row 2: counts must be safe integers'],
    ['5, 50, A\n-1, 60, B', 'Row 2: counts must be safe integers'],
    ['5;50;A\n10;60;B', 'Row 1: counts must be safe integers'],
  ]) {
    await enter(page, text);
    await expect(page.locator('#res-body')).toContainText(message);
    await expect(page.locator('#res-body tr')).toHaveCount(1);
    await expect(page.locator('#het')).toBeEmpty();
    await expect(page.locator('#forest rect')).toHaveCount(0);
    await expect(page.locator('#analysis-status')).toBeHidden();
  }
  const j = JSON.parse((await download(page, exportBtn(page, 'json'))).buf.toString('utf8'));
  expect(j.poolP).toBeUndefined();
  expect(j.status).toContain('No fitted results');
  // A thousands separator read as a column break is named on the row, and the row is kept as read.
  await enter(page, '5, 50, A\n10, 60, B\n3, 12,500, Smith');
  await expect(page.locator('#k-warn')).toContainText('Row 3 has 4 comma-separated fields; read as events = 3, total = 12, label "500"');
  await expect(page.locator('#res-body tr').nth(2)).toContainText('3/12');
});

test('quoted labels, CRLF, blank lines, BOM and non-breaking spaces are read; labels are shown as typed', async ({ page }) => {
  await open(page);
  await enter(page, '﻿"5", 50, "Smith, J (2001)"\r\n\r\n10, 60, "B ""x"""\r\n3, 40, <b>x</b>\r\n');
  await expect(page.locator('#res-body tr')).toHaveCount(4);
  await expect(page.locator('#res-body tr').nth(0).locator('td').first()).toHaveText('Smith, J (2001)');
  await expect(page.locator('#res-body tr').nth(1).locator('td').first()).toHaveText('B "x"');
  await expect(page.locator('#res-body tr').nth(2).locator('td').first()).toHaveText('<b>x</b>');
  await expect(page.locator('#res-body b')).toHaveCount(0);
  await expect(pooledRow(page)).toContainText('12.5%');
});

test('forest plot downloads: SVG holds every study; PNG, TIFF and PDF are real files', async ({ page }) => {
  await open(page);
  await enter(page, PRITZ);
  const button = page.getByRole('button', { name: 'Download Forest plot' });
  const pick = (label) => page.locator('#alm-plot-mount select').first().selectOption({ label });
  await pick('SVG');
  const svg = await download(page, button);
  expect(svg.name).toBe('propma-forest-forest.svg');
  const s = svg.buf.toString('utf8');
  for (const label of ['Giannotta et al.', 'Solomon et al.', 'Pooled']) expect(s).toContain(label);
  expect((s.match(/<rect/g) || []).length).toBeGreaterThanOrEqual(14);
  expect((s.match(/<polygon/g) || []).length).toBeGreaterThanOrEqual(1);
  await pick('PNG');
  expect((await download(page, button)).buf.subarray(1, 4).toString()).toBe('PNG');
  await pick('TIFF');
  expect(['II*', 'MM\u0000']).toContain((await download(page, button)).buf.subarray(0, 3).toString('latin1'));
  await pick('PDF');
  expect((await download(page, button)).buf.subarray(0, 5).toString()).toBe('%PDF-');
});

test('share link and saved draft: the address reopens the same analysis; a reload offers the draft back', async ({ page, context }) => {
  await open(page);
  await enter(page, PRITZ);
  await page.locator('#trans').selectOption('ft');
  await page.locator('#tau-est').selectOption('ML');
  const shown = await pooledRow(page).innerText();
  expect(page.url()).toContain('#');
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.locator('#trans')).toHaveValue('ft');
  await expect(second.locator('#tau-est')).toHaveValue('ML');
  await expect(second.locator('#src')).toHaveValue(PRITZ);
  await expect(second.locator('#res-body tr')).toHaveCount(15);
  expect(await pooledRow(second).innerText()).toBe(shown);
  // Autosaved draft (written about a second after the last edit) is offered on a plain reload.
  await expect.poll(() => page.evaluate(() => (localStorage.getItem('alm-autosave:proportion-ma') || '').includes('Giannotta'))).toBe(true);
  const third = await context.newPage();
  await third.goto('/proportion-ma/index.html');
  await third.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(third.locator('#src')).toHaveValue(PRITZ);
  await expect(third.locator('#res-body tr')).toHaveCount(15);
  expect(await pooledRow(third).innerText()).toBe(shown);
});

test('CSV upload: the sample file round-trips, quoted labels survive, and a corrected file with the same name loads', async ({ page }) => {
  await open(page);
  const dir = mkdtempSync(join(tmpdir(), 'propma-'));
  const sample = await download(page, page.locator('#alm-csv-mount button[data-action=sample]'));
  expect(sample.buf.toString('utf8')).toBe('events,total,label\n12,150,Study A');
  const file = join(dir, 'studies.csv');
  const input = page.locator('#alm-csv-mount input[type=file]');
  writeFileSync(file, 'events,total,label\n5,50,"Smith, J"\n10.5,60,B\n3,40,C\n');
  await input.setInputFiles(file);
  await expect(page.locator('#alm-csv-mount')).toContainText('row 2: not int: 10.5');
  await expect(page.locator('#res-body')).toContainText('Row 2: counts must be safe integers');
  // The user corrects the file and chooses it again (same name): it must be read again.
  writeFileSync(file, 'events,total,label\n5,50,"Smith, J"\n10,60,B\n3,40,C\n');
  await input.setInputFiles(file);
  await expect(page.locator('#res-body tr')).toHaveCount(4);
  await expect(page.locator('#res-body tr').first().locator('td').first()).toHaveText('Smith, J');
  await expect(page.locator('#src')).toHaveValue('5, 50, "Smith, J"\n10, 60, B\n3, 40, C');
  await expect(pooledRow(page)).toContainText('12.5%');
  // Paste box, comma-separated with a header.
  await page.locator('#alm-csv-mount textarea').fill('events,total,label\n7,70,P1\n9,90,P2\n1,30,P3');
  await page.locator('#alm-csv-mount button[data-action=parse-paste]').click();
  await expect(page.locator('#res-body tr')).toHaveCount(4);
  await expect(page.locator('#res-body tr').first()).toContainText('7/70');
});

test('semicolon- or tab-separated uploads and pastes are refused with the reason, not loaded as blank rows', async ({ page }) => {
  await open(page);
  const previous = await page.locator('#src').inputValue();
  const previousResults = await page.locator('#res-body').innerHTML();
  const dir = mkdtempSync(join(tmpdir(), 'propma-'));
  const file = join(dir, 'excel-export.csv');
  writeFileSync(file, '﻿Events;Total;Label\r\n5;50;A\r\n10;60;B\r\n3;40;C\r\n');
  await page.locator('#alm-csv-mount input[type=file]').setInputFiles(file);
  await expect(page.locator('#alm-csv-mount')).toContainText('CSV rejected');
  await expect(page.locator('#alm-csv-mount')).toContainText('semicolon');
  await expect(page.locator('#src')).toHaveValue(previous);
  expect(await page.locator('#res-body').innerHTML()).toBe(previousResults);
  await page.locator('#alm-csv-mount textarea').fill('events\ttotal\tlabel\n7\t70\tP1\n9\t90\tP2');
  await page.locator('#alm-csv-mount button[data-action=parse-paste]').click();
  await expect(page.locator('#alm-csv-mount')).toContainText('CSV rejected');
  await expect(page.locator('#alm-csv-mount')).toContainText('tab');
  await expect(page.locator('#src')).toHaveValue(previous);
  expect(await page.locator('#res-body').innerHTML()).toBe(previousResults);
});

test('Undo after Run analysis goes back to the previous run in one press', async ({ page }) => {
  await open(page);
  const example = await page.locator('#src').inputValue();
  await enter(page, PRITZ);
  await expect(page.locator('#res-body tr')).toHaveCount(15);
  await page.locator('#tau-est').selectOption('REML');
  await enter(page, '5, 50, A\n10, 60, B\n3, 40, C');
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#src')).toHaveValue(PRITZ);
  await expect(page.locator('#tau-est')).toHaveValue('REML');
  await expect(page.locator('#res-body tr')).toHaveCount(15);
  // The estimator change re-ran the analysis, so it is a step of its own: PRITZ with the default estimator.
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#src')).toHaveValue(PRITZ);
  await expect(page.locator('#tau-est')).toHaveValue('PM');
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#src')).toHaveValue(example);
  await expect(page.locator('#res-body tr')).toHaveCount(8);
});

test('Undo after changing an option takes back that option, not the data entered before it', async ({ page }) => {
  // Changing the transformation or the estimator re-runs the analysis without an Undo point of its own, so the
  // next Undo skipped it and put back the run before the data was entered: the typed studies were replaced by
  // the built-in example, with no way to get them back.
  await open(page);
  const example = await page.locator('#src').inputValue();
  const mine = '5, 40, A\n19, 55, B\n7, 30, C';
  await enter(page, mine);
  const logitRow = await pooledRow(page).innerText();
  await page.locator('#trans').selectOption('ft');
  await expect(pooledRow(page)).not.toHaveText(logitRow);
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#src')).toHaveValue(mine);
  await expect(page.locator('#trans')).toHaveValue('logit');
  expect(await pooledRow(page).innerText()).toBe(logitRow);
  // Same for the estimator, and with an edit that was typed but not yet run when the option changed.
  await page.locator('#src').fill(mine + '\n2, 25, D');
  await page.locator('#tau-est').selectOption('DL');
  await expect(page.locator('#res-body tr')).toHaveCount(5);
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#src')).toHaveValue(mine);
  await expect(page.locator('#tau-est')).toHaveValue('PM');
  await expect(page.locator('#res-body tr')).toHaveCount(4);
  // Choosing the option already selected is not a step.
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#src')).toHaveValue(example);
  await expect(page.locator('#alm-undo-mount button[data-action=undo]')).toBeDisabled();
});

test('Clear all empties the data after confirmation and can itself be undone', async ({ page }) => {
  await open(page);
  const example = await page.locator('#src').inputValue();
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=cancel]').click();
  await expect(page.locator('#src')).toHaveValue(example);
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=confirm]').click();
  await expect(page.locator('#src')).toHaveValue('');
  await expect(page.locator('#res-body')).toContainText('Need at least 2 studies.');
  await expect(page.locator('#forest rect')).toHaveCount(0);
  const j = JSON.parse((await download(page, exportBtn(page, 'json'))).buf.toString('utf8'));
  expect(j.poolP).toBeUndefined();
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await expect(page.locator('#src')).toHaveValue(example);
  await expect(page.locator('#res-body tr')).toHaveCount(8);
});

test('forest axis: several labelled ticks and an axis title, with the axis below the pooled diamond', async ({ page }) => {
  await open(page); // built-in example: proportions between 2% and 20%
  const ticks = await page.locator('#forest text.forest-tick-label').allTextContents();
  expect(ticks.length).toBeGreaterThanOrEqual(3);
  expect(ticks.every(t => /^\d+(\.\d+)?%$/.test(t))).toBe(true);
  await expect(page.locator('#forest text.forest-axis-label')).toContainText('Proportion');
  const g = await forestGeometry(page);
  expect(g.axisY).toBeGreaterThan(g.diamondBottom);
  // Rare events: the ticks still resolve the range.
  await enter(page, '3, 1000, A\n5, 1200, B\n2, 900, C');
  expect((await page.locator('#forest text.forest-tick-label').allTextContents()).length).toBeGreaterThanOrEqual(3);
});

test('forest plot: a long study label is not cut off at the left edge and does not run into the plot', async ({ page }) => {
  await open(page);
  await enter(page, '5, 50, Okafor Lindqvist and Brennan (2021) sample 2\n10, 60, B\n3, 40, C');
  const g = await forestGeometry(page);
  const label = g.labels.find(l => /Okafor/.test(l.text));
  expect(label.text).toContain('Okafor Lindqvist and Brennan (2021) sample 2');
  expect(label.x).toBeGreaterThanOrEqual(0);
  expect(label.right).toBeLessThanOrEqual(g.left);
  // A label too long for any column is shortened with an ellipsis and kept whole in the tooltip and the table.
  const long = 'A very long registry name that goes on well past any reasonable column width (2019-2024)';
  await enter(page, `5, 50, ${long}\n10, 60, B\n3, 40, C`);
  const g2 = await forestGeometry(page);
  expect(g2.labels.find(l => /A very long/.test(l.text)).x).toBeGreaterThanOrEqual(0);
  await expect(page.locator('#forest title').first()).toHaveText(long);
  await expect(page.locator('#res-body tr').first().locator('td').first()).toHaveText(long);
});

test('axis range: nothing is drawn outside the plot area, cut intervals are marked, and a bad range is refused', async ({ page }) => {
  await open(page);
  await enter(page, PRITZ);
  const min = page.locator('#alm-axis-mount input[data-edge=min]'), max = page.locator('#alm-axis-mount input[data-edge=max]');
  await min.fill('0.6'); await min.press('Tab');
  await max.fill('0.8'); await max.press('Tab');
  const g = await forestGeometry(page);
  expect(g.min).toBeGreaterThanOrEqual(g.left - 0.5);
  expect(g.max).toBeLessThanOrEqual(g.right + 0.5);
  // Swift and Solomon (50.0%) lies below 60%: its estimate is named at the edge, not dropped silently.
  await expect(page.locator('#forest text.forest-offscale').first()).toBeVisible();
  expect(await page.locator('#forest text.forest-offscale').allTextContents()).toContain('◄ 50.0%');
  expect(await page.locator('#forest .forest-arrow').count()).toBeGreaterThan(0);
  expect(await page.locator('#forest text.forest-tick-label').allTextContents()).toEqual(expect.arrayContaining(['60%', '70%', '80%']));
  // The numbers do not change with the axis.
  await expect(pooledRow(page)).toContainText('75.9%');
  await min.fill('0.9'); await min.press('Tab');
  await expect(page.locator('#alm-axis-mount [data-error]')).toContainText('min must be < max');
  await min.fill(''); await min.press('Tab');
  await max.fill(''); await max.press('Tab');
  const g2 = await forestGeometry(page);
  expect(g2.min).toBeGreaterThanOrEqual(g2.left - 0.5);
  await expect(page.locator('#forest text.forest-offscale')).toHaveCount(0);
  // A proportion has no log axis here: the shared widget's "log" box did nothing and is not offered.
  await expect(page.locator('#alm-axis-mount input[data-edge=log]')).toBeHidden();
});

test('fixed-effect model: the interval labelled "prediction interval" says it is not a between-study prediction', async ({ page }) => {
  await open(page);
  await enter(page, PRITZ);
  await page.locator('#tau-est').selectOption('FE');
  // metafor: predict(rma(yi, vi, method = "EE")) has no prediction interval; meta prints none for the common-effect model.
  await expect(page.locator('#het')).toContainText('τ² = 0.0000');
  await expect(page.locator('#het')).toContainText('fixed-effect');
  await expect(page.locator('#het')).toContainText('metafor and meta report no prediction interval');
  await page.locator('#tau-est').selectOption('REML');
  await expect(page.locator('#het')).not.toContainText('fixed-effect');
});

test('very small proportions are not left as "0.0%": a note gives the values to three significant figures', async ({ page }) => {
  await open(page);
  await enter(page, '3, 100000, A\n5, 120000, B\n2, 90000, C');
  await expect(pooledRow(page)).toContainText('0.0%');
  const j = JSON.parse((await download(page, exportBtn(page, 'json'))).buf.toString('utf8'));
  const sig = (x) => (100 * x).toPrecision(3) + '%';
  const note = page.locator('#k-warn');
  await expect(note).toBeVisible();
  await expect(note).toContainText(`pooled ${sig(j.poolP)}`);
  await expect(note).toContainText(`${sig(j.poolLo)} to ${sig(j.poolHi)}`);
  await enter(page, PRITZ);
  await expect(page.locator('#k-warn')).toBeHidden();
});

test('GLMM in the browser: numbers match rma.glmm / metaprop, the CSV and R code match the screen, edits clear it', async ({ page }) => {
  await open(page);
  await enter(page, PRITZ);
  await expect(page.locator('#gb-csv')).toBeDisabled();
  await page.locator('#gb-run').click();
  await expect(page.locator('#gb-status')).toHaveText('Fitted in the browser (7-point adaptive Gauss-Hermite quadrature), k = 14.');
  const cell = (key, i) => page.locator(`#gb-body tr[data-key=${key}] td`).nth(i);
  // metafor::rma.glmm(measure = "PLO", xi, ni, nAGQ = 7): beta 1.376604, se 0.288387, tau2 0.589331, I2 67.79, H2 3.10,
  // QE.Wld 25.0979 (p 0.0224), QE.LRT 42.2324 (p 6.00e-5); metaprop(method = "GLMM"): 0.7984 [0.6924; 0.8746], I2 48.2%.
  await expect(cell('k', 0)).toHaveText('14');
  await expect(cell('k', 1)).toHaveText('246 / 326');
  await expect(cell('random', 0)).toHaveText('1.3766 [0.8114; 1.9418]');
  await expect(cell('random', 1)).toHaveText('0.7984 [0.6924; 0.8746]');
  await expect(cell('tau2', 0)).toHaveText('0.5893 ; 0.7677');
  await expect(cell('I2', 0)).toContainText('48.2%');
  await expect(cell('I2metafor', 0)).toHaveText('67.79% ; 3.10');
  await expect(cell('QWld', 0)).toHaveText('25.10 (13, 0.0224)');
  await expect(cell('QLRT', 0)).toHaveText('42.23 (13, 6.00e-5)');
  await expect(cell('predict', 1)).toHaveText('[0.4025; 0.9588]');
  const csv = await download(page, page.locator('#gb-csv'));
  expect(csv.name).toBe('proportion-glmm-browser.csv');
  const kv = Object.fromEntries(csv.buf.toString('utf8').trim().split('\n').slice(1).map(l => l.split(',')));
  expect(kv.status).toBe('ok');
  expect(Number(kv.nAGQ)).toBe(7);
  expect(Number(kv.k)).toBe(14);
  expect(Number(kv.mu).toFixed(4)).toBe('1.3766');
  expect(Number(kv.estimate).toFixed(4)).toBe('0.7984');
  expect(Number(kv.estimateLo).toFixed(4) + ' ' + Number(kv.estimateHi).toFixed(4)).toBe('0.6924 0.8746');
  expect(Number(kv.tau2).toFixed(4)).toBe('0.5893');
  await page.locator('#alm-glmm-browser summary').click();
  const code = await page.locator('#gb-rcode').textContent();
  expect(code).toContain('event <- c(16, 10, 4, 43, 10, 25, 13, 12, 22, 4, 5, 18, 58, 6)');
  expect(code).toContain('n <- c(17, 12, 8, 58, 10, 42, 14, 12, 41, 5, 6, 23, 68, 10)');
  expect(code).toContain('metaprop(event, n, method = "GLMM")');
  // Laplace option: rma.glmm(..., nAGQ = 1): beta 1.375187, tau2 0.573803
  await page.locator('#gb-nagq').selectOption('1');
  await expect(page.locator('#gb-body tr')).toHaveCount(0);
  await expect(page.locator('#gb-csv')).toBeDisabled();
  await page.locator('#gb-run').click();
  await expect(cell('random', 0)).toContainText('1.3752');
  await expect(cell('tau2', 0)).toContainText('0.5738');
  expect(await page.locator('#gb-rcode').textContent()).toContain('nAGQ = 1');
  // Stale guard: an edit removes the fitted table and disables its download.
  await page.locator('#src').fill(PRITZ + '\n3, 9, Extra');
  await expect(page.locator('#gb-body tr')).toHaveCount(0);
  await expect(page.locator('#gb-csv')).toBeDisabled();
  await expect(page.locator('#gb-status')).toHaveText('Not fitted for the current input.');
  // Refusals are stated.
  await page.locator('#src').fill('0, 50, A\n0, 60, B');
  await page.locator('#gb-run').click();
  await expect(page.locator('#gb-status')).toContainText('Not fitted: Every study has 0 events');
  await expect(page.locator('#plus-export')).toBeDisabled(); // the R-executed GLMM has not been run
});

test('cross-tool actions: Send to bus writes the logit study effects; the signing-key dialog opens and closes', async ({ page }) => {
  await open(page);
  await enter(page, '5, 50, A\n10, 60, B\n0, 40, C');
  await page.locator('#btn-bus-save').click();
  const bus = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')));
  expect(bus.studies.map(s => s.label)).toEqual(['A', 'B', 'C']);
  // escalc(measure = "PLO", xi = c(5, 10, 0), ni = c(50, 60, 40)): yi -2.197225, -1.609438, -4.394449; sqrt(vi) 0.471405, 0.346410, 1.422916
  expect(bus.studies[0].est).toBeCloseTo(-2.197225, 5);
  expect(bus.studies[0].se).toBeCloseTo(0.471405, 5);
  expect(bus.studies[1].est).toBeCloseTo(-1.609438, 5);
  expect(bus.studies[2].est).toBeCloseTo(-4.394449, 5);
  expect(bus.studies[2].se).toBeCloseTo(1.422916, 5);
  await page.locator('#btn-truthcert-key').click();
  await expect(page.locator('#truthcert-overlay')).toBeVisible();
  await page.locator('#truthcert-overlay').getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('#truthcert-overlay')).toHaveCount(0);
});

test('keyboard only: type the data, run with Enter on the button, and change both options without a mouse', async ({ page }) => {
  await open(page);
  await page.locator('#src').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('5, 50, A\n10, 60, B\n3, 40, C');
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-run')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#res-body tr')).toHaveCount(4);
  await page.locator('#trans').focus();
  await page.keyboard.press('Home');
  await expect(page.locator('#trans')).toHaveValue('ft');
  await expect(page.locator('#trans')).toBeFocused();
  await page.keyboard.press('Tab');
  // The help term in the estimator's label is a Tab stop of its own, and shows its definition on focus.
  await expect(page.locator('label:has(#tau-est) abbr[data-gloss="tau2"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#tau-est')).toBeFocused();
  await expect(pooledRow(page)).toContainText('11.7%'); // PFT + PM on these three studies (metafor: 0.1171)
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await expect(page.locator('#tau-est')).toHaveValue('DL');
  await expect(page.locator('#het')).toContainText('τ²');
});

test('no page errors or uncaught exceptions while every control is used', async ({ page }) => {
  const errors = errorsOf(page);
  page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  await open(page);
  await enter(page, PRITZ + '\n<b>x</b>, 1, 2');
  await enter(page, PRITZ + '\n1, 2, <b>x</b>');
  for (const t of ['ft', 'raw', 'logit']) for (const m of ['DL', 'REML', 'ML', 'FE', 'PM']) { await page.locator('#trans').selectOption(t); await page.locator('#tau-est').selectOption(m); }
  const min = page.locator('#alm-axis-mount input[data-edge=min]'), max = page.locator('#alm-axis-mount input[data-edge=max]');
  for (const [a, b] of [['0.2', '0.9'], ['0.9', '0.2'], ['60', '80'], ['-1', '2'], ['', '']]) { await min.fill(a); await min.press('Tab'); await max.fill(b); await max.press('Tab'); }
  await page.locator('#gb-run').click();
  await page.locator('#gb-nagq').selectOption('1');
  await page.locator('#gb-run').click();
  await page.locator('#alm-glmm-browser summary').click();
  for (const action of ['json', 'csv', 'md', 'report-md', 'report-txt']) await download(page, exportBtn(page, action));
  await download(page, page.locator('#gb-csv'));
  await page.getByRole('button', { name: 'Select none' }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.locator('#alm-csv-mount summary').click();
  await page.locator('#alm-csv-mount textarea').fill('nonsense');
  await page.locator('#alm-csv-mount button[data-action=parse-paste]').click();
  await page.locator('#btn-bus-save').click();
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=confirm]').click();
  await page.locator('#gb-run').click();
  await page.locator('#btn-bus-save').click();
  for (const action of ['json', 'csv']) await download(page, exportBtn(page, action));
  await enter(page, '0, 10\n10, 10');
  for (const t of ['ft', 'raw', 'logit']) await page.locator('#trans').selectOption(t);
  await expect(page.locator('#res-body b')).toHaveCount(0);
  expect(errors).toEqual([]);
});
