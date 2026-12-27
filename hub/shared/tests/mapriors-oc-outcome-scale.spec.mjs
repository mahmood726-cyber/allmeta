// mapriors, continuous endpoint: the operating-characteristics simulation must start at the historical mean and use
// the patient SD of the table, whatever the outcome's scale and however unequal the studies are.
// On main the control-mean slider stopped at -10..10 (historical mean -45 -> -10) and the SD was
// sqrt(mean(SD^2/n) * mean(n)): 191.3 for four studies that all have SD 88.
import { test, expect } from '@playwright/test';

async function derive(page, rows) {
  await page.goto('/mapriors/index.html');
  await page.selectOption('#endpointType', 'continuous');
  await page.setInputFiles('#csvFileInput', { name: 'c.csv', mimeType: 'text/csv',
    buffer: Buffer.from('study,mean,sd,n\n' + rows.map(r => r.join(',')).join('\n') + '\n') });
  await page.selectOption('#engineMode', 'quick');
  await page.click('#runBtn');
  await expect(page.locator('#results')).toBeVisible();
}
async function simulate(page) {
  await page.click('#ocRunBtn');
  const table = page.locator('#ocMetricsTable table');
  await expect(table).toBeVisible({ timeout: 60_000 });
  const cell = (row, col) => table.locator('tr', { hasText: row }).locator('td').nth(col).innerText().then(parseFloat);
  return { width: await cell('Mean CI Width', 2), biasMap: await cell('Bias', 1), title: await table.innerText() };
}
const SETS = [
  { name: 'CDAI-like change (SD 88)', sd: 88, mean: -44, rows: [['A', -52, 88, 74], ['B', -46, 88, 20], ['C', -38, 88, 600], ['D', -60, 88, 25]] },
  { name: 'small unit (SD 0.02)', sd: 0.02, mean: 0.3, rows: [['A', 0.301, 0.02, 200], ['B', 0.299, 0.02, 20], ['C', 0.3, 0.02, 40]] },
];
for (const s of SETS) {
  test(s.name + ': true control mean and SD come from the data', async ({ page }) => {
    test.setTimeout(120_000);
    await derive(page, s.rows);
    const mu = await page.evaluate(() => mapResult.mu);
    const shown = parseFloat(await page.locator('#ocTrueCtrlVal').innerText());
    expect(Math.abs(shown - mu)).toBeLessThan(0.1 * s.sd);
    const r = await simulate(page);
    // Known answer for 50 per arm and (practically) flat priors: 2 * 1.96 * SD * sqrt(2 / 50)
    const width = 2 * 1.959964 * s.sd * Math.sqrt(2 / 50);
    expect(Math.abs(r.width - width) / width).toBeLessThan(0.01);
    // The simulated controls agree with the historical controls, so borrowing adds no systematic error
    expect(Math.abs(r.biasMap)).toBeLessThan(0.1 * s.sd);
  });
}
test('UC example keeps its slider scale', async ({ page }) => {
  await derive(page, [['A', 5.2, 2.1, 121], ['B', 4.8, 2.3, 123], ['C', 5.5, 1.9, 149]]);
  await expect(page.locator('#ocTrueCtrlVal')).toHaveText('5.2');
  await expect(page.locator('#ocTrueEffVal')).toHaveText('-0.50');
});
// The unit used to be a power of ten only: SD 6 kept the unit 1, so the effect slider ended at 0.33 SD and the power curve at 0.25 SD.
for (const sd of [2.9, 6, 6.4, 30, 0.6]) {
  test(`SD ${sd}: the effect slider and the power curve reach half an SD`, async ({ page }) => {
    await derive(page, [['A', 21, sd, 80], ['B', 19, sd, 40], ['C', 22, sd, 150]]);
    const end = await page.locator('#ocTrueEff').evaluate(e => { e.value = e.max; e.dispatchEvent(new Event('input')); return parseFloat(document.getElementById('ocTrueEffVal').textContent); });
    expect(end / sd).toBeGreaterThanOrEqual(0.5);
    expect(end / sd).toBeLessThan(2.1);
    expect(await page.evaluate(() => 1.5 * ocScale()) / sd).toBeGreaterThan(0.45);
  });
}

test('editing the study table while a simulation runs cancels it; the run never mixes two settings', async ({ page }) => {
  test.setTimeout(120_000);
  await derive(page, SETS[0].rows);
  // the SD of a run is that of the table it started with
  const fixed = await page.evaluate(() => { const r = { ...mapResult, patientSD: ocPatientSD() }, one = () => runSingleSim(xoshiro128ss(1), false, 50, 50, -44, 0, r, 0.975, true).map.ciWidth;
    const a = one(), old = studies.map((s) => s.sd); studies.forEach((s) => { s.sd = 5; }); const b = one(); studies.forEach((s, i) => { s.sd = old[i]; }); return [a, b]; });
  expect(fixed[1]).toBe(fixed[0]);
  await page.fill('#ocNSim', '5000');
  await page.evaluate(() => { runOCSimulation(); const sd = [...document.querySelectorAll('#dataBody input')].find((i) => i.value === '88'); sd.value = '20'; sd.dispatchEvent(new Event('input', { bubbles: true })); sd.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect(page.locator('#ocStatus')).toHaveText(/^Simulation cancelled: the data or the settings changed/);
  expect(await page.locator('#ocMetricsTable table').count()).toBe(0);
});

test('a very small unit: interval width, estimate and MSE are not printed as 0.0000', async ({ page }) => {
  test.setTimeout(120_000);
  await derive(page, SETS[1].rows.map(([a, m, sd, n]) => [a, m * 1e-5, sd * 1e-5, n]));
  await page.click('#ocRunBtn'); const table = page.locator('#ocMetricsTable table'); await expect(table).toBeVisible({ timeout: 60_000 });
  const width = parseFloat(await table.locator('tr', { hasText: 'Mean CI Width' }).locator('td').nth(2).innerText()), want = 2 * 1.959964 * 2e-7 * Math.sqrt(2 / 50);
  expect(Math.abs(width - want) / want).toBeLessThan(0.02);
  expect(await table.innerText()).not.toMatch(/0\.0000\b/);
});
