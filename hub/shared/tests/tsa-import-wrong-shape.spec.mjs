// tsa: importing a JSON file that holds none of the page's fields must warn and change nothing
// (it used to switch the model to fixed effect without a word).
import { test, expect } from '@playwright/test';

for (const [name, body] of [['null', 'null'], ['a list', '[1,2,3]'], ['another tool', '{"foo": 1}'], ['empty object', '{}']]) {
  test(`import of ${name} is refused and nothing changes`, async ({ page }) => {
    await page.goto('/tsa/index.html');
    await page.locator('#f-model').selectOption('DL');
    const data = await page.locator('#f-data').inputValue();
    await page.locator('#file-import').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(body) });
    await expect(page.locator('body')).toContainText('not a saved TSA state');
    await expect(page.locator('#f-model')).toHaveValue('DL');
    await expect(page.locator('#f-data')).toHaveValue(data);
  });
}

test('a real saved state still imports', async ({ page }) => {
  await page.goto('/tsa/index.html');
  await page.locator('#file-import').setInputFiles({ name: 's.json', mimeType: 'application/json', buffer: Buffer.from('{"_schema":"tsa-v1","model":"DL","title":"Imported title"}') });
  await expect(page.locator('#f-title')).toHaveValue('Imported title');
  await expect(page.locator('#f-model')).toHaveValue('DL');
});
