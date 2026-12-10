import { test, expect } from '@playwright/test';
// The "Fail-safe N" panel of pubbias-tests: what a user sees equals the R-validated module (unit/b3-pubbias-fsn.test.mjs
// checks pubbias-tests/fsn.js against metafor 4.8-0 fsn()), results clear when the input changes, and the main results
// table is untouched.
test.beforeEach(async ({ page }) => { await page.goto('/pubbias-tests/index.html'); });
const run = (page) => page.getByRole('button', { name: 'Calculate fail-safe N', exact: true });
const cell = (page, key) => page.locator(`#fsn-body td[data-fsn-key="${key}"]`);

test('keyboard user gets Rosenthal fail-safe N (the fsn default) with the R call; the main table is unchanged', async ({ page }) => {
  await expect(page.locator('#fsn-body tr')).toHaveCount(0);
  await expect(page.locator('#fsn-csv')).toBeDisabled();
  const mainBefore = await page.locator('#body').innerHTML();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#fsn-status')).toContainText('Fail-safe N (Rosenthal) calculated for k = 10');
  const expected = await page.evaluate(() => {
    const rows = window.__almPubBiasEngine.analysisSet(false, document.getElementById('src').value).rows;
    return AlmPubbiasFsn.fsn(rows.map((r) => r.te), rows.map((r) => r.se * r.se)).fsnum;
  });
  await expect(cell(page, 'fsnum')).toHaveText(String(expected));
  await expect(page.locator('#fsn-rcall')).toContainText('fsn(yi, vi)');
  await expect(page.locator('#fsn-rcall')).toContainText('yi <- c(0.25, 0.18, 0.4,');
  expect(await page.locator('#body').innerHTML()).toBe(mainBefore);
  await expect(page.locator('#fsn-csv')).toBeEnabled();
});

test('each type shows its own options; General shows the model with the file drawer', async ({ page }) => {
  await page.selectOption('#fsn-type', 'Orwin');
  await expect(page.locator('#fsn-target-wrap')).toBeVisible();
  await expect(page.locator('#fsn-alpha-wrap')).toBeHidden();
  await page.selectOption('#fsn-weighted', 'false');
  await run(page).click();
  await expect(page.locator('#fsn-rcall')).toContainText('fsn(yi, vi, type = "Orwin", weighted = FALSE)');
  const est = Number(await cell(page, 'est').getAttribute('data-fsn-value'));
  const target = Number(await cell(page, 'target').getAttribute('data-fsn-value'));
  expect(target).toBeCloseTo(est / 2, 12);
  await page.selectOption('#fsn-type', 'General');
  await expect(page.locator('#fsn-body tr')).toHaveCount(0);
  await expect(page.locator('#fsn-method-wrap')).toBeVisible();
  await page.selectOption('#fsn-method', 'DL');
  await run(page).click();
  await expect(page.locator('#fsn-rcall')).toContainText('fsn(yi, vi, type = "General", method = "DL")');
  await expect(cell(page, 'tau2')).toHaveCount(1);
  await expect(cell(page, 'pvalFsn')).toHaveCount(1);
  expect(Number(await cell(page, 'pvalFsn').getAttribute('data-fsn-value'))).toBeGreaterThanOrEqual(0.05);
});

test('changing the studies clears stale results and the CSV; the CSV carries full precision', async ({ page }) => {
  await run(page).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#fsn-csv').click()]);
  expect(download.suggestedFilename()).toBe('pubbias-fail-safe-n.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  expect(text.split('\n')[0]).toBe('quantity,value');
  expect(text).toMatch(/\nfsnum,"\d+"\n/);
  await page.fill('#src', (await page.inputValue('#src')) + '\n0.6, 0.3');
  await expect(page.locator('#fsn-body tr')).toHaveCount(0);
  await expect(page.locator('#fsn-csv')).toBeDisabled();
  await expect(page.locator('#fsn-status')).toHaveText('Inputs changed: press Calculate fail-safe N.');
});

test('bad options and too few studies are refused with a reason and no numbers', async ({ page }) => {
  await page.fill('#fsn-alpha', '0.7');
  await run(page).click();
  await expect(page.locator('#fsn-status')).toContainText('Refused: α must be a number between 0 and 0.5.');
  await expect(page.locator('#fsn-body tr')).toHaveCount(0);
  await page.fill('#fsn-alpha', '0.05');
  await page.fill('#src', '0.1, 0.2');
  await run(page).click();
  await expect(page.locator('#fsn-status')).toContainText('at least 2 studies');
  await page.fill('#src', '0.1, 0.2\nfoo, 0.1');
  await run(page).click();
  await expect(page.locator('#fsn-status')).toContainText('line 2');
});

test('loading other studies without typing (the extras panel\'s worked example) clears the shown result', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#fsn-body tr')).not.toHaveCount(0);
  // plus-ui's example sets #format and #src from code (no input event) and runs only its own panel.
  await page.locator('#plus-example').click();
  await expect(page.locator('#fsn-body tr')).toHaveCount(0);
  await expect(page.locator('#fsn-csv')).toBeDisabled();
  await expect(page.locator('#fsn-status')).toHaveText('Inputs changed: press Calculate fail-safe N.');
});
