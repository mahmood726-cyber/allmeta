// The hub's front door and the worked example: BCG trials from data to forest plot and methods text, beside metafor's published numbers.
import { test, expect } from '@playwright/test';

test('hub leads with Analyse my data and a worked example; the tool groups start closed', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('.route-primary')).toHaveAttribute('href', './analyse-my-data/');
  await expect(page.locator('.route-example')).toHaveAttribute('href', /example=binary-bcg&tour=1/);
  await page.waitForSelector('details.group-section');
  expect(await page.locator('details.group-section[open]').count()).toBe(0);
  await page.fill('#search-input', 'forest');
  await expect(page.locator('.project-card:visible').first()).toBeVisible();
});

test('worked example loads, draws the forest plot, writes methods and matches the published metafor numbers', async ({ page }) => {
  await page.goto('/analyse-my-data/?example=binary-bcg&tour=1');
  await expect(page.locator('#tour')).toBeVisible();
  await expect(page.locator('#forest-figure svg')).toBeVisible();
  await expect(page.locator('#methods')).not.toBeEmpty();
  const cells = await page.locator('#tour tbody tr').evaluateAll(rows => rows.map(r => [...r.children].map(c => c.textContent)));
  expect(cells).toEqual([['Pooled log risk ratio', '-0.7145', '-0.7145'], ['Between-study variance (tau-squared)', '0.3132', '0.3132'], ['I-squared (%)', '92.2', '92.2']]);
  await page.locator('#data').fill('study,yi,sei\nA,0.1,0.2\nB,0.2,0.2');
  await expect(page.locator('#tour')).toBeHidden();
});
