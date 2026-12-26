import { test, expect } from '@playwright/test';
// The proportion-ma "Single rates and single means" panel (meta::metarate, meta::metamean). The numbers are checked
// against R in unit/b1-proportion-single-arm-r.test.mjs; here: what a user sees equals the module, the proportions
// analysis is untouched, unreadable lines stop the calculation, and stale results are cleared on any change.
test.beforeEach(async ({ page }) => { await page.goto('/proportion-ma/index.html'); });

test('keyboard user pools the example rates; the proportions table is untouched', async ({ page }) => {
  const mainBefore = await page.locator('#res-body').innerHTML();
  await expect(page.locator('#sa-out')).toBeHidden();
  await expect(page.locator('#sa-csv')).toBeDisabled();
  await page.locator('#sa-example').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#sa-status')).toContainText('Example loaded');
  await page.locator('#sa-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#sa-out')).toBeVisible();
  await expect(page.locator('#sa-status')).toContainText('Pooled 7 studies: Log rate (IRLN), shown as events per unit of person-time');
  await expect(page.locator('#sa-body tr')).toHaveCount(4);
  await expect(page.locator('#sa-studies-body tr')).toHaveCount(7);
  const exp = await page.evaluate(() => {
    const r = AlmSingleArm.fit(AlmSingleArm.parse(document.getElementById('sa-data').value, 'rate').rows, { sm: 'IRLN', tau: 'REML', ci: 'classic', studyCi: 'NAsm' });
    return { c: r.display.common.toPrecision(4), r: r.display.random.toPrecision(4), pi: r.display.predictLower.toPrecision(4) + ' to ' + r.display.predictUpper.toPrecision(4) };
  });
  await expect(page.locator('#sa-body tr').nth(0).locator('td').first()).toHaveText(exp.c);
  await expect(page.locator('#sa-body tr').nth(1).locator('td').first()).toHaveText(exp.r);
  await expect(page.locator('#sa-body tr').nth(2).locator('td').nth(1)).toHaveText(exp.pi);
  await expect(page.locator('#sa-rcall')).toContainText('metarate(events, time, studlab = study, data = dat, sm = "IRLN", method.ci = "NAsm"');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sa-csv')]);
  expect(dl.suggestedFilename()).toBe('single-rates.csv');
  expect(await page.locator('#res-body').innerHTML()).toBe(mainBefore);
});

test('rates per 1,000 with Freeman-Tukey, exact Poisson study intervals and Hartung-Knapp; any change clears the result', async ({ page }) => {
  await page.click('#sa-example');
  await page.selectOption('#sa-sm', 'IRFT'); await page.selectOption('#sa-studyci', 'Poisson'); await page.selectOption('#sa-ci', 'HK'); await page.selectOption('#sa-scale', '1000');
  await page.click('#sa-run');
  await expect(page.locator('#sa-status')).toContainText('events per 1000 units of person-time');
  await expect(page.locator('#sa-body tr').nth(1)).toContainText('Hartung-Knapp t(6)');
  await expect(page.locator('#sa-notes')).toContainText('harmonic mean of person-time');
  const exp = await page.evaluate(() => {
    const r = AlmSingleArm.fit(AlmSingleArm.parse(document.getElementById('sa-data').value, 'rate').rows, { sm: 'IRFT', tau: 'REML', ci: 'HK', studyCi: 'Poisson' });
    return { r: (1000 * r.display.random).toPrecision(4), s: (1000 * r.studies[0].display.lower).toPrecision(4) + ' to ' + (1000 * r.studies[0].display.upper).toPrecision(4) };
  });
  await expect(page.locator('#sa-body tr').nth(1).locator('td').first()).toHaveText(exp.r);
  await expect(page.locator('#sa-studies-body tr').first().locator('td').nth(2)).toHaveText(exp.s);
  await expect(page.locator('#sa-rcall')).toContainText('irscale = 1000');
  await page.selectOption('#sa-tau', 'DL');
  await expect(page.locator('#sa-out')).toBeHidden();
  await expect(page.locator('#sa-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#sa-csv')).toBeDisabled();
  await page.click('#sa-run');
  await expect(page.locator('#sa-out')).toBeVisible();
  await page.locator('#sa-data').press('End'); await page.locator('#sa-data').type('x');
  await expect(page.locator('#sa-out')).toBeHidden();
});

test('means: example, t study intervals, log mean refused for a non-positive mean, unreadable lines listed', async ({ page }) => {
  await page.selectOption('#sa-type', 'mean');
  await expect(page.locator('#sa-data-label')).toHaveText('Means, one line per study: label, n, mean, SD');
  await expect(page.locator('#sa-scale')).toBeDisabled();
  await expect(page.locator('#sa-sm option')).toHaveCount(2);
  await page.click('#sa-example'); await page.click('#sa-run');
  await expect(page.locator('#sa-status')).toContainText('Pooled 5 studies: Raw mean (MRAW), shown as mean');
  const exp = await page.evaluate(() => {
    const r = AlmSingleArm.fit(AlmSingleArm.parse(document.getElementById('sa-data').value, 'mean').rows, { sm: 'MRAW', tau: 'REML', ci: 'classic', studyCi: 't' });
    return { r: r.display.random.toPrecision(4), s: r.studies[0].lower.toPrecision(4) + ' to ' + r.studies[0].upper.toPrecision(4) };
  });
  await expect(page.locator('#sa-body tr').nth(1).locator('td').first()).toHaveText(exp.r);
  await expect(page.locator('#sa-studies-body tr').first().locator('td').nth(2)).toHaveText(exp.s);
  await expect(page.locator('#sa-rcall')).toContainText('metamean(n, mean, sd, studlab = study, data = dat, sm = "MRAW", method.ci = "t"');
  await page.fill('#sa-data', 'A, 12, -3, 2\nB, 20, 4, 1');
  await page.selectOption('#sa-sm', 'MLN'); await page.click('#sa-run');
  await expect(page.locator('#sa-status')).toContainText('Not calculated: Study 1 has a mean of -3; the log mean (MLN) needs every mean to be greater than 0');
  await page.fill('#sa-data', 'A, 12, 3, 2\nB, 20, 4\nC, 0, 4, 1\nD, 9, 4, 0');
  await page.click('#sa-run');
  await expect(page.locator('#sa-status')).toContainText('Not calculated: 3 lines cannot be used');
  await expect(page.locator('#sa-errors li')).toHaveCount(3);
  await expect(page.locator('#sa-out')).toBeHidden();
});

test('zero-event studies are noted; the panel is not part of the saved draft', async ({ page }) => {
  await page.fill('#sa-data', 'A, 0, 120\nB, 3, 200\nC, 7, 310.5');
  await page.click('#sa-run');
  await expect(page.locator('#sa-notes')).toContainText('0.5 was added to the events of 1 study');
  await expect(page.locator('#sa-studies-body tr').first()).toContainText('0.5 added');
  const src = await page.locator('#src').inputValue();
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.locator('#sa-data')).toHaveValue('');
  await expect(page.locator('#src')).toHaveValue(src);
});

test('raw rates per 1,000: the heterogeneity line says that tau is per unit of person-time; a study with n = 1 shows an interval', async ({ page }) => {
  await page.fill('#sa-data', 'A, 0, 500\nB, 12, 410\nC, 30, 990\nD, 4, 160\nE, 9, 333.3');
  await page.selectOption('#sa-sm', 'IR'); await page.selectOption('#sa-scale', '1000'); await page.click('#sa-run');
  const het = page.locator('#sa-body tr').nth(3);
  // estimates and SE on this screen are per 1,000; tau2 and tau are the unscaled values meta prints (tau 0.01310 against SE 6.058 per 1,000)
  await expect(het).toContainText('τ 0.01310');
  await expect(het).toContainText('per 1 unit of person-time');
  await page.selectOption('#sa-scale', '1'); await page.click('#sa-run');
  await expect(het).not.toContainText('per 1 unit of person-time');
  await page.selectOption('#sa-scale', '1000'); await page.selectOption('#sa-sm', 'IRLN'); await page.click('#sa-run');
  await expect(het).toContainText('(analysis scale)'); await expect(het).not.toContainText('per 1 unit of person-time');
  await page.selectOption('#sa-type', 'mean'); await page.fill('#sa-data', 'A, 1, 4, 1\nB, 20, 5, 2'); await page.click('#sa-run');
  await expect(page.locator('#sa-studies-body tr').first().locator('td').nth(2)).toHaveText('2.040 to 5.960');
  await expect(page.locator('#sa-notes')).toContainText('n = 1');
});
