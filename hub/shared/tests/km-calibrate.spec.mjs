// K-M reconstructor: "Match the reported total events" (no at-risk table + total). A simulated trial: N = 500, 297 events, curve read monthly.
import { test, expect } from '@playwright/test';
const CURVE = "0, 1.0000\n1, 0.9700\n2, 0.9560\n3, 0.9240\n4, 0.9080\n5, 0.8700\n6, 0.8460\n7, 0.8120\n8, 0.7860\n9, 0.7780\n10, 0.7640\n11, 0.7520\n12, 0.7340\n13, 0.7180\n14, 0.7060\n15, 0.6920\n16, 0.6740\n17, 0.6560\n18, 0.6480\n19, 0.6260\n20, 0.6200\n21, 0.5960\n22, 0.5760\n23, 0.5620\n24, 0.5400\n25, 0.5240\n26, 0.5100\n27, 0.5020\n28, 0.4880\n29, 0.4840\n30, 0.4740\n31, 0.4660\n32, 0.4520\n33, 0.4360\n34, 0.4320\n35, 0.4160\n36, 0.4060";

async function enter(page, calibrate) {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/km-reconstructor/index.html');
  await page.fill('#curve', CURVE); await page.fill('#risk', '0, 500'); await page.fill('#tot-events', '297');
  if (calibrate) await page.check('#km-calibrate');
  await page.click('#btn-run');
  return errors;
}
test('off by default: the plain IPDfromKM result misses the reported 297 events by more than 5%', async ({ page }) => {
  const errors = await enter(page, false);
  const ev = Number(await page.locator('#c-ev').textContent());
  expect(Math.abs(ev - 297) / 297).toBeGreaterThan(0.05);
  await expect(page.locator('#km-cal-note')).toBeHidden();
  expect(errors).toEqual([]);
});
test('switched on: 297 events, the note names the R call, and the R script carries the matching tot.events', async ({ page }) => {
  const errors = await enter(page, true);
  await expect(page.locator('#c-ev')).toHaveText('297');
  await expect(page.locator('#km-cal-note')).toContainText('Calibrated to the reported total: 297 reconstructed events for 297 reported');
  await expect(page.locator('#km-cal-note')).toContainText('tot.events = ');
  const st = await page.evaluate(() => ({ tot: window.__almKmLast.totEvents, rep: window.__almKmLast.reportedTotEvents, cal: window.__almKmLast.calibration }));
  expect(st.rep).toBe(297); expect(st.cal.matched).toBe(true); expect(st.tot).toBe(st.cal.effectiveTot); expect(st.tot).toBeLessThanOrEqual(500); expect(st.tot).toBeGreaterThanOrEqual(297); // N - censored assumed (here no dropout: 0 censored before the end, so 500)
  const script = await page.evaluate(() => window.AlmKmRVerify.buildScript(window.__almKmLast));
  expect(script).toContain('totEvents <- ' + st.tot); expect(script).toContain('calibrated: reported total 297');
  expect(errors).toEqual([]);
});
test('with a several-row at-risk table the option does nothing', async ({ page }) => {
  await page.goto('/km-reconstructor/index.html');
  await page.fill('#curve', CURVE); await page.fill('#risk', '0, 500\n12, 340\n24, 260\n36, 190'); await page.fill('#tot-events', '297');
  await page.check('#km-calibrate'); await page.click('#btn-run');
  await expect(page.locator('#km-cal-note')).toBeHidden();
});

test('the tier note carries the simulation error band, for an at-risk table and for N only', async ({ page }) => {
  await page.goto('/km-reconstructor/index.html');
  await page.fill('#curve', CURVE); await page.fill('#risk', '0, 500\n12, 340\n24, 260\n36, 190'); await page.click('#btn-run');
  const withNar = await page.locator('#km-bands').textContent();
  expect(withNar).toContain('with an at-risk table the hazard ratio was typically off by');
  await page.fill('#risk', '0, 500'); await page.click('#btn-run');
  expect(await page.locator('#km-bands').textContent()).toContain('with only the starting N');
  expect(await page.locator('#km-bands').textContent()).not.toBe(withNar);
});
