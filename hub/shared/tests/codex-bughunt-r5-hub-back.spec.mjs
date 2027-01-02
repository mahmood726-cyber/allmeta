// Bughunt r5 (L): six pages had no way back to the hub (no "← Ahmadmeta" link): analyse-my-data (the front door),
// gsdesign, mapriors, reverse-bayes, review-checker, review-dashboard. The link must exist, lead to the hub root,
// be visible and cover no text, at 1280 and 390 px.
import { test, expect } from '@playwright/test';
const PAGES = ['analyse-my-data', 'gsdesign', 'mapriors', 'reverse-bayes', 'review-checker', 'review-dashboard'];
for (const [name, vp] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
  for (const p of PAGES) {
    test(`${p} has a clear back link to the hub (${name})`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: vp });
      const page = await ctx.newPage();
      await page.goto('/' + p + '/index.html', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(400);
      const a = page.locator('#hub-back');
      await expect(a).toHaveCount(1);
      await expect(a).toBeVisible();
      expect(await a.getAttribute('href')).toMatch(/^\.\.\/(index\.html)?$/);
      const hits = await page.evaluate(() => {
        const a = document.getElementById('hub-back'); const A = a.getBoundingClientRect(); const hits = [];
        const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
        while ((n = tw.nextNode())) {
          if (!n.nodeValue.trim() || a.contains(n.parentNode)) continue;
          const cs = getComputedStyle(n.parentElement);
          if (cs.visibility === 'hidden' || cs.display === 'none' || n.parentElement.closest('script,style,noscript,template')) continue;
          const rg = document.createRange(); rg.selectNodeContents(n);
          for (const R of rg.getClientRects()) if (R.width && R.height && R.left < A.right && R.right > A.left && R.top < A.bottom - 0.5 && R.bottom > A.top + 0.5) { hits.push(n.nodeValue.trim().slice(0, 40)); break; }
        }
        return hits;
      });
      expect(hits).toEqual([]);
      await ctx.close();
    });
  }
}
