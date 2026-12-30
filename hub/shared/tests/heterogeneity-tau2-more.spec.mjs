import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "More tau^2 estimators" panel of the heterogeneity page (HSk, PMM, DLIT, SJIT, GENQ, GENQM): what a user sees
// equals metafor::rma() (heterogeneity/validate/tau2-more-reference.json), the frozen output never changes, and
// stale results are cleared.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'heterogeneity', 'validate', 'tau2-more-reference.json'), 'utf8'));
const fit = (set, method, weights = '', control = 'tight') => ref.fits.find((f) => f.set === set && f.method === method && f.weights === weights && f.control === control);
const load = async (page, set) => {
  const s = ref.sets.find((q) => q.set === set);
  await page.fill('#f-data', s.yi.map((y, i) => `Trial ${i + 1}, ${y}, ${Math.sqrt(s.vi[i])}`).join('\n'));
  await page.click('#btn-run');
  await expect(page.locator('#stats-wrap .stat').first()).toBeVisible();
};
const value = async (page, method, key) => Number(await page.locator(`#t2m-body tr[data-method="${method}"] td[data-key="${key}"]`).getAttribute('data-value'));
const close = (a, b, tol) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol * Math.max(1e-12, Math.abs(b)));
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/heterogeneity/index.html');
  await load(page, 'bcg');
});

test('keyboard user gets six rows equal to rma(); frozen output and the CI panel unchanged; R code and CSV offered', async ({ page }) => {
  await expect(page.locator('#t2m-body tr')).toHaveCount(0);
  await expect(page.locator('#t2m-csv')).toBeDisabled();
  const before = await page.locator('#stats-wrap').innerHTML();
  const run = page.getByRole('button', { name: 'Compute more τ² estimators', exact: true });
  await run.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#t2m-body tr[data-method]')).toHaveCount(6);
  await expect(page.locator('#t2m-status')).toHaveText('Six more τ² estimators computed for 13 studies.');
  for (const [m, w] of [['HSk', ''], ['PMM', ''], ['GENQ', 'invse'], ['GENQM', 'invse']]) {
    const f = fit('bcg', m, w), tol = m === 'GENQM' || m === 'PMM' ? 1e-7 : 1e-9;   // the entered SEs are squared again: 1e-9 at best
    close(await value(page, m, 'tau2'), f.tau2, tol); close(await value(page, m, 'se'), f['se.tau2'], tol);
    close(await value(page, m, 'I2'), f.I2, tol); close(await value(page, m, 'H2'), f.H2, tol); close(await value(page, m, 'estimate'), f.beta, tol);
    const ci = (await page.locator(`#t2m-body tr[data-method="${m}"] td[data-key="ci"]`).getAttribute('data-value')).split(' ').map(Number);
    close(ci[0], f['ci.lb'], tol); close(ci[1], f['ci.ub'], tol);
  }
  // the iterated estimators: the tau^2 column uses the variance-scaled stopping tolerance; the limit beside it is Paule-Mandel
  for (const m of ['DLIT', 'SJIT']) {
    close(await value(page, m, 'tau2'), fit('bcg', m, '', 'tight').tau2, 1e-6);
    close(await value(page, m, 'limit'), fit('bcg', 'PM').tau2, 1e-7);
    await expect(page.locator(`#t2m-body tr[data-method="${m}"] td[data-key="limit"]`)).toContainText(/Stops after \d+ iterations/);
  }
  await expect(page.locator('#t2m-body tr[data-method="GENQ"] th')).toHaveText('GENQ (1/SE)');
  await expect(page.locator('#t2m-body tr[data-method="GENQ"] td[data-key="notes"]')).toContainText('weighted by the same weights');
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(before);
  await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(0);
  await expect(page.locator('#t2m-rcall')).toContainText('rma(yi, vi, weights = 1/sqrt(vi), method = "GENQM", control = list(tol = 1e-12))');
  const region = page.getByRole('region', { name: 'More tau squared estimators' });
  await region.focus(); await expect(region).toBeFocused();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#t2m-csv').click()]);
  expect(download.suggestedFilename()).toBe('tau2-more-estimators.csv');
  const lines = (await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'))).trim().split(/\r?\n/);
  expect(lines[0]).toBe('method,weights,tau2,se_tau2,tau,I2_percent,H2,estimate,se,ci_lower,ci_upper,limit_of_iteration,iterations,r_call,notes');
  expect(lines).toHaveLength(1 + 6 + 13);
  close(Number(lines[1].split(',')[2]), fit('bcg', 'HSk').tau2, 1e-9);
});

test('other weights: GENQ with equal weights is the page\'s HE and with 1/variance its DL; results clear on any change', async ({ page }) => {
  const run = page.getByRole('button', { name: 'Compute more τ² estimators', exact: true });
  await run.click();
  await expect(page.locator('#t2m-body tr[data-method]')).toHaveCount(6);
  await page.selectOption('#t2m-weights', 'unit');
  await expect(page.locator('#t2m-body tr')).toHaveCount(0); await expect(page.locator('#t2m-csv')).toBeDisabled();
  await run.click();
  close(await value(page, 'GENQ', 'tau2'), fit('bcg', 'HE').tau2, 1e-9);
  close(await value(page, 'GENQM', 'tau2'), fit('bcg', 'GENQM', 'unit').tau2, 1e-7);
  await page.selectOption('#t2m-weights', 'invvar'); await run.click();
  close(await value(page, 'GENQ', 'tau2'), fit('bcg', 'DL').tau2, 1e-9);
  close(await value(page, 'GENQM', 'tau2'), fit('bcg', 'GENQM', 'invvar').tau2, 1e-7);
  // editing the data clears the rows
  await page.locator('#f-data').press('End'); await page.locator('#f-data').type('\nTrial 14, 0.1, 0.3');
  await expect(page.locator('#t2m-body tr')).toHaveCount(0);
  await run.click();                                  // the page re-analyses as the data are typed
  await expect(page.locator('#t2m-status')).toHaveText('Six more τ² estimators computed for 14 studies.');
});

test('homogeneous data: every estimator is 0 except what R prints for SJIT, with the limit 0 beside it; the search limit of R is said', async ({ page }) => {
  await load(page, 'homogeneous');
  const run = page.getByRole('button', { name: 'Compute more τ² estimators', exact: true });
  await run.click();
  for (const m of ['HSk', 'PMM', 'DLIT', 'GENQ', 'GENQM']) expect(await value(page, m, 'tau2')).toBe(0);
  const sj = await value(page, 'SJIT', 'tau2');
  expect(sj).toBeGreaterThan(0); close(sj, fit('homogeneous', 'SJIT', '', 'default').tau2, 1e-6);
  expect(await value(page, 'SJIT', 'limit')).toBe(0);
  await load(page, 'outlier.large'); await run.click();
  await expect(page.locator('#t2m-body tr[data-method="PMM"] td[data-key="notes"]')).toContainText('rma() searches tau² only up to 100 for these data and stops with an error');
  close(await value(page, 'PMM', 'tau2'), fit('outlier.large', 'PMM').tau2, 1e-7);
});

test('a GENQM refusal for the work limit offers "Calculate anyway" which finishes with the value of metafor, in a worker', async ({ page }) => {
  test.setTimeout(120_000);
  await load(page, 'sim14');
  await page.locator('#t2m-weights').selectOption('unit');
  await page.click('#t2m-run');
  const row = page.locator('#t2m-body tr[data-method="GENQM"]');
  await expect(row).toContainText("work limit");
  const btn = row.getByRole('button', { name: /Calculate anyway/ });
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(row.locator('td[data-key="tau2"]')).toBeVisible({ timeout: 90_000 });
  close(await value(page, 'GENQM', 'tau2'), fit('sim14', 'GENQM', 'unit').tau2, 1e-6);
  await expect(page.locator('#t2m-status')).toContainText('Calculated');
  // the note on metafor's default tolerance names the sim14 difference, so a plain-R comparison is not a surprise
  await expect(page.locator('#t2m-hint')).toContainText('0.0180244');
  await expect(page.locator('#t2m-hint')).toContainText('0.018037');
});

test('cycling DLIT is not computed and the panel does not promise convergence', async ({ page }) => {
  const yi = [-0.8, -0.6, -0.7, -0.5], vi = [0.1, 0.1, 0.001, 0.0001];
  await page.fill('#f-data', yi.map((y, i) => `Trial ${i + 1}, ${y}, ${Math.sqrt(vi[i])}`).join('\n'));
  await page.click('#btn-run');
  await page.getByRole('button', { name: 'Compute more τ² estimators', exact: true }).click();
  const row = page.locator('#t2m-body tr[data-method="DLIT"]');
  await expect(row.locator('[data-key="refused"]')).toContainText(/Not computed: .*did not converge/);
  await expect(row.locator('[data-key="tau2"], [data-key="limit"]')).toHaveCount(0);
  await expect(page.locator('#t2m-hint')).toContainText('DLIT can cycle');
  await expect(page.locator('#t2m-hint')).not.toContainText('the limit of both iterations');
  await expect(page.locator('#t2m-rcall')).not.toContainText('goes to the limit');
});
