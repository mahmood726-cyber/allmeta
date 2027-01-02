// cross-design: the interval under stated bias limits (#bias-limit), equal to shared/bias-bounds.js.
import { test, expect } from '@playwright/test';
const URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '') + '/cross-design/';

test('off until a limit is typed; then the engine result, checks and R script are shown', async ({ page }) => {
  await page.goto(URL);
  await expect(page.locator('#results tbody tr')).toHaveCount(3);
  await expect(page.locator('#bias-limit')).toBeEmpty();
  await page.getByLabel('Largest bias of an observational study').fill('0.2');
  const f = await page.evaluate(() => AlmBiasBounds.fit(window.__almLastCrossDesign().rows, { boundObs: 0.2 }));
  await expect(page.locator('#bl-ci')).toHaveText(f.lo.toFixed(3) + ', ' + f.hi.toFixed(3));
  await expect(page.locator('#bl-mu')).toHaveText(f.mu.toFixed(4));
  await expect(page.locator('#bias-limit')).toContainText('Trials alone');
  await expect(page.locator('#r-script')).toContainText('bound_obs <- 0.2');
});

test('a limit the data contradict is flagged; an unreadable one is refused by name', async ({ page }) => {
  await page.goto(URL);
  await page.locator('#src').fill('a, -0.3, 0.01, rct\nb, -0.3, 0.01, rct\nc, -1.5, 0.01, obs\nd, -1.5, 0.01, obs');
  await page.getByLabel('Largest bias of an observational study').fill('0.05');
  await expect(page.locator('#bias-limit')).toContainText('The data contradict these limits');
  await page.getByLabel('Largest bias of an observational study').fill('0,2');
  await expect(page.locator('#results tbody')).toContainText('bias limit');
  await expect(page.locator('#bias-limit')).toBeEmpty();
});

test('no sideways scroll at 390 px; boxes are labelled; ids are unique', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(URL);
  await page.getByLabel('Largest bias of an observational study').fill('0.2');
  await expect(page.locator('#bl-ci')).toBeVisible();
  const r = await page.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); return { w: document.documentElement.scrollWidth, dup: ids.filter((x, i) => ids.indexOf(x) !== i), un: [...document.querySelectorAll('input,textarea,select')].filter((e) => !e.labels?.length && !e.getAttribute('aria-label')).length }; });
  expect(r.dup).toEqual([]); expect(r.un).toBe(0); expect(r.w).toBeLessThanOrEqual(390);
});
