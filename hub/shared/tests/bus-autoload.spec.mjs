// "Open in" links carry ?fromBus=1. The target page must load the shared studies by itself; before this fix the
// studies only appeared after pressing the page's own "Shared" button (found while writing the F use case).
import { test, expect } from '@playwright/test';

const PAGES = ['forest-plot', 'funnel-plot', 'heterogeneity', 'influence', 'meta-regression'];
const STUDIES = [{ label: 'Alpha 2001', est: -0.5, se: 0.2 }, { label: 'Beta 2003', est: -0.3, se: 0.15 }, { label: 'Gamma 2005', est: -0.7, se: 0.3 }, { label: 'Delta 2007', est: -0.1, se: 0.25 }];

async function seedBus(page) {
  await page.goto('/analyse-my-data/index.html');
  const ok = await page.evaluate((s) => window.MaStudies.write(s), STUDIES);
  expect(ok).toBeTruthy();
}
async function textareaHas(page, text) {
  return page.evaluate((t) => Array.from(document.querySelectorAll('textarea')).some(x => x.value.includes(t)), text);
}

for (const p of PAGES) {
  test(`${p}: studies from the bus load by themselves with ?fromBus=1`, async ({ page }) => {
    await seedBus(page);
    await page.goto(`/${p}/index.html?fromBus=1`);
    await expect.poll(() => textareaHas(page, 'Gamma 2005'), { timeout: 5000 }).toBe(true);
  });
}

test('without ?fromBus=1 a page does not pull the bus by itself', async ({ page }) => {
  await seedBus(page);
  await page.goto('/forest-plot/index.html');
  await page.waitForTimeout(600);
  expect(await textareaHas(page, 'Gamma 2005')).toBe(false);
});

test('an empty bus with ?fromBus=1 leaves the page alone and raises no script error', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/analyse-my-data/index.html');
  await page.evaluate(() => window.MaStudies.clear && window.MaStudies.clear());
  await page.goto('/forest-plot/index.html?fromBus=1');
  await page.waitForTimeout(600);
  expect(await textareaHas(page, 'Gamma 2005')).toBe(false);
  expect(errors).toEqual([]);
});
