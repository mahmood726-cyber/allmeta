import { test, expect } from '@playwright/test';
// The mh-peto "Random-effects model (meta::metabin)" panel: what a user sees equals the R-validated module
// (unit/b1-mh-peto-random.test.mjs checks mh-peto/random-effects.js against meta 8.3-0 metabin), it never
// touches the common-effect results, and a stale result is cleared when the input or a setting changes.
test.beforeEach(async ({ page }) => { await page.goto('/mh-peto/index.html'); });

const run = (page) => page.getByRole('button', { name: 'Fit random-effects model', exact: true });

test('keyboard user gets the REML random-effects lines, equal to the module; main results untouched', async ({ page }) => {
  await page.getByRole('button', { name: 'Run analysis', exact: true }).click();
  await expect(page.locator('#pooled-body tr').first()).toBeVisible();
  const mainBefore = await page.locator('#pooled-body').innerHTML();
  await expect(page.locator('#mhre-body tr')).toHaveCount(0);
  await expect(page.locator('#mhre-csv')).toBeDisabled();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#mhre-body tr')).toHaveCount(10);
  await expect(page.locator('#mhre-status')).toContainText('τ² REML');
  const est = await page.locator('#mhre-body tr').first().locator('td').first().textContent();
  const expected = await page.evaluate(() => {
    const rows = window.__mhValidation.parse(document.getElementById('src').value);
    return Number(AlmMhRandom.fit(rows, { sm: 'OR', method: 'REML', ci: 'classic' }).display.est).toPrecision(4);
  });
  expect(est).toBe(expected);
  await expect(page.locator('#mhre-rcall')).toContainText('method.tau = "REML", method.random.ci = "classic", prediction = TRUE');
  expect(await page.locator('#pooled-body').innerHTML()).toBe(mainBefore);
  await expect(page.locator('#mhre-csv')).toBeEnabled();
});

test('Hartung-Knapp uses t with k-1 df; changing a setting or the data clears the result', async ({ page }) => {
  await page.selectOption('#mhre-ci', 'HK');
  await page.selectOption('#mhre-tau', 'DL');
  await run(page).click();
  await expect(page.locator('#mhre-body')).toContainText('Hartung-Knapp, t(4)');
  const p = await page.evaluate(() => AlmMhRandom.last().p);
  const ref = await page.evaluate(() => AlmMhRandom.fit(window.__mhValidation.parse(document.getElementById('src').value), { sm: 'OR', method: 'DL', ci: 'HK' }).p);
  expect(p).toBe(ref);
  await page.selectOption('#mhre-tau', 'PM');
  await expect(page.locator('#mhre-body tr')).toHaveCount(0);
  await expect(page.locator('#mhre-status')).toHaveText('Not calculated for the current input.');
  await run(page).click();
  await expect(page.locator('#mhre-body tr')).toHaveCount(10);
  await page.locator('#src').fill('A, 1, 10, 2, 10\nB, 3, 20, 5, 20\nC, 0, 15, 1, 15');
  await expect(page.locator('#mhre-body tr')).toHaveCount(0);
  await expect(page.locator('#mhre-csv')).toBeDisabled();
  await run(page).click();
  await expect(page.locator('#mhre-body tr')).toHaveCount(10);
  await page.locator('#btn-example').click();
  await expect(page.locator('#mhre-body tr')).toHaveCount(0);
});

test('CSV carries the full-precision random-effects line', async ({ page }) => {
  await page.selectOption('#mhre-sm', 'RD');
  await run(page).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#mhre-csv').click()]);
  expect(download.suggestedFilename()).toBe('mh-random-effects.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0].split(',').slice(0, 6)).toEqual(['sm', 'method.tau', 'method.random.ci', 'k', 'TE.random', 'seTE.random']);
  expect(lines[1].split(',').slice(0, 4)).toEqual(['RD', 'REML', 'classic', '5']);
  expect(Number(lines[1].split(',')[4])).toBe(await page.evaluate(() => AlmMhRandom.last().te));
});

test('an unusable line or a single table is refused with a reason and no numbers', async ({ page }) => {
  await page.locator('#src').fill('A, 1, 10, 2, 10\nB, 3.5, 20, 5, 20');
  await run(page).click();
  await expect(page.locator('#mhre-status')).toContainText('Not calculated:');
  await expect(page.locator('#mhre-body tr')).toHaveCount(0);
  await page.locator('#src').fill('A, 1, 10, 2, 10');
  await run(page).click();
  await expect(page.locator('#mhre-status')).toContainText('at least two tables');
  await expect(page.locator('#mhre-body tr')).toHaveCount(0);
});

test('loading a CSV file clears the random-effects result and its download', async ({ page }) => {
  // Codex #862: the CSV loader set #src.value without an input event, and the file read finishes after the
  // input's change event, so the panel kept the old result and an active CSV download for the new data.
  await run(page).click();
  await expect(page.locator('#mhre-body tr')).toHaveCount(10);
  await expect(page.locator('#mhre-csv')).toBeEnabled();
  await page.locator('#alm-csv-mount input[type="file"]').setInputFiles({ name: 'new.csv', mimeType: 'text/csv',
    buffer: Buffer.from('study,e1,n1,e2,n2\nA,3,100,6,100\nB,5,120,9,118\nC,2,80,7,82\n') });
  // #766: the loader writes a header and quotes every label, so a numeric or comma label stays a label.
  await expect(page.locator('#src')).toHaveValue(/^study,e1,n1,e2,n2\n"A",3,100,6,100\n/);
  await expect(page.locator('#mhre-body tr')).toHaveCount(0);
  await expect(page.locator('#mhre-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#mhre-r')).toBeHidden();
  await expect(page.locator('#mhre-csv')).toBeDisabled();
});
