// The interpretation note must describe the scale the chart and table use (publication probability), not a gamma scale.
import {test, expect} from '@playwright/test';

test('copas interpretation note describes publication probability, not gamma', async ({page}) => {
  await page.goto('/copas/index.html');
  await page.locator('#btn-run').click();
  await expect(page.locator('#plot')).toContainText('Publication probability of largest-SE study');
  const note = (await page.locator('.note').filter({hasText: 'Interpretation:'}).innerText()).replace(/\s+/g, ' ');
  expect(note).not.toMatch(/γ\s*=\s*0 means no selection/);
  expect(note).not.toMatch(/Larger γ/);
  expect(note).toMatch(/publication probability of 1\b.*means no selection/i);
  expect(note).toMatch(/lower publication probabilit/i);
});
