// Bughunt r5 (L): the Method finder showed folder names ("rare-events-glmm →", "dta-sroc →") as the link text of
// its recommendations, and said "80+ apps" when the hub lists 137. Links must carry the hub's page names.
import { test, expect } from '@playwright/test';
test('finder recommendations use the hub page names, not folder slugs', async ({ page }) => {
  await page.goto('/finder/');
  await page.getByRole('button', { name: /Rare events with zero cells/ }).click();
  const links = page.locator('a.reco-link');
  await expect(links.first()).toBeVisible();
  const texts = (await links.allTextContents()).map(t => t.replace(/\s*→\s*$/, '').trim());
  expect(texts.length).toBeGreaterThan(0);
  for (const t of texts) expect(t, 'raw folder name as link text').not.toMatch(/^[a-z0-9]+(-[a-z0-9]+)+$/);
  const names = await page.evaluate(() => window.HTML_APPS_PROJECTS.map(p => p.name));
  for (const t of texts) expect(names).toContain(t);
});
test('finder does not claim "80+ apps"', async ({ page }) => {
  await page.goto('/finder/');
  await expect(page.locator('body')).not.toContainText('80+ apps');
});
