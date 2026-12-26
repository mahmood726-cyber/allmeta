import { test, expect } from '@playwright/test';

// Snapshot diff: Compare with an empty box answered "no semantic changes", and a comparison stayed
// on screen after another file was loaded or the text was edited.

const A = '{"effect": -0.34}', B = '{"effect": -0.30}';

test('Compare with nothing pasted does not say the snapshots agree', async ({ page }) => {
  await page.goto('/diff/index.html');
  await page.locator('#btn-diff').click();
  await expect(page.locator('#err')).toHaveText('Nothing to compare: snapshot A and B are empty.');
  await expect(page.locator('#summary')).toBeEmpty();
  await page.locator('#ta-a').fill(A);
  await page.locator('#btn-diff').click();
  await expect(page.locator('#err')).toHaveText('Nothing to compare: snapshot B is empty.');
});

test('loading a file or editing the text withdraws the earlier comparison', async ({ page }) => {
  await page.goto('/diff/index.html');
  const compare = async () => {
    await page.locator('#ta-a').fill(A);
    await page.locator('#ta-b').fill(B);
    await page.locator('#btn-diff').click();
    await expect(page.locator('#diff-out table')).toHaveCount(1);
  };
  await compare();
  await page.locator('#file-b').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(A) });
  await expect(page.locator('#ta-b')).toHaveValue(A);
  await expect(page.locator('#diff-out')).toContainText('click Compare for the current text');
  await expect(page.locator('#summary')).toBeEmpty();
  await compare();
  await page.locator('#ta-a').press('End');
  await page.locator('#ta-a').press('Space');
  await expect(page.locator('#diff-out table')).toHaveCount(0);
});

test('two equal snapshots still read as no change', async ({ page }) => {
  await page.goto('/diff/index.html');
  await page.locator('#ta-a').fill(A);
  await page.locator('#ta-b').fill(A);
  await page.locator('#btn-diff').click();
  await expect(page.locator('#summary')).toHaveText('no semantic changes');
});

test('two different bare lists do not read as no change', async ({ page }) => {
  await page.goto('/diff/index.html');
  await page.locator('#ta-a').fill('[{"label": "A", "est": 0.1}]');
  await page.locator('#ta-b').fill('[{"label": "A", "est": 0.9}]');
  await page.locator('#btn-diff').click();
  await expect(page.locator('#err')).toContainText('A and B are not a snapshot');
  await expect(page.locator('#summary')).toBeEmpty();
  await page.locator('#ta-a').fill('{"studies": [{"label": "A", "est": 0.1}]}');
  await expect(page.locator('#err')).toBeEmpty();
  await page.locator('#ta-b').fill('{"studies": [{"label": "A", "est": 0.9}]}');
  await page.locator('#btn-diff').click();
  await expect(page.locator('#summary')).toContainText('1 study mutated');
});
