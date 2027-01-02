/* The R script of /bayesian-ma/ covered the plug-in result only. After "Run full Bayesian fit" it now repeats
 * that panel too: in base R everywhere, and with bayesmeta where R has that package. */
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const APP = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '') + '/bayesian-ma/';
const DATA = 'A, 0.10, 0.10\nB, 0.30, 0.12\nC, 0.35, 0.20\nD, 0.65, 0.15\nE, 0.45, 0.30';

async function open(page) {
  await page.goto(APP);
  await page.fill('#f-data', DATA);
  await page.locator('#bf-panel summary').click();
}
async function run(page, normal) {
  if (normal) await page.uncheck('#bf-flat');
  await page.click('#bf-run');
  await expect(page.locator('#bf-result')).toContainText('Marginal posterior summaries');
}
async function script(page) {
  const d = page.waitForEvent('download');
  await page.click('#btn-r-script');
  return readFile(await (await d).path(), 'utf8');
}
async function verify(page) {
  // an answer from an earlier press must not be read as this one's
  await page.evaluate(() => { document.getElementById('r-check-status').textContent = ''; });
  await page.click('#btn-r-webr');
  await expect(page.locator('#r-check-status')).toContainText(/R says|did not run|printed no/, { timeout: 180_000 });
  return page.locator('#r-check-status').textContent();
}

test('the script covers the panel only when it was run on the studies shown', async ({ page }) => {
  await open(page);
  expect(await script(page)).toContain('The full Bayesian panel had not been run on these studies');
  await run(page);
  const s = await script(page);
  expect(s).toContain('tau_prior <- list(type = "halfnormal", scale = 0.5)');
  expect(s).toContain('mu_prior <- c(NA_real_, NA_real_)');
  expect(s).toContain('bayesmeta::bayesmeta');
  // asking for the script must not clear the panel
  await expect(page.locator('#bf-result')).toContainText('Marginal posterior summaries');
  await page.fill('#f-data', DATA + '\nF, 0.2, 0.2');
  expect(await script(page)).toContain('The full Bayesian panel had not been run on these studies');
});

test('R in the browser repeats the panel, says what it left out, and finds a changed number', async ({ page }) => {
  test.setTimeout(400_000);
  await open(page);
  await run(page, true);
  expect(await verify(page)).toMatch(/R says: MATCH (\d+)\/\1$/);
  const out = await page.locator('#r-check-out').textContent();
  for (const line of ['tau median', 'mu 95% CrI lower', 'theta new SD', 'study 5 median', 'log BF for mu = 0', 'log marginal likelihood'])
    expect(out).toMatch(new RegExp(line + ' .* ok'));
  expect(out).toContain('bayesmeta is not installed, so the panel was NOT repeated with it');
  await page.evaluate(() => { window.BayesFull.last.pred.upper += 1e-4; });
  expect(await verify(page)).toMatch(/R says: MISMATCH/);
  expect(await page.locator('#r-check-out').textContent()).toMatch(/theta new 95% CrI upper .* DIFFERS/);
  // a new fit makes the earlier R answer out of date
  await run(page);
  await expect(page.locator('#r-check-status')).toHaveText('Analysis changed; verify again.');
});

test('a right panel gets MATCH: uniform bound that exp(log()) rounds up, and an SD of mu that exists; a missing mean is found', async ({ page }) => {
  test.setTimeout(400_000);
  await open(page);
  // exp(log(0.05)) > 0.05 in floating point, and the posterior of tau has its mass at that bound
  await page.selectOption('#bf-prior', 'uniform');
  await page.fill('#bf-upper', '0.05');
  await run(page, true);
  expect(await verify(page)).toMatch(/R says: MATCH (\d+)\/\1$/);
  // one study, half-Cauchy, normal effect prior: the SD of tau does not exist, the SD of mu does
  await page.fill('#f-data', 'Only, 0.3, 0.2');
  await page.selectOption('#bf-prior', 'halfcauchy');
  await page.click('#bf-run');
  expect(await verify(page)).toMatch(/R says: MATCH (\d+)\/\1$/);
  const out = await page.locator('#r-check-out').textContent();
  expect(out).toMatch(/tau SD does not exist for this prior, as the page says/);
  expect(out).toMatch(/mu SD .* ok/);
  // a page that leaves out a mean that exists is wrong
  await page.evaluate(() => { window.BayesFull.last.mu.mean = null; });
  expect(await verify(page)).toMatch(/R says: MISMATCH/);
  expect(await page.locator('#r-check-out').textContent()).toMatch(/mu mean .* DIFFERS/);
});

test('the R buttons do not empty the optional comparisons panel either', async ({ page }) => {
  await open(page);
  await page.locator('#b2-panel summary').click();
  await page.click('#b2-run');
  // The chart's download bar is added just after the chart is drawn; wait for it so that both readings include it.
  await page.waitForSelector('#b2-result .alm-xbar');
  const before = await page.locator('#b2-result').textContent();
  expect(before.length).toBeGreaterThan(20);
  expect(before).not.toContain('Inputs changed');
  await script(page);
  expect(await page.locator('#b2-result').textContent()).toBe(before);
});
