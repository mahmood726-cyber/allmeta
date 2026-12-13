import { test, expect } from '@playwright/test';
// pubbias-tests "Regression and rank tests with every metafor option" panel (#alm-regtest). The module is checked
// against metafor 4.8-0 in unit/b3-regtest-variants.test.mjs; this spec checks what a user sees: the panel's
// defaults equal the main table's Thompson-Sharp row, model = "lm" equals its Egger row, the main table is
// untouched, sample-size predictors use n1 + n2 for 2x2 input, stale results are cleared, and the CSV.
test.beforeEach(async ({ page }) => { await page.goto('/pubbias-tests/index.html'); await expect(page.locator('#body tr').first()).toBeVisible(); });
const run = (page) => page.getByRole('button', { name: 'Run regression and rank tests', exact: true });
const val = (page, key) => page.locator(`#rtv-body td[data-rtv-key="${key}"]`).getAttribute('data-rtv-value').then(Number);

test('keyboard user gets regtest(model = "rma") with REML and z by default: equals the Thompson-Sharp row', async ({ page }) => {
  const mainBefore = await page.locator('#body').innerHTML();
  await expect(page.locator('#rtv-body tr')).toHaveCount(0);
  await expect(page.locator('#rtv-csv')).toBeDisabled();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#rtv-status')).toContainText('k = 10 studies');
  const ts = await page.evaluate(() => {
    const E = window.__almPubBiasEngine, t = E.thompsonSharp(E.analysisSet(false, document.getElementById('src').value).rows);
    return { z: t.statistic, p: t.p, limit: t.limit, tau2: t.tau2 };
  });
  expect(Math.abs(await val(page, 'zval') - ts.z)).toBeLessThan(1e-9);
  expect(Math.abs(await val(page, 'pval') - ts.p)).toBeLessThan(1e-9);
  expect(Math.abs(await val(page, 'est') - ts.limit)).toBeLessThan(1e-9);
  expect(Math.abs(await val(page, 'tau2') - ts.tau2)).toBeLessThan(1e-9);
  await expect(page.locator('#rtv-rcall')).toContainText('regtest(yi, vi, model = "rma", predictor = "sei", method = "REML", test = "z")');
  await expect(page.locator('#rtv-rcall')).toContainText('ranktest(yi, vi)');
  expect(await page.locator('#body').innerHTML()).toBe(mainBefore);
  await expect(page.locator('#rtv-csv')).toBeEnabled();
});

test('model = "lm" equals the Egger row; the rank test equals the Begg row', async ({ page }) => {
  await page.selectOption('#rtv-model', 'lm');
  await expect(page.locator('#rtv-method')).toBeDisabled();
  await run(page).click();
  const ref = await page.evaluate(() => {
    const E = window.__almPubBiasEngine, rows = E.analysisSet(false, document.getElementById('src').value).rows;
    const e = E.eggerGeneric(rows), b = E.beggMazumdar(rows);
    return { t: e.statistic, p: e.p, tau: b.tau, bp: b.p };
  });
  expect(Math.abs(await val(page, 'zval') - ref.t)).toBeLessThan(1e-9);
  expect(Math.abs(await val(page, 'pval') - ref.p)).toBeLessThan(1e-6); // the page's Egger p uses a 3e-10 continued fraction
  expect(Math.abs(await val(page, 'rank_tau') - ref.tau)).toBeLessThan(1e-12);
  expect(Math.abs(await val(page, 'rank_pval') - ref.bp)).toBeLessThan(1e-12);
  await expect(page.locator('#rtv-body')).toContainText('t(8)');
});

test('2x2 input: sample-size predictors use n1 + n2; changing an option clears stale results', async ({ page }) => {
  await page.getByRole('button', { name: /Load worked example and run/ }).click();
  await expect(page.locator('#format')).toHaveValue('binary');
  await page.selectOption('#rtv-pred', 'ninv');
  await expect(page.locator('#rtv-ni-binary')).toBeVisible();
  await expect(page.locator('#rtv-ni-wrap')).toBeHidden();
  await page.selectOption('#rtv-method', 'DL');
  await run(page).click();
  await expect(page.locator('#rtv-status')).toContainText('k = 13 studies');
  const expected = await page.evaluate(() => {
    const E = window.__almPubBiasEngine, rows = E.analysisSet(true, document.getElementById('src').value).rows;
    return AlmRegtest.regtest(rows.map((r) => r.te), rows.map((r) => r.se * r.se), { model: 'rma', predictor: 'ninv', method: 'DL', test: 'z', ni: rows.map((r) => r.n1 + r.n2) });
  });
  expect(await val(page, 'zval')).toBe(expected.zval);
  expect(await val(page, 'est')).toBe(expected.est);
  await expect(page.locator('#rtv-rcall')).toContainText('ni = ni, model = "rma", predictor = "ninv", method = "DL"');
  await page.selectOption('#rtv-test', 'knha');
  await expect(page.locator('#rtv-body tr')).toHaveCount(0);
  await expect(page.locator('#rtv-status')).toHaveText('Not calculated for the current input.');
  await run(page).click();
  await expect(page.locator('#rtv-body')).toContainText('t(11)');
  await page.locator('#src').fill('4, 123, 11, 139\n6, 306, 29, 303\n3, 231, 11, 220\n62, 13598, 248, 12867');
  await expect(page.locator('#rtv-body tr')).toHaveCount(0);
  await expect(page.locator('#rtv-csv')).toBeDisabled();
});

test('effect/SE input: sample sizes are typed, wrong counts are refused, no limit for ni; CSV', async ({ page }) => {
  await page.selectOption('#rtv-pred', 'ni');
  await expect(page.locator('#rtv-ni-wrap')).toBeVisible();
  await run(page).click();
  await expect(page.locator('#rtv-status')).toContainText('Not calculated: Enter one sample size per study: 10 studies but 0 sample sizes.');
  await expect(page.locator('#rtv-body tr')).toHaveCount(0);
  await page.locator('#rtv-ni').fill('120, 85, 40, 110, 200, 30, 150, 70, 45, 95');
  await run(page).click();
  await expect(page.locator('#rtv-body')).toContainText('not defined for this predictor');
  await expect(page.locator('#rtv-body td[data-rtv-key="est"]')).toHaveCount(0);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#rtv-csv').click()]);
  expect(download.suggestedFilename()).toBe('regtest-variants.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('quantity,value');
  expect(lines).toContain('predictor,"ni"');
  await page.locator('#rtv-ni').fill('120, 85');
  await expect(page.locator('#rtv-body tr')).toHaveCount(0);
});

test('loading a CSV file clears the panel and its download, and leaves 2x2 sample-size mode', async ({ page }) => {
  // Codex #874: the CSV loader set #src (and #format) without an event, so the panel kept the old result and an
  // active CSV download for data it was not calculated from.
  await page.selectOption('#format', 'binary');
  await page.selectOption('#rtv-pred', 'ni');
  await expect(page.locator('#rtv-ni-binary')).toBeVisible();
  await run(page).click();
  await expect(page.locator('#rtv-csv')).toBeEnabled();
  await page.locator('#alm-csv-mount input[type="file"]').setInputFiles({ name: 'new.csv', mimeType: 'text/csv',
    buffer: Buffer.from('yi,sei,study\n0.1,0.2,A\n0.5,0.3,B\n-0.2,0.25,C\n0.3,0.1,D\n') });
  await expect(page.locator('#src')).toHaveValue(/^0\.1, 0\.2\n/);
  await expect(page.locator('#format')).toHaveValue('te-se');
  await expect(page.locator('#rtv-body tr')).toHaveCount(0);
  await expect(page.locator('#rtv-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#rtv-rcall')).toHaveText('');
  await expect(page.locator('#rtv-csv')).toBeDisabled();
  await expect(page.locator('#rtv-ni-binary')).toBeHidden();
  await expect(page.locator('#rtv-ni-wrap')).toBeVisible();
  expect(await page.evaluate(() => AlmRegtestUI.last())).toBeNull();
});

// Codex #874 re-review: Undo and Clear all restore #src programmatically (no event), so the panel kept the old
// result and an active CSV download for data it was not calculated from.
const expectCleared = async (page) => {
  await expect(page.locator('#rtv-body tr')).toHaveCount(0);
  await expect(page.locator('#rtv-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#rtv-rcall')).toHaveText('');
  await expect(page.locator('#rtv-csv')).toBeDisabled();
  expect(await page.evaluate(() => AlmRegtestUI.last())).toBeNull();
};

test('Undo clears the panel and its download', async ({ page }) => {
  const original = await page.locator('#src').inputValue();
  await page.locator('#btn-run').click(); // snapshot for Undo
  await page.locator('#src').fill('0.1, 0.2\n0.5, 0.3\n-0.2, 0.25\n0.3, 0.1\n0.6, 0.4');
  await run(page).click();
  await expect(page.locator('#rtv-status')).toContainText('k = 5 studies');
  await expect(page.locator('#rtv-csv')).toBeEnabled();
  await page.locator('#alm-undo-mount button[data-action="undo"]').click();
  await expect(page.locator('#src')).toHaveValue(original);
  await expectCleared(page);
});

test('Clear all clears the panel and its download', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#rtv-csv')).toBeEnabled();
  await page.locator('#alm-undo-mount button[data-action="clear"]').click();
  await page.locator('#alm-undo-mount dialog button[value="confirm"]').click();
  await expectCleared(page);
});

// Pin (already passed before this fix: the extended-tests run clicks #btn-run, which clears the panel).
test('the extended-tests example loader clears the panel and its download', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#rtv-csv')).toBeEnabled();
  await page.locator('#plus-example').click();
  await expect(page.locator('#format')).toHaveValue('binary');
  await expectCleared(page);
});

// agy review of b6bc3f78: the example loader switches #format to binary with no event on #src or #format; with an
// ni-type predictor chosen the typed-sample-size box stayed visible, and what was typed there was ignored (2x2 input
// uses n1 + n2). The inputs now follow #format.
test('the extended-tests example loader switches the sample-size inputs to 2x2 mode', async ({ page }) => {
  await expect(page.locator('#format')).toHaveValue('te-se');
  await page.selectOption('#rtv-pred', 'ni');
  await expect(page.locator('#rtv-ni-wrap')).toBeVisible();
  await expect(page.locator('#rtv-ni-binary')).toBeHidden();
  await page.locator('#plus-example').click();
  await expect(page.locator('#format')).toHaveValue('binary');
  await expect(page.locator('#rtv-ni-binary')).toBeVisible();
  await expect(page.locator('#rtv-ni-wrap')).toBeHidden();
  await run(page).click();
  await expect(page.locator('#rtv-rcall')).toContainText('ni = sample sizes (n1 + n2)');
});
