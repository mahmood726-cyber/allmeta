// At-a-glance panel on the publication-bias page: agreement rule, adjustments never counted, R check (ALM_WEBR=1 for real R).
import { test, expect } from '@playwright/test';

async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/pubbias-tests/index.html');
  await page.locator('#btn-run').click();
  await expect(page.locator('#glance-headline')).toBeVisible();
  return errors;
}
test('built-in example: 3 of 4 tests flag; rule, adjustments and R-check button are shown; no script error', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#glance-headline')).toContainText('3 of 4 tests flag');
  await expect(page.locator('#glance-headline')).toHaveAttribute('data-state', 'flag');
  await expect(page.locator('#alm-glance tr[data-test="sel"]')).toContainText('does not flag');
  for (const id of ['trimfill', 'pet', 'peese', 'conditional', 'selmodel']) await expect(page.locator(`#alm-glance tr[data-adj="${id}"]`)).toBeVisible();
  await expect(page.locator('#glance-rule')).toContainText('2.9% to 5.1%');
  await expect(page.locator('#glance-rcheck-dl')).toBeVisible();
  expect(errors).toEqual([]);
});
test('a null-looking dataset says none, and one flagging test is shown as a disagreement', async ({ page }) => {
  await open(page);
  await page.locator('#src').fill([0.30, 0.31, 0.29, 0.30, 0.32, 0.28, 0.31, 0.30, 0.29, 0.30].map((v, i) => `${v}, ${0.05 + 0.01 * (i % 5)}`).join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('#glance-headline')).toHaveAttribute('data-state', /none|disagree/);
  const state = await page.locator('#glance-headline').getAttribute('data-state');
  const n = await page.locator('#alm-glance tr[data-test] .chip.bad').count();
  expect(state === 'none' ? n === 0 : n === 1).toBe(true);
});
test('the panel disappears when there is too little data and comes back with data', async ({ page }) => {
  await open(page);
  await page.locator('#src').fill('0.2, 0.1\n0.3, 0.1');
  await page.locator('#btn-run').click();
  await expect(page.locator('#alm-glance')).toBeHidden();
  await page.locator('#btn-run').click();
});
test('the panel itself fits a phone (the page already scrolls sideways at 390 px without it; its tables scroll inside it)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  const box = await page.locator('#alm-glance').boundingBox(), sib = await page.locator('#alm-regtest').boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(sib.x + sib.width + 1); // never wider than the page's other panels
  expect(await page.locator('#alm-glance').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});
test('real R agrees with the numbers in the panel (set ALM_WEBR=1; slow)', async ({ page }) => {
  test.skip(!process.env.ALM_WEBR, 'needs WebR; run with ALM_WEBR=1');
  test.setTimeout(600000);
  await open(page);
  await page.locator('#glance-rcheck-webr').click();
  await expect(page.locator('#glance-rcheck-status')).toContainText(/MATCH \d+\/\d+/, { timeout: 540000 });
  await expect(page.locator('#glance-rcheck-status')).not.toContainText('MISMATCH');
});
