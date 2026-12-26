import { test, expect } from '@playwright/test';
// The "tau^2 confidence intervals: four methods" panel: QP equals the page's frozen Q-profile card number for number,
// BJ / J / PL appear beside it (unit/b1-heterogeneity-tau2-ci.test.mjs checks the module against metafor 4.8-0 and
// meta 8.3-0 over the 169-dataset corpus), the frozen output never changes, and stale results are cleared.
const BCG = [ // dat.bcg: log risk ratio and its SE, computed from the 2x2 counts as escalc(measure = "RR") does
  [-0.8893113339202054, 0.5706003548929507], [-1.5853886572014306, 0.44111350171825825], [-1.3480731482996933, 0.644490469571091],
  [-1.4415511900213054, 0.14145681992130169], [-0.21754732221129558, 0.2262966463950159], [-0.786115585818864, 0.08310005087789513],
  [-1.6208982235983918, 0.4722470196542432], [0.011952333523840508, 0.06294107798423641], [-0.4694176487381485, 0.2375588568402554],
  [-1.3713448034727844, 0.27023100046632126], [-0.3393588283383897, 0.11141011610962319], [0.44591340057137874, 0.7297299810204818],
  [-0.017313948216879815, 0.26721650339001574]];

test.beforeEach(async ({ page }) => {
  await page.goto('/heterogeneity/index.html');
  await page.fill('#f-data', BCG.map(([y, s], i) => `Trial ${i + 1}, ${y}, ${s}`).join('\n'));
  await page.click('#btn-run');
  await expect(page.locator('#stats-wrap .stat').first()).toBeVisible();
});

test('keyboard user gets QP, BJ, J and PL rows; QP equals the frozen Q-profile card; frozen output unchanged', async ({ page }) => {
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(0);
  await expect(page.locator('#t2ci-csv')).toBeDisabled();
  const before = await page.locator('#stats-wrap').innerHTML();
  const run = page.getByRole('button', { name: 'Compute τ² CIs', exact: true });
  await run.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(5);
  const [panel, frozen] = await page.evaluate(() => [window.__almTau2CILast().rows[0], window._almLastFE().qpci]);
  expect(panel.method).toBe('QP');
  expect(panel.tau2Lo).toBe(frozen.tau2Lo);
  expect(panel.tau2Hi).toBe(frozen.tau2Hi);
  expect(panel.I2Lo).toBeCloseTo(frozen.I2Lo, 12);
  expect(panel.I2Hi).toBeCloseTo(frozen.I2Hi, 12);
  // The frozen card shows the same Q-profile CI to 4 decimals.
  await expect(page.locator('#stats-wrap')).toContainText(`[${frozen.tau2Lo.toFixed(4)}, ${frozen.tau2Hi.toFixed(4)}]`);
  await expect(page.locator('tr[data-method="QP"] .t2ci-tau2')).toHaveText(`[${frozen.tau2Lo.toFixed(4)}, ${frozen.tau2Hi.toFixed(4)}]`);
  // meta 8.3-0: print(metagen(TE, seTE, method.tau = "REML", method.tau.ci = "BJ")) on dat.bcg prints exactly these lines.
  await expect(page.locator('tr[data-method="BJ"] .t2ci-meta')).toHaveText(
    ' tau^2 = 0.3132 [0.1011; 1.6361]; tau = 0.5597 [0.3179; 1.2791]\n I^2 = 92.1% [88.3%; 94.7%]; H = 3.56 [2.93; 4.34]');
  await expect(page.locator('tr[data-method="J"] .t2ci-meta')).toContainText('tau^2 = 0.3132 [0.1220; 1.1400]');
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(before);
  await expect(page.locator('#t2ci-rcall')).toContainText('method.tau.ci = "BJ"');
  await expect(page.locator('#t2ci-rcall')).toContainText('weights = 1/seTE, method = "GENQ"');
  await expect(page.locator('#t2ci-rcall')).toContainText('type = "PL"');
  await expect(page.locator('#t2ci-csv')).toBeEnabled();
  // The table's horizontal scroller (narrow screens) is a named, keyboard-focusable region (axe scrollable-region-focusable).
  const region = page.getByRole('region', { name: 'tau squared confidence intervals by method' });
  await region.focus();
  await expect(region).toBeFocused();
});

test('editing the data, re-running or changing the panel estimator clears the results', async ({ page }) => {
  const run = page.getByRole('button', { name: 'Compute τ² CIs', exact: true });
  await run.click();
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(5);
  await page.selectOption('#t2ci-estimator', 'PM');
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(0);
  await expect(page.locator('#t2ci-csv')).toBeDisabled();
  await run.click();
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(5);
  await page.locator('#f-data').press('End');
  await page.locator('#f-data').type('\nTrial 14, 0.1, 0.3');
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(0);
  // The page re-runs its analysis on input; the panel then uses the new data.
  await run.click();
  await expect(page.locator('#t2ci-status')).toContainText('14 studies');
  await expect(page.locator('#t2ci-out caption')).toContainText('k = 14');
});

test('a malformed row blocks the analysis, and the panel refuses rather than reuse old studies', async ({ page }) => {
  await page.fill('#f-data', 'Trial 1, 0.1, 0.2\nTrial 2, oops, 0.3');
  await page.click('#btn-run');
  await page.getByRole('button', { name: 'Compute τ² CIs', exact: true }).click();
  await expect(page.locator('#t2ci-status')).toContainText('Run the analysis first');
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(0);
});

test('CSV download carries every method with full precision', async ({ page }) => {
  await page.getByRole('button', { name: 'Compute τ² CIs', exact: true }).click();
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(5);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#t2ci-csv').click()]);
  expect(download.suggestedFilename()).toBe('tau2-ci-methods.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0].split(',').slice(0, 7)).toEqual(['method', 'estimator', 'tau2', 'tau2_lb_sign', 'tau2_lb', 'tau2_ub_sign', 'tau2_ub']);
  expect(lines.slice(1).map((l) => l.split(',')[0])).toEqual(['QP', 'BJ', 'J', 'PL-REML', 'PL-ML']);
  const qp = await page.evaluate(() => window._almLastFE().qpci.tau2Lo);
  expect(Number(lines[1].split(',')[4])).toBe(qp);
});

// The page's autosave keys exactly as on origin/main (AlmAutosave.install with the default selectors); the panel's controls
// must neither be saved nor shift the positional idx:N keys of the page's own fields.
const MAIN_AUTOSAVE_KEYS = ['alm-plot-1-format', 'alm-plot-1-physical-width', 'alm-plot-1-resolution', 'f-data', 'f-grade-outcome',
  'f-grade-scale', 'f-tau2', 'idx:1', 'idx:10', 'idx:11', 'idx:12', 'idx:13', 'idx:16', 'idx:2', 'idx:8'];
test('autosave keeps main\'s keys; using the panel never writes to it', async ({ page }) => {
  const keys = () => page.evaluate(() => Object.keys((JSON.parse(localStorage.getItem('alm-autosave:heterogeneity') || '{}').values) || {}).sort());
  await page.evaluate(() => { localStorage.clear(); document.getElementById('f-data').dispatchEvent(new Event('input', { bubbles: true })); });
  await expect.poll(keys, { timeout: 10000 }).toEqual(MAIN_AUTOSAVE_KEYS);
  await page.evaluate(() => localStorage.clear());
  await page.selectOption('#t2ci-estimator', 'PM');
  await page.locator('.t2ci-method').first().uncheck();
  await page.waitForTimeout(1500);
  expect(await keys()).toEqual([]);
});
