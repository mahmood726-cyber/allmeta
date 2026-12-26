import { test, expect } from '@playwright/test';
// pubbias-tests "Test of excess significance" panel (#alm-tes). The module is checked against metafor 4.8-0 tes()
// in unit/b3-tes.test.mjs; this spec checks what a user sees: the panel's defaults equal tes(yi, vi) on the studies
// of the main table, the main table is untouched, a random-effects theta uses the page's rma fit, stale results
// are cleared (typing, programmatic loads, option changes), metafor's chi2 refusal, and the CSV.
test.beforeEach(async ({ page }) => { await page.goto('/pubbias-tests/index.html'); await expect(page.locator('#body tr').first()).toBeVisible(); });
const run = (page) => page.getByRole('button', { name: 'Run test of excess significance', exact: true });
const val = (page, key) => page.locator(`#tes-body td[data-tes-key="${key}"]`).getAttribute('data-tes-value');

test('keyboard user gets tes(yi, vi) with metafor\'s defaults on the main table\'s studies; main table untouched', async ({ page }) => {
  const mainBefore = await page.locator('#body').innerHTML();
  await expect(page.locator('#tes-body tr')).toHaveCount(0);
  await expect(page.locator('#tes-csv')).toBeDisabled();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#tes-status')).toContainText('k = 10 studies');
  const ref = await page.evaluate(() => {
    const E = window.__almPubBiasEngine, rows = E.analysisSet(false, document.getElementById('src').value).rows;
    const r = AlmTes.tes(rows.map((x) => x.te), rows.map((x) => x.se * x.se), {});
    return { O: r.O, E: r.E, pval: r.pval, test: r.test, lim: r.thetaLim[0], theta: r.theta };
  });
  expect(Number(await val(page, 'O'))).toBe(ref.O);
  expect(Number(await val(page, 'E'))).toBe(ref.E);
  expect(Number(await val(page, 'pval'))).toBe(ref.pval);
  expect(Number(await val(page, 'theta'))).toBe(ref.theta);
  expect(ref.test).toBe('exact');
  await expect(page.locator('#tes-body')).toContainText('exact test, metafor’s default choice');
  await expect(page.locator('#tes-rcall')).toContainText('library(metafor)');
  await expect(page.locator('#tes-rcall')).toContainText(/\ntes\(yi, vi\)$/);
  expect(await page.locator('#body').innerHTML()).toBe(mainBefore);
  await expect(page.locator('#tes-csv')).toBeEnabled();
});

test('random-effects theta uses the page\'s REML fit; options and data changes clear stale results', async ({ page }) => {
  await page.selectOption('#tes-src', 'REML');
  await page.selectOption('#tes-test', 'binom');
  await page.selectOption('#tes-tesalt', 'two.sided');
  await run(page).click();
  const ref = await page.evaluate(() => {
    const E = window.__almPubBiasEngine, rows = E.analysisSet(false, document.getElementById('src').value).rows;
    const yi = rows.map((x) => x.te), vi = rows.map((x) => x.se * x.se), f = AlmMaCore.pool(yi, vi, { method: 'REML' });
    const r = AlmTes.tes(yi, vi, { theta: f.mu, tau2: f.tau2, test: 'binom', tesAlternative: 'two.sided' });
    return { theta: f.mu, pval: r.pval, lim: r.thetaLim };
  });
  expect(Number(await val(page, 'theta'))).toBe(ref.theta);
  expect(Number(await val(page, 'pval'))).toBe(ref.pval);
  expect(await page.locator('#tes-body td[data-tes-key="theta_lim"]').count()).toBe(1);
  await expect(page.locator('#tes-rcall')).toContainText('rma(yi, vi, method = "REML"');
  await expect(page.locator('#tes-rcall')).toContainText('tes(fit, test = "binom", tes.alternative = "two.sided")');
  // an option change clears
  await page.selectOption('#tes-alt', 'greater');
  await expect(page.locator('#tes-body tr')).toHaveCount(0);
  await expect(page.locator('#tes-csv')).toBeDisabled();
  // typing in the studies clears
  await run(page).click(); await expect(page.locator('#tes-body tr').first()).toBeVisible();
  await page.locator('#src').press('End'); await page.locator('#src').type('\n0.5, 0.2');
  await expect(page.locator('#tes-body tr')).toHaveCount(0);
  // a programmatic load (worked example button) clears
  await run(page).click(); await expect(page.locator('#tes-body tr').first()).toBeVisible();
  await page.getByRole('button', { name: /Load worked example and run/ }).click();
  await expect(page.locator('#format')).toHaveValue('binary');
  await expect(page.locator('#tes-body tr')).toHaveCount(0);
  await run(page).click();
  await expect(page.locator('#tes-status')).toContainText('k = 13 studies');
});

test('chi2 where every study has power 1 is refused as in metafor; the CSV carries the result and the R call', async ({ page }) => {
  await page.locator('#src').fill('2.1, 0.05\n1.8, 0.04\n2.5, 0.06\n1.9, 0.05\n2.2, 0.03');
  await page.selectOption('#tes-test', 'chi2');
  await run(page).click();
  await expect(page.locator('#tes-status')).toContainText("Not calculated: prop.test: elements of 'p' must be in (0,1)");
  await expect(page.locator('#tes-csv')).toBeDisabled();
  await page.selectOption('#tes-test', 'binom');
  await run(page).click();
  await expect(page.locator('#tes-status')).toContainText('k = 5 studies');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#tes-csv').click()]);
  expect(dl.suggestedFilename()).toBe('excess-significance.csv');
  const text = await (await dl.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  expect(text).toContain('test,"binom"');
  expect(text).toContain('O,5');
  expect(text).toContain('r_call,"tes(yi, vi, test = ""binom"")"');
});
