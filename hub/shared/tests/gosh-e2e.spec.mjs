// gosh end-to-end workflow suite: every advertised control, driven only by real user events (typing, clicks, keyboard,
// selects, checkboxes, file uploads) in the served page, with every download read back and compared with what the
// page shows. No validation hooks (window.__alm...) are called to produce or read results.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs (b3-three-browsers.yml picks up
// added or changed specs).
//
// Reference numbers are R 4.5.1 / metafor 4.8-0 (webR):
//   GOSH_R = the page's built-in example (9 studies): sav <- gosh(rma(yi, sei = sei, method = M,
//            control = list(threshold = 1e-10, tol = 1e-10, maxiter = 1000)), progbar = FALSE); for each column of
//            sav$res: mean, min, q1, median, q3, max (as print(sav)); row100 = sav$res[100, ]; INCL100 = sav$incl[100, ].
//   G5     = five pasted studies, K16 = sixteen studies: median(), mean(), quantile() of gosh(...)$res columns.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const GOSH_R = {
  "FE":{"k":[4.50880626223,1,3,5,6,9],"QE":[3.47910345548,0,1.62643627289,3.40490326809,5.15905746314,8.31325614305],"I2":[11.7290620603,0,0,0,21.9847800044,70.612244898],"H2":[0.97514382202,0,0.594846052333,0.996954615545,1.281801423829,3.402777777778],"tau2":[0,0,0,0,0,0],"tau":[0,0,0,0,0,0],"estimate":[0.212197894519,0.1,0.177249066563,0.199466588779,0.237262425622,0.45],"row100":[3,1.420280395051,0,0.710140197525,0,0,0.29165966625]},
  "DL":{"k":[4.50880626223,1,3,5,6,9],"QE":[3.47910345548,0,1.62643627289,3.40490326809,5.15905746314,8.31325614305],"I2":[11.7290620603,0,0,0,21.9847800044,70.612244898],"H2":[0.97514382202,0,0.594846052333,0.996954615545,1.281801423829,3.402777777778],"tau2":[0.00213283717977,0,0,0,0.00269416397661,0.04325],"tau":[0.0281751798253,0,0,0,0.0519053192426,0.2079663434309],"estimate":[0.222128922435,0.1,0.191401387667,0.215330891589,0.246222313688,0.45],"row100":[3,1.420280395051,0,0.710140197525,0,0,0.29165966625]},
  "REML":{"k":[4.50880626223,1,3,5,6,9],"QE":[3.47910345548,0,1.62643627289,3.40490326809,5.15905746314,8.31325614305],"I2":[13.35423304309,0,0,3.62103825297,25.86858386233,70.61224489796],"H2":[1.21035839408,1,1,1.03757083691,1.34895574929,3.40277777778],"tau2":[0.00246144249702,0,0,0.0004,0.00340989815392,0.04325],"tau":[0.0320138292335,0,0,0.02,0.0583943317857,0.2079663434309],"estimate":[0.223441394078,0.1,0.193778391015,0.21802952654,0.247958990448,0.45],"row100":[3,1.42028039505,0,1,0,0,0.29165966625]},
  "ML":{"k":[4.50880626223,1,3,5,6,9],"QE":[3.47910345548,0,1.62643627289,3.40490326809,5.15905746314,8.31325614305],"I2":[4.0210464172,0,0,0,1.69386188462,38.04608180376],"H2":[1.05161550864,1,1,1,1.01723306556,1.61410291571],"tau2":[0.000610006182208,0,0,0,0.000169569758205,0.011708428004128],"tau":[0.0114416904949,0,0,0,0.0130209275755,0.1082054897135],"estimate":[0.216257772404,0.1,0.181716311492,0.210619831456,0.240645479227,0.45],"row100":[3,1.42028039505,0,1,0,0,0.29165966625]},
  "PM":{"k":[4.50880626223,1,3,5,6,9],"QE":[3.47910345548,0,1.62643627289,3.40490326809,5.15905746314,8.31325614305],"I2":[11.0855262664,0,0,0,20.4020396148,70.6122448993],"H2":[1.17331989212,1,1,1,1.25631383928,3.40277777794],"tau2":[0.00192296660231,0,0,0,0.00250669208621,0.04325000000288],"tau":[0.0268175027071,0,0,0,0.0500668761379,0.2079663434378],"estimate":[0.221403698722,0.1,0.191444220194,0.213696590271,0.244028263249,0.45],"row100":[3,1.42028039505,0,1,0,0,0.29165966625]},
  "EB":{"k":[4.50880626223,1,3,5,6,9],"QE":[3.47910345548,0,1.62643627289,3.40490326809,5.15905746314,8.31325614305],"I2":[11.0855262737,0,0,1.12975510687e-8,20.402039544,70.612244898],"H2":[1.17331989225,1,1,1.00000000011,1.25631383816,3.40277777778],"tau2":[0.00192296660307,0,0,7.40733384035e-13,0.00250669208275,0.04325],"tau":[0.0268175841205,0,0,8.60658691954e-7,0.0500668761033,0.207966343431],"estimate":[0.221403698722,0.1,0.19144422022,0.213696590278,0.244028263268,0.45],"row100":[3,1.42028039505,0,1,0,0,0.29165966625]},
  "HE":{"k":[4.50880626223,1,3,5,6,9],"QE":[3.47910345548,0,1.62643627289,3.40490326809,5.15905746314,8.31325614305],"I2":[7.27272286979,0,0,0,2.735047558,75.60073937153],"H2":[1.13191252134,1,1,1,1.02817656299,4.09848484848],"tau2":[0.001303383188892,0,0,0,0.000226666666667,0.04325],"tau":[0.0161750522594,0,0,0,0.0149962663199,0.2079663434309],"estimate":[0.217192991498,0.1,0.186343272019,0.206066658121,0.237791138481,0.45],"row100":[3,1.42028039505,0,1,0,0,0.29165966625]},
  "SJ":{"k":[4.50880626223,1,3,5,6,9],"QE":[3.47910345548,0,1.62643627289,3.40490326809,5.15905746314,8.31325614305],"I2":[29.7930872212,0,16.6924939859,31.6748405575,42.4054877666,72.1134206588],"H2":[1.5108194418,1,1.20037238614,1.4635897057,1.73628125748,3.58595433224],"tau2":[0.00534620460958,0,0.00240855532985,0.00468798227234,0.00746604754084,0.0385764781491],"tau":[0.0670896399405,0,0.0490770343353,0.0684688416168,0.086406283624,0.1964089563872],"estimate":[0.231664487892,0.1,0.204183209529,0.225728754491,0.253732305023,0.45],"row100":[3,1.42028039505052,16.89198674347844,1.20325340579782,0.00421284529805,0.06490643495104,0.30110766215841]},
  "HS":{"k":[4.50880626223,1,3,5,6,9],"QE":[3.47910345548,0,1.62643627289,3.40490326809,5.15905746314,8.31325614305],"I2":[3.1126814621,0,0,0,2.03274661908,33.44338065368],"H2":[1.03750394573,1,1,1,1.02074926034,1.50248015873],"tau2":[0.000428330836642,0,0,0,0.000213853506099,0.006328025321526],"tau":[0.0097201468502,0,0,0,0.014623608491,0.0795488863626],"estimate":[0.215333781054,0.1,0.181545982028,0.206927798889,0.237262425622,0.45],"row100":[3,1.42028039505,0,1,0,0,0.29165966625]},
  "HSk":{"k":[4.50880626223,1,3,5,6,9],"QE":[3.47910345548,0,1.62643627289,3.40490326809,5.15905746314,8.31325614305],"I2":[9.93121400694,0,0,0,19.42477399342,55.6071933724],"H2":[1.13948800982,1,1,1,1.241076469,2.25261720528],"tau2":[0.00152038928379,0,0,0,0.00233248483217,0.01557],"tau":[0.0246568813877,0,0,0,0.048295516956,0.1247798060585],"estimate":[0.22047831862,0.1,0.190119874331,0.213715906448,0.244247309621,0.45],"row100":[3,1.42028039505,0,1,0,0,0.29165966625]}
};
const INCL100 = [0,0,0,0,1,0,1,1,0];
// G5: yi = c(0.10, 0.30, 0.35, 0.65, 0.45), sei = c(0.10, 0.15, 0.05, 0.20, 0.12); 31 subsets.
//   FE:   median(estimate) 0.3300000000, median(I2) 48.9795918367; DL: 0.3466023231, 48.9795918367
//   REML: mean(estimate) 0.34779244225, median 0.34772727273, mean(I2) 35.90531131882; res[31, ] estimate 0.33633393854, I2 58.48325807513
const FIVE = '0.10, 0.10, Alpha\n0.30, 0.15, Beta\n0.35, 0.05, Gamma\n0.65, 0.20, Delta\n0.45, 0.12, Epsilon';
// K16: yi = round(0.10 + ((i*7) %% 11)*0.04, 3), sei = round(0.08 + (i %% 5)*0.03, 2), i = 0..15; 65,535 subsets.
//   FE: median(estimate) 0.267564529756, quartiles 0.243940645891 / 0.294503738684, mean 0.270488482068,
//       median(I2) 15.6110821042, mean(I2) 17.5981261892, max(I2) 85.7253086420, sum(I2 == 0) 21570
//   DL: median(estimate) 0.276752275948, median(I2) 15.6110821042
const K16 = Array.from({ length: 16 }, (_, i) => `${(0.10 + ((i * 7) % 11) * 0.04).toFixed(3)}, ${(0.08 + (i % 5) * 0.03).toFixed(2)}, S${i + 1}`).join('\n');
const DEFAULT = '0.22, 0.08, Study A\n0.30, 0.14, Study B\n0.27, 0.09, Study C\n0.15, 0.07, Study D\n0.45, 0.18, Study E\n0.10, 0.06, Study F\n0.35, 0.16, Study G\n0.22, 0.10, Study H\n0.40, 0.20, Study I';

async function open(page) {
  await page.goto('/gosh/index.html');
  await expect(page.locator('#m-n')).toHaveText('511'); // built-in example: 2^9 - 1 subsets
  await expect(page.locator('#gest-run')).toBeVisible(); // the last panel script has run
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
const csvRows = (text) => text.trim().split(/\r?\n/).map(l => l.split(','));
const cards = (page) => page.locator('.metrics .v').allTextContents();
const cells = (locator) => locator.evaluate(t => [...t.rows].map(r => [...r.cells].map(c => c.textContent.trim())));
const mainBar = (page) => page.locator('#alm-export-mount');
const near = (a, b, tol = 1e-8) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
// A table cell shows the R value to four decimals (a value exactly on a rounding tie, e.g. tau2 0.04325, may go either way).
const shows = (cellsShown, rValues) => cellsShown.length === rValues.length && cellsShown.every((c, i) => /^-?\d+\.\d{4}$/.test(c) && Math.abs(Number(c) - rValues[i]) <= 0.5e-4 + 1e-9);

test.describe.configure({ timeout: 120_000 });

test('built-in example: all 511 subsets, fixed effect then DerSimonian-Laird, as metafor gosh()', async ({ page }) => {
  await open(page);
  await expect(page.locator('#analysis-status')).toBeVisible();
  // median(sav$res$estimate) = 0.199466588779, median(sav$res$I2) = 0 (FE).
  expect(await cards(page)).toEqual(['511', GOSH_R.FE.estimate[3].toFixed(3), GOSH_R.FE.I2[3].toFixed(1) + '%']);
  await expect(page.locator('#plot circle')).toHaveCount(511);
  await expect(page.locator('#plot')).toContainText('Pooled effect');
  await expect(page.locator('#plot')).toContainText('all 2^9-1 subsets (exact): 511');
  // Changing the model marks the results as out of date until it is run.
  await page.locator('#model').selectOption('DL');
  await expect(page.locator('#analysis-stale')).toBeVisible();
  expect((await cards(page))[1]).toBe('0.199');
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-stale')).toBeHidden();
  expect(await cards(page)).toEqual(['511', GOSH_R.DL.estimate[3].toFixed(3), GOSH_R.DL.I2[3].toFixed(1) + '%']); // 0.215, 0.0%
  await expect(page.locator('#sample-label')).toBeHidden(); // sampling controls are for k > 15 only
  await expect(page.locator('#enum-label')).toBeHidden();
});

test('pasted studies: cards for both models are the metafor medians', async ({ page }) => {
  await open(page);
  await enter(page, FIVE);
  expect(await cards(page)).toEqual(['31', '0.330', '49.0%']);
  await page.locator('#model').selectOption('DL');
  await page.locator('#btn-run').click();
  expect(await cards(page)).toEqual(['31', '0.347', '49.0%']);
  await expect(page.locator('#plot circle')).toHaveCount(31);
});

test('full subset summary: table is print(gosh()), downloads are gosh()$res and $incl in metafor order', async ({ page }) => {
  await open(page);
  await expect(page.locator('#sum-dl-res')).toBeDisabled();
  for (const model of ['FE', 'DL']) {
    await page.locator('#model').selectOption(model);
    await page.locator('#btn-run').click();
    await page.locator('#sum-refresh').click();
    await expect(page.locator('#sum-status')).toContainText('All 511 non-empty subsets of 9 studies');
    await expect(page.locator('#sum-status')).toContainText(model === 'FE' ? 'fixed effect' : 'DerSimonian');
    await expect(page.locator('#sum-fits')).toContainText('Model fits attempted: 511');
    const table = await cells(page.locator('#sum-table'));
    expect(table[0]).toEqual(['Quantity', 'mean', 'min', 'q1', 'median', 'q3', 'max']);
    const R = GOSH_R[model], rows = Object.fromEntries(table.slice(1).map(r => [r[0], r.slice(1)]));
    expect(shows(rows['k (studies in subset)'], R.k), 'k').toBe(true);
    expect(shows(rows['Q'], R.QE), 'QE').toBe(true);
    expect(shows(rows['I² (%)'], R.I2), 'I2').toBe(true);
    expect(shows(rows['H²'], R.H2), 'H2').toBe(true);
    expect(shows(rows['Estimate'], R.estimate), 'estimate').toBe(true);
    if (model === 'DL') { expect(shows(rows['τ²'], R.tau2), 'tau2').toBe(true); expect(shows(rows['τ'], R.tau), 'tau').toBe(true); }
    else expect(rows['τ²']).toBeUndefined(); // 0 in every fixed-effect subset, as the note says
    const res = csvRows((await download(page, page.locator('#sum-dl-res'))).text);
    expect(res[0]).toEqual(['row', 'k', 'QE', 'I2', 'H2', 'tau2', 'tau', 'estimate']);
    expect(res).toHaveLength(512);
    res[100].slice(1).forEach((v, i) => expect(near(Number(v), R.row100[i]), `row 100 col ${i}`).toBe(true));
    // the downloaded column reproduces the table row and the card
    const est = res.slice(1).map(r => Number(r[7])).sort((a, b) => a - b);
    expect(est[255].toFixed(4)).toBe(rows['Estimate'][3]);
    expect(est[255].toFixed(3)).toBe((await cards(page))[1]);
    const incl = csvRows((await download(page, page.locator('#sum-dl-incl'))).text);
    expect(incl).toHaveLength(512);
    expect(incl[0]).toEqual(['row', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
    expect(incl[100].slice(1).map(v => (v === 'TRUE' ? 1 : 0))).toEqual(INCL100);
    expect(incl[511].slice(1).every(v => v === 'TRUE')).toBe(true);
  }
  // Edited input: the summary is not offered for download until refreshed.
  await page.locator('#src').press('End');
  await page.locator('#src').pressSequentially('\n0.5, 0.2, Late');
  await expect(page.locator('#sum-status')).toHaveText('Inputs changed. Refresh the summary before using it.');
  await expect(page.locator('#sum-dl-res')).toBeDisabled();
  await expect(page.locator('#sum-table')).toBeHidden();
});

test('estimator panel: each of the eight estimators gives the metafor gosh() summary; CSVs are read back', async ({ page }) => {
  await open(page);
  await expect(page.locator('#gest-status')).toHaveText('Not calculated.');
  await expect(page.locator('#gest-method option')).toHaveCount(8);
  for (const m of ['REML', 'ML', 'PM', 'EB', 'HE', 'SJ', 'HS', 'HSk']) {
    await page.locator('#gest-method').selectOption(m);
    await page.locator('#gest-run').click();
    await expect(page.locator('#gest-status')).toContainText('All 511 non-empty subsets of 9 studies refitted with');
    await expect(page.locator('#gest-fits')).toHaveText('Model fits attempted: 511. Model fits succeeded: 511.');
    const rows = await page.locator('#gest-table tbody tr').evaluateAll(trs => trs.map(tr => [tr.dataset.row, [...tr.querySelectorAll('td')].map(td => [Number(td.dataset.value), td.textContent])]));
    expect(rows.map(r => r[0])).toEqual(['k', 'QE', 'I2', 'H2', 'tau2', 'tau', 'estimate']);
    for (const [key, vals] of rows) vals.forEach(([v, shown], i) => {
      expect(near(v, GOSH_R[m][key][i], 1e-6), `${m} ${key} ${i}: ${v} vs R ${GOSH_R[m][key][i]}`).toBe(true);
      expect(shows([shown], [GOSH_R[m][key][i]]), `${m} ${key} ${i}: shown ${shown}`).toBe(true);
    });
    await expect(page.locator('#gest-plot path[data-points]')).toHaveAttribute('data-points', '511');
    await expect(page.locator('#gest-plot')).toContainText(`Estimate (${m})`);
    await expect(page.locator('#gest-r')).toContainText(`method = "${m}"`);
    await expect(page.locator('#gest-r')).toContainText('yi = c(0.22, 0.3, 0.27, 0.15, 0.45, 0.1, 0.35, 0.22, 0.4)');
    const d = await download(page, page.locator('#gest-dl-res'));
    expect(d.name).toBe(`gosh-${m}-res.csv`);
    const res = csvRows(d.text);
    expect(res).toHaveLength(512);
    expect(res[0]).toEqual(['row', 'k', 'QE', 'I2', 'H2', 'tau2', 'tau', 'estimate', 'metafor_rma_fails']);
    res[100].slice(1, 8).forEach((v, i) => expect(near(Number(v), GOSH_R[m].row100[i], 1e-6), `${m} row 100 col ${i}`).toBe(true));
    const est = res.slice(1).map(r => Number(r[7])).sort((a, b) => a - b);
    expect(est[255].toFixed(4)).toBe(GOSH_R[m].estimate[3].toFixed(4));
    const incl = await download(page, page.locator('#gest-dl-incl'));
    expect(incl.name).toBe(`gosh-${m}-incl.csv`);
    expect(csvRows(incl.text)[100].slice(1).map(v => (v === 'TRUE' ? 1 : 0))).toEqual(INCL100);
  }
  // The page's own cards and plot are untouched by this panel.
  expect(await cards(page)).toEqual(['511', '0.199', '0.0%']);
  // Results never outlive the choice or the input.
  await page.locator('#gest-method').selectOption('SJ');
  await expect(page.locator('#gest-status')).toHaveText('Inputs changed. Fit again to use the current inputs.');
  await expect(page.locator('#gest-table')).toBeHidden();
  await expect(page.locator('#gest-dl-res')).toBeDisabled();
  await page.locator('#gest-run').click();
  await expect(page.locator('#gest-table')).toBeVisible();
  await page.locator('#gest-mirror').uncheck();
  await expect(page.locator('#gest-table')).toBeHidden();
  await page.locator('#gest-run').click();
  await expect(page.locator('#gest-table')).toBeVisible();
  await page.locator('#src').press('End');
  await page.locator('#src').pressSequentially('\n0.5, 0.2, Late');
  await expect(page.locator('#gest-table')).toBeHidden();
  // More than 15 studies: refused with the reason, never sampled silently.
  await enter(page, K16);
  await page.locator('#gest-run').click();
  await expect(page.locator('#gest-status')).toHaveText('Not calculated: This panel enumerates every subset and is limited to 15 studies (32,767 subsets); found 16. Sampled subsets with these estimators are not offered.');
});

test('main exports: JSON, CSV, Markdown and text reports carry the cards, the model and the studies', async ({ page }) => {
  await open(page);
  await page.locator('#model').selectOption('DL');
  await enter(page, FIVE);
  const shown = await cards(page);
  const json = JSON.parse((await download(page, mainBar(page).getByRole('button', { name: 'JSON', exact: true }))).text);
  expect(json).toMatchObject({ k: 5, model: 'DL', sampled: false, n_subsets: 31 });
  expect(String(json.n_subsets)).toBe(shown[0]);
  expect(json.median_est.toFixed(3)).toBe(shown[1]);
  expect(json.median_i2.toFixed(1) + '%').toBe(shown[2]);
  expect(near(json.median_est, 0.3466023231)).toBe(true); // median(gosh(rma(..., method = "DL"))$res$estimate)
  expect(json.studies.map(s => s.label)).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon']);
  expect(json.studies.map(s => [s.te, s.se])).toEqual([[0.1, 0.1], [0.3, 0.15], [0.35, 0.05], [0.65, 0.2], [0.45, 0.12]]);
  const csv = (await download(page, mainBar(page).getByRole('button', { name: 'CSV', exact: true }))).text;
  expect(csv).toContain('model,DL');
  expect(csv).toContain('n_subsets,31');
  expect(csv).toContain('median_est,' + json.median_est);
  for (const name of ['Methods+Results (.md)', '.txt', 'Data (.md)']) {
    const rep = (await download(page, mainBar(page).getByRole('button', { name, exact: true }))).text;
    expect(rep, name).toContain(String(json.median_est));
    expect(rep, name).toContain('DL');
    expect(rep, name).toContain('Epsilon');
    if (name !== 'Data (.md)') { expect(rep).toContain('GOSH plot'); expect(rep).toMatch(/Release: v\d/); }
  }
});

test('share link: the address restores the data, the model and the results in a new tab', async ({ page, context }) => {
  await open(page);
  await page.locator('#model').selectOption('DL');
  await enter(page, FIVE);
  await expect(page.locator('#m-n')).toHaveText('31');
  await expect(page).toHaveURL(/#.{20,}/);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.locator('#m-n')).toHaveText('31');
  await expect(other.locator('#model')).toHaveValue('DL');
  await expect(other.locator('#src')).toHaveValue(FIVE);
  expect(await cards(other)).toEqual(['31', '0.347', '49.0%']);
  await other.close();
});

test('plot download: the SVG holds every subset point and the axis labels; PNG and PDF are real files', async ({ page }) => {
  await open(page);
  const mount = page.locator('#alm-plot-mount');
  await mount.locator('select').first().selectOption('svg');
  const svg = await download(page, mount.getByRole('button', { name: 'Download GOSH scatter' }));
  expect(svg.name).toBe('gosh-plot-plot.svg');
  expect(svg.text.match(/<circle /g)).toHaveLength(511);
  for (const label of ['Pooled effect', '>0%<', '>100%<', 'all 2^9-1 subsets (exact): 511']) expect(svg.text).toContain(label);
  const onScreen = await page.locator('#plot text').allTextContents();
  for (const t of onScreen.filter(t => /^-?\d/.test(t))) expect(svg.text).toContain(`>${t}<`);
  await mount.locator('select').first().selectOption('png');
  const png = await download(page, mount.getByRole('button', { name: 'Download GOSH scatter' }));
  expect(png.buf.subarray(1, 4).toString('latin1')).toBe('PNG');
  await mount.locator('select').first().selectOption('pdf');
  const pdf = await download(page, mount.getByRole('button', { name: 'Download selected' }));
  expect(pdf.buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
});

test('axis controls: limits are applied and the omitted points are counted; a reversed range is refused; no inert log option', async ({ page }) => {
  await open(page);
  const xmin = page.getByLabel('X axis (pooled effect) axis minimum'), xmax = page.getByLabel('X axis (pooled effect) axis maximum');
  const ymax = page.getByLabel('Y axis (I², 0–100%) axis maximum');
  await xmin.fill('0.2'); await xmin.blur();
  await xmax.fill('0.3'); await xmax.blur();
  const note = page.locator('#plot-note');
  await expect(note).toHaveText(/^\d+ subset points outside the current axis range are omitted\.$/);
  const omitted = Number((await note.textContent()).split(' ')[0]);
  expect(await page.locator('#plot circle').count() + omitted).toBe(511); // nothing is dropped without being counted
  expect(await cards(page)).toEqual(['511', '0.199', '0.0%']); // the summary is of all subsets, not of the visible ones
  await expect(page.locator('#plot')).toContainText('0.20');
  await expect(page.locator('#plot')).toContainText('0.30');
  await ymax.fill('50'); await ymax.blur();
  await expect(page.locator('#plot')).toContainText('50%');
  await xmin.fill('1'); await xmin.blur();
  await expect(page.locator('#alm-axis-mount [data-error]')).toHaveText('X axis (pooled effect) min must be < max');
  await xmin.fill(''); await xmin.blur();
  await xmax.fill(''); await xmax.blur();
  await ymax.fill('100'); await ymax.blur();
  await expect(note).toHaveText('');
  await expect(page.locator('#plot circle')).toHaveCount(511);
  // The page draws both axes on a linear scale only: a "log" tick box that changes nothing must not be offered.
  const log = page.locator('#alm-axis-mount input[data-edge="log"]');
  await expect(log).toHaveCount(2);
  for (const box of await log.all()) await expect(box).toBeDisabled();
});

test('more than 15 studies: exact enumeration is labelled and agrees with metafor; sampling is labelled as sampling', async ({ page }) => {
  await open(page);
  await enter(page, K16);
  await expect(page.locator('#m-n')).toHaveText('65,535', { timeout: 60_000 });
  await expect(page.locator('#enum-label')).toBeVisible();
  await expect(page.locator('#plot-note')).toHaveText('Exact enumeration: 65,535 subsets shown as a density (darker = more subsets).');
  expect(await cards(page)).toEqual(['65,535', '0.268', '15.6%']); // median(estimate) 0.267564529756, median(I2) 15.6110821042
  await expect(page.locator('#exact-status')).toContainText('Exact: all 65,535 non-empty subsets of k = 16 studies (FE)');
  const exact = Object.fromEntries(await cells(page.locator('#exact-summary')));
  expect(exact['Subsets enumerated']).toBe('65,535 of 65,535');
  expect(exact['Estimate: median (q25, q75)']).toBe('0.2676 (0.2439, 0.2945)');
  expect(exact['Estimate: mean [min, max]']).toBe('0.2705 [0.1000, 0.5000]');
  expect(exact['I² (%): median (q25, q75)']).toMatch(/^15\.61 \(/);
  expect(exact['I² (%): mean [min, max]']).toBe('17.60 [0.00, 85.73]');
  expect(exact['Subsets with I² = 0']).toBe('21,570');
  await expect(page.locator('#exact-perstudy tbody tr')).toHaveCount(16);
  let json = JSON.parse((await download(page, mainBar(page).getByRole('button', { name: 'JSON', exact: true }))).text);
  expect(json).toMatchObject({ k: 16, sampled: false, enumeration: 'exact-streamed', n_subsets: 65535 });
  expect(near(json.median_est, 0.267564529756)).toBe(true);
  expect(near(json.median_i2, 15.6110821042)).toBe(true);
  expect(json.enumeration_label).toContain('exact');

  // Random sampling only: labelled on the plot, in the panel and in the export.
  await page.locator('#enum-mode').selectOption('sample');
  await page.locator('#btn-run').click();
  await expect(page.locator('#m-n')).toHaveText('5,000');
  await expect(page.locator('#plot-note')).toHaveText('random sample of 5,000.');
  await expect(page.locator('#exact-status')).toContainText('Random sampling selected');
  await expect(page.locator('#plot circle')).toHaveCount(5000);
  json = JSON.parse((await download(page, mainBar(page).getByRole('button', { name: 'JSON', exact: true }))).text);
  expect(json).toMatchObject({ sampled: true, n_subsets: 5000 });
  expect(json.enumeration_label).toBe('random sample of 5,000');
  expect(json.exact).toBeUndefined();
  expect(json.median_est.toFixed(3)).toBe((await cards(page))[1]);
  await page.locator('#n-sample').fill('200');
  await page.locator('#btn-run').click();
  await expect(page.locator('#m-n')).toHaveText('200');
  for (const bad of ['0', '1.5', '100001', '']) {
    await page.locator('#n-sample').fill(bad);
    await page.locator('#btn-run').click();
    await expect(page.locator('#sample-error')).toHaveText('Enter a whole number of draws from 1 to 100,000.');
    expect(await cards(page)).toEqual(['0', '—', '—']);
    await expect(page.locator('#plot circle')).toHaveCount(0);
  }
  await page.locator('#n-sample').fill('5000');
  // DerSimonian-Laird, then the explicit "Run exact enumeration" button.
  await page.locator('#model').selectOption('DL');
  await page.locator('#btn-run').click();
  await expect(page.locator('#m-n')).toHaveText('5,000');
  await page.locator('#exact-run').click();
  await expect(page.locator('#m-n')).toHaveText('65,535', { timeout: 60_000 });
  expect(await cards(page)).toEqual(['65,535', '0.277', '15.6%']); // DL: 0.276752275948, 15.6110821042
  await expect(page.locator('#exact-status')).toContainText('(DL)');
});

test('study inclusion panel: with/without counts and means, highlight, stale notice', async ({ page }) => {
  await open(page);
  await page.locator('#plus-refresh').click();
  await expect(page.locator('#plus-status')).toContainText('Full enumeration');
  await expect(page.locator('#plus-table tbody tr')).toHaveCount(9);
  await expect(page.locator('#plus-counts')).toHaveText('Includes study 1: 256 (blue); excludes study 1: 255 (orange).');
  const table = await cells(page.locator('#plus-table'));
  expect(table[0].slice(0, 6)).toEqual(['Study', 'With: count', 'Without: count', 'With: mean estimate', 'Without: mean estimate', 'Difference: mean estimate']);
  for (const r of table.slice(1)) {
    expect([r[1], r[2]]).toEqual(['256', '255']);
    expect(Math.abs(Number(r[3]) - Number(r[4]) - Number(r[5]))).toBeLessThan(1e-9); // difference = with - without
    // every subset is in exactly one group: the two means average to mean(sav$res$estimate) = 0.212197894519
    expect(near((256 * Number(r[3]) + 255 * Number(r[4])) / 511, GOSH_R.FE.estimate[0], 1e-9)).toBe(true);
  }
  await page.locator('#plus-study').selectOption({ index: 5 });
  await expect(page.locator('#plus-counts')).toHaveText('Includes study 6: 256 (blue); excludes study 6: 255 (orange).');
  for (const i of [1, 2, 0]) await page.locator('#plus-het').selectOption({ index: i });
  await page.locator('#plus-table tbody tr').nth(2).locator('button').click();
  await expect(page.locator('#plus-counts')).toContainText('Includes study 3');
  await page.locator('#src').press('End');
  await page.locator('#src').pressSequentially('\n0.5, 0.2, Late');
  await expect(page.locator('#plus-status')).toHaveText('Inputs changed. Refresh extras before interpreting them.');
});

test('marginal histograms: bins as R hist(), options, JSON and R script read back', async ({ page }) => {
  await open(page);
  await page.locator('#b2-refresh').click();
  await expect(page.locator('#b2-status')).toHaveText('511 subset fits (all non-empty subsets, as metafor::gosh). Estimate: 7 bins; I²: 8 bins.');
  await page.locator('#alm-parity-b2 details > summary').click();
  const bins = JSON.parse(await page.locator('#b2-bins').textContent());
  // hist(sav$res$estimate, plot = FALSE)$counts and hist(sav$res$I2, plot = FALSE)$counts: the page's own R script
  // (stopifnot(identical(...))) passes in webR with these values.
  expect(bins.estimate.counts).toEqual([17, 242, 145, 81, 16, 8, 2]);
  expect(bins.I2.counts).toEqual([315, 50, 65, 40, 28, 9, 3, 1]);
  expect(bins.estimate.breaks).toEqual([0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45]);
  await expect(page.locator('#b2-x-plot')).toBeVisible();
  await expect(page.locator('#b2-y-plot')).toBeVisible();
  const json = JSON.parse((await download(page, page.locator('#b2-json'))).text);
  expect(json.inputs).toMatchObject({ model: 'FE', k: 9, sampled: false });
  expect(JSON.stringify(json)).toContain('[17,242,145,81,16,8,2]');
  const r = (await download(page, page.locator('#b2-r'))).text;
  expect(r).toContain('method = "FE"');
  expect(r).toContain('c(17, 242, 145, 81, 16, 8, 2)');
  expect(r).toContain('c(315, 50, 65, 40, 28, 9, 3, 1)');
  // Options: explicit break points, one histogram only, a refused entry.
  await page.locator('#b2-xbreaks').fill('0.1, 0.2, 0.3, 0.5');
  await page.locator('#b2-yhist').uncheck();
  await page.locator('#b2-refresh').click();
  await expect(page.locator('#b2-status')).toContainText('Estimate: 3 bins');
  await expect(page.locator('#b2-y-plot')).toHaveAttribute('hidden', '');
  expect(JSON.parse(await page.locator('#b2-bins').textContent()).estimate.counts).toEqual([259, 226, 26]);
  await page.locator('#b2-xbreaks').fill('0.2, 0.3');
  await page.locator('#b2-refresh').click();
  await expect(page.locator('#b2-error')).not.toBeEmpty(); // breaks that do not span the data are refused, as in R
  await expect(page.locator('#b2-json')).toBeDisabled();
});

test('optional sampling panels: exact when the request covers all subsets; readable labels; refused seeds', async ({ page }) => {
  await open(page);
  await page.locator('#alm-parity-p30 summary').click();
  await page.locator('#p30-run').click();
  await expect(page.locator('#p30-status')).toContainText('exact; 511 fits; seed 42 (mulberry32).');
  const p30 = await page.locator('#p30-status').textContent();
  expect(near(Number(p30.match(/Mean estimate: (\S+)/)[1]), GOSH_R.FE.estimate[0], 1e-5)).toBe(true); // mean(sav$res$estimate) // shown to 6 significant digits
  expect(near(Number(p30.match(/Mean I2: ([\d.]+)%/)[1]), GOSH_R.FE.I2[0], 1e-5)).toBe(true);
  await page.locator('#p30-draws').fill('50');
  await page.locator('#p30-run').click();
  await expect(page.locator('#p30-status')).toContainText('sampled; 50 fits');

  await page.locator('#alm-parity-p31 summary').click();
  // The panel text is readable: no mis-decoded characters.
  for (const bad of ['â', 'Â', 'Ã']) await expect(page.locator('#alm-parity-p31')).not.toContainText(bad);
  await expect(page.locator('#alm-parity-p31')).toContainText('2–100 studies');
  await page.locator('#p31-run').click();
  await expect(page.locator('#p31-status')).toHaveText('exact; 511 fits; seed 42 (mulberry32).');
  const p31 = await page.locator('#p31-summary').textContent();
  expect(p31).toContain('estimate: mean 0.212197895 | min 0.100000000 | q1 0.177249067 | median 0.199466589 | q3 0.237262426 | max 0.450000000');
  expect(p31).toContain('QE: mean 3.47910346');
  await expect(page.locator('#p31-density')).toBeVisible();
  await expect(page.locator('#p31-range')).toContainText('I² 0% (bottom) to 100% (top)');
  await expect(page.locator('#p31-range')).toContainText('511 fits in a 64 × 64 grid.');
  for (const bad of ['â', 'Â', 'Ã']) await expect(page.locator('#alm-parity-p31')).not.toContainText(bad);
  await page.locator('#p31-seed').fill('');
  await page.locator('#p31-run').click();
  await expect(page.locator('#p31-status')).toContainText('enter a finite signed R integer');
  await page.locator('#p31-seed').fill('7');
  await page.locator('#p31-draws').fill('1');
  await page.locator('#p31-run').click();
  await expect(page.locator('#p31-status')).toContainText('rounded count must be 2 to 1,000,000');
  await expect(page.locator('#p31-density')).toBeHidden();
});

test('optional density, split and labelled plots follow their options', async ({ page }) => {
  await open(page);
  await page.locator('#alm-parity-p32 summary').click();
  await page.locator('#p32-run').click();
  await expect(page.locator('#p32-status')).toHaveText('511 subset fits; all non-empty subsets; adjust 1.');
  await expect(page.locator('#p32-plots svg')).toHaveCount(2);
  await page.locator('#p32-adjust').fill('2');
  await expect(page.locator('#p32-plots svg')).toHaveCount(0); // a changed option clears the plot until it is drawn again
  await page.locator('#p32-run').click();
  await expect(page.locator('#p32-status')).toContainText('adjust 2.');

  await page.locator('#alm-parity-p33 > details > summary').click();
  await page.locator('#p33-study').fill('6');
  await page.locator('#p33-run').click();
  await expect(page.locator('#p33-status')).toHaveText('Study 6: 256 included (red), 255 excluded (blue); all non-empty subsets.');
  await expect(page.locator('#p33-plots svg')).toHaveCount(2);
  for (const v of ['Q', 'H²', 'I² (%)']) { await page.locator('#p33-axis').selectOption({ label: v }); await page.locator('#p33-run').click(); await expect(page.locator('#p33-plots svg')).toHaveCount(2); }
  await page.locator('#p33-axis').selectOption({ label: 'τ² (DL)' });
  await page.locator('#p33-run').click();
  await expect(page.locator('#p33-plots svg')).toHaveCount(0); // tau2 does not exist for the fixed-effect model
  await expect(page.locator('#p33-status')).not.toBeEmpty();
  await page.locator('#p33-study').fill('10');
  await page.locator('#p33-axis').selectOption({ label: 'Q' });
  await page.locator('#p33-run').click();
  await expect(page.locator('#p33-plots svg')).toHaveCount(0); // there is no study 10
  await expect(page.locator('#p33-status')).not.toBeEmpty();

  await page.locator('#alm-parity-p34 summary').click();
  await page.locator('#p34-run').click();
  await expect(page.locator('#p34-status')).toHaveText('511 subset fits; all non-empty subsets. Titles only; effects remain on the input scale.');
  await expect(page.locator('#p34-plot circle')).toHaveCount(511);
  await expect(page.locator('#p34-plot svg')).toContainText('Overall Estimate');
  await page.locator('#p34-measure').selectOption('OR');
  await page.locator('#p34-het').selectOption('H2');
  await page.locator('#p34-run').click();
  await expect(page.locator('#p34-plot svg')).toContainText('Log Odds Ratio');
  await page.locator('#p34-custom').check();
  await page.locator('#p34-x').fill('My effect');
  await page.locator('#p34-y').fill('My heterogeneity');
  await page.locator('#p34-run').click();
  await expect(page.locator('#p34-plot svg')).toContainText('My effect');
  await expect(page.locator('#p34-plot svg')).toContainText('My heterogeneity');
  await page.locator('#p34-het').selectOption('tau2');
  await page.locator('#p34-run').click();
  await expect(page.locator('#p34-status')).toContainText('cannot be plotted for a fixed-effect model');
  await expect(page.locator('#p34-plot circle')).toHaveCount(0);
});

test('CSV upload and paste: SE or variance columns, refusals name the row; a label with a comma is refused clearly', async ({ page }) => {
  await open(page);
  const mount = page.locator('#alm-csv-mount');
  const file = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') });
  const up = (name, text) => mount.locator('input[type=file]').setInputFiles(file(name, text));
  await up('sei.csv', '﻿study,yi,sei\r\nAlpha,0.10,0.10\r\nBeta,0.30,0.15\r\nGamma,0.35,0.05\r\nDelta,0.65,0.20\r\nEpsilon,0.45,0.12\r\n');
  await expect(page.locator('#m-n')).toHaveText('31');
  expect(await cards(page)).toEqual(['31', '0.330', '49.0%']);
  expect((await page.locator('#src').inputValue()).split('\n')[2]).toBe('0.35, 0.05, Gamma');
  await up('vi.csv', 'yi,vi\n0.10,0.01\n0.30,0.0225\n0.35,0.0025\n0.65,0.04\n0.45,0.0144\n'); // variance column, no labels
  expect(await cards(page)).toEqual(['31', '0.330', '49.0%']);
  expect((await page.locator('#src').inputValue()).split('\n')[1]).toBe('0.3, 0.15');
  await up('semi.csv', 'study;yi;sei\nA;0,25;0,08\nB;0,18;0,1\nC;0,40;0,15\n');
  await expect(mount).toContainText('CSV rejected');
  expect(await cards(page)).toEqual(['—', '—', '—']);
  await up('bad.csv', 'study,yi,vi\nA,0.25,0.0064\nB,0.18,-0.01\nC,0.40,0.0225\n');
  await expect(page.locator('#input-error')).toHaveText('CSV analysis refused. row 3: variance must be greater than 0. Correct the CSV and import again.');
  expect(await cards(page)).toEqual(['—', '—', '—']);
  await expect(page.locator('#plot circle')).toHaveCount(0);
  await up('nose.csv', 'study,yi\nA,0.25\nB,0.18\nC,0.40\n');
  await expect(page.locator('#input-error')).toContainText('row 2: SE must be a finite number');
  // A quoted label that holds a comma cannot go into the one-line-per-study box: say so, in terms of the file.
  await up('comma.csv', 'study,yi,sei\n"Smith, J",0.25,0.08\nB,0.18,0.1\nC,0.40,0.15\n');
  await expect(page.locator('#input-error')).toContainText('row 2');
  await expect(page.locator('#input-error')).toContainText('"Smith, J"');
  await expect(page.locator('#input-error')).toContainText('comma');
  expect(await cards(page)).toEqual(['—', '—', '—']);
  // Paste box and sample file.
  await mount.locator('textarea').fill('study,yi,sei\nA,0.1,0.1\nB,0.2,0.2\nC,0.5,0.1');
  await mount.getByRole('button', { name: 'Parse pasted text' }).click();
  await expect(page.locator('#m-n')).toHaveText('7');
  const sample = await download(page, mount.getByRole('button', { name: 'Download sample CSV' }));
  expect(sample.text.split('\n')[0]).toBe('yi,vi,sei,study');
});

test('input the page cannot read is refused with line numbers; decimal commas are never read as numbers', async ({ page }) => {
  await open(page);
  const refused = async (text, reason) => {
    await enter(page, text);
    await expect(page.locator('#input-error')).toContainText(reason);
    expect(await cards(page)).toEqual(['—', '—', '—']);
    await expect(page.locator('#plot > *')).toHaveCount(0);
    await expect(page.locator('#analysis-status')).toBeHidden();
  };
  await refused('0,25, 0,08, Smith\n0,18, 0,10, Jones\n0,40, 0,15, Khan', 'Line 1: expected effect, SE[, label] separated by commas');
  await refused('0,25; 0,08; Smith\n0,18; 0,10; Jones\n0,40; 0,15; Khan', 'Line 1: SE must be a complete number');
  await refused('1,234, 0.5, A\n1,100, 0.4, B\n1,300, 0.6, C', 'Line 1: expected effect, SE[, label] separated by commas');
  await refused('0.25\t0.08\tSmith\n0.18\t0.10\tJones\n0.40\t0.15\tKhan', 'Line 1: expected effect, SE[, label] separated by commas');
  await refused('−0.25, 0.08, Smith\n0.18, 0.10, Jones\n0.40, 0.15, Khan', 'Line 1: effect must be a complete number');
  await refused('Smith, 0.25, 0.08\nJones, 0.18, 0.10\nKhan, 0.40, 0.15', 'Line 1: effect must be a complete number');
  await refused('0.25, 0, Smith\n0.18, 0.10, Jones\n0.40, 0.15, Khan', 'Line 1: SE must be greater than 0');
  await refused('0.25, -0.08, Smith\n0.18, 0.10, Jones\n0.40, 0.15, Khan', 'Line 1: SE must be greater than 0');
  await refused('0.25, 0.08, Smith\n0.18, 0.10, Jones', 'Enter at least 3 valid studies (effect, SE[, label]); found 2.');
  await refused('0.25, 0.08, Smith', 'found 1.');
  await refused('', 'found 0.');
  await refused('0.25, 1e-200, A\n0.18, 0.10, B\n0.40, 0.15, C', 'Analysis refused: effect/SE arithmetic is outside');
  // Nothing of the refused input can be exported.
  const json = JSON.parse((await download(page, mainBar(page).getByRole('button', { name: 'JSON', exact: true }))).text);
  expect(json).toBeNull();
  // Read: a header row, non-breaking spaces, BOM, CRLF, blank lines, no labels.
  await enter(page, '﻿effect, SE, label\r\n0.10, 0.10, Alpha\r\n\r\n0.30, 0.15\r\n0.35, 0.05, Gamma\r\n0.65, 0.20, <b>D</b>\r\n4.5e-1, 1.2E-1, =E\r\n');
  await expect(page.locator('#input-error')).toHaveText('');
  expect(await cards(page)).toEqual(['31', '0.330', '49.0%']);
});

test('Undo returns to the previous analysis and Clear all empties the page', async ({ page }) => {
  await open(page);
  const undo = page.getByRole('button', { name: 'Undo' });
  await enter(page, FIVE);
  await expect(page.locator('#m-n')).toHaveText('31');
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(page.locator('#m-n')).toHaveText('511'); // back to the built-in example and its results
  await expect(page.locator('#src')).toHaveValue(DEFAULT);
  // Model changes are undone too.
  await page.locator('#model').selectOption('DL');
  await page.locator('#btn-run').click();
  expect((await cards(page))[1]).toBe('0.215');
  await undo.click();
  await expect(page.locator('#model')).toHaveValue('FE');
  expect((await cards(page))[1]).toBe('0.199');
  // Clear all asks first, then leaves neither data nor results; Undo brings them back.
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('#alm-undo-mount dialog button[value="cancel"]').click();
  await expect(page.locator('#m-n')).toHaveText('511');
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('#alm-undo-mount dialog button[value="confirm"]').click();
  await expect(page.locator('#src')).toHaveValue('');
  expect(await cards(page)).toEqual(['—', '—', '—']);
  await expect(page.locator('#plot circle')).toHaveCount(0);
  await undo.click();
  await expect(page.locator('#m-n')).toHaveText('511');
  await expect(page.locator('#src')).toHaveValue(DEFAULT);
});

test('benchmark example, shared bus and keyboard-only use', async ({ page }) => {
  await open(page);
  await page.getByLabel('Load a benchmark dataset').selectOption('bcg');
  await expect(page.locator('#m-n')).toHaveText('8,191'); // 2^13 - 1
  expect((await page.locator('#src').inputValue()).split('\n')).toHaveLength(13);
  await expect(page.locator('#analysis-status')).toBeVisible();
  // Bus: save the 13 studies, replace the input, load them back.
  await page.locator('#btn-bus-save').click();
  await expect(page.locator('#input-error')).toHaveText('');
  await enter(page, FIVE);
  await expect(page.locator('#m-n')).toHaveText('31');
  await page.locator('#btn-bus-load').click();
  await expect(page.locator('#m-n')).toHaveText('8,191');
  // Keyboard only: type studies, Tab to Run, Enter; change the model with the arrow keys.
  await page.locator('#src').focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(FIVE);
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-run')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#m-n')).toHaveText('31');
  await page.locator('#model').focus();
  await page.locator('#model').selectOption('DL');
  await page.locator('#btn-run').focus();
  await page.keyboard.press('Space');
  expect(await cards(page)).toEqual(['31', '0.347', '49.0%']);
});

test('no page errors or uncaught exceptions while every control is used', async ({ page }) => {
  // WebKit in CI needs more than the suite's 120 s for this walk through every control.
  test.setTimeout(600_000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await open(page);
  for (const s of await page.locator('details > summary').all()) if (await s.isVisible()) await s.click();
  for (const model of ['DL', 'FE']) {
    await page.locator('#model').selectOption(model);
    await page.locator('#btn-run').click();
    for (const id of ['sum-refresh', 'plus-refresh', 'b2-refresh', 'p30-run', 'p32-run', 'p33-run', 'p34-run', 'gest-run']) await page.locator('#' + id).click();
    await page.locator('#p31-run').click();
    await expect(page.locator('#p31-status')).toContainText('511 fits');
    await expect(page.locator('#gest-table')).toBeVisible();
  }
  for (const text of ['', 'x', '1, 0, a\n2, 1, b', '0.1, 0.1\n0.1, 0.1\n0.1, 0.1', '0, 1e-9, a\n1, 1e9, b\n2, 1, c\n3, 5, d', K16]) {
    await enter(page, text);
    for (const id of ['sum-refresh', 'plus-refresh', 'b2-refresh', 'p30-run', 'p32-run', 'p33-run', 'p34-run', 'gest-run']) await page.locator('#' + id).click();
  }
  await expect(page.locator('#m-n')).toHaveText('65,535', { timeout: 60_000 });
  for (const mode of ['sample', 'exact', 'auto']) { await page.locator('#enum-mode').selectOption(mode); await page.locator('#btn-run').click(); }
  await expect(page.locator('#m-n')).toHaveText('65,535', { timeout: 60_000 });
  const xmin = page.getByLabel('X axis (pooled effect) axis minimum');
  await xmin.fill('0.2'); await xmin.blur();
  await xmin.fill(''); await xmin.blur();
  await page.locator('#alm-cite-btn').click();
  await expect(page.locator('#alm-cite-overlay')).toContainText('Cite as');
  await page.locator('#alm-cite-overlay button').first().click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#m-n')).not.toBeEmpty();
  expect(errors).toEqual([]);
});
