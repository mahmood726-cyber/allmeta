// Round 4 (H): "Clear all" must empty the study box and a reload must stay empty.
// copas and multilevel-ma ignored the empty snapshot the shared Clear all passes, so nothing was cleared;
// gosh and pubbias-tests emptied the box but left the example in the address, so a reload or a copied link brought it back.
import { test, expect } from '@playwright/test';
async function clearAll(page) {
  await page.getByRole('button', { name: 'Clear all' }).first().click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
}
for (const [dir, box] of [['copas', '#src'], ['multilevel-ma', '#src'], ['gosh', '#src'], ['pubbias-tests', '#src']]) {
  test(`${dir}: Clear all empties the input and a reload stays empty`, async ({ page }) => {
    await page.goto(new URL(`/${dir}/index.html`, test.info().project.use.baseURL).href);
    await expect(page.locator(box)).not.toHaveValue('');
    await clearAll(page);
    await expect(page.locator(box)).toHaveValue('');
    await page.waitForTimeout(500);
    // The address must not keep the cleared studies: a link copied now, or a reload, would bring them back.
    const src = await page.evaluate(() => {
      const h = location.hash.replace(/^#/, '');
      if (!h) return '';
      try { return String(JSON.parse(decodeURIComponent(escape(atob(h)))).src || ''); } catch (e) { return 'unreadable'; }
    });
    expect(src).toBe('');
  });
}
