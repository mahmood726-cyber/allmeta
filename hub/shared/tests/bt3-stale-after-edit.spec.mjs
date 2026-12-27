import { test, expect } from '@playwright/test';
// Eleven pages kept the previous result on screen after an input was edited and said nothing until the run button was
// pressed. They now show the notice the other analysis pages use, and it goes away on the next run.
const PAGES = {
  'search-translator': 'Translate', 'pet-peese': 'Run', 'multi-outcome-ma': 'Fit multivariate REML', 'bayesian-mcmc': 'Run MCMC',
  'bayesian-nma': 'Fit', 'multi-outcome-nma': 'Fit multi-outcome NMA', 'living-rob-pool': 'Compute snapshot series',
  'sequential-ma': 'Compute boundaries', 'gosh-metareg': 'Compute', 'bma-tau-priors': 'Run BMA', 'nma-global-inconsistency': 'Fit & test',
};

// gosh-metareg runs by itself 50 ms after it has loaded; an edit made before that is part of that run, so wait for it.
const firstRun = (page, name) => (name === 'gosh-metareg' ? expect(page.locator('#m-b')).toHaveText(/\d/) : undefined);

for (const [name, label] of Object.entries(PAGES)) {
  test(`${name}: editing the data marks the result as out of date until the next run`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`/${name}/index.html`);
    await firstRun(page, name);
    const notice = page.locator('#analysis-stale'), run = page.locator('#btn-run');
    await run.click();
    await expect(run).toBeEnabled();
    await expect(notice).toBeHidden();
    const text = await page.locator('#src').inputValue();
    await page.locator('#src').fill(text.replace(/\n[^\n]*$/, ''));
    await expect(notice).toBeVisible();
    await expect(notice).toHaveText(`Results out of date — press ${label}`);
    await page.locator('#src').fill(text);
    await run.click();
    await expect(notice).toBeHidden();
    await page.locator('#src').fill('nonsense');                      // a refused run leaves no old result, so no notice
    await run.click();
    await expect(notice).toBeHidden();
    expect(errors).toEqual([]);
  });
}

test('gosh-metareg: a minimum size above the number of studies leaves no earlier result without the notice', async ({ page }) => {
  await page.goto('/gosh-metareg/index.html');
  await page.locator('#btn-run').click();
  await expect(page.locator('#m-b')).toHaveText(/\d/);
  await page.locator('#min-k').fill('500');
  await page.locator('#btn-run').click();
  await expect(page.locator('#m-n')).toContainText('No subsets meet the minimum size');
  for (const id of ['#m-b', '#m-sd', '#m-sign']) await expect(page.locator(id)).toHaveText('—');
  await expect(page.locator('#plot > *')).toHaveCount(0);
});

test('settings count as inputs too', async ({ page }) => {
  for (const [name, field, value] of [['bayesian-mcmc', '#iter', '4000'], ['living-rob-pool', '#f-delta', '0.3'], ['multi-outcome-nma', '#f-ref', 'B'], ['bayesian-nma', '#ref', 'B'], ['gosh-metareg', '#min-k', '5'], ['pet-peese', '#alpha', '0.05']]) {
    await page.goto(`/${name}/index.html`);
    await firstRun(page, name);
    await expect(page.locator('#analysis-stale')).toBeHidden();
    await page.locator(field).fill(value);
    await expect(page.locator('#analysis-stale'), `${name} ${field}`).toBeVisible();
  }
});
