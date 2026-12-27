import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Sensitivity analysis with fixed selection weights" panel of pubbias-tests (Vevea and Woods 2005): what a user
// sees equals R (pubbias-tests/validate/fixed-weights-reference.json: metafor::selmodel with every delta fixed and a
// direct maximisation of the same log-likelihood), results clear when the input changes, the main table is untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'pubbias-tests', 'validate', 'fixed-weights-reference.json'), 'utf8'));
const opt = (set, scenario, alt, ee = false) => ref.opt.find((o) => o.set === set && o.scenario === scenario && o.alt === alt && o.ee === ee);
test.beforeEach(async ({ page }) => { await page.goto('/pubbias-tests/index.html'); });
const run = (page) => page.getByRole('button', { name: 'Run sensitivity analysis', exact: true });
const value = async (page, row, key) => Number(await page.locator(`#fixw-table tr[data-row="${row}"] td[data-key="${key}"]`).getAttribute('data-value'));
const load = async (page, set) => { const d = ref.data[set]; await page.fill('#src', d.yi.map((y, i) => `${y}, ${Math.sqrt(d.vi[i])}`).join('\n')); };

test('keyboard user runs the four Vevea and Woods sets on the page example', async ({ page }) => {
  await expect(page.locator('#fixw-status')).toHaveText('Not calculated.');
  await expect(page.locator('#fixw-csv')).toBeDisabled();
  const mainBefore = await page.locator('#body').innerHTML();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#fixw-table tbody tr')).toHaveCount(5);
  const expected = await page.evaluate(() => {
    const rows = window.__almPubBiasEngine.analysisSet(false, document.getElementById('src').value).rows;
    const S = AlmFixedWeights.sensitivity(rows.map((r) => r.te), rows.map((r) => r.se * r.se), AlmFixedWeights.vwScenarios(), {});
    return { k: rows.length, mu0: S.unadjusted.mu, mus: S.rows.map((r) => r.mu), ses: S.rows.map((r) => r.se) };
  });
  expect(await value(page, 'unadjusted', 'mu')).toBe(expected.mu0);
  for (const [q, id] of ['mod1', 'sev1', 'mod2', 'sev2'].entries()) { expect(await value(page, id, 'mu')).toBe(expected.mus[q]); expect(await value(page, id, 'se')).toBe(expected.ses[q]); }
  await expect(page.locator('#fixw-status')).toContainText(`Fitted 4 selection models with fixed weights to ${expected.k} studies: mean ${expected.mu0.toFixed(4)} without selection`);
  await expect(page.locator('#fixw-reading')).toContainText('The weights are assumptions, not estimates');
  await expect(page.locator('#fixw-weights tbody tr')).toHaveCount(14);
  await expect(page.locator('#fixw-plot .fixw-curve')).toHaveCount(4);
  await expect(page.locator('#fixw-rcall')).toContainText('delta = c(1, 0.99, 0.95, 0.8, 0.75, 0.65, 0.6, 0.55, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5))');
  await expect(page.locator('#fixw-rcall')).toContainText('res <- rma(yi, vi, method = "ML")');
  expect(await page.locator('#body').innerHTML()).toBe(mainBefore);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#fixw-csv').click()]);
  expect(download.suggestedFilename()).toBe('fixed-selection-weights.csv');
  const lines = (await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'))).trim().split(/\r?\n/);
  expect(lines).toHaveLength(6);
  expect(lines[0].startsWith('scenario,model,alternative,k,mu,se,')).toBe(true);
  expect(Number(lines[2].split(',')[4])).toBe(expected.mus[0]);
  // a new study clears the result
  await page.fill('#src', (await page.inputValue('#src')) + '\n0.6, 0.3');
  await expect(page.locator('#fixw-out')).toBeEmpty();
  await expect(page.locator('#fixw-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#fixw-csv')).toBeDisabled();
});

test('BCG vaccine data equal R under every Vevea and Woods set, both directions and both models', async ({ page }) => {
  await load(page, 'bcg');
  for (const [alt, model] of [['greater', 'RE'], ['less', 'RE'], ['less', 'EE']]) {
    await page.selectOption('#fixw-alt', alt); await page.selectOption('#fixw-model', model);
    await run(page).click();
    for (const id of ['mod1', 'sev1', 'mod2', 'sev2']) {
      const o = opt('bcg', id, alt, model === 'EE');
      expect(Math.abs(await value(page, id, 'mu') - o.mu)).toBeLessThan(1e-6);
      expect(Math.abs(await value(page, id, 'logLik') - o.ll)).toBeLessThan(1e-7);
      expect(Math.abs(await value(page, id, 'se') / o.se - 1)).toBeLessThan(1e-5);
      if (model === 'RE') expect(Math.abs(await value(page, id, 'tau2') / o.tau2 - 1)).toBeLessThan(1e-5);
    }
    await expect(page.locator('#fixw-table thead th')).toHaveCount(model === 'RE' ? 10 : 8);
    if (alt === 'less') await expect(page.locator('#fixw-rcall')).toContainText('alternative = "less"');
    if (model === 'EE') await expect(page.locator('#fixw-rcall')).toContainText('method = "EE"');
  }
});

test('own cut-points and weights, two-sided p-values; weights matter only through their ratios', async ({ page }) => {
  await load(page, 'hackshaw1998');
  await page.selectOption('#fixw-set', 'custom');
  await expect(page.locator('#fixw-custom')).toBeVisible();
  await page.selectOption('#fixw-alt', 'two.sided');
  await run(page).click();
  const o = opt('hackshaw1998', 'three', 'two.sided');
  await expect(page.locator('#fixw-table tbody tr')).toHaveCount(2);
  const mu = await value(page, 'custom', 'mu');
  expect(Math.abs(mu - o.mu)).toBeLessThan(1e-6);
  expect(Math.abs(await value(page, 'custom', 'logLik') - o.ll)).toBeLessThan(1e-7);
  await expect(page.locator('#fixw-rcall')).toContainText('alternative = "two.sided"');
  await expect(page.locator('#fixw-rcall')).toContainText('steps = c(0.025, 0.5, 1)');
  await page.fill('#fixw-delta', '0.5, 0.35, 0.2');
  await expect(page.locator('#fixw-out')).toBeEmpty();
  await run(page).click();
  expect(Math.abs(await value(page, 'custom', 'mu') - mu)).toBeLessThan(1e-10);
  // metafor would fit another model for these numbers (it uses 1 for the first weight): the page says so and its R code divides
  await expect(page.locator('#fixw-notes')).toContainText("selmodel() uses 1 for the first weight whatever is passed");
  await expect(page.locator('#fixw-rcall')).toContainText('delta = c(1, 0.7, 0.4)');
});

test('refusals name the reason and show no numbers', async ({ page }) => {
  await page.selectOption('#fixw-alt', 'two.sided');
  await run(page).click();
  await expect(page.locator('#fixw-status')).toContainText('Not calculated: The Vevea and Woods weights are defined for one-sided p-values.');
  await expect(page.locator('#fixw-status')).toHaveClass(/fixw-refused/);
  await expect(page.locator('#fixw-out')).toBeEmpty();
  await page.selectOption('#fixw-alt', 'greater'); await page.selectOption('#fixw-set', 'custom');
  await page.fill('#fixw-delta', '1, 0.5');
  await run(page).click();
  await expect(page.locator('#fixw-status')).toHaveText('Not calculated: There are 3 p-value intervals (the last one ends at 1) but 2 weights. Give one weight for each interval.');
  await page.fill('#fixw-delta', '1, 0,5, 0.2');
  await run(page).click();
  await expect(page.locator('#fixw-status')).toContainText('but 4 weights');
  await page.fill('#fixw-steps', '0.5, 0.025'); await page.fill('#fixw-delta', '1, 0.7, 0.4');
  await run(page).click();
  await expect(page.locator('#fixw-status')).toContainText('Cut-points must be in increasing order');
  await page.fill('#fixw-steps', '0.025'); await page.fill('#fixw-delta', '0, 1');
  await run(page).click();
  await expect(page.locator('#fixw-status')).toContainText('in an interval with weight 0');
  await expect(page.locator('#fixw-csv')).toBeDisabled();
  await page.fill('#fixw-delta', '1, 0.5'); await page.fill('#fixw-level', '95');
  await run(page).click();
  await expect(page.locator('#fixw-status')).toContainText('The confidence level must be a number from 0.5 to below 1');
  await page.fill('#fixw-level', '0.9'); await page.fill('#src', '0.4, 0.1');
  await run(page).click();
  await expect(page.locator('#fixw-status')).toContainText('Not calculated:');
  await expect(page.locator('#fixw-out')).toBeEmpty();
});
