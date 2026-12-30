// registry-survival, competing risks: the default reconstruction censors everybody at the end of follow-up, so all posted
// competing events were placed there and the "competing-risks-correct" CIF was 1-KM itself (0.495 and 0.495, "+0.000",
// "+-0.000") in the page's own example with 55 and 48 competing events. It must be called a bound, not a correction.
import { test, expect } from '@playwright/test';

const run = async (page, trial) => { await page.fill('#f-trial', JSON.stringify(trial)); await page.click('#btn-run'); };

test('competing events placed after the last event give a bound, not an estimate', async ({ page }) => {
  await page.goto('/registry-survival/index.html');
  await page.click('#btn-ex-cr');
  // Without the posted numbers at risk nothing shows when patients left, so the engine can only place the competing events at the end.
  const trial = JSON.parse(await page.inputValue('#f-trial'));
  trial.arms.forEach(a => { delete a.number_at_risk; delete a.nar_points; });
  await run(page, trial);
  const cif = page.locator('#cif');
  await expect(cif.locator('tr', { hasText: 'Drug' })).toContainText('at most 0.495');
  await expect(cif.locator('tr', { hasText: 'Placebo' })).toContainText('not estimable');
  await expect(cif).not.toContainText('+-0.000');
  await expect(cif).toContainText('the times of the 55 competing events are not posted');
});

test('the competing-risks example posts numbers at risk, which show when patients left: an estimate, not a bound', async ({ page }) => {
  await page.goto('/registry-survival/index.html');
  await page.click('#btn-ex-cr');
  await page.click('#btn-run');
  const row = page.locator('#cif tr', { hasText: 'Drug' });
  await expect(row).toContainText(/\+0\.0[1-9]\d/);
  await expect(row).not.toContainText('at most');
  await expect(page.locator('#cif')).not.toContainText('are not posted');
});

test('competing events spread between the events keep the estimate', async ({ page }) => {
  await page.goto('/registry-survival/index.html');
  // No total of events and an at-risk table that shows losses during follow-up: censored rows, and so competing events, are spread.
  const arm = (id, role, S, n) => ({ arm_id: id, label: id, role, N: 200, competing_events: 30, follow_up_max: 16,
    km_points: S.map((s, i) => ({ t: 4 * i, S: s })), nar_points: n.map((v, i) => ({ t: 4 * i, n: v })) });
  await run(page, { nct_id: 'X', time_unit: 'months', arms: [
    arm('Active', 'experimental', [1, 0.9, 0.8, 0.7, 0.6], [200, 160, 125, 95, 70]),
    arm('Control', 'comparator', [1, 0.85, 0.7, 0.58, 0.48], [200, 150, 110, 80, 55])] });
  const row = page.locator('#cif tr', { hasText: 'Active' });
  await expect(row).toContainText(/\+0\.0[1-9]\d/);
  await expect(row).not.toContainText('at most');
});
