// living-meta: opening a project must make it the current one. On main nothing ever did, so "Verify history" always
// answered "Open a project...", the g s / g e / g a shortcuts did nothing, and a project card ignored the keyboard.
import { test, expect } from '@playwright/test';

// The header button works once the page has opened its database, which can be after the load event.
const newProject = (page) => expect(async () => {
  if (!await page.locator('#project-name').isVisible()) await page.getByRole('button', { name: 'New Project' }).first().click({ timeout: 2_000 });
  await expect(page.locator('#project-name')).toBeVisible({ timeout: 1_000 });
}).toPass({ timeout: 60_000 });

test('a project opens from the keyboard and becomes the current project', async ({ page }) => {
  await page.goto('/living-meta/living-meta-complete.html');
  await newProject(page);
  await page.fill('#project-name', 'Keyboard review');
  await page.getByRole('button', { name: 'Create Project' }).click();
  const card = page.getByRole('button', { name: 'Open project Keyboard review' });
  await card.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/project\/[^/]+\/search$/);
});

test('the opened project can be verified and reached by the shortcuts, also after a reload', async ({ page }) => {
  await page.goto('/living-meta/living-meta-complete.html');
  await newProject(page);
  await page.fill('#project-name', 'Shortcut review');
  await page.getByRole('button', { name: 'Create Project' }).click();
  await page.getByRole('button', { name: 'Open project Shortcut review' }).click();
  await expect(page.getByRole('heading', { name: 'Search Studies' })).toBeVisible();
  await page.click('#verify-provenance-btn');
  await expect(page.locator('#sync-status')).toContainText('no recorded updates yet for this project');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('g'); await page.keyboard.press('a');
  await expect(page).toHaveURL(/#\/project\/[^/]+\/analysis$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Meta-Analysis', exact: true })).toBeVisible();
  await page.click('#verify-provenance-btn');
  await expect(page.locator('#sync-status')).toContainText('no recorded updates yet for this project');
});
