// tsa: importing a JSON file that holds none of the page's fields must warn and change nothing
// (it used to switch the model to fixed effect without a word).
import { test, expect } from '@playwright/test';

for (const [name, body] of [['null', 'null'], ['a list', '[1,2,3]'], ['another tool', '{"foo": 1}'], ['empty object', '{}'],
  ['null data', '{"data":null}'], ['wrong value types', '{"data":{"a":1},"title":[1]}']]) {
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

test('a file without study data or a model does not switch the model', async ({ page }) => {
  await page.goto('/tsa/index.html');
  await page.locator('#f-model').selectOption('DL');
  await page.locator('#file-import').setInputFiles({ name: 't.json', mimeType: 'application/json', buffer: Buffer.from('{"title":"Only a title"}') });
  await expect(page.locator('#f-title')).toHaveValue('Only a title');
  await expect(page.locator('#f-model')).toHaveValue('DL');
});

test('an old saved state (study data, no model field) is still read as fixed effect', async ({ page }) => {
  await page.goto('/tsa/index.html');
  await page.locator('#f-model').selectOption('DL');
  await page.locator('#file-import').setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from('{"data":"A, 0.1, 0.1\\nB, 0.2, 0.1"}') });
  await expect(page.locator('#f-data')).toHaveValue(/A, 0.1, 0.1/);
  await expect(page.locator('#f-model')).toHaveValue('FE');
});

// second check, 26 December 2026: a list value the page does not offer left the list blank and was analysed as fixed effect
test('a model or RIS mode the page does not offer is not taken, and the lists are never blank', async ({ page }) => {
  await page.goto('/tsa/index.html');
  await page.locator('#f-model').selectOption('DL');
  const ris = await page.locator('#f-ris-mode').inputValue();
  await page.locator('#file-import').setInputFiles({ name: 'm.json', mimeType: 'application/json', buffer: Buffer.from('{"title":"T","model":"xyz","risMode":"zzz"}') });
  await expect(page.locator('#f-title')).toHaveValue('T');
  await expect(page.locator('#f-model')).toHaveValue('DL');
  await expect(page.locator('#f-ris-mode')).toHaveValue(ris);
});
