// HTA Pro: seven sidebar entries ("AI Interpretation", "Model Library" ...) had no section on the page; choosing one hid
// everything and left an empty screen.
import { test, expect } from '@playwright/test';

test('HTA: every live sidebar entry opens a section; entries without a page say so', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('hta_tutorial_seen', 'true'); localStorage.setItem('hta-tutorial-completed', 'true'); });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => !!window.app);
  await page.evaluate(() => window.app.loadDemoModel());
  const shown = () => page.evaluate(() => [...document.querySelectorAll('.content-section')].filter(s => s.offsetHeight > 0).map(s => s.id));
  const items = page.locator('.sidebar .nav-item');
  const n = await items.count();
  expect(n).toBeGreaterThan(30);
  let unavailable = 0;
  for (let i = 0; i < n; i++) {
    const item = items.nth(i);
    await item.evaluate(el => el.click());
    const visible = await shown();
    expect(visible.length, await item.innerText()).toBe(1);
    if (await item.getAttribute('aria-disabled') === 'true') {
      unavailable++;
      await expect(item).toHaveAttribute('title', /Not available/);
    } else {
      expect(visible[0]).toBe('section-' + await item.getAttribute('data-section'));
    }
  }
  expect(unavailable).toBe(7);
  // a request for a section that does not exist keeps the current one
  await page.evaluate(() => { window.showSection('summary'); window.showSection('model-library'); });
  expect(await shown()).toEqual(['section-summary']);
});
