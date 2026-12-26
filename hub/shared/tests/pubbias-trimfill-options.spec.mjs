import { test, expect } from '@playwright/test';
// The "Trim and fill with every option" panel: what a user sees equals the R-validated module
// (unit/b3-trimfill-options.test.mjs checks the module against metafor 4.8-0 and meta 8.3-0), and it never touches the
// main table or its trim-and-fill row.
const URL_ = '/pubbias-tests/index.html';
test.beforeEach(async ({ page }) => { await page.goto(URL_); await expect(page.locator('#body tr').first()).toBeVisible(); });
const cell = (page, key, pkg) => page.locator(`#tfo-body td[data-tfo-key="${key}"][data-tfo-pkg="${pkg}"]`);

test('keyboard user gets metafor and meta trim and fill for the chosen options, matching the module', async ({ page }) => {
  const run = page.getByRole('button', { name: 'Run trim and fill', exact: true });
  await expect(page.locator('#tfo-body tr')).toHaveCount(0);
  await expect(page.locator('#tfo-csv')).toBeDisabled();
  const mainBefore = await page.locator('#body').innerHTML();
  await page.locator('#tfo-est').selectOption('R0');
  await page.locator('#tfo-method').selectOption('PM');
  await run.focus(); await page.keyboard.press('Enter');
  await expect(cell(page, 'k0', 'metafor')).toBeVisible();
  const expected = await page.evaluate(() => {
    const rows = window.__almPubBiasEngine.analysisSet(false, document.getElementById('src').value).rows;
    const yi = rows.map((r) => r.te), vi = rows.map((r) => r.se * r.se);
    const a = AlmTrimfillOptions.trimfill(yi, vi, { method: 'PM', estimator: 'R0', side: 'auto' });
    const b = AlmTrimfillOptions.metaTrimfill(yi, vi, { type: 'R', methodTau: 'PM' });
    return { k0: a.k0, est: a.fit.est, pK0: a.pK0, mk0: b.k0, mest: b.random.est };
  });
  expect(Number(await cell(page, 'k0', 'metafor').getAttribute('data-tfo-value'))).toBe(expected.k0);
  expect(Number(await cell(page, 'est', 'metafor').getAttribute('data-tfo-value'))).toBe(expected.est);
  expect(Number(await cell(page, 'p_k0', 'metafor').getAttribute('data-tfo-value'))).toBe(expected.pK0);
  expect(Number(await cell(page, 'k0', 'meta').getAttribute('data-tfo-value'))).toBe(expected.mk0);
  expect(Number(await cell(page, 'est', 'meta').getAttribute('data-tfo-value'))).toBe(expected.mest);
  await expect(cell(page, 'est', 'metafor')).toHaveText(expected.est.toFixed(4));
  await expect(page.locator('#tfo-rcall')).toContainText('trimfill(x, estimator = "R0")');
  await expect(page.locator('#tfo-rcall')).toContainText('trimfill(m, type = "R")');
  expect(await page.locator('#body').innerHTML()).toBe(mainBefore);
  await expect(page.locator('#tfo-csv')).toBeEnabled();
});

test('defaults reproduce the main table\'s trim-and-fill k0; changing an option or the studies clears stale results', async ({ page }) => {
  await page.getByRole('button', { name: 'Run trim and fill', exact: true }).click();
  const mainK0 = await page.locator('#body tr', { hasText: 'Trim-and-fill' }).locator('td').nth(1).textContent();
  expect(mainK0).toBe('k0=' + await cell(page, 'k0', 'metafor').getAttribute('data-tfo-value'));
  await expect(page.locator('#tfo-note')).toContainText('These are the settings of the trim-and-fill row above');
  await page.locator('#tfo-side').selectOption('left');
  await expect(page.locator('#tfo-body tr')).toHaveCount(0);
  await expect(page.locator('#tfo-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#tfo-csv')).toBeDisabled();
  await page.getByRole('button', { name: 'Run trim and fill', exact: true }).click();
  await expect(page.locator('#tfo-body tr').first()).toBeVisible();
  await page.locator('#src').fill('0.1, 0.1\n0.3, 0.2\n0.5, 0.3\n0.2, 0.15\n0.4, 0.25');
  await expect(page.locator('#tfo-body tr')).toHaveCount(0);
  await page.getByRole('button', { name: 'Run trim and fill', exact: true }).click();
  await expect(page.locator('#tfo-body tr').first()).toBeVisible();
  await page.locator('#btn-run').click();
  await expect(page.locator('#tfo-body tr')).toHaveCount(0);
});

test('Q0 is metafor only; an undefined Q0 is refused with its reason while meta stays blank', async ({ page }) => {
  await page.locator('#tfo-est').selectOption('Q0');
  await page.getByRole('button', { name: 'Run trim and fill', exact: true }).click();
  await expect(cell(page, 'k0', 'meta')).toContainText('not available');
  await expect(page.locator('#tfo-rcall')).toContainText('no Q0 estimator');
  // Forcing the left side for studies that rise with their SE puts every large rank above the trimmed mean:
  // 2k^2 - 4 Sr + 1/4 < 0, where metafor stops with "missing value where TRUE/FALSE needed".
  await page.locator('#src').fill('0.1, 0.05\n0.2, 0.06\n0.3, 0.07\n0.4, 0.08\n0.5, 0.09\n2.0, 0.5');
  await page.locator('#tfo-side').selectOption('left');
  await page.getByRole('button', { name: 'Run trim and fill', exact: true }).click();
  await expect(cell(page, 'k0', 'metafor')).toContainText('not calculated: Q0 is undefined here');
  await expect(cell(page, 'est', 'metafor')).toContainText('not calculated');
  await expect(cell(page, 'k0', 'meta')).toContainText('not available');
});

test('CSV download carries both packages with full precision and the filled studies', async ({ page }) => {
  await page.locator('#tfo-method').selectOption('DL');
  await page.getByRole('button', { name: 'Run trim and fill', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#tfo-csv').click()]);
  expect(download.suggestedFilename()).toBe('trimfill-options.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('quantity,metafor,meta');
  const est = lines.find((l) => l.startsWith('est,')).split(',');
  expect(Number(est[1])).toBe(await page.evaluate(() => AlmTrimfillOptionsUI.last().mf.fit.est));
  const k0 = Number(lines.find((l) => l.startsWith('k0,')).split(',')[1]);
  expect(lines.filter((l) => /^filled_\d+_yi,/.test(l)).length).toBeGreaterThanOrEqual(k0);
});

test('too few studies are refused with a reason and no numbers', async ({ page }) => {
  await page.fill('#src', '0.1, 0.2\n0.3, 0.25');
  await page.getByRole('button', { name: 'Run trim and fill', exact: true }).click();
  await expect(page.locator('#tfo-status')).toContainText('Not calculated: Trim and fill needs at least 3 studies');
  await expect(page.locator('#tfo-body tr')).toHaveCount(0);
});
