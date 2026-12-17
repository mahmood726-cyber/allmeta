import { test, expect } from '@playwright/test';
// Browser audit of 17 Dec 2026: results that made the whole page scroll sideways. Every check is relative (the same
// page before the result, or with the offending block hidden), never an absolute pixel width, so runner fonts do not
// matter.
const sw = page => page.evaluate(() => document.documentElement.scrollWidth);
const DESK = { width: 1280, height: 900 }, PHONE = { width: 390, height: 844 };
// Page width with one block taken out of the layout (display: none), then put back.
const widthWithout = (page, sel) => page.evaluate(s => {
  const e = document.querySelector(s), d = e.style.display; e.style.display = 'none';
  const w = document.documentElement.scrollWidth; e.style.display = d; return w;
}, sel);

for (const [name, viewport] of [['desktop', DESK], ['phone', PHONE]]) {
  test(`heterogeneity (${name}): the tau2 CI table scrolls inside its panel and does not widen the page`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/heterogeneity/index.html');
    await page.click('#btn-run');
    await expect(page.locator('#stats-wrap .stat').first()).toBeVisible();
    const before = await sw(page);
    const colBefore = await page.evaluate(() => document.querySelector('.layout > .panel').getBoundingClientRect().width);
    await page.click('#t2ci-run');
    await expect(page.locator('#t2ci-out tr[data-method]')).toHaveCount(5);
    expect(await sw(page)).toBeLessThanOrEqual(before + 1);
    // the input column keeps its width, so its boxes stay inside it
    const col = await page.evaluate(() => {
      const p = document.querySelector('.layout > .panel').getBoundingClientRect(), d = document.querySelector('#f-data').getBoundingClientRect();
      return { width: p.width, dataRight: d.right, panelRight: p.right };
    });
    expect(Math.abs(col.width - colBefore)).toBeLessThanOrEqual(1);
    expect(col.dataRight).toBeLessThanOrEqual(col.panelRight);
  });

  test(`dta-sroc (${name}): the extras coefficient table does not widen the page`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/dta-sroc/index.html');
    const before = await sw(page);
    await page.click('#plus-load');
    await page.click('#plus-fit');
    await expect(page.locator('#plus-results table')).toBeVisible();
    expect(await sw(page)).toBeLessThanOrEqual(before + 1);
    // the full-precision values are still all there (replay contract)
    await expect(page.locator('#plus-results td[data-value="coefficients.0.estimate"]')).not.toBeEmpty();
  });
}

test('correlation-ma (phone): the forest plot shrinks to its panel instead of widening the page', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/correlation-ma/index.html');
  await expect(page.locator('#forest-host svg').first()).toBeVisible();
  expect(await sw(page)).toBeLessThanOrEqual(await widthWithout(page, '#forest-host') + 1);
  const r = await page.evaluate(() => {
    const s = document.querySelector('#forest-host svg').getBoundingClientRect(), h = document.querySelector('#forest-host').getBoundingClientRect();
    return { svg: s.width, host: h.width, ratio: s.width / s.height };
  });
  expect(r.svg).toBeLessThanOrEqual(r.host + 1);
});

test('correlation-ma: a "Not exported" message goes when the moderator or dependent model is then fitted', async ({ page }) => {
  await page.goto('/correlation-ma/index.html');
  await page.click('#alm-mod-r');
  const modMsg = page.locator('#alm-mod-r').locator('xpath=..');
  await expect(modMsg).toContainText('Not exported');
  await page.click('#alm-mod-fill');
  const v = await page.inputValue('#alm-mod-vals');
  await page.fill('#alm-mod-vals', v.split('\n').map((l, i) => l.startsWith('#') ? l : l.replace(/,\s*$/, ', ' + i * 1.5)).join('\n'));
  await expect(page.locator('#alm-mod table').first()).toBeVisible();
  await expect(modMsg).not.toContainText('Not exported');

  await page.click('#alm-dep-r');
  const depMsg = page.locator('#alm-dep-r').locator('xpath=..');
  await expect(depMsg).toContainText('Not exported');
  await page.fill('#f-data', 'A, .3, 50\nA, .4, 60\nB, .2, 80\nB, .5, 40\nC, .1, 90');
  await page.check('#alm-dep-same');
  await expect(page.locator('#alm-dep-table')).toBeVisible();
  await expect(depMsg).not.toContainText('Not exported');
});

test('nma (phone): the league table scrolls inside its panel', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/nma/index.html');
  await expect(page.locator('#league-host table')).toBeVisible();
  expect(await sw(page)).toBeLessThanOrEqual(await widthWithout(page, '#league-host') + 1);
});

test('dta-sroc (phone): the axis-limit rows fit the panel', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/dta-sroc/index.html');
  await expect(page.locator('#alm-axis-mount .alm-axis-row').first()).toBeVisible();
  expect(await sw(page)).toBeLessThanOrEqual(await widthWithout(page, '#alm-axis-mount') + 1);
});

test('gosh-metareg (phone): the summary cards fit the panel', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/gosh-metareg/index.html');
  await expect(page.locator('.metrics .card').first()).toBeVisible();
  expect(await sw(page)).toBeLessThanOrEqual(await widthWithout(page, '.metrics') + 1);
});
