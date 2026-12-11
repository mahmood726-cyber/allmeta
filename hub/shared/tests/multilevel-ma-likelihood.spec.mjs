import { test, expect } from '@playwright/test';
// The "Likelihood inference" panel (#alm-lik): what a user sees equals the R-validated module
// (unit/b2-multilevel-likelihood.test.mjs checks it against metafor 4.8-0), its REML numbers equal the
// page's REML table, the original tables are untouched, and stale results clear when the input changes.
test.beforeEach(async ({ page }) => { await page.goto('/multilevel-ma/index.html'); });

test('keyboard user gets REML likelihood inference equal to the module and to the REML table', async ({ page }) => {
  const run = page.getByRole('button', { name: 'Calculate likelihood inference', exact: true });
  await expect(page.locator('#lik-body tr')).toHaveCount(0);
  await expect(page.locator('#lik-csv')).toBeDisabled();
  const summaryBefore = await page.locator('#summary').innerHTML();
  await run.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#lik-status')).toContainText('Calculated: REML, z test, k = 13 effects in 6 studies.');
  const shown = await page.locator('#lik-body td[data-quantity="between.estimate"]').textContent();
  const expected = await page.evaluate(() => {
    const rows = window.__almMlmaParse(document.getElementById('src').value).map((r) => ({ cluster: r.study, y: r.te, v: r.se * r.se }));
    const a = AlmMultilevelLikelihood.fit(rows, { method: 'REML' }), e = window.__almReml();
    return { shown: Number(a.sigma2Between.toPrecision(6)).toString(), a: a.sigma2Between.toFixed(4), e: e.sigma2Between.toFixed(4) };
  });
  expect(shown).toBe(expected.shown);
  expect(expected.a).toBe(expected.e);
  expect(await page.locator('#summary').innerHTML()).toBe(summaryBefore);
  await expect(page.locator('#lik-csv')).toBeEnabled();
  await expect(page.locator('#lik-rcode')).toContainText('method = "REML"');
  // The example's within-study variance is at 0: its profile interval starts at 0, as confint reports.
  await expect(page.locator('#lik-body td[data-quantity="within.ci.lb"]')).toHaveText('0');
  await expect(page.locator('#lik-warn')).toContainText('lower profile limit of the within-study variance is 0');
});

test('ML with t (dfs = "contain") gives studies - 1 df; changing an option or the data clears results', async ({ page }) => {
  await page.selectOption('#lik-method', 'ML');
  await page.selectOption('#lik-test', 't-contain');
  await page.getByRole('button', { name: 'Calculate likelihood inference', exact: true }).click();
  await expect(page.locator('#lik-body td[data-quantity="df"]')).toHaveText('5');
  await expect(page.locator('#lik-rcode')).toContainText('test = "t", dfs = "contain"');
  await page.selectOption('#lik-test', 'z');
  await expect(page.locator('#lik-body tr')).toHaveCount(0);
  await expect(page.locator('#lik-status')).toHaveText('Not calculated for the current input.');
  await page.getByRole('button', { name: 'Calculate likelihood inference', exact: true }).click();
  await expect(page.locator('#lik-body tr').first()).toBeVisible();
  await page.locator('#src').fill('1, 0.3, 0.1\n1, 0.2, 0.1\n2, 0.5, 0.2\n2, 0.4, 0.1');
  await expect(page.locator('#lik-body tr')).toHaveCount(0);
  await expect(page.locator('#lik-csv')).toBeDisabled();
});

test('CSV download carries every quantity at full precision', async ({ page }) => {
  await page.getByRole('button', { name: 'Calculate likelihood inference', exact: true }).click();
  await expect(page.locator('#lik-csv')).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#lik-csv').click()]);
  expect(download.suggestedFilename()).toBe('multilevel-likelihood.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('method,test,quantity,label,value');
  const n = await page.locator('#lik-body tr').count();
  expect(lines.length - 1).toBe(n);
  const ll = Number(lines.find((l) => l.startsWith('REML,z,logLik,')).split(',').pop());
  expect(ll).toBe(await page.evaluate(() => AlmMultilevelLikelihood.panel.last().fitStats.logLik));
});

test('one study is refused with a reason and no numbers; dropped rows are named', async ({ page }) => {
  await page.locator('#src').fill('1, 0.3, 0.1\n1, 0.2, 0.1\n1, 0.5, 0.2');
  await page.getByRole('button', { name: 'Calculate likelihood inference', exact: true }).click();
  await expect(page.locator('#lik-status')).toContainText('Not calculated: Need at least two studies');
  await expect(page.locator('#lik-body tr')).toHaveCount(0);
  await page.locator('#src').fill('1, 0.3, 0.1\n1, 0.2, 0.1\n2, 0.5, 0.2\n2, x, 0.1\n2, 0.4, 0.1');
  await page.getByRole('button', { name: 'Calculate likelihood inference', exact: true }).click();
  await expect(page.locator('#lik-status')).toContainText('k = 4 effects in 2 studies');
  await expect(page.locator('#lik-warn')).toContainText('Row 4 is not read by the main analysis');
});
