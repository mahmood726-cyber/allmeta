// agy bug hunt F12: at 390 px five of the seven Study Data Entry toolbar buttons sat off-screen, clipped by .card{overflow:hidden}.
import { test, expect } from '@playwright/test';
const PAGE = '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
test('Study Data Entry toolbar buttons all stay inside the card at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PAGE);
  const r = await page.evaluate(() => {
    const card = document.querySelector('#panel-data .card');
    const cr = card.getBoundingClientRect();
    const btns = [...card.querySelectorAll('.card__header button')].filter(b => b.offsetParent);
    return { n: btns.length, out: btns.filter(b => { const x = b.getBoundingClientRect(); return x.left < cr.left - 1 || x.right > cr.right + 1; }).map(b => b.textContent.trim()) };
  });
  expect(r.n).toBeGreaterThanOrEqual(7);
  expect(r.out).toEqual([]);
});
