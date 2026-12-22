import { test, expect } from '@playwright/test';
// The "Influence of single studies" panel (#alm-mldiag): what a user sees equals the R reference
// (multilevel-ma/validate/diag-reference.json: metafor cooks.distance / dfbetas / rstudent with cluster = study,
// and the same quantities from exact fits; unit test multilevel-study-influence-r.test.mjs covers all of it).
test.beforeEach(async ({ page }) => { await page.goto('/multilevel-ma/index.html'); });
const val = async (loc) => Number(await loc.getAttribute('data-value'));
const run = (page) => page.getByRole('button', { name: 'Calculate study influence', exact: true });

test('CE ML does not flag an imprecise study after finding the narrow likelihood maximum', async ({ page }) => {
  await page.locator('#src').fill('4,79,80\n6,0.83,0.14832396974191325\n6,4.8,15.811388300841896\n6,0.28,2.0976176963403033\n7,0.37,0.02683281572999748');
  await page.locator('#mldiag-rho').fill('0');
  await page.selectOption('#mldiag-model', 'CE');
  await page.selectOption('#mldiag-method', 'ML');
  await run(page).click();
  await expect(page.locator('#mldiag-body tr')).toHaveCount(3);
  const row = page.locator('#mldiag-body tr[data-study="4"]');
  // Independent base-R reference recorded in multilevel-che-precision-range.test.mjs.
  expect(Math.abs(await val(row.locator('td[data-key="cook"]')) - 4.3741579805009751e-6)).toBeLessThan(1e-6);
  expect(Math.abs(await val(row.locator('td[data-key="dfbetas"]')) - 0.0020921664754203905)).toBeLessThan(1e-6);
  await expect(row.locator('td[data-key="flags"]')).toHaveText('');
});

test('keyboard user gets one row per study for the example; the page tables above do not change', async ({ page }) => {
  await expect(page.locator('#mldiag-body tr')).toHaveCount(0);
  await expect(page.locator('#mldiag-csv')).toBeDisabled();
  const before = await page.locator('#summary').innerHTML();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#mldiag-status')).toHaveText('Calculated: 6 studies left out in turn (REML, assumed correlation 0, k = 13 effect sizes).');
  await expect(page.locator('#mldiag-body tr')).toHaveCount(6);
  const shares = await page.locator('#mldiag-body td[data-key="hat"]').evaluateAll((c) => c.map((x) => Number(x.dataset.value)));
  expect(Math.abs(shares.reduce((a, b) => a + b, 0) - 1)).toBeLessThan(1e-12);
  expect(await page.locator('#summary').innerHTML()).toBe(before);
  await expect(page.locator('#mldiag-rcode')).toContainText('cooks.distance(res, cluster = study)');
  await expect(page.locator('#mldiag-rcode')).toContainText('rstudent(res, cluster = study)$cluster');
  await expect(page.locator('#mldiag-warn')).toContainText('With all 6 studies the estimate is');
});

test('dat.konstantopoulos2011 typed into the box gives the values of the R reference and flags district 71', async ({ page }) => {
  const f = await page.evaluate(async () => {
    const j = await (await fetch('validate/diag-reference.json')).json(), s = j.sets.konstantopoulos2011;
    document.getElementById('src').value = s.study.map((c, i) => c + ', ' + s.yi[i] + ', ' + Math.sqrt(s.vi[i])).join('\n');
    return j.fits.find((x) => x.set === 'konstantopoulos2011' && x.rho === 0 && x.model === 'CHE' && x.method === 'REML');
  });
  await run(page).click();
  await expect(page.locator('#mldiag-body tr')).toHaveCount(11);
  for (let j = 0; j < f.ids.length; j++) {
    const row = page.locator(`#mldiag-body tr[data-study="${f.ids[j]}"]`);
    expect(Math.abs(await val(row.locator('td[data-key="mu"]')) - f.exact.muDel[j])).toBeLessThan(1e-9);
    expect(Math.abs(await val(row.locator('td[data-key="cook"]')) - f.exact.cook[j])).toBeLessThan(1e-9);
    expect(Math.abs(await val(row.locator('td[data-key="dfbetas"]')) - f.exact.dfbetas[j])).toBeLessThan(1e-9);
    expect(Math.abs(await val(row.locator('td[data-key="X2"]')) - f.exact.X2[j])).toBeLessThan(1e-8);
    expect(Math.abs(await val(row.locator('td[data-key="hat"]')) - f.exact.hat[j])).toBeLessThan(1e-10);
    // the shipped metafor functions (default optimiser) agree to their stopping distance
    expect(Math.abs(await val(row.locator('td[data-key="cook"]')) - f.shipped.cook[j])).toBeLessThan(1e-4);
    expect(Math.abs(await val(row.locator('td[data-key="X2"]')) - f.shipped.X2[j])).toBeLessThan(1e-3);
  }
  await expect(page.locator('#mldiag-body tr[data-study="71"] td[data-key="flags"]')).toContainText('distance above 0.455');
  await expect(page.locator('#mldiag-body tr[data-study="71"] td[data-key="flags"]')).toContainText('outlier test significant');
  await expect(page.locator('#mldiag-body tr[data-study="11"] td[data-key="flags"]')).toHaveText('');
  await expect(page.locator('#mldiag-warn')).toContainText('Flagged: 71, 108.');
});

test('options and data changes clear the result; bad input is refused in words', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#mldiag-body tr')).toHaveCount(6);
  await page.selectOption('#mldiag-method', 'ML');
  await expect(page.locator('#mldiag-body tr')).toHaveCount(0);
  await expect(page.locator('#mldiag-status')).toHaveText('Not calculated for the current input.');
  for (const [rho, msg] of [['0,6', 'decimal point'], ['1', 'at least 0 and below 1'], ['x', 'must be a number']]) {
    await page.locator('#mldiag-rho').fill(rho); await run(page).click();
    await expect(page.locator('#mldiag-status')).toContainText(msg);
    await expect(page.locator('#mldiag-body tr')).toHaveCount(0);
  }
  await page.locator('#mldiag-rho').fill('0.6'); await run(page).click();
  await expect(page.locator('#mldiag-status')).toContainText('assumed correlation 0.6');
  await page.locator('#src').fill('A; 0,35; 0,12\nA; 0,28; 0,11\nB; 0,18; 0,09\nB; 0,22; 0,10');
  await run(page).click();
  await expect(page.locator('#mldiag-status')).toContainText('contains a semicolon or a tab');
});

test('studies that cannot be left out are named, not given numbers; CSV download', async ({ page }) => {
  // without study 1 every remaining study has one effect size: only the sum of the variances is determined
  await page.locator('#src').fill('1, 0.3, 0.1\n1, 0.2, 0.1\n1, 0.25, 0.12\n2, 0.5, 0.2\n3, 0.4, 0.1\n4, 0.1, 0.1');
  await run(page).click();
  await expect(page.locator('#mldiag-body tr')).toHaveCount(4);
  await expect(page.locator('#mldiag-body tr[data-study="1"] td[data-key="cook"]')).toHaveAttribute('data-value', /\d/);
  await expect(page.locator('#mldiag-body tr[data-study="1"] td[data-key="dfbetas"]')).toHaveText('not available');
  await expect(page.locator('#mldiag-body tr[data-study="1"] td[data-key="p"]')).toHaveText('not available');
  await expect(page.locator('#mldiag-body tr[data-study="2"] td[data-key="dfbetas"]')).toHaveAttribute('data-value', /\d/);
  await expect(page.locator('#mldiag-warn')).toContainText('Study 1: Without this study every study has one effect size');
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#mldiag-csv').click()]);
  expect(d.suggestedFilename()).toBe('multilevel-study-influence.csv');
  const text = (await (await import('node:fs/promises')).readFile(await d.path(), 'utf8')).trim().split('\r\n');
  expect(text.length).toBe(5);
  expect(text[0].startsWith('study,effect_sizes,weight_share,estimate_without')).toBe(true);
  expect(text[1]).toContain('only the sum of the two variances is determined');
  // two studies: neither can be left out
  await page.locator('#src').fill('1, 0.3, 0.1\n1, 0.2, 0.1\n1, 0.25, 0.12\n2, 0.5, 0.2\n2, 0.4, 0.1');
  await run(page).click();
  await expect(page.locator('#mldiag-body td[data-key="error"]')).toHaveCount(2);
  await expect(page.locator('#mldiag-warn')).toContainText('Not estimable without: 1, 2.');
});

test('the panel inputs are not written into the page autosave', async ({ page }) => {
  await page.locator('#mldiag-rho').fill('0.37');
  await page.waitForTimeout(800);
  const stored = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
  expect(stored).not.toContain('0.37');
});
