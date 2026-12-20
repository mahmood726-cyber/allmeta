import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Informative prior for the heterogeneity" panel of the tau-priors page: what a user sees equals R (bayesmeta's Turner and
// Rhodes priors, and the posterior by an independent quadrature in base R; unit/b6-bma-empirical-priors-r.test.mjs checks the
// module on every reference case), and it never touches the model-averaging results above it.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'bma-tau-priors', 'validate', 'empirical-priors-reference.json'), 'utf8'));
const nn = (x) => (x === null ? NaN : x === 'Inf' ? Infinity : x);
const rel = (a, b) => { a = nn(a); b = nn(b); return a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300); };
const fit = (set, prior) => ref.fits.find((f) => f.set === set && f.prior === prior);
const text = (f) => f.y.map((y, i) => `S${i + 1}, ${y}, ${f.v[i]}`).join('\n');
const cell = async (page, key) => (await page.locator(`#emp-body td[data-key="${key}"]`).getAttribute('data-value')).split(' ').map((x) => (x === 'Infinity' ? Infinity : Number(x)));
async function compare(page, f) {
  for (const q of ['mu', 'tau', 'theta']) {
    const o = f.own[q];
    expect(rel((await cell(page, q + '.mean'))[0], o.mean), `${f.set} ${f.prior} ${q} mean`).toBeLessThan(1e-8);
    expect(rel((await cell(page, q + '.sd'))[0], o.sd), `${f.set} ${f.prior} ${q} sd`).toBeLessThan(1e-7);
    expect(rel((await cell(page, q + '.median'))[0], o.q[1]), `${f.set} ${f.prior} ${q} median`).toBeLessThan(1e-8);
    const c = await cell(page, q + '.central'); expect(Math.max(rel(c[0], o.q[0]), rel(c[1], o.q[2])), `${f.set} ${f.prior} ${q} central`).toBeLessThan(1e-8);
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/bma-tau-priors/index.html');
  await expect(page.locator('#per-model tr').first()).toBeVisible();
});

test('keyboard user: page example with the general Turner prior equals R; the averaged results above are untouched', async ({ page }) => {
  const before = await page.locator('#summary-card').innerHTML(), rowsBefore = await page.locator('#per-model').innerHTML();
  await expect(page.locator('#emp-status')).toHaveText('Not calculated.');
  await expect(page.locator('#emp-csv')).toBeDisabled();
  await expect(page.locator('#emp-prior')).toHaveAttribute('data-location', '-2.56');
  await expect(page.locator('#emp-prior')).toHaveAttribute('data-scale', '1.74');
  await page.locator('#emp-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#emp-status')).toHaveText('Calculated for 5 studies.');
  await compare(page, fit('page default (5 trials)', 'turner.marginal'));
  await expect(page.locator('#emp-r')).toContainText('prior <- TurnerEtAlPrior()');
  await expect(page.locator('#emp-r')).toContainText('bayesmeta(y = y, sigma = sigma, tau.prior = dprior)');
  expect(await page.locator('#summary-card').innerHTML()).toBe(before); expect(await page.locator('#per-model').innerHTML()).toBe(rowsBefore);
  await expect(page.locator('#emp-csv')).toBeEnabled();
});

test('reference data sets and settings through the page: Turner and Rhodes priors, equal to the R quadrature', async ({ page }) => {
  test.setTimeout(120000);
  const cases = [['dat.bcg (log OR, k = 13)', 'turner.mortality'], ['very heterogeneous, k = 4', 'turner.pain'], ['three studies, one outlier', 'turner.morbidity'],
    ['dat.normand1999 (SMD, k = 9)', 'rhodes.marginal'], ['small variances', 'rhodes.obstetric.respiratory'], ['large scale (mmHg)', 'rhodes.resource.cancer'], ['two studies, conflicting', 'rhodes.mental']];
  for (const [set, prior] of cases) {
    const f = fit(set, prior); expect(f, `${set} ${prior}`).toBeTruthy();
    const a = [].concat(f.args || []);
    await page.fill('#src', text(f));
    await page.selectOption('#emp-source', f.family);
    await page.selectOption('#emp-outcome', a.length ? a[0] : '');
    if (a.length) { await page.selectOption('#emp-c1', a[1]); await page.selectOption('#emp-c2', a[2]); if (a[3]) await page.selectOption('#emp-area', a[3]); }
    await expect(page.locator('#emp-prior')).toHaveAttribute('data-location', String(Number((f['par.tau'][0] * 2).toFixed(2))));
    await page.click('#emp-run');
    await expect(page.locator('#emp-status')).toHaveText(`Calculated for ${f.y.length} studies.`);
    await compare(page, f);
  }
  // two studies with the log-t prior: no standard deviation exists, and the page says so
  await expect(page.locator('#emp-body td[data-key="mu.sd"]')).toHaveText('—');
  await expect(page.locator('#emp-notes')).toContainText('no finite variance');
});

test('the Rhodes cell printed as -3.85: note, implied value on request, R code follows', async ({ page }) => {
  await page.selectOption('#emp-source', 'rhodes'); await page.selectOption('#emp-outcome', 'mental health outcome');
  await expect(page.locator('#emp-implied-wrap')).toBeHidden();
  await page.selectOption('#emp-c1', 'non-pharmacological');
  await expect(page.locator('#emp-prior')).toHaveAttribute('data-location', '-3.85');
  await expect(page.locator('#emp-prior-notes')).toContainText('printed as t(-3.85, 1.93^2, 5)');
  await expect(page.locator('#emp-implied-wrap')).toBeVisible();
  await page.click('#emp-run');
  const tight = (await cell(page, 'tau.median'))[0];
  await expect(page.locator('#emp-r')).toContainText('RhodesEtAlPrior("mental health outcome", "non-pharmacological", "placebo / control", area = "other")');
  // bayesmeta's default tolerance stops inside integrate() with these log-t priors, so the R code loosens it
  await expect(page.locator('#emp-r')).toContainText('bayesmeta(y = y, sigma = sigma, tau.prior = dprior, rel.tol.integrate = 1e-5)');
  await page.getByLabel('Use the implied value').check();
  await expect(page.locator('#emp-out')).toBeEmpty();
  await expect(page.locator('#emp-prior')).toHaveAttribute('data-location', '-2.85');
  await page.click('#emp-run');
  expect((await cell(page, 'tau.median'))[0]).toBeGreaterThan(tight);
  await expect(page.locator('#emp-r')).toContainText('dt((log(tau) - (-1.425)) / 0.965, df = 5, log = TRUE)');
  await page.selectOption('#emp-area', 'respiratory');
  await expect(page.locator('#emp-implied-wrap')).toBeHidden();
  await expect(page.locator('#emp-prior-notes')).toContainText('advise caution');
});

test('changed input or option clears the result; refusals give a reason; CSV carries the analysis', async ({ page }) => {
  await page.selectOption('#emp-outcome', 'pain');
  await expect(page.locator('#emp-prior')).toHaveAttribute('data-location', '-1.83');
  await page.click('#emp-run');
  await expect(page.locator('#emp-body tr')).toHaveCount(3);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV for this prior' }).click()]);
  expect(download.suggestedFilename()).toBe('heterogeneity-prior.csv');
  const csv = readFileSync(await download.path(), 'utf8');
  expect(csv.split('\n')[0]).toBe('quantity,mean,sd,median,central_lower,central_upper,shortest_lower,shortest_upper');
  expect(csv).toContain('prior_tau2_location,-1.83'); expect(csv).toContain('outcome: pain; comparison: pharmacological vs. placebo / control');
  await page.selectOption('#emp-level', '0.9');
  await expect(page.locator('#emp-out')).toBeEmpty();
  await expect(page.locator('#emp-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#emp-csv')).toBeDisabled();
  await page.click('#emp-run');
  await expect(page.locator('#emp-table thead')).toContainText('90% interval');
  await page.fill('#src', (await page.locator('#src').inputValue()) + '\nTrial 6, -0.3, 0.02');
  await expect(page.locator('#emp-out')).toBeEmpty();
  await page.selectOption('#emp-c1', 'placebo / control');
  await expect(page.locator('#emp-prior')).toContainText('No prior for this choice');
  await page.click('#emp-run');
  await expect(page.locator('#emp-status')).toContainText('Not calculated: Placebo or control against placebo or control');
  await page.selectOption('#emp-c1', 'pharmacological');
  await page.fill('#src', 'A, 0.2, 0.01\nB, 0,3, 0.02, 9');
  await page.click('#emp-run');
  await expect(page.locator('#emp-status')).toContainText('Not calculated: line 2 of the input');
  await page.fill('#src', 'A, 0.2, 0.01');
  await page.click('#emp-run');
  await expect(page.locator('#emp-status')).toHaveText('Not calculated: At least two studies are needed.');
});

test('panel controls are not saved by autosave and have accessible names', async ({ page }) => {
  await page.selectOption('#emp-source', 'rhodes'); await page.selectOption('#emp-level', '0.99');
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.locator('#emp-source')).toHaveValue('turner');
  await expect(page.locator('#emp-level')).toHaveValue('0.95');
  for (const name of ['Effect measure of the studies', 'Type of outcome', 'First intervention', 'Second intervention (comparator)', 'Medical area (Rhodes only)', 'Probability of the intervals'])
    await expect(page.getByLabel(name, { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Informative prior for the heterogeneity/ })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#emp-run');
  await expect(page.locator('#emp-table')).toBeVisible();
  const w = await page.evaluate(() => [document.getElementById('alm-emp').getBoundingClientRect().right, document.querySelector('main section.panel').getBoundingClientRect().right]);
  expect(w[0]).toBeLessThanOrEqual(w[1] + 1);
});

test('the result and the R code follow the chosen level; Load from bus clears an old result', async ({ page }) => {
  await page.selectOption('#emp-level', '0.9');
  await page.click('#emp-run');
  await expect(page.locator('#emp-table')).toBeVisible();
  const r = await page.locator('#emp-r').textContent();
  expect(r).toContain('c(0.05, 0.95)');
  expect(r).not.toContain('c(0.025, 0.975)');
  await page.evaluate(() => { window.MaStudies.write([{ label: 'A', est: 0.5, se: 0.1 }, { label: 'B', est: 0.3, se: 0.2 }, { label: 'C', est: 0.4, se: 0.15 }]); });
  await page.click('#btn-bus-load');
  await expect(page.locator('#emp-table')).toHaveCount(0);
  await expect(page.locator('#emp-status')).toContainText('Not calculated');
  await expect(page.locator('#emp-csv')).toBeDisabled();
});
