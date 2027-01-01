import { test, expect } from '@playwright/test';

// plus-adapter keeps an off-screen aria-hidden clone of the page in a closed shadow root.
// Tab must never land in it.
test('limit-ma: Tab order never enters the off-screen reference clone', async ({ page }) => {
  await page.goto('/limit-ma/index.html');
  await page.waitForTimeout(600);
  const hostInfo = await page.evaluate(() => {
    const hosts = [...document.body.children].filter(n => n.getAttribute('aria-hidden') === 'true' && n.style.left === '-100000px');
    return { count: hosts.length, inert: hosts.map(h => h.inert) };
  });
  expect(hostInfo.count).toBe(1);
  await page.evaluate(() => {
    const all = [...document.querySelectorAll('a,button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])')]
      .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= 0 && getComputedStyle(el).visibility !== 'hidden'; });
    all[all.length - 1].focus();
  });
  const hits = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    hits.push(await page.evaluate(() => { const a = document.activeElement; return a.getAttribute('aria-hidden') === 'true' && a.getBoundingClientRect().left < -1000; }));
  }
  expect(hits.filter(Boolean).length).toBe(0);
});
