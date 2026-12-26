// funnel-plot Import JSON: a file that is not a funnel-plot export must not change the inputs, and must say so.
import { test, expect } from '@playwright/test';

const files = {
  unrelated: '{"hello":"world"}',
  nullData: '{"data":null}',
  array: '[1,2,3]',
  wrongType: '{"data":{"a":1},"title":[1]}',
};

for (const [name, body] of Object.entries(files)) {
  test(`import ${name}: inputs kept and a warning shown`, async ({ page }) => {
    await page.goto('/funnel-plot/index.html');
    await page.waitForTimeout(800);
    const before = await page.inputValue('#f-data');
    expect(before.length).toBeGreaterThan(50);
    await page.setInputFiles('#file-import', { name: `${name}.json`, mimeType: 'application/json', buffer: Buffer.from(body) });
    await expect(page.locator('.toast-item.toast-warn')).toContainText(/not a funnel-plot export/i);
    expect(await page.inputValue('#f-data')).toBe(before);
  });
}

test('import of a real export still restores the inputs', async ({ page }) => {
  await page.goto('/funnel-plot/index.html');
  await page.waitForTimeout(800);
  await page.setInputFiles('#file-import', { name: 'ok.json', mimeType: 'application/json', buffer: Buffer.from('{"data":"A, 0.1, 0.1\\nB, 0.2, 0.1\\nC, 0.3, 0.2","title":"T"}') });
  await expect(page.locator('#f-title')).toHaveValue('T');
  await expect(page.locator('#f-data')).toHaveValue(/A, 0.1, 0.1/);
});
