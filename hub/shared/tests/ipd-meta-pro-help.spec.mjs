// IPD-Meta-Pro: the "?" buttons on the cards.
import { test, expect } from '@playwright/test';

test('every card help button opens a real help text', async ({ page }) => {
  await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
  await page.waitForFunction(() => document.querySelectorAll('.help-btn').length > 0);
  const texts = await page.evaluate(() => [...document.querySelectorAll('.help-btn')].map(button => {
    button.click();
    const modal = [...document.querySelectorAll('.modal-overlay')].at(-1);
    const text = modal.textContent.replace(/\s+/g, ' ');
    modal.remove();
    return text;
  }));
  expect(texts.length).toBeGreaterThanOrEqual(3);
  expect(texts.filter(t => t.includes('Help content for'))).toEqual([]);
  expect(texts.some(t => t.includes('Data Import Guide'))).toBe(true);
});
