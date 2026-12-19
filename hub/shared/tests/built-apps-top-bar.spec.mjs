/**
 * built-apps-top-bar.spec.mjs: the top bars of the three large self-contained apps.
 *
 * 1. living-meta and IPD-Meta-Pro keep their own bar at the top of the window, and the fixed "← allmeta" back link
 *    lay on it: over the logo and name (living-meta), over the start of the privacy notice and, once that is
 *    dismissed, over the logo (IPD-Meta-Pro). hub-back-link-clear.spec.mjs leaves these two files out.
 * 2. At 1280 px the header of IPD-Meta-Pro was 1700 px wide and that of TruthCert 1386 px, with the page's sideways
 *    scroll switched off: the last buttons (theme switch among them) could not be reached. The headers now wrap.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const LIVING = '/living-meta/living-meta-complete.html', IPD = '/IPD-Meta-Pro/ipd-meta-pro.html', TRUTH = '/Truthcert1/TruthCert-PairwisePro-v1.0-production.html';

async function open(page, path, viewport) {
  await page.setViewportSize(viewport);
  await page.goto(ALM_BASE_URL + path, { waitUntil: 'load' });
  await page.waitForSelector('header');
  await page.waitForTimeout(1500);   // both apps add header buttons after load
}
// Text that the back link covers (as hub-back-link-clear.spec.mjs).
const covered = (page) => page.evaluate(() => {
  const a = document.getElementById('hub-back');
  if (!a) return ['no #hub-back on the page'];
  const A = a.getBoundingClientRect(), hits = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = tw.nextNode())) {
    if (!n.nodeValue.trim() || a.contains(n.parentNode)) continue;
    const cs = getComputedStyle(n.parentElement);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const P = n.parentElement.getBoundingClientRect();
    if (P.width <= 1 || P.height <= 1) continue;   // text for screen readers only (clipped to 1 px)
    const rg = document.createRange(); rg.selectNodeContents(n);
    for (const R of rg.getClientRects()) {
      if (R.width && R.height && R.left < A.right && R.right > A.left && R.top < A.bottom - 0.5 && R.bottom > A.top + 0.5) { hits.push(n.nodeValue.trim().slice(0, 40)); break; }
    }
  }
  return hits;
});
// Controls of the header that end beyond the right edge of the window.
const beyond = (page) => page.evaluate(() => {
  const w = document.documentElement.clientWidth;
  return Array.from(document.querySelectorAll('header button, header a, header select'))
    .filter((e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))   // closed menus are not on show
    .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1; })
    .map((e) => (e.id || e.textContent.trim().slice(0, 20)) + ' ends at ' + Math.round(e.getBoundingClientRect().right));
});

for (const [name, viewport] of [['desktop 1280', { width: 1280, height: 900 }], ['phone 390', { width: 390, height: 844 }]]) {
  test(`living-meta: the back link covers no text (${name})`, async ({ page }) => {
    await open(page, LIVING, viewport);
    expect(await covered(page)).toEqual([]);
  });
  test(`IPD-Meta-Pro: the back link covers no text, with the privacy notice and after it is dismissed (${name})`, async ({ page }) => {
    await open(page, IPD, viewport);
    expect(await covered(page), 'with the privacy notice').toEqual([]);
    await page.getByRole('button', { name: 'I Understand' }).click();
    await page.waitForTimeout(300);
    expect(await covered(page), 'after the notice is dismissed').toEqual([]);
  });
}

test('IPD-Meta-Pro: every header control is inside a 1280 px window', async ({ page }) => {
  await open(page, IPD, { width: 1280, height: 900 });
  expect(await beyond(page)).toEqual([]);
});
test('TruthCert: every header control is inside a 1280 px window', async ({ page }) => {
  await open(page, TRUTH, { width: 1280, height: 900 });
  expect(await beyond(page)).toEqual([]);
});
