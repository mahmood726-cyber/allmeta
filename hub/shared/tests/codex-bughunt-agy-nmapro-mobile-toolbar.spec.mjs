import { test, expect } from '@playwright/test';

// F8: at 390px the Study Data toolbar buttons were clipped off the card (overflow:hidden) with no scroll.
test('nma-pro-v8.0 Study Data toolbar buttons stay inside the card at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForSelector('#panel-data .card__header button');
  const res = await page.evaluate(() => {
    const card = document.querySelector('#panel-data .card');
    const cr = card.getBoundingClientRect();
    const btns = Array.from(card.querySelector('.card__header').querySelectorAll('button'))
      .filter(b => b.getBoundingClientRect().width > 0);
    return {
      n: btns.length,
      clipped: btns.filter(b => b.getBoundingClientRect().right > cr.right + 1).map(b => b.id || b.textContent.trim()),
    };
  });
  expect(res.n).toBeGreaterThanOrEqual(5);
  expect(res.clipped).toEqual([]);
});
