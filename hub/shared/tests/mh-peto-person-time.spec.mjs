import { test, expect } from '@playwright/test';
// The mh-peto "Events with person-time" panel (meta::metainc). The numbers are checked against R in
// unit/b1-mh-peto-person-time-r.test.mjs; here: what a user sees equals the module, the panel never touches the
// page's own results, unreadable lines stop the calculation, and a stale result is cleared on any change.
test.beforeEach(async ({ page }) => { await page.goto('/mh-peto/index.html'); });

test('keyboard user loads the example and pools rate ratios; the page results are untouched', async ({ page }) => {
  await page.getByRole('button', { name: 'Run analysis', exact: true }).click();
  await expect(page.locator('#pooled-body tr').first()).toBeVisible();
  const mainBefore = await page.locator('#pooled-body').innerHTML();
  await expect(page.locator('#mhpt-out')).toBeHidden();
  await expect(page.locator('#mhpt-csv')).toBeDisabled();
  await page.getByRole('button', { name: 'Load example (lung cancer and smoking)' }).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#mhpt-status')).toContainText('Example loaded');
  await page.getByRole('button', { name: 'Pool rates', exact: true }).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#mhpt-out')).toBeVisible();
  await expect(page.locator('#mhpt-status')).toContainText('Pooled 7 of 7 studies: Incidence rate ratio, Mantel-Haenszel common effect');
  await expect(page.locator('#mhpt-body tr')).toHaveCount(5);
  await expect(page.locator('#mhpt-studies-body tr')).toHaveCount(7);
  const exp = await page.evaluate(() => {
    const r = AlmMhPersonTime.fit(AlmMhPersonTime.parse(document.getElementById('mhpt-data').value).rows, { sm: 'IRR', method: 'MH', tau: 'REML', ci: 'classic' });
    return { c: Math.exp(r.common.te).toPrecision(4), r: Math.exp(r.random.te).toPrecision(4), w: r.studies[0].wCommonPct.toFixed(1) };
  });
  await expect(page.locator('#mhpt-body tr').nth(0).locator('td').first()).toHaveText(exp.c);
  await expect(page.locator('#mhpt-body tr').nth(1).locator('td').first()).toHaveText(exp.r);
  await expect(page.locator('#mhpt-studies-body tr').first().locator('td').nth(4)).toHaveText(exp.w);
  await expect(page.locator('#mhpt-body tr').nth(4)).toContainText('Mantel-Haenszel test of equal rates');
  await expect(page.locator('#mhpt-rcall')).toContainText('metainc(e1, t1, e2, t2, studlab = study, data = dat, sm = "IRR", method = "MH"');
  await expect(page.locator('#mhpt-csv')).toBeEnabled();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#mhpt-csv')]);
  expect(dl.suggestedFilename()).toBe('mh-person-time.csv');
  expect(await page.locator('#pooled-body').innerHTML()).toBe(mainBefore);
});

test('rate difference per 1,000, Hartung-Knapp, methods offered follow the measure; any change clears the result', async ({ page }) => {
  await page.click('#mhpt-example');
  await expect(page.locator('#mhpt-scale')).toBeDisabled();
  await expect(page.locator('#mhpt-method option')).toHaveCount(3);
  await page.selectOption('#mhpt-sm', 'IRD');
  await expect(page.locator('#mhpt-method option')).toHaveCount(2);
  await expect(page.locator('#mhpt-scale')).toBeEnabled();
  await page.selectOption('#mhpt-scale', '1000');
  await page.selectOption('#mhpt-ci', 'HK');
  await page.click('#mhpt-run');
  await expect(page.locator('#mhpt-status')).toContainText('Incidence rate difference per 1000 units of person-time');
  await expect(page.locator('#mhpt-body tr')).toHaveCount(4);
  await expect(page.locator('#mhpt-body tr').nth(1)).toContainText('Hartung-Knapp t(6)');
  const exp = await page.evaluate(() => (1000 * AlmMhPersonTime.fit(AlmMhPersonTime.parse(document.getElementById('mhpt-data').value).rows, { sm: 'IRD', method: 'MH' }).common.te).toPrecision(4));
  await expect(page.locator('#mhpt-body tr').first().locator('td').first()).toHaveText(exp);
  await page.selectOption('#mhpt-tau', 'DL');
  await expect(page.locator('#mhpt-out')).toBeHidden();
  await expect(page.locator('#mhpt-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#mhpt-csv')).toBeDisabled();
  await page.click('#mhpt-run');
  await expect(page.locator('#mhpt-out')).toBeVisible();
  await page.locator('#mhpt-data').press('End'); await page.locator('#mhpt-data').type('x');
  await expect(page.locator('#mhpt-out')).toBeHidden();
  await page.selectOption('#mhpt-sm', 'IRSD');
  await expect(page.locator('#mhpt-method option')).toHaveCount(1);
});

test('unreadable lines are listed and nothing is pooled; no-event studies are explained and can be left out', async ({ page }) => {
  await page.fill('#mhpt-data', 'A, 3, 200, 6, 190\nB, 2.5, 100, 1, 100\nC, 4, 0, 1, 50\nD, 1, 2, 3');
  await page.click('#mhpt-run');
  await expect(page.locator('#mhpt-status')).toContainText('Not calculated: 3 lines cannot be used');
  await expect(page.locator('#mhpt-errors li')).toHaveCount(3);
  await expect(page.locator('#mhpt-errors li').first()).toContainText('Line 2: events must be whole numbers');
  await expect(page.locator('#mhpt-out')).toBeHidden();
  await page.fill('#mhpt-data', 'A, 0, 100, 0, 110\nB, 3, 200, 6, 190\nC, 0, 150, 2, 160\nD, 5, 300, 0, 310\nE, 7, 120.5, 9, 100');
  await page.click('#mhpt-run');
  await expect(page.locator('#mhpt-errors li')).toHaveCount(0);
  await expect(page.locator('#mhpt-status')).toContainText('Pooled 5 of 5 studies');
  await expect(page.locator('#mhpt-notes')).toContainText('no events in either group');
  await expect(page.locator('#mhpt-notes')).toContainText('0.5 was added to both event counts of 3 studies');
  await page.check('#mhpt-drop00');
  await expect(page.locator('#mhpt-out')).toBeHidden();
  await page.click('#mhpt-run');
  await expect(page.locator('#mhpt-status')).toContainText('Pooled 4 of 5 studies');
  await expect(page.locator('#mhpt-studies-body tr').first()).toContainText('left out: no events in either group');
  await expect(page.locator('#mhpt-rcall')).toContainText('subset(dat, !(e1 == 0 & e2 == 0))');
  await page.fill('#mhpt-data', 'A, 0, 100, 2, 110\nB, 0, 200, 6, 190');
  await page.click('#mhpt-run');
  await expect(page.locator('#mhpt-status')).toContainText('Not calculated: The Mantel-Haenszel rate ratio cannot be estimated: there are no events at all in group 1.');
});

test('the panel data and settings are not autosaved, and a reload leaves the page draft intact', async ({ page }) => {
  await page.click('#mhpt-example');
  await page.selectOption('#mhpt-sm', 'IRD');
  const src = await page.locator('#src').inputValue();
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.locator('#mhpt-data')).toHaveValue('');
  await expect(page.locator('#mhpt-sm')).toHaveValue('IRR');
  await expect(page.locator('#src')).toHaveValue(src);
});

test('square-root rate difference marks no study as "0.5 added"; a scaled rate difference names the unit of tau; one study shows Q 0', async ({ page }) => {
  const D = 'A, 0, 40, 2, 45\nB, 3, 55, 0, 50\nC, 0, 300, 0, 280\nD, 8, 210, 5, 190\nE, 1, 77.7, 0, 80.1\nF, 0, 12, 1, 300';
  await page.fill('#mhpt-data', D);
  // IRSD = sqrt(x/n) - sqrt(y/m) with SE sqrt(1/(4n) + 1/(4m)): nothing is added to any count
  await page.selectOption('#mhpt-sm', 'IRSD'); await page.click('#mhpt-run');
  await expect(page.locator('#mhpt-studies-body tr')).toHaveCount(6);
  await expect(page.locator('#mhpt-studies-body')).not.toContainText('0.5 added');
  await expect(page.locator('#mhpt-notes')).not.toContainText('0.5 was added');
  // IRR and IRD do use the increment and say so
  await page.selectOption('#mhpt-sm', 'IRD'); await page.selectOption('#mhpt-scale', '1000'); await page.click('#mhpt-run');
  await expect(page.locator('#mhpt-studies-body tr').first()).toContainText('0.5 added');
  const het = page.locator('#mhpt-body tr').nth(3);
  await expect(het).toContainText('per 1 unit of person-time');
  await page.selectOption('#mhpt-scale', '1'); await page.click('#mhpt-run');
  await expect(het).toContainText('τ²'); await expect(het).not.toContainText('per 1 unit of person-time');
  await page.selectOption('#mhpt-sm', 'IRR'); await page.selectOption('#mhpt-method', 'Inverse');
  await page.fill('#mhpt-data', 'A, 0, 100, 6, 120'); await page.click('#mhpt-run');
  await expect(het).toContainText('Q 0.000 (df 0)');
});
