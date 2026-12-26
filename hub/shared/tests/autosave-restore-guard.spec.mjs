// forest-plot / funnel-plot: a malformed autosave must not blank the inputs; the page falls back to its example
// and a valid autosave still restores.
import { test, expect } from '@playwright/test';

const sel = { 'forest-plot': '#f-scale', 'funnel-plot': '#f-center' };
const bad = {
  emptyObject: '{}',
  array: '[]',
  nullData: '{"data":null}',
  objectData: '{"data":{"a":1}}',
  badScale: '{"scale":"bogus","center":"bogus"}',
};

for (const [page_, key] of [['forest-plot', 'forest-plot-v1'], ['funnel-plot', 'funnel-plot-v1']]) {
  for (const [name, body] of Object.entries(bad)) {
    test(`${page_} autosave ${name}: example loads, inputs not blank`, async ({ page }) => {
      await page.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } } catch (e) {} }, [key, body]);
      await page.goto(`/${page_}/index.html`);
      await page.waitForTimeout(800);
      const data = await page.inputValue('#f-data');
      expect(data).not.toBe('');
      expect(data).not.toContain('[object Object]');
      expect(await page.inputValue(sel[page_])).not.toBe('');
    });
  }
  test(`${page_} valid autosave still restores`, async ({ page }) => {
    await page.addInitScript(([k]) => { try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, JSON.stringify({ data: 'A, 0.1, 0.1\nB, 0.2, 0.1\nC, 0.3, 0.2', title: 'Saved T' })); sessionStorage.setItem('seeded', '1'); } } catch (e) {} }, [key]);
    await page.goto(`/${page_}/index.html`);
    await page.waitForTimeout(800);
    await expect(page.locator('#f-title')).toHaveValue('Saved T');
    await expect(page.locator('#f-data')).toHaveValue(/A, 0.1, 0.1/);
  });
}
