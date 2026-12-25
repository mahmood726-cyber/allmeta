// metaSEM 2.0 register classes M1 / M10, on sequential-ma. A look (interim analysis row) whose effect, SE or
// patient count was missing, zero, negative or not a number was dropped with NO message, and the boundaries were
// computed from the remaining looks; a cell that only starts with a number ("-0.764204x") was read by parseFloat as
// that number. Dropping a look changes the alpha spent at every later look, so the table then answers a different
// question than the one typed.
//
// Evidence on main (default example, RIS as shipped, O'Brien-Fleming, alpha 0.05): with look 2 blanked the page
// shows three looks and "±4.545, ±2.776(…)" as if three looks had been planned, with nothing on screen saying a
// row was left out. The four-look table for the complete rows is the R-checked one (first boundary ±4.545, #889).
import { test, expect } from '@playwright/test';

const LOOKS = ['-1.080435, 0.353405, 746', '-0.764204, 0.261630, 1344', '-0.893485, 0.197228, 2026', '-0.510732, 0.117643, 4342'];
const BAD_LOOK_2 = [
  ', 0.261630, 1344',            // missing effect
  'NA, 0.261630, 1344',
  '-0.764204, , 1344',           // missing SE
  '-0.764204, 0, 1344',          // SE of zero
  '-0.764204, -0.2, 1344',       // negative SE
  '-0.764204, 0.261630, ',       // missing patient count
  '-0.764204, 0.261630, NA',
  '-0.764204x, 0.261630, 1344',  // starts with a number
  '-0.764204, 0.26163 (se), 1344',
];

async function run(page, lines) {
  await page.goto('/sequential-ma/index.html');
  await page.fill('#src', lines.join('\n'));
  await page.click('#btn-run');
}

test('complete rows give the four-look table as before', async ({ page }) => {
  await run(page, LOOKS);
  await expect(page.locator('#looks tbody tr')).toHaveCount(4);
  await expect(page.locator('#looks tbody')).toContainText('±4.545');
  await expect(page.locator('#overall')).not.toContainText('Nothing was calculated');
});

for (const bad of BAD_LOOK_2) {
  test(`look 2 written as "${bad}" is refused by line, not dropped in silence`, async ({ page }) => {
    const rows = LOOKS.slice(); rows[1] = bad;
    await run(page, rows);
    await expect(page.locator('#overall')).toContainText('Nothing was calculated');
    await expect(page.locator('#overall')).toContainText('line 2');
    await expect(page.locator('#looks tbody tr')).toHaveCount(0);
    await expect(page.locator('#plot-host svg')).toHaveCount(0);
    expect(await page.evaluate(() => window.__almLastSequentialMA())).toBeNull();
  });
}

test('a first look of NAs is refused, not read as a heading; a look of the other kind is refused', async ({ page }) => {
  await run(page, ['NA, NA, NA'].concat(LOOKS.slice(1)));
  await expect(page.locator('#overall')).toContainText('line 1');
  await run(page, [LOOKS[0], '-0.764204, 0.261630', LOOKS[2]]);
  await expect(page.locator('#overall')).toContainText('line 2');
  await expect(page.locator('#looks tbody tr')).toHaveCount(0);
});

test('a t, z row with an unreadable z is refused by line too', async ({ page }) => {
  await run(page, ['0.25, 1.1', '0.5, abc', '0.75, 2.2', '1, 2.4']);
  await expect(page.locator('#overall')).toContainText('Nothing was calculated');
  await expect(page.locator('#overall')).toContainText('line 2');
  await expect(page.locator('#looks tbody tr')).toHaveCount(0);
});

test('comment and blank lines are still ignored, and line numbers count them', async ({ page }) => {
  await run(page, ['# cumulative log OR, SE, patients', ''].concat(LOOKS));
  await expect(page.locator('#looks tbody tr')).toHaveCount(4);
  await run(page, ['y_cum, se_cum, n_cum'].concat(LOOKS));   // a heading line is not a look
  await expect(page.locator('#looks tbody tr')).toHaveCount(4);
  const rows = ['# cumulative log OR, SE, patients', ''].concat(LOOKS); rows[3] = 'NA, 0.261630, 1344';
  await run(page, rows);
  await expect(page.locator('#overall')).toContainText('line 4');
});
