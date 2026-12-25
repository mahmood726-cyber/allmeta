// pubbias-tests share link: the whole data set or none, never its first 600 characters.
// Found while testing allmeta against the audit of the R package meta (register rows 70-71: a study set that
// silently differs from the one the user gave). Before the fix the link of a 60-study analysis carried 24 studies,
// the last one cut in the middle of a number, and opening it showed a 24-study analysis with no remark.
// copas and gosh already behave this way (features-p0share.spec.mjs).
import { test, expect } from '@playwright/test';

const rows = (k) => Array.from({ length: k }, (_, i) =>
  `Study ${i + 1}, ${(0.1 + 0.37 * Math.sin(i + 1)).toFixed(4)}, ${(0.08 + 0.004 * (i + 1)).toFixed(4)}`).join('\n');
const note = 'Data too long for a link — use Export/Download to share the data';

async function run(page, src) {
  await page.goto('/pubbias-tests/');
  await page.locator('#src').fill(src);
  await page.locator('#btn-run').click();
  await expect(page.locator('#tf-pi')).toContainText('df');
}

test('60 studies: the link opens the same 60 studies and the same trim-and-fill line', async ({ page, browser }) => {
  const src = rows(60);
  await run(page, src);
  const line = await page.locator('#tf-pi').innerText();
  expect(line).toContain('63 df');
  const other = await browser.newPage();
  await other.goto(page.url());
  await expect(other.locator('#src')).toHaveValue(src);
  await expect(other.locator('#tf-pi')).toHaveText(line);
  await other.close();
});

test('data too long for a link: no data in the address, a note on the page, and the note goes when the data fit again', async ({ page, browser }) => {
  await run(page, rows(8));
  const small = page.url();
  await page.locator('#src').fill(rows(150));
  await page.locator('#btn-run').click();
  await expect(page.locator('#share-data-note')).toHaveText(note);
  expect(page.url()).not.toBe(small);
  const other = await browser.newPage();
  await other.goto(page.url());
  await expect(other.locator('#src')).not.toHaveValue(/Study 9,/);        // no prefix of the long data set
  await expect(other.locator('#src')).not.toHaveValue(rows(8));           // and not the earlier analysis
  await other.close();
  await page.locator('#src').fill(rows(8));
  await page.locator('#btn-run').click();
  await expect(page.locator('#share-data-note')).toHaveCount(0);
});
