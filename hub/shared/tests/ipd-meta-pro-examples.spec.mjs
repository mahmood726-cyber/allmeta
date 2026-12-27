// IPD-Meta-Pro: the built-in examples are simulated under real trial names.
import { test, expect } from '@playwright/test';

test('examples are the same patients at every load and are called simulated', async ({ page }) => {
  await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
  await page.waitForFunction(() => typeof loadExampleData === 'function' && typeof APP !== 'undefined');
  await expect(page.locator('#exampleDataNote')).toContainText('simulated patients');
  const got = await page.evaluate(() => {
    const messages = [], show = window.showNotification;
    window.showNotification = (m, ...rest) => { messages.push(String(m)); return show(m, ...rest); };
    const random = Math.random;
    const load = type => { loadExampleData(type); return JSON.stringify(APP.data); };
    const first = load('survival'), other = load('binary'), again = load('survival');
    return { same: first === again, differs: other !== first, patients: JSON.parse(first).length, restored: Math.random === random, messages };
  });
  expect(got.same).toBe(true);
  expect(got.differs).toBe(true);
  expect(got.patients).toBeGreaterThan(1000);
  expect(got.restored).toBe(true);
  expect(got.messages.filter(m => m.startsWith('Loaded')).every(m => m.includes('(simulated)'))).toBe(true);
});
