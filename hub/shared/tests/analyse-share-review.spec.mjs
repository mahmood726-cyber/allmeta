import { test, expect } from '@playwright/test';

async function savedLink(page) {
  await page.goto('/analyse-my-data/index.html');
  await page.locator('#example').selectOption('binary-bcg');
  await page.locator('#go-plan').click();
  await page.locator('#pl-loo').uncheck();
  await page.locator('#plan-run').click();
  await page.locator('#share').click();
  await expect(page.locator('#share-url')).toBeVisible();
  const url = await page.locator('#share-url').inputValue();
  const payload = await page.evaluate(url => window.AlmUrlPack.unpack(new URL(url).hash.slice(3)), url);
  return { url, payload };
}

test('an opened link can be shared again before running without losing its plan', async ({ page }) => {
  const { url, payload } = await savedLink(page);
  await page.evaluate(() => localStorage.clear());
  await page.goto(url);
  await expect(page.locator('#pl-loo')).not.toBeChecked();
  await expect(page.locator('#plan-results')).toBeEmpty();
  await page.locator('#share').click();
  await expect(page.locator('#share-url')).toBeVisible();
  const onward = await page.locator('#share-url').inputValue();
  const next = await page.evaluate(url => window.AlmUrlPack.unpack(new URL(url).hash.slice(3)), onward);
  expect.soft(next).toEqual(payload);
  await expect(page.locator('#share-out')).toContainText('changes you made to it since are left out until you run the plan');
  // A new document even when the lossless onward URL is identical.
  await page.goto('/analyse-my-data/index.html');
  await page.goto(onward);
  await expect(page.locator('#pl-loo')).not.toBeChecked();
  await expect(page.locator('#plan-results')).toBeEmpty();
  await page.locator('#plan-run').click();
  await expect(page.locator('[data-result="main"]')).toBeVisible();
  await expect(page.locator('[data-result="loo"]')).toHaveCount(0);
});

test('a shared plan with an invalid estimator is refused before showing a default plan', async ({ page }) => {
  const { payload } = await savedLink(page);
  const plan = JSON.parse(payload.plan);
  plan.items.find(i => i.id === 'main').options.estimator = 'BOGUS';
  payload.plan = JSON.stringify(plan);
  const packed = await page.evaluate(payload => window.AlmUrlPack.pack(payload), payload);
  await page.goto('/analyse-my-data/index.html#a=' + packed);
  await expect(page.locator('#out')).toContainText('Link could not be opened');
  await expect(page.locator('#data')).toHaveValue('');
  await expect(page.locator('#plan')).toHaveCount(0);
  await expect(page.locator('#share-out')).not.toContainText('Opened from a shared link');
  await page.locator('#share').click();
  await expect(page.locator('#share-url')).toHaveCount(0);
});
