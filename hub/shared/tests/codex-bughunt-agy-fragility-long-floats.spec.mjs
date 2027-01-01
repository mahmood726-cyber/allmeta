import { test, expect } from '@playwright/test';

// F11: the three optional panels printed raw 16-17 digit floats (0.3951170568754532, 0.017653167185877467, ...)
// while the main table shows 3-5 digits. Displayed numbers are now 6 significant digits; the JSON export keeps full precision.
// a decimal token carrying more than 6 significant digits (leading zeros do not count)
const longTokens = (t) => (t.match(/\d+\.\d+/g) || []).filter((x) => x.replace('.', '').replace(/^0+/, '').length > 6);
const LONG = /\d\.\d{8,}/;
const PANELS = [
  ['Optional fragility sensitivity analysis', '#parity-run', '#parity-result', '#parity-export'],
  ['Optional interval and data handling sensitivity', '#b2-run', '#b2-result', '#b2-export'],
  ['Optional modification trajectory and heterogeneity', '#b3-run', '#b3-result', '#b3-export'],
];

for (const [title, run, out, exp] of PANELS) {
  test(`fragility "${title}" shows short numbers, exports full precision`, async ({ page }) => {
    await page.goto('/fragility/index.html');
    await expect(page.locator('#tbody tr')).toHaveCount(6);
    await page.locator('details').filter({ has: page.locator('summary', { hasText: title }) }).locator('summary').click();
    await page.locator(run).click();
    const shown = await page.locator(out).textContent();
    expect(shown).toMatch(/FI: 17/);
    expect(longTokens(shown)).toEqual([]);
    // the numbers are still right: pooled OR 0.395117 on the built-in example (panels 1 and 2) / tau2 0 (panel 3)
    if (out !== '#b3-result') expect(shown).toContain('Pooled: 0.395117 [0.257957, 0.605208]');
    else expect(shown).toContain('Original tau squared: 0;');
    // JSON export keeps the raw values
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator(exp).click()]);
    const json = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8');
    expect(json).toMatch(LONG);
  });
}
