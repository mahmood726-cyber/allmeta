// Round 4 / G: AMSTAR-2 "CRITICAL" badge was red text on the same red fill (1.0:1) - invisible - in both colour schemes.
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
for (const scheme of ['light', 'dark']) {
  test(`amstar-2: CRITICAL badge text differs from its fill (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`${BASE}/amstar-2/index.html`);
    const badge = page.locator('.item .text .critical').first();
    await expect(badge).toBeVisible();
    const c = await badge.evaluate((el) => {
      const p = (s) => s.match(/[\d.]+/g).map(Number);
      const L = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const s = getComputedStyle(el); const a = L(p(s.color)), b = L(p(s.backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    expect(c).toBeGreaterThanOrEqual(4.5);
  });
}
