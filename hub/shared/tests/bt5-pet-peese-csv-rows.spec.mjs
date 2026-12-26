// pet-peese "or paste below" CSV: a study with SE 0 or a missing SE was left out and the rest analysed. For SE 0 nothing
// on the page said so. Typed input refuses the same row by line; the CSV must do the same.
import { test, expect } from '@playwright/test';

const HEAD = 'study,yi,sei\n';
const GOOD = '"Smith, 2001",0.2,0.1\nLee,0.4,0.2\nO""Brien,-0.1,0.15\nWu,0.5,0.3\n'.replace('O""Brien', '"O""Brien"');
async function paste(page, csv) {
  await page.goto('/pet-peese/index.html');
  await page.locator('#alm-csv-mount textarea').fill(csv);
  await page.locator('#alm-csv-mount [data-action="parse-paste"]').click();
}

for (const [what, row] of [['an SE of 0', 'Zero,0.3,0'], ['a missing SE', 'Gone,0.3,NA']]) {
  test(`a CSV study with ${what} is refused by line, not left out`, async ({ page }) => {
    await paste(page, HEAD + GOOD + row);
    await expect(page.locator('#warn-slot')).toContainText('Refused');
    await expect(page.locator('#warn-slot')).toContainText(/line 5/i);
    await expect(page.locator('#res-body')).not.toContainText('PET intercept');
  });
}

test('a clean CSV is analysed and keeps the study names', async ({ page }) => {
  await paste(page, HEAD + GOOD);
  await expect(page.locator('#res-body')).toContainText('PET intercept');
  await expect(page.locator('#src')).toHaveValue('0.2, 0.1, "Smith, 2001"\n0.4, 0.2, "Lee"\n-0.1, 0.15, "O""Brien"\n0.5, 0.3, "Wu"');
  await expect(page.locator('#warn-slot')).not.toContainText('Refused');
});
