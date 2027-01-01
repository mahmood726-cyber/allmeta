// influence end-to-end workflow suite: every advertised control, driven only by real user events (typing, clicks,
// keyboard, selects, checkboxes, file uploads) in the served page, with every download read back and compared with
// what the page shows. No validation hooks (window.__alm...) are called to produce or read results.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs (b3-three-browsers.yml picks up
// added or changed specs).
//
// Reference numbers are R 4.5.1 / metafor 4.8-0 (webR), rounded as the page displays them:
//   DEF  = the page's built-in example (10 studies), rma(yi, sei = sei, method = M, test = "z",
//          control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)), then influence(), leave1out(),
//          rstandard(), rstudent(), radial(), baujat().
//   BCG  = metadat::dat.bcg, escalc(measure = "RR", ...), yi and sqrt(vi) pasted at 17 significant digits; same calls.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const BCG = `-0.889311333920205449, 0.570600354892950690, Aronson 1948
-1.585388657201430629, 0.441113501718258250, Ferguson & Simes 1949
-1.348073148299693269, 0.644490469571091018, Rosenthal et al 1960
-1.441551190021305384, 0.141456819921301685, Hart & Sutherland 1977
-0.217547322211295580, 0.226296646395015899, Frimodt-Moller et al 1973
-0.786115585818863982, 0.083100050877895126, Stein & Aronson 1953
-1.620898223598391752, 0.472247019654243205, Vandiviere et al 1973
0.011952333523840508, 0.062941077984236413, TPT Madras 1980
-0.469417648738149396, 0.237558856840255406, Coetzee & Berjak 1968
-1.371344803472784424, 0.270231000466321258, Rosenthal et al 1961
-0.339358828338390595, 0.111410116109623189, Comstock et al 1974
0.445913400571378737, 0.729729981020481810, Comstock & Webster 1969
-0.017313948216879815, 0.267216503390015736, Comstock et al 1976`;

// influence(res)$inf and leave1out(res) for BCG, REML (metafor 4.8-0), 12 significant digits.
const BCG_R = {
  rstudent: [-0.218142485736, -1.291790185513, -0.754719765748, -1.451200664251, 0.847710577597, -0.117999490556, -1.303727059358, 1.450080524568, 0.4076131684, -1.127738776282, 0.669079176797, 1.289840968093, 1.187902892882],
  cook_d: [0.001716541341617, 0.113249701414483, 0.025980331040343, 0.229481639115655, 0.076231444618602, 0.000413496268598, 0.10874161953109, 0.199177591738666, 0.021998430819172, 0.11701783523922, 0.05807815595318, 0.063433416255656, 0.122812903950688],
  l1o_estimate: [-0.707083784699, -0.654031200294, -0.685554410837, -0.628409369808, -0.76417009514, -0.710876555564, -0.655247599785, -0.794767604516, -0.741197299304, -0.653032915306, -0.757858626724, -0.759812099334, -0.777536184894],
  full: { est: '-0.7145', se: '0.1798', lo: '-1.0669', hi: '-0.3622', z: '-3.974', tau2: '0.3132', I2: '92.2', H2: '12.856', Q: '152.233' },
};
// rma(..., method = M) on the built-in example: estimate, SE, tau2, I2, then for study 6 ("Outlier")
// rstudent, cook.d, tau2.del, leave1out estimate; last the number of influential studies.
const DEF_EST = {
  EE: ['0.3071', '0.0300', '0.0000', '81.26', '6.3980', '5.1123', '0.0000', '0.2393', 2],
  DL: ['0.3305', '0.0714', '0.0399', '81.26', '6.3980', '1.6316', '0.0000', '0.2393', 1],
  HE: ['0.3291', '0.0639', '0.0300', '76.53', '6.3980', '1.9714', '0.0000', '0.2393', 1],
  HS: ['0.3297', '0.0672', '0.0342', '78.80', '6.3980', '1.8115', '0.0000', '0.2393', 1],
  SJ: ['0.3297', '0.0673', '0.0344', '78.88', '5.0860', '1.4228', '0.0043', '0.2494', 1],
  ML: ['0.3294', '0.0656', '0.0321', '77.70', '6.3980', '1.8897', '0.0000', '0.2393', 1],
  REML: ['0.3300', '0.0688', '0.0364', '79.81', '6.3980', '1.7382', '0.0000', '0.2393', 1],
  EB: ['0.3296', '0.0668', '0.0336', '78.52', '6.3980', '1.8314', '0.0000', '0.2393', 1],
  PM: ['0.3296', '0.0668', '0.0336', '78.52', '6.3980', '1.8314', '0.0000', '0.2393', 1],
};

async function open(page) {
  await page.goto('/influence/index.html');
  await expect(page.locator('#body tr')).toHaveCount(11); // built-in example: 10 studies + pooled row
  await expect(page.locator('#alm-export-mount button').first()).toBeVisible();
}
async function enter(page, text) {
  await page.locator('#src').fill(text);
  await page.locator('#btn-run').click();
}
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  const buf = readFileSync(await d.path());
  return { name: d.suggestedFilename(), buf, text: buf.toString('utf8') };
}
function csvRows(text) { // RFC 4180, enough for the page's own files
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
const cells = (locator) => locator.evaluate(t => [...t.rows].map(r => [...r.cells].map(c => c.textContent.trim())));
const summary = async (page) => Object.fromEntries((await cells(page.locator('#model-summary'))).slice(1).map(r => [r[0], r.slice(1)]));
const mainBar = (page) => page.locator('#alm-export-mount');
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

test.describe.configure({ timeout: 120_000 });

test('built-in example: model summary, flagged study and per-study row are the metafor values', async ({ page }) => {
  await open(page);
  await expect(page.locator('#analysis-status')).toBeVisible();
  await expect(page.locator('#model-h')).toHaveText(/REML/);
  const s = await summary(page);
  // rma(yi, sei = sei, method = "REML", test = "z"): 0.33002604, 0.06883052, [0.19512071, 0.46493138], z 4.79476334,
  // tau2 0.03637586, I2 79.81009865, H2 4.95297120, QE 48.02350966 (df 9).
  expect(s['Studies (k)'][0]).toBe('10');
  expect(s['Pooled estimate'][0]).toBe('0.3300');
  expect(s['Standard error'][0]).toBe('0.0688');
  expect(s['95% CI lower'][0]).toBe('0.1951');
  expect(s['95% CI upper'][0]).toBe('0.4649');
  expect(s['z'][0]).toBe('4.795');
  expect(s['τ² (REML)'][0]).toBe('0.0364');
  expect(s['I² (%)'][0]).toBe('79.8');
  expect(s['H²'][0]).toBe('4.953');
  expect(s['Q'][0]).toBe('48.024');
  expect(s['df'][0]).toBe('9');
  // The prediction interval is labelled with its distribution: coef +/- qt(.975, 9) * sqrt(tau2 + se^2) = -0.12866, 0.78871.
  expect(s['95% PI lower (t, k−1 df)'][0]).toBe('-0.1287');
  expect(s['95% PI upper (t, k−1 df)'][0]).toBe('0.7887');
  // influence(res): study 6 rstudent 6.39801, hat 0.10652, cook.d 1.73818, dffits 3.08935, cov.r 0.21352; leave1out 0.23928 (0.03181).
  const row = page.locator('#body tr').nth(5);
  await expect(row.locator('td')).toHaveText(['', 'Outlier', '0.850', '10.65', '6.40', '0.107', '1.738', '3.089', '3.026', '0.214', '0.239 (0.032)', '0.177 to 0.302', '<0.0001', '0.0000', '0.0', '7.09', '0.5271', /Yes/]);
  await expect(page.locator('#body td.infl-yes')).toHaveCount(1); // inf$is.infl = 0000010000
  await expect(page.locator('#excl-sentence')).toContainText("1 of 10 studies meets metafor's influence rule (Outlier)");
  await expect(page.locator('#loo-plot rect')).toHaveCount(10);
  await expect(page.locator('#influence-plot g[data-i]')).toHaveCount(10);
  await expect(page.locator('#baujat-plot circle')).toHaveCount(10);
  await expect(page.locator('#radial-plot circle')).toHaveCount(10);
  await expect(page.locator('#radial-summary tbody tr')).toHaveCount(10);
});

test('pasted BCG data: table, extra columns and per-study CSV agree with metafor influence() and leave1out()', async ({ page }) => {
  await open(page);
  await enter(page, BCG);
  await expect(page.locator('#body tr')).toHaveCount(14);
  const s = await summary(page), f = BCG_R.full;
  expect([s['Pooled estimate'][0], s['Standard error'][0], s['95% CI lower'][0], s['95% CI upper'][0], s['z'][0], s['τ² (REML)'][0], s['I² (%)'][0], s['H²'][0], s['Q'][0]])
    .toEqual([f.est, f.se, f.lo, f.hi, f.z, f.tau2, f.I2, f.H2, f.Q]);
  await expect(page.locator('#body td.infl-yes')).toHaveCount(0);
  // The extra columns are hidden until asked for.
  const more = page.locator('#btn-more-cols');
  await expect(page.locator('#diag-table th.mc').first()).toBeHidden();
  await more.click();
  await expect(more).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#diag-table th.mc').first()).toBeVisible();
  const shown = await cells(page.locator('#diag-table'));
  expect(shown[0]).toEqual(['Exclude', 'Study', 'Effect', 'Weight %', 'zi', 'Hat', "Cook's D", 'DFFITS', 'DFBETAS', 'Cov-ratio', 'LOO pooled (SE)', 'LOO 95% CI', 'LOO p', 'LOO τ²', 'LOO I² %', 'LOO Q', 'LOO p(Q)', 'Influential']);
  const { text, name } = await download(page, page.locator('#btn-study-csv'));
  expect(name).toBe('influence-studies.csv');
  const csv = csvRows(text), h = csv[0];
  expect(csv).toHaveLength(14);
  for (let i = 0; i < 13; i++) {
    const r = csv[i + 1], v = (c) => Number(r[h.indexOf(c)]);
    expect(r[0]).toBe(shown[i + 1][1]); // same label, same order as the screen
    expect(near(v('rstudent'), BCG_R.rstudent[i]), `rstudent ${i + 1}`).toBe(true);
    expect(near(v('cooks_d'), BCG_R.cook_d[i]), `cook.d ${i + 1}`).toBe(true);
    expect(near(v('loo_estimate'), BCG_R.l1o_estimate[i]), `leave1out ${i + 1}`).toBe(true);
    // the screen is the same number, rounded
    expect(shown[i + 1][4]).toBe(v('rstudent').toFixed(2));
    expect(shown[i + 1][6]).toBe(v('cooks_d').toFixed(3));
    expect(shown[i + 1][8]).toBe(v('dfbetas').toFixed(3));
    expect(shown[i + 1][10]).toBe(`${v('loo_estimate').toFixed(3)} (${v('loo_se').toFixed(3)})`);
    expect(shown[i + 1][13]).toBe(v('loo_tau2').toFixed(4));
    expect(Math.abs(v('weight_percent') - 100 * v('hat'))).toBeLessThan(1e-9);
  }
  await more.click();
  await expect(page.locator('#diag-table th.mc').first()).toBeHidden();
});

test('benchmark picker loads the BCG example and runs it', async ({ page }) => {
  await open(page);
  await page.getByLabel('Load a benchmark dataset').selectOption('bcg');
  await expect(page.locator('#body tr')).toHaveCount(14);
  await expect(page.locator('#analysis-status')).toBeVisible();
  expect((await page.locator('#src').inputValue()).split('\n')).toHaveLength(13);
  expect((await summary(page))['Studies (k)'][0]).toBe('13');
  await expect(page.locator('#body td.study').first()).toHaveText('Aronson 1948');
});

test('exclude and re-pool: summary, sentence, exports and R script follow the ticked studies', async ({ page }) => {
  await open(page);
  await expect(page.locator('#btn-excl-clear')).toBeDisabled();
  await page.locator('#btn-excl-flagged').click();
  await expect(page.locator('#body input.excl').nth(5)).toBeChecked();
  const s = await summary(page);
  // rma(yi[-6], sei = sei[-6], method = "REML"): 0.23927995, 0.03180572, [0.17694189, 0.30161802], tau2 0, I2 0, QE 7.08900622.
  expect(s['Studies (k)']).toEqual(['10', '9', '-1']);
  expect(s['Pooled estimate']).toEqual(['0.3300', '0.2393', '-0.0907']);
  expect(s['Standard error'][1]).toBe('0.0318');
  expect(s['95% CI lower'][1]).toBe('0.1769');
  expect(s['95% CI upper'][1]).toBe('0.3016');
  expect(s['τ² (REML)'][1]).toBe('0.0000');
  expect(s['Q'][1]).toBe('7.089');
  await expect(page.locator('#model-summary thead th').nth(2)).toHaveText('Excluding 1 study');
  await expect(page.locator('#excl-sentence')).toContainText('Excluding 1 of 10 studies (Outlier) changes the pooled estimate from 0.3300 (95% CI 0.1951 to 0.4649) to 0.2393 (95% CI 0.1769 to 0.3016)');
  await expect(page.locator('#loo-plot g[data-i="5"]')).toHaveAttribute('opacity', '0.22');
  const json = JSON.parse((await download(page, mainBar(page).getByRole('button', { name: 'JSON', exact: true }))).text);
  expect(json.exclusion.excluded_studies).toEqual(['Outlier']);
  expect(json.exclusion.refit.k).toBe(9);
  expect(json.exclusion.refit.mu.toFixed(4)).toBe('0.2393');
  expect(json.pooled_mu.toFixed(4)).toBe('0.3300'); // the full-data model stays the headline
  const study = csvRows((await download(page, page.locator('#btn-study-csv'))).text);
  expect(study.slice(1).map(r => r[study[0].indexOf('exclusion_applied')])).toEqual(['false', 'false', 'false', 'false', 'false', 'true', 'false', 'false', 'false', 'false']);
  const r = (await download(page, page.locator('#btn-rscript'))).text;
  expect(r).toContain('excluded <- c(6)');

  // Too many exclusions are refused, not silently pooled.
  for (let i = 0; i < 8; i++) await page.locator('#body input.excl').nth(i).check();
  await expect(page.locator('#excl-msg')).toContainText('Cannot re-pool: only 2 studies would remain');
  expect((await summary(page))['Pooled estimate'].slice(0, 2)).toEqual(['0.3300', '—']);
  await expect(page.locator('#btn-excl-apply')).toBeDisabled();
  expect((await download(page, page.locator('#btn-rscript'))).text).toContain('excluded <- integer(0)');

  await page.locator('#btn-excl-clear').click();
  await expect(page.locator('#body input.excl:checked')).toHaveCount(0);
  await expect(page.locator('#model-summary thead th').nth(2)).toBeHidden();

  // Re-run on the retained studies, then undo.
  await page.locator('#body input.excl').nth(5).check();
  await page.locator('#btn-excl-apply').click();
  await expect(page.locator('#body tr')).toHaveCount(10);
  expect((await page.locator('#src').inputValue()).split('\n')).toHaveLength(9);
  expect((await summary(page))['Pooled estimate'][0]).toBe('0.2393');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#body tr')).toHaveCount(11);
  expect((await summary(page))['Pooled estimate'][0]).toBe('0.3300');
});

test('estimator panel: each of the nine estimators gives the metafor numbers, and its CSV is the table', async ({ page }) => {
  await open(page);
  const status = page.locator('#infest-status');
  await expect(status).toHaveText('Not calculated.');
  await expect(page.locator('#infest-csv')).toBeDisabled();
  for (const [m, ref] of Object.entries(DEF_EST)) {
    await page.locator('#infest-method').selectOption(m);
    await page.locator('#infest-run').click();
    await expect(status).toHaveText(`k = 10, ${ref[8]} influential (*).`);
    const full = await page.locator('#infest-full').textContent();
    expect(full, m).toContain(`estimate ${ref[0]} (SE ${ref[1]})`);
    expect(full, m).toContain(`tau² = ${ref[2]}, I² = ${ref[3]}%`);
    const row = await page.locator('#infest-body tr').nth(5).locator('th,td').allTextContents();
    expect([row[0], row[1], row[3], row[5], row[11]], m).toEqual(['Outlier', ref[4], ref[5], ref[6], ref[7]]);
    expect(row[10], m).toBe('*');
    await expect(page.locator('#infest-r')).toContainText(`method = "${m}", test = "z"`);
    const d = await download(page, page.locator('#infest-csv'));
    expect(d.name).toBe(`influence-${m}.csv`);
    const csv = csvRows(d.text), h = csv[0];
    expect(csv).toHaveLength(12); // header, 10 studies, full-data row
    expect(csv.slice(1, 11).every(r => r[0] === m)).toBe(true);
    const table = await cells(page.locator('#infest-table'));
    for (let i = 0; i < 10; i++) {
      const r = csv[i + 1];
      expect(r[1]).toBe(table[i + 1][0]);
      expect(Number(r[h.indexOf('rstudent')]).toFixed(4)).toBe(table[i + 1][1]);
      expect(Number(r[h.indexOf('cook.d')]).toFixed(4)).toBe(table[i + 1][3]);
      expect(Number(r[h.indexOf('weight')]).toFixed(2)).toBe(table[i + 1][8]);
      expect(r[h.indexOf('inf')]).toBe(table[i + 1][10]);
      expect(Number(r[h.indexOf('leave1out.estimate')]).toFixed(4)).toBe(table[i + 1][11]);
    }
    expect(csv[11][1]).toBe('full data (all 10 studies)');
    expect(Number(csv[11][h.indexOf('leave1out.estimate')]).toFixed(4)).toBe(ref[0]);
  }
  // Results never outlive the input or the choice they were calculated from.
  await page.locator('#infest-method').selectOption('DL');
  await expect(status).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#infest-body tr')).toHaveCount(0);
  await expect(page.locator('#infest-csv')).toBeDisabled();
  await page.locator('#infest-run').click();
  await expect(page.locator('#infest-body tr')).toHaveCount(10);
  await page.locator('#src').press('End');
  await page.locator('#src').pressSequentially('\n0.5, 0.2, Late');
  await expect(page.locator('#infest-body tr')).toHaveCount(0);
  await expect(page.locator('#infest-r')).toBeEmpty();
});

test('radial and Baujat panel: model and level are applied, labelled and exported', async ({ page }) => {
  await open(page);
  await page.locator('#radre-level').fill('90');
  await page.locator('#radre-run').click();
  // rma(..., method = "REML", level = 90): 0.33002604 [0.21680992, 0.44324217]; qnorm(.95) = 1.644854.
  await expect(page.locator('#radre-fit')).toHaveText('Random effects, REML: estimate (slope) 0.3300, 90% CI 0.2168 to 0.4432, tau² = 0.0364; band ±1.6449. Outside the band: 1 of 10 studies.');
  await expect(page.locator('#radre-radial circle')).toHaveCount(10);
  await expect(page.locator('#radre-baujat g[data-i]')).toHaveCount(10);
  await expect(page.locator('#radre-radial title').first()).toHaveText('Radial (Galbraith) plot, Random effects, REML, 90% band');
  await expect(page.locator('#radre-r')).toContainText('method = "REML", level = 90, test = "z"');
  const d = await download(page, page.locator('#radre-csv'));
  expect(d.name).toBe('radial-baujat-REML.csv');
  const csv = csvRows(d.text), part = (p) => csv.filter(r => r[0] === p);
  expect(part('radial')).toHaveLength(10);
  expect(part('baujat')).toHaveLength(10);
  expect(csv.slice(1).every(r => r[1] === 'REML' && r[2] === '90')).toBe(true);
  // radial(res): x[1] = 4.8350459612, y[1] = 1.2087614903; baujat(res): x[6] = 6.0790930933, y[6] = 8.1403938322.
  expect(near(Number(part('radial')[0][5]), 4.8350459612)).toBe(true);
  expect(near(Number(part('radial')[0][6]), 1.2087614903)).toBe(true);
  expect(near(Number(part('baujat')[5][5]), 6.0790930933)).toBe(true);
  expect(near(Number(part('baujat')[5][6]), 8.1403938322)).toBe(true);
  expect(Number(part('radial_band')[0][7]).toFixed(4)).toBe('1.6449');
  const ticks = await cells(page.locator('#radre-ticks table'));
  expect(part('radial_axis_label').map(r => r[8])).toEqual(ticks.slice(1).map(r => r[1]));

  // A changed level or model clears the panel until it is drawn again.
  await page.locator('#radre-level').fill('95');
  await expect(page.locator('#radre-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#radre-radial')).toBeHidden();
  await expect(page.locator('#radre-csv')).toBeDisabled();
  await page.locator('#radre-model').selectOption('FE');
  await page.locator('#radre-run').click();
  // rma(..., method = "FE"): 0.30708434 [0.24830856, 0.36586012].
  await expect(page.locator('#radre-fit')).toContainText('Fixed (equal) effect, FE: estimate (slope) 0.3071, 95% CI 0.2483 to 0.3659, tau² = 0.0000; band ±1.9600');
  for (const bad of ['95,5', '49', '100', 'abc', '']) {
    await page.locator('#radre-level').fill(bad);
    await page.locator('#radre-run').click();
    await expect(page.locator('#radre-status')).toHaveText('Not calculated: The level must be a percentage from 50 to below 100 (for example 95).');
    await expect(page.locator('#radre-fit')).toBeEmpty();
  }
});

test('index plots and Baujat options: every option redraws, exports hold the table values', async ({ page }) => {
  await open(page);
  await page.locator('#par-panel > summary').click();
  const figs = page.locator('#par-panel .par-fig:not([hidden]) svg[id^="par-idx-"]');
  await expect(figs).toHaveCount(9);
  await expect(page.locator('#par-idx-rstudent g.par-mark')).toHaveCount(10);
  await expect(page.locator('#par-idx-rstudent g.par-mark[data-influential="true"]')).toHaveCount(1);
  const tab = page.locator('#par-infl-table');
  await expect(tab.locator('tbody tr')).toHaveCount(10);
  await expect(tab.locator('tbody tr').nth(5).locator('th,td')).toHaveText(['Outlier', '6.3980', '3.0893', '1.7382', '0.2135', '0.0000', '7.0890', '0.1065', '10.6522', '3.0261', '*']);
  await page.locator('#par-digits').fill('2');
  await expect(tab.locator('tbody tr').nth(5).locator('td').first()).toHaveText('6.40');
  await page.locator('#par-digits').fill('13');
  await expect(page.locator('#par-idx-note')).toHaveText('Not drawn: digits must be an integer from 0 to 12');
  await expect(tab.locator('tr')).toHaveCount(0);
  await page.locator('#par-digits').fill('4');
  await page.locator('#par-idx-infonly').check();
  await expect(tab.locator('tbody tr')).toHaveCount(1);
  await expect(tab.locator('caption')).toContainText('influential studies only');
  await page.locator('#par-idx-infonly').uncheck();
  await page.locator('#par-idx-select').selectOption(['cook', 'covr']);
  await expect(figs).toHaveCount(2);
  await expect(page.locator('#par-idx-covr g.par-axis[data-axis="y"]')).toHaveAttribute('data-scale', 'log');
  await page.locator('#par-idx-logcov').uncheck();
  await expect(page.locator('#par-idx-covr g.par-axis[data-axis="y"]')).toHaveAttribute('data-scale', 'linear');
  await page.locator('#par-idx-label').selectOption('name');
  await expect(page.locator('#par-idx-cook g.par-tick[data-axis="x"] text').nth(5)).toHaveText('Outlier');
  await page.locator('#par-idx-select').selectOption([]);
  await expect(page.locator('#par-idx-note')).toHaveText('No index plot selected.');
  await page.locator('#par-idx-select').selectOption(['rstudent', 'dffits', 'cook', 'covr', 'tau2del', 'qedel', 'hat', 'weight', 'dfbetas']);

  // Baujat options
  await expect(page.locator('#par-baujat g.par-mark')).toHaveCount(10);
  await expect(page.locator('#par-baujat g.par-mark text').nth(5)).toHaveText('6');
  await page.locator('#par-baujat-symbol').selectOption('label');
  await expect(page.locator('#par-baujat g.par-mark text').nth(5)).toHaveText('Outlier');
  await page.locator('#par-baujat-symbol').selectOption('point');
  await expect(page.locator('#par-baujat g.par-mark text')).toHaveCount(0);
  await page.locator('#par-baujat-xlab').fill('My x label');
  await page.locator('#par-baujat-ylab').fill('My y label');
  await expect(page.locator('#par-baujat')).toContainText('My x label');
  await expect(page.locator('#par-baujat')).toContainText('My y label');
  await page.locator('#par-baujat-grid').check();
  await expect(page.locator('#par-baujat line.par-grid').first()).toBeAttached();
  await page.locator('#par-baujat-xlim').fill('0, 10');
  await page.locator('#par-baujat-ylim').fill('0, 12');
  await expect(page.locator('#par-baujat g.par-axis[data-axis="x"]')).toHaveAttribute('data-hi', '10');
  await expect(page.locator('#par-baujat g.par-axis[data-axis="y"]')).toHaveAttribute('data-hi', '12');
  await page.locator('#par-baujat-xlim').fill('1, 0');
  await expect(page.locator('#par-idx-note')).toHaveText('Not drawn: x limits must be finite decimal min, max with a meaningful positive span');
  await expect(page.locator('#par-baujat g.par-mark')).toHaveCount(0);
  await page.locator('#par-baujat-xlim').fill('');
  await expect(page.locator('#par-baujat g.par-mark')).toHaveCount(10);

  // Exports: the JSON and the CSV hold the numbers of the table, the R script the same data and options.
  const json = JSON.parse((await download(page, page.locator('#par-export-json'))).text);
  expect(json.model.method).toBe('REML');
  expect(json.model.k).toBe(10);
  expect(json.options.baujat).toMatchObject({ symbol: 'point', ylim: [0, 12], xlab: 'My x label', ylab: 'My y label', grid: true });
  expect(json.studies).toHaveLength(10);
  const shown = await cells(tab);
  json.studies.forEach((st, i) => {
    expect(st.study).toBe(shown[i + 1][0]);
    expect(st.rstudent_z.toFixed(4)).toBe(shown[i + 1][1]);
    expect(st.cooks_d.toFixed(4)).toBe(shown[i + 1][3]);
    expect(st.dfbetas.toFixed(4)).toBe(shown[i + 1][9]);
  });
  const pcsv = csvRows((await download(page, page.locator('#par-export-csv'))).text);
  expect(pcsv).toHaveLength(11);
  expect(Number(pcsv[6][pcsv[0].indexOf('cooks_d')])).toBe(json.studies[5].cooks_d);
  const r = (await download(page, page.locator('#par-export-r'))).text;
  expect(r).toContain('"Outlier"');
  expect(r).toContain('yi = c(0.25, 0.18, 0.4, 0.3, 0.12, 0.85, 0.22, 0.32, 0.45, 0.28)');
  expect(r).toMatch(/baujat, res, symbol = 19/);
});

test('residuals and model matrices: table, matrix window and downloads', async ({ page }) => {
  await open(page);
  await page.locator('#par-panel > summary').click();
  const first = page.locator('#par-resid-table tbody tr').first().locator('th,td');
  // rstudent(res): -0.0906 (0.2315) z -0.3912; rstandard(res): -0.0800 (0.1950) z -0.4103; residuals(res, "pearson") -0.3869.
  await expect(first).toHaveText(['Smith', '-0.0906', '0.2315', '-0.3912', '-0.0800', '0.1950', '-0.4103', /.*/, /.*/, /.*/, '-0.0800', '-0.3869']);
  await expect(page.locator('#par-resid-table tbody tr')).toHaveCount(10);
  // hat matrix: every row is the weight share of each study (influence(res)$inf$hat).
  await expect(page.locator('#par-hat-matrix tbody tr').first().locator('td').first()).toHaveText('0.1108');
  await page.locator('#par-matrix-row').fill('20');
  await expect(page.locator('#par-resid-note')).toHaveText('Matrices not shown: The starting row and column must be from 1 to 10.');
  await page.locator('#par-matrix-row').fill('6');
  await page.locator('#par-matrix-col').fill('6');
  await expect(page.locator('#par-hat-matrix tbody tr')).toHaveCount(5);
  await expect(page.locator('#par-hat-matrix tbody tr').first().locator('td').first()).toHaveText('0.1065');
  const json = JSON.parse((await download(page, page.locator('#par-resid-json'))).text);
  expect(json.studies).toHaveLength(10);
  expect(json.hat_matrix).toHaveLength(10);
  expect(json.hat_matrix[0]).toHaveLength(10);
  expect(json.hat_matrix[3][5].toFixed(4)).toBe('0.1065');
  expect(json.model.method).toBe('REML');
  const r = (await download(page, page.locator('#par-resid-r'))).text;
  expect(r).toContain('rstandard');
  expect(r).toContain('"Outlier"');
  // Digits follow the index-plot setting.
  await page.locator('#par-digits').fill('2');
  await expect(first.nth(1)).toHaveText('-0.09');
});

test('main exports: JSON, CSV, Markdown and text reports carry the numbers on screen', async ({ page }) => {
  await open(page);
  await enter(page, BCG);
  const s = await summary(page);
  const json = JSON.parse((await download(page, mainBar(page).getByRole('button', { name: 'JSON', exact: true }))).text);
  expect(json.k).toBe(13);
  expect(json.model).toContain('REML');
  expect(json.pooled_mu.toFixed(4)).toBe(s['Pooled estimate'][0]);
  expect(json.pooled_seMu.toFixed(4)).toBe(s['Standard error'][0]);
  expect(json.ci_lb.toFixed(4)).toBe(s['95% CI lower'][0]);
  expect(json.ci_ub.toFixed(4)).toBe(s['95% CI upper'][0]);
  expect(json.tau2.toFixed(4)).toBe(s['τ² (REML)'][0]);
  expect(json.I2.toFixed(1)).toBe(s['I² (%)'][0]);
  expect(json.Q.toFixed(3)).toBe(s['Q'][0]);
  expect(json.Q_df).toBe(12);
  expect(json.studies.map(x => x.study)).toEqual(await page.locator('#body td.study').allTextContents());
  json.studies.forEach((st, i) => expect(near(st.rstudent, BCG_R.rstudent[i])).toBe(true));
  expect(json.exclusion).toBeUndefined();
  const csv = csvRows((await download(page, mainBar(page).getByRole('button', { name: 'CSV', exact: true }))).text);
  const kv = Object.fromEntries(csv.slice(1).map(r => [r[0], r[1]]));
  expect(kv.k).toBe('13');
  expect(Number(kv.pooled_mu)).toBe(json.pooled_mu);
  expect(JSON.parse(kv.studies)).toHaveLength(13);
  for (const name of ['Methods+Results (.md)', '.txt']) {
    const rep = (await download(page, mainBar(page).getByRole('button', { name, exact: true }))).text;
    expect(rep).toContain('Influence Diagnostics');
    expect(rep).toContain(String(json.pooled_mu));
    expect(rep).toContain('REML random-effects');
    expect(rep).toMatch(/Release: v\d/);
    expect(rep).toContain('Hart & Sutherland 1977');
  }
  const md = (await download(page, mainBar(page).getByRole('button', { name: 'Data (.md)', exact: true }))).text;
  expect(md).toContain(String(json.tau2));
});

test('R script download holds the data on screen and every model value shown', async ({ page }) => {
  await open(page);
  await enter(page, BCG);
  const d = await download(page, page.locator('#btn-rscript'));
  expect(d.name).toBe('influence-analysis.R');
  const r = d.text;
  expect(r).toContain('"Aronson 1948", "Ferguson & Simes 1949"');
  expect(r).toContain('yi = c(-0.8893113339202054, -1.5853886572014306');
  expect(r).toContain('method="REML", test="z"');
  expect(r).toContain('leave1out');
  expect(r).toContain('influence');
  const app = (k) => r.match(new RegExp(`"${k.replace('.', '\\.')}" = list\\(app = (?:c\\()?([^,)]+)`))[1];
  const s = await summary(page);
  expect(Number(app('full.mu')).toFixed(4)).toBe(s['Pooled estimate'][0]);
  expect(Number(app('full.tau2')).toFixed(4)).toBe(s['τ² (REML)'][0]);
  expect(Number(app('full.QE')).toFixed(3)).toBe(s['Q'][0]);
  expect(app('full.k')).toBe('13');
  expect(near(Number(app('inf.rstudent')), BCG_R.rstudent[0])).toBe(true);
  expect(near(Number(app('loo.estimate')), BCG_R.l1o_estimate[0])).toBe(true);
  // Ran in webR (R 4.5.1, metafor 4.8-0) for this input: "ALL 202/202 app values reproduced" on the built-in example.
  expect(r).toContain('app values reproduced');
});

test('CSV upload and paste: quoted labels, BOM and CRLF are read; a semicolon file is refused with the reason', async ({ page }) => {
  await open(page);
  const mount = page.locator('#alm-csv-mount');
  const file = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') });
  await mount.locator('input[type=file]').setInputFiles(file('ok.csv', '﻿study,yi,vi\r\n"Smith, J",0.25,0.0064\r\nJones,0.18,0.01\r\nKhan,0.40,0.0225\r\nLee,0.9,0.01\r\n'));
  await expect(page.locator('#body tr')).toHaveCount(5);
  await expect(page.locator('#body td.study')).toHaveText(['Smith, J', 'Jones', 'Khan', 'Lee']);
  expect(await page.locator('#src').inputValue()).toBe('0.25, 0.08, "Smith, J"\n0.18, 0.1, Jones\n0.4, 0.15, Khan\n0.9, 0.1, Lee'); // SE = sqrt(vi); quote comma-bearing labels for lossless reruns.
  // Columns in another order, an extra column.
  await mount.locator('input[type=file]').setInputFiles(file('order.csv', 'yi,vi,study,year\n0.25,0.0064,A,2001\n0.18,0.01,B,2002\n0.40,0.0225,C,2003\n'));
  await expect(page.locator('#body td.study')).toHaveText(['A', 'B', 'C']);
  // Semicolons and decimal commas: nothing is analysed and the reason is given.
  await mount.locator('input[type=file]').setInputFiles(file('semi.csv', 'study;yi;vi\nSmith;0,25;0,0064\nJones;0,18;0,01\nKhan;0,40;0,0225\n'));
  await expect(mount).toContainText('CSV rejected');
  await expect(mount).toContainText('"." as the decimal point');
  await expect(page.locator('#body tr')).toHaveCount(0);
  await expect(page.locator('#input-error')).toBeVisible();
  // A standard-error column offered as "sei" is not taken for a variance.
  await mount.locator('input[type=file]').setInputFiles(file('sei.csv', 'study,yi,sei\nA,0.25,0.08\nB,0.18,0.1\nC,0.40,0.15\n'));
  await expect(mount).toContainText('header "sei" is not the "vi" column');
  await expect(page.locator('#body tr')).toHaveCount(0);
  // Paste box.
  await mount.locator('textarea').fill('study,yi,vi\nA,0.1,0.01\nB,0.2,0.04\nC,0.5,0.01');
  await mount.getByRole('button', { name: 'Parse pasted text' }).click();
  await expect(page.locator('#body td.study')).toHaveText(['A', 'B', 'C']);
  expect((await page.locator('#src').inputValue()).split('\n')[1]).toBe('0.2, 0.2, B');
  const sample = await download(page, mount.getByRole('button', { name: 'Download sample CSV' }));
  expect(sample.text.split('\n')[0]).toBe('study,yi,vi');
});

test('plot downloads: each SVG holds the plotted studies; PNG and PDF are real files', async ({ page }) => {
  await open(page);
  const mount = page.locator('#alm-plot-mount');
  await mount.locator('select').first().selectOption('svg');
  for (const [button, file, mark] of [['Download Leave-one-out forest', 'influence-loo.svg', />Drop /g], ['Download Influence plot', 'influence-influence.svg', /<g data-i=/g],
    ['Download Baujat plot', 'influence-baujat.svg', /<circle /g], ['Download Radial plot', 'influence-radial.svg', /<circle /g]]) {
    const d = await download(page, mount.getByRole('button', { name: button }));
    expect(d.name).toBe(file);
    expect(d.text).toContain('<svg');
    expect(d.text.match(mark)).toHaveLength(10);
  }
  const loo = (await download(page, mount.getByRole('button', { name: 'Download Leave-one-out forest' }))).text;
  for (const label of ['Drop Smith', 'Drop Outlier', 'Drop Brown', 'full-sample mean']) expect(loo).toContain(label);
  await mount.locator('select').first().selectOption('png');
  const png = await download(page, mount.getByRole('button', { name: 'Download Baujat plot' }));
  expect(png.name).toBe('influence-baujat.png');
  expect(png.buf.subarray(1, 4).toString('latin1')).toBe('PNG');
  await mount.locator('select').first().selectOption('pdf');
  const pdf = await download(page, mount.getByRole('button', { name: 'Download Radial plot' }));
  expect(pdf.buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
});

test('axis controls: leave-one-out forest limits are applied, a reversed range is refused, log is not offered', async ({ page }) => {
  await open(page);
  const min = page.getByLabel('Leave-one-out forest x axis minimum'), max = page.getByLabel('Leave-one-out forest x axis maximum');
  const ends = () => page.locator('#loo-plot > text').evaluateAll(ts => ts.slice(0, 2).map(t => t.textContent));
  const auto = await ends();
  await min.fill('-1'); await min.blur();
  await max.fill('2'); await max.blur();
  expect(await ends()).toEqual(['-1.00', '2.00']);
  await expect(page.locator('#loo-plot rect')).toHaveCount(10);
  await min.fill('3'); await min.blur();
  await expect(page.locator('#alm-axis-mount [data-error]')).toHaveText('Leave-one-out forest x min must be < max');
  expect(await ends()).toEqual(['-1.00', '2.00']); // the last valid range stays
  await min.fill(''); await min.blur();
  await max.fill(''); await max.blur();
  expect(await ends()).toEqual(auto);
  await expect(page.locator('#alm-axis-mount input[data-edge="log"]')).toBeDisabled();
});

test('input the page cannot read is refused with line numbers and leaves no results', async ({ page }) => {
  await open(page);
  const refused = async (text, reason) => {
    await enter(page, text);
    await expect(page.locator('#input-error')).toBeVisible();
    await expect(page.locator('#input-error')).toContainText(reason);
    await expect(page.locator('#body tr')).toHaveCount(0);
    await expect(page.locator('#model-body tr')).toHaveCount(0);
    await expect(page.locator('#loo-plot > *')).toHaveCount(0);
    await expect(page.locator('#analysis-status')).toHaveText('No influence analysis computed; check the input notes.');
  };
  await refused('0,25; 0,08; Smith\n0,18; 0,10; Jones\n0,40; 0,15; Khan', "line 1: use commas between fields and '.' as the decimal point");
  await refused('0.25\t0.08\tSmith\n0.18\t0.10\tJones\n0.40\t0.15\tKhan', 'line 1: needs at least effect and SE');
  await refused('−0.25, 0.08, Smith\n0.18, 0.10, Jones\n0.40, 0.15, Khan', 'line 1: effect "−0.25" is not a number');
  await refused('effect, SE, label\n0.25, 0.08, Smith\n0.18, 0.10, Jones\n0.40, 0.15, Khan', 'line 1: effect "effect" is not a number');
  await refused('Smith, 0.25, 0.08\nJones, 0.18, 0.10\nKhan, 0.40, 0.15', 'line 1: effect "Smith" is not a number');
  await refused('0.25, 0, Smith\n0.18, 0.10, Jones\n0.40, 0.15, Khan', 'line 1: SE must be greater than 0');
  await refused('0.25, -0.08, Smith\n0.18, 0.10, Jones\n0.40, 0.15, Khan', 'line 1: SE must be greater than 0');
  await refused('0.25, 0.08, Smith\n0.18, 0.10, Jones', 'At least 3 studies are needed for influence diagnostics; 2 valid studies were entered.');
  await refused('0.25, 0.08, Smith', '1 valid study was entered');
  await refused('', 'No studies entered.');
  await refused('1e300, 1e150, A\n2e300, 1e150, B\n-1e300, 1e150, C', 'Analysis failed');
  // The exports of a refused input hold no study.
  const json = JSON.parse((await download(page, mainBar(page).getByRole('button', { name: 'JSON', exact: true }))).text);
  expect(json.k).toBe(0);
  expect(json.studies).toBeUndefined();
  await page.locator('#btn-study-csv').click();
  await expect(page.locator('#excl-msg')).toHaveText('Table not exported: Run the analysis first.');
});

test('input variants that are read: non-breaking spaces, BOM, CRLF, blank lines, missing labels, special characters', async ({ page }) => {
  await open(page);
  await enter(page, '﻿0.25, 0.08, Smith\r\n\r\n0.18, 0.10\r\n0.40, 0.15, <b>K&amp;</b>\r\n1e-1, 2E-1, =SUM(A1)\r\n');
  await expect(page.locator('#input-error')).toBeHidden();
  await expect(page.locator('#body td.study')).toHaveText(['Smith', 'Study 3', '<b>K&amp;</b>', '=SUM(A1)']); // default label = line number
  await expect(page.locator('#body tr').nth(3).locator('td').nth(2)).toHaveText('0.100');
  await expect(page.locator('#body b')).toHaveCount(0); // labels are text, never markup
  const csv = csvRows((await download(page, page.locator('#btn-study-csv'))).text);
  expect(csv[4][0]).toBe("'=SUM(A1)"); // spreadsheet formula guard
  expect(csv[3][0]).toBe('<b>K&amp;</b>');
});

test('rows that may be misread are flagged: decimal commas, thousands separators, extra columns, repeated labels', async ({ page }) => {
  await open(page);
  const warn = page.locator('#input-warn');
  await expect(warn).toBeHidden();
  // "0,25, 0,08, Smith" has five comma fields: the page reads effect 0 and SE 25. It must say so.
  await enter(page, '0,25, 0,08, Smith\n0,18, 0,10, Jones\n0,40, 0,15, Khan');
  await expect(warn).toBeVisible();
  await expect(warn).toContainText('line 1');
  await expect(warn).toContainText('read as effect 0, SE 25');
  await expect(warn).toContainText('decimal comma');
  await expect(page.locator('#body tr')).toHaveCount(4); // the reading is kept, as before
  await enter(page, '1,234, 0.5, A\n1,100, 0.4, B\n1,300, 0.6, C');
  await expect(warn).toContainText('read as effect 1, SE 234');
  await enter(page, '0.25, 0.08, 0.10, Smith\n0.18, 0.10, 0.05, Jones\n0.40, 0.15, 0.2, Khan');
  await expect(warn).toContainText('line 1');
  await expect(warn).toContainText('4 comma-separated fields');
  // Repeated labels cannot be told apart in the table, the plots or the exclusion sentence.
  await enter(page, '0.25, 0.08, Smith\n0.18, 0.10, Smith\n0.40, 0.15, Khan');
  await expect(warn).toBeVisible();
  await expect(warn).toContainText('"Smith" is used on lines 1 and 2');
  expect((await summary(page))['Pooled estimate'][0]).toBe('0.2489'); // results unchanged
  // Trailing separators are not part of a label.
  await enter(page, '0.25, 0.08, Smith,\n0.18, 0.10,\n0.40, 0.15, Khan,,');
  await expect(page.locator('#body td.study')).toHaveText(['Smith', 'Study 2', 'Khan']);
  await expect(warn).toBeHidden();
  // Commas in labels are accepted; numeric labels are retained but flagged as ambiguous.
  await enter(page, '0.25, 0.08, Smith, J\n0.18, 0.10, 2019\n0.40, 0.15, Khan');
  await expect(page.locator('#body td.study')).toHaveText(['Smith, J', '2019', 'Khan']);
  await expect(warn).toBeVisible();
  await expect(warn).toContainText('line 2 has 3 comma-separated fields');
  // A refused input shows no stale warning.
  await enter(page, '0,25, 0,08, Smith\n0,18, 0,10, Jones\n0,40, 0,15, Khan');
  await expect(warn).toBeVisible();
  await enter(page, 'x');
  await expect(warn).toBeHidden();
});

test('plots: long study labels stay inside the figure and the scatter plots carry axis values', async ({ page }) => {
  await open(page);
  const inside = (id) => page.locator(`#${id}`).evaluate(svg => {
    const box = svg.getBoundingClientRect();
    return [...svg.querySelectorAll('text')].filter(t => { const r = t.getBoundingClientRect(); return r.left < box.left - 1 || r.right > box.right + 1; }).map(t => t.textContent);
  });
  // The page's own benchmark example.
  await page.getByLabel('Load a benchmark dataset').selectOption('bcg');
  await expect(page.locator('#body tr')).toHaveCount(14);
  for (const id of ['loo-plot', 'influence-plot', 'baujat-plot', 'radial-plot']) expect(await inside(id), id).toEqual([]);
  const long = 'A very long study label that goes on and on for more than sixty characters in total 2020';
  await enter(page, `0.25, 0.08, ${long}\n0.18, 0.10, Jones\n0.40, 0.15, Khan\n0.9, 0.05, Another quite long label (Second Author et al. 2019b)\n0.3, 0.5, Wide`);
  await expect(page.locator('#body tr')).toHaveCount(6);
  for (const id of ['loo-plot', 'influence-plot', 'baujat-plot', 'radial-plot']) expect(await inside(id), id).toEqual([]);
  // The full label is still available where a plot shortens it.
  await expect(page.locator('#loo-plot g[data-i="0"]')).toContainText(long);
  await expect(page.locator('#loo-plot g[data-i="3"]')).toContainText('Drop Another quite long label (Second Author et al. 2019b)');
  // Axis values: a reader can tell what a position means.
  for (const id of ['influence-plot', 'baujat-plot', 'radial-plot']) {
    for (const axis of ['x', 'y']) {
      const ticks = await page.locator(`#${id} text[data-tick="${axis}"]`).allTextContents();
      expect(ticks.length, `${id} ${axis}`).toBeGreaterThanOrEqual(2);
      for (const t of ticks) expect(Number.isFinite(Number(t)), `${id} ${axis} "${t}"`).toBe(true);
    }
  }
});

test('stale results are marked, cleared and restored: edit, Clear all, Undo', async ({ page }) => {
  await open(page);
  await page.locator('#par-panel > summary').click();
  await expect(page.locator('#par-infl-table tbody tr')).toHaveCount(10);
  await page.locator('#infest-run').click();
  await page.locator('#radre-run').click();
  await expect(page.locator('#analysis-stale')).toBeHidden();
  await page.locator('#src').press('End');
  await page.locator('#src').pressSequentially('\n0.5, 0.2, Late');
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await expect(page.locator('#analysis-status')).toHaveText('No influence analysis computed; check the input notes.');
  // The optional panels never show numbers for an input that was not run.
  await expect(page.locator('#par-idx-note')).toHaveText('Run the analysis first.');
  await expect(page.locator('#par-infl-table tr')).toHaveCount(0);
  await expect(page.locator('#infest-body tr')).toHaveCount(0);
  await expect(page.locator('#radre-radial')).toBeHidden();
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-stale')).toBeHidden();
  await expect(page.locator('#body tr')).toHaveCount(12);
  await expect(page.locator('#par-infl-table tbody tr')).toHaveCount(11);
  // Clear all asks first, then empties the page; Undo brings the studies back.
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('#alm-undo-mount dialog button[value="cancel"]').click();
  await expect(page.locator('#body tr')).toHaveCount(12);
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('#alm-undo-mount dialog button[value="confirm"]').click();
  await expect(page.locator('#src')).toHaveValue('');
  await expect(page.locator('#body tr')).toHaveCount(0);
  await expect(page.locator('#input-error')).toContainText('No studies entered.');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#body tr')).toHaveCount(12);
});

test('keyboard only: run the analysis, open the extra columns and exclude a study without a mouse', async ({ page }) => {
  await open(page);
  await page.locator('#src').focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('0.1, 0.1, A\n0.2, 0.1, B\n0.9, 0.1, C\n0.3, 0.2, D');
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-run')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#body tr')).toHaveCount(5);
  await page.locator('#btn-more-cols').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#btn-more-cols')).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Exclude A and re-pool').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#excl-msg')).toHaveText('Re-pooled without 1 study.');
  await page.locator('#infest-method').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#infest-run')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#infest-body tr')).toHaveCount(4);
});

test('no page errors or uncaught exceptions while every control is used', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await open(page);
  await page.getByLabel('Load a benchmark dataset').selectOption('bcg');
  await expect(page.locator('#body tr')).toHaveCount(14);
  await page.locator('#btn-more-cols').click();
  await page.locator('#body input.excl').first().check();
  await page.locator('#btn-excl-clear').click();
  await page.locator('#body input.excl').nth(3).check();
  await page.locator('#btn-excl-apply').click();
  await expect(page.locator('#body tr')).toHaveCount(13);
  for (const m of ['FE', 'REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'EB', 'HS']) {
    await page.locator('#radre-model').selectOption(m);
    await page.locator('#radre-run').click();
    await expect(page.locator('#radre-status')).toHaveText('k = 12.');
  }
  for (const m of ['EE', 'DL', 'HE', 'HS', 'SJ', 'ML', 'REML', 'EB', 'PM']) {
    await page.locator('#infest-method').selectOption(m);
    await page.locator('#infest-run').click();
    await expect(page.locator('#infest-body tr')).toHaveCount(12);
  }
  await page.locator('#par-panel > summary').click();
  for (const v of ['name', 'number']) await page.locator('#par-idx-label').selectOption(v);
  for (const v of ['label', 'point', 'number']) await page.locator('#par-baujat-symbol').selectOption(v);
  await page.locator('#par-idx-logcov').uncheck();
  await page.locator('#par-idx-infonly').check();
  await page.locator('#par-baujat-grid').check();
  await page.locator('#par-matrix-row').fill('3');
  const min = page.getByLabel('Leave-one-out forest x axis minimum');
  await min.fill('-2'); await min.blur();
  for (const text of ['', 'x', '1, 0, a\n2, 1, b', '0.1, 0.1\n0.1, 0.1\n0.1, 0.1', '0, 1e-9, a\n1, 1e9, b\n2, 1, c\n3, 5, d']) await enter(page, text);
  await page.locator('#alm-cite-btn').click();
  await expect(page.locator('#alm-cite-overlay')).toContainText('Cite as');
  await page.locator('#alm-cite-overlay button').first().click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.locator('#btn-bus-save').click();
  await page.locator('#btn-bus-load').click();
  await page.locator('select[aria-label="Method-help language"]').selectOption({ index: 1 });
  await expect(page.locator('#analysis-status, #input-error').first()).toBeAttached();
  expect(errors).toEqual([]);
});
