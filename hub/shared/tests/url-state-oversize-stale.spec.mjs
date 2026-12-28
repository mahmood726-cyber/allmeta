// A shared link must never open a different dataset from the one on screen: when the state grows past
// the URL limit the earlier, smaller hash is removed instead of being left in the address bar.
import { test, expect } from '@playwright/test';

for (const [page_, run] of [['meta-regression', /^Run analysis/], ['multilevel-ma', /^(Run|Fit)/]]) {
  test(`${page_}: oversize data leaves no stale link hash`, async ({ page }) => {
    await page.goto(`/${page_}/index.html`);
    await page.waitForTimeout(800);
    const btn = page.getByRole('button', { name: run }).first();
    await btn.click();
    await page.waitForTimeout(800);
    expect(page.url().split('#')[1] || '').not.toBe('');   // example state is in the link
    const rows = [];
    for (let i = 0; i < 400; i++) rows.push(`Study ${i}, ${(Math.sin(i) * 0.3).toFixed(3)}, ${(0.1 + ((i * 7) % 11) / 100).toFixed(3)}`);
    await page.locator('textarea').first().evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, rows.join('\n'));
    await btn.click();
    await page.waitForTimeout(1500);
    expect(page.url().split('#')[1] || '').toBe('');
  });
}

test('the earlier, shareable state stays in history when an oversized one drops the hash', async ({ page }) => {
  await page.goto('/meta-regression/index.html');
  const seen = await page.evaluate(async () => {
    window.alm.urlState.write({ a: 1 });
    const small = location.hash;
    window.alm.urlState.write({ a: 'x'.repeat(9000) }, { dropStaleOnOversize: true });
    const dropped = location.hash;
    await new Promise(resolve => {
      addEventListener('popstate', resolve, { once: true });
      history.back();
    });
    return { small, dropped, back: location.hash };
  });
  expect(seen.small.length).toBeGreaterThan(1);
  expect(seen.dropped).toBe('');
  expect(seen.back).toBe(seen.small);
});
