import { test, expect } from '@playwright/test';
// The "Binomial-normal GLMM in the browser" panel (#alm-glmm-browser): what a user sees equals the R-validated
// module (unit/b1-proportion-glmm-browser.test.mjs checks it against metaprop/rma.glmm), and neither the main
// table nor the R-executed GLMM panel (#alm-plus) changes.
test.beforeEach(async ({ page }) => { await page.goto('/proportion-ma/index.html'); });
const run = (page) => page.getByRole('button', { name: 'Fit GLMM in the browser', exact: true });

test('keyboard user gets the GLMM without R; main table and R panel untouched', async ({ page }) => {
  await expect(page.locator('#gb-body tr')).toHaveCount(0);
  await expect(page.locator('#gb-csv')).toBeDisabled();
  const mainBefore = await page.locator('#res-body').innerHTML();
  const plusBefore = await page.locator('#alm-plus').innerHTML();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#gb-status')).toContainText('Fitted in the browser (7-point adaptive Gauss-Hermite quadrature), k = 7.');
  await expect(page.locator('#gb-body tr')).toHaveCount(12);
  const expected = await page.evaluate(() => {
    const r = AlmPropGlmmBrowser.fit(AlmPropPlusCore.parse(document.getElementById('src').value), { nAGQ: 7 });
    return r.mu.toFixed(4) + ' [' + r.ciLo.toFixed(4) + '; ' + r.ciHi.toFixed(4) + ']';
  });
  await expect(page.locator('#gb-body tr[data-key="random"] td').first()).toHaveText(expected);
  await expect(page.locator('#gb-rcode')).toContainText('metaprop(event, n, method = "GLMM")');
  expect(await page.locator('#res-body').innerHTML()).toBe(mainBefore);
  expect(await page.locator('#alm-plus').innerHTML()).toBe(plusBefore);
  await expect(page.locator('#gb-csv')).toBeEnabled();
});

test('studies with 0 events are kept; numbers equal what metaprop(method = "GLMM") prints', async ({ page }) => {
  // R 4.5.1, meta 8.3-0, metafor 4.8-0: metaprop(c(0,3,10,25), c(20,40,50,60), method = "GLMM")
  await page.fill('#src', '0, 20, A\n3, 40, B\n10, 50, C\n25, 60, D');
  await run(page).click();
  const cell = (key, i = 0) => page.locator(`#gb-body tr[data-key="${key}"] td`).nth(i);
  await expect(cell('random', 1)).toHaveText('0.1286 [0.0348; 0.3765]');
  await expect(cell('common', 1)).toHaveText('0.2235 [0.1671; 0.2923]');
  await expect(cell('tau2')).toHaveText('1.4572 ; 1.2072');
  await expect(cell('I2')).toHaveText('78.2% [41.1%; 91.9%] ; 2.14 [1.30; 3.51]');
  await expect(cell('I2metafor')).toHaveText('87.81% ; 8.21');
  await expect(cell('QWld')).toContainText('13.74 (3, 0.0033)');
  await expect(cell('QLRT')).toContainText('27.80 (3, ');
  await expect(cell('predict')).toHaveText('[-6.3842; 2.5580]');   // R: -6.384269 2.558045 (Nelder-Mead stop); tight R: -6.38423
});

test('changing the input or the quadrature clears stale results; Laplace is available', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#gb-body tr')).toHaveCount(12);
  await page.selectOption('#gb-nagq', '1');
  await expect(page.locator('#gb-body tr')).toHaveCount(0);
  await expect(page.locator('#gb-status')).toHaveText('Not fitted for the current input.');
  await run(page).click();
  await expect(page.locator('#gb-status')).toContainText('Laplace approximation');
  await page.fill('#src', '12, 150\n8, 90\n20, 220');
  await expect(page.locator('#gb-body tr')).toHaveCount(0);
  await expect(page.locator('#gb-csv')).toBeDisabled();
});

test('CSV download carries every quantity with full precision', async ({ page }) => {
  await run(page).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#gb-csv').click()]);
  expect(download.suggestedFilename()).toBe('proportion-glmm-browser.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('quantity,value');
  const keys = lines.slice(1).map((l) => l.split(',')[0]);
  for (const k of ['status', 'nAGQ', 'mu', 'se', 'tau2', 'I2', 'I2metafor', 'QE_Wld', 'QE_LRT', 'piLo', 'piHi', 'common.mu']) expect(keys).toContain(k);
  expect(lines.find((l) => l.startsWith('mu,')).split(',')[1]).toMatch(/^-?\d\.\d{16}$/);
});

test('every study with 0 events is refused with a reason and no numbers', async ({ page }) => {
  await page.fill('#src', '0, 20\n0, 35\n0, 50');
  await run(page).click();
  await expect(page.locator('#gb-status')).toHaveText('Not fitted: Every study has 0 events, or every study has only events: the pooled logit is infinite.');
  await expect(page.locator('#gb-body tr')).toHaveCount(1);
  await expect(page.locator('#gb-body tr[data-key="random"]')).toHaveCount(0);
});

// Codex review (#872): loading a CSV (here with Windows CRLF line ends) replaces the studies, so a fitted panel must
// clear; the new data are two studies of 72,893 / 118,417, which the panel used to refuse ("did not reach a stationary
// point"). R: rma.glmm cannot fit them ("Cannot fit ML model"); metaprop(method = "GLMM") falls back to the common
// effect: TE.random 0.47075295303669318 (proportion 0.6156), seTE.random 0.0042240486332238113, tau^2 = 0.
test('a CSV upload with CRLF line ends clears the fit; two studies of 118,417 are fitted as metaprop gives them', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#gb-body tr')).toHaveCount(12);
  const csv = 'events,total,label\r\n72893,118417,A\r\n72893,118417,B\r\n';
  await page.locator('#alm-csv-mount input[type="file"]').setInputFiles({ name: 'large.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('#src')).toHaveValue('72893, 118417, A\n72893, 118417, B');
  await expect(page.locator('#gb-body tr')).toHaveCount(0);
  await expect(page.locator('#gb-status')).toHaveText('Not fitted for the current input.');
  await run(page).click();
  await expect(page.locator('#gb-status')).toContainText('k = 2.');
  await expect(page.locator('#gb-body tr[data-key="random"] td').first()).toHaveText('0.4708 [0.4625; 0.4790]');
  await expect(page.locator('#gb-body tr[data-key="tau2"] td').first()).toHaveText('0.0000 ; 0.0000');
});

// Review of #872: the panel's quadrature <select> was saved into the page's autosave draft (key gb-nagq) and shifted
// main's positional keys (idx:7 -> idx:8 ... idx:11), so a draft saved by main restored into the wrong fields. The
// section is data-alm-noautosave and the page's AlmAutosave.install selectors exclude it.
const MAIN_AUTOSAVE_KEYS = ['alm-plot-1-format', 'alm-plot-1-physical-width', 'alm-plot-1-resolution', 'idx:1', 'idx:10', 'idx:7',
  'idx:8', 'idx:9', 'src', 'tau-est', 'trans'];
test('autosave keys are exactly those on main; the quadrature choice is not saved', async ({ page }) => {
  const keys = () => page.evaluate(() => Object.keys((JSON.parse(localStorage.getItem('alm-autosave:proportion-ma') || '{}').values) || {}).sort());
  await page.evaluate(() => { localStorage.clear(); document.getElementById('src').dispatchEvent(new Event('input', { bubbles: true })); });
  await expect.poll(keys, { timeout: 10000 }).toEqual(MAIN_AUTOSAVE_KEYS);
  await page.evaluate(() => localStorage.clear());
  await page.selectOption('#gb-nagq', '1');
  await page.waitForTimeout(1500);
  expect(await keys()).toEqual([]);
});

// Review of #872: the main table skips blank lines; the panel used the R panel's parser, which refused them
// ("Invalid counts on row 3"), so the panel would not fit studies the main table analyses.
test('a blank line between studies is read as the main table reads it', async ({ page }) => {
  await page.fill('#src', '0, 20, A\n3, 40, B\n\n10, 50, C\n25, 60, D\n');
  await run(page).click();
  await expect(page.locator('#gb-status')).toContainText('k = 4.');
  await expect(page.locator('#gb-body tr[data-key="random"] td').nth(1)).toHaveText('0.1286 [0.0348; 0.3765]');
});

test('few-study row: PLSBC interval equals the module, contains the Wald interval of the GLMM row, and the Wald row is unchanged', async ({ page }) => {
  await page.fill('#src', '0, 20, A\n3, 40, B\n10, 50, C\n25, 60, D');
  await run(page).click();
  const cell = (key, i = 0) => page.locator(`#gb-body tr[data-key="${key}"] td`).nth(i);
  await expect(cell('random', 1)).toHaveText('0.1286 [0.0348; 0.3765]');   // unchanged Wald row
  const got = await page.evaluate(() => {
    const rows = AlmPropGlmmBrowser.parse(document.getElementById('src').value), b = AlmGlmmPlsbc.plsbc(rows, { nAGQ: 7 }), w = AlmPropGlmmBrowser.fit(rows, { nAGQ: 7 });
    return { txt: b.mu.toFixed(4) + ' [' + b.ciLo.toFixed(4) + '; ' + b.ciHi.toFixed(4) + ']', wider: b.ciLo < w.ciLo && b.ciHi > w.ciHi };
  });
  await expect(cell('plsbc', 0)).toHaveText(got.txt);
  // R 4.6.0 / lme4 2.0.6 offset-profile check (proportion-ma/validate/glmm-plsbc-reference.R).
  await expect(cell('plsbc', 0)).toHaveText('-1.9131 [-5.8835; 0.5902]');
  await expect(cell('plsbc', 1)).toHaveText('0.1286 [0.0028; 0.6434]');
  expect(got.wider).toBe(true);
  await expect(page.locator('#gb-body tr[data-key="plsbc"] th')).toContainText('simplified Bartlett correction');
});
