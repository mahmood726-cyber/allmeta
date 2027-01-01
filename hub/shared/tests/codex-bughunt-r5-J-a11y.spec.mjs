// Round 5 / J: accessibility sweep faults. (1) diff, finder and protocols had no <main> landmark;
// (2) mapriors table inputs showed focus only as a faint background tint (outline:none);
// (3) shared controls under 24 px high (WCAG 2.2 target size): methods-panel buttons, csv-upload file picker/buttons.
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

for (const pg of ['diff', 'finder', 'protocols']) {
  test(`${pg}: exactly one main landmark holding the h1`, async ({ page }) => {
    await page.goto(`${BASE}/${pg}/index.html`);
    await expect(page.locator('main, [role=main]')).toHaveCount(1);
    await expect(page.locator('main h1').first()).toBeVisible();
  });
}

test('mapriors: a keyboard-focused table input has a visible outline', async ({ page }) => {
  await page.goto(`${BASE}/mapriors/index.html`);
  const inp = page.locator('table.dt input').first();
  await page.keyboard.press('Tab');
  await inp.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const o = await inp.evaluate((e) => { const c = getComputedStyle(e); return { s: c.outlineStyle, w: parseFloat(c.outlineWidth), f: e.matches(':focus-visible') }; });
  expect(o.f).toBe(true);
  expect(o.s).not.toBe('none');
  expect(o.w).toBeGreaterThanOrEqual(2);
});

test('methods-panel buttons are at least 24 px high', async ({ page }) => {
  await page.goto(`${BASE}/bucher/index.html`);
  await page.click('#btn-run');
  await expect(page.locator('#alm-mp-copy')).toBeVisible();
  const ids = ['alm-mp-copy', 'alm-mp-txt', 'alm-mp-md'];
  for (const id of ids) {
    const b = await page.locator('#' + id).boundingBox();
    expect(b, id).not.toBeNull();
    // layout rounding can give 23.99994 for a 24 px box
    expect(b.height, id).toBeGreaterThanOrEqual(23.99);
  }
});

for (const pg of ['bucher', 'copas', 'forest-plot']) {
  test(`${pg}: csv-upload file picker is at least 24 px high`, async ({ page }) => {
    await page.goto(`${BASE}/${pg}/index.html`);
    const b = await page.locator('.alm-csv input[type=file]').first().boundingBox();
    expect(b.height).toBeGreaterThanOrEqual(23.99);
  });
}
