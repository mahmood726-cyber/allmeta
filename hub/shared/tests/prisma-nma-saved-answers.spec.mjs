// prisma-nma: answers that were typed but not kept. A save wrote all 32 boxes, so a second tab opened earlier erased
// what the first had saved; an edit made less than 250 ms before leaving was lost; a failed save was silent.
import { test, expect } from '@playwright/test';

const box = (page, n) => page.locator(`textarea[data-num="${n}"]`);
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('allmeta:prisma-nma:v2')));

test('two tabs: an answer saved in one is not erased by an edit in the other, and is shown there', async ({ page, context }) => {
  await page.goto('/prisma-nma/');
  const other = await context.newPage();
  await other.goto('/prisma-nma/');
  await box(other, '2').fill('from tab 2');
  await expect.poll(() => stored(other)).toEqual({ 2: 'from tab 2' });
  await expect(box(page, '2')).toHaveValue('from tab 2');
  await box(page, '3').fill('from tab 1');
  await expect.poll(() => stored(page)).toEqual({ 2: 'from tab 2', 3: 'from tab 1' });
  await expect(page.locator('#filledCount')).toHaveText('2');
});

test('two tabs: Clear all in one also clears the other, so the answers do not come back', async ({ page, context }) => {
  await page.goto('/prisma-nma/');
  const other = await context.newPage();
  await other.goto('/prisma-nma/');
  await box(page, '1').fill('old');
  await expect(box(other, '1')).toHaveValue('old');
  page.on('dialog', d => d.accept());
  await page.locator('#clearAll').click();
  await expect(box(other, '1')).toHaveValue('');
  await box(other, '4').fill('new');
  await expect.poll(() => stored(other)).toEqual({ 4: 'new' });
});

test('an answer typed just before leaving the page is kept; a deleted one stays deleted', async ({ page }) => {
  await page.goto('/prisma-nma/');
  await box(page, 'S1').fill('typed at the last moment');
  await page.reload();
  await expect(box(page, 'S1')).toHaveValue('typed at the last moment');
  await box(page, 'S1').fill('');
  await page.reload();
  await expect(box(page, 'S1')).toHaveValue('');
});

test('a save that fails says so, and the answers are written once storage works again', async ({ page }) => {
  await page.goto('/prisma-nma/');
  await page.evaluate(() => {
    window.__set = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await box(page, '1').fill('one');
  await expect(page.locator('#saveNote')).toContainText('could not be saved');
  await page.evaluate(() => { Storage.prototype.setItem = window.__set; });
  await box(page, '2').fill('two');
  await expect(page.locator('#saveNote')).toBeHidden();
  expect(await stored(page)).toEqual({ 1: 'one', 2: 'two' });
});

test('storage emptied by something else: the next save writes every answer still on the page', async ({ page }) => {
  await page.goto('/prisma-nma/');
  await box(page, '1').fill('one');
  await expect.poll(() => stored(page)).toEqual({ 1: 'one' });
  await page.evaluate(() => localStorage.clear());
  await box(page, '2').fill('two');
  await expect.poll(() => stored(page)).toEqual({ 1: 'one', 2: 'two' });
});
