// Living updates view on living-meta: table equals the engine, alert wording, bad input, R script, phone width.
import { test, expect } from '@playwright/test';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/living-meta/living-meta-complete.html#/living');
  await expect(page.locator('#living-looks tbody tr').first()).toBeVisible();
  return errors;
}

test('opens from the home page with the BCG example replayed, numbers equal to the engine', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/living-meta/living-meta-complete.html');
  await page.getByRole('link', { name: 'Living updates' }).click();
  await expect(page.locator('#living-looks tbody tr')).toHaveCount(13);
  const want = await page.evaluate(() => {
    const p = AlmLivingAnytime.parse(document.getElementById('living-data').value);
    const r = AlmLivingAnytime.replay(p.rows, { tauCeiling: 0.5, plannedStudies: 10 });
    return r.looks.map(l => l.any.lo.toFixed(3) + ' to ' + l.any.hi.toFixed(3));
  });
  for (const i of [0, 5, 12]) await expect(page.locator('#living-looks tbody tr').nth(i).locator('td').nth(4)).toHaveText(want[i]);
  expect(errors).toEqual([]);
});

test('conclusion-crossed alert appears for a clear effect and not for a null', async ({ page }) => {
  await open(page);
  await page.locator('#living-data').fill('A,2001,-1.0,0.1\nB,2002,-1.1,0.1\nC,2003,-0.9,0.1\nD,2004,-1.0,0.1\nE,2005,-1.0,0.1\nF,2006,-1.0,0.1');
  await page.locator('#living-tau').fill('0.1');
  await page.getByRole('button', { name: 'Replay updates' }).click();
  await expect(page.locator('#living-alert')).toContainText('Conclusion crossed');
  await page.locator('#living-data').fill('A,2001,0.1,0.2\nB,2002,-0.1,0.2\nC,2003,0.05,0.2');
  await page.getByRole('button', { name: 'Replay updates' }).click();
  await expect(page.locator('#living-alert')).toContainText('No conclusion has been crossed');
});

test('bad input names the line and clears the old answer', async ({ page }) => {
  await open(page);
  await page.locator('#living-data').fill('A,2001,-1.0,0.1\nB,2002,oops,0.1');
  await page.getByRole('button', { name: 'Replay updates' }).click();
  await expect(page.locator('#living-error')).toContainText('line 2');
  await expect(page.locator('#living-looks')).toHaveCount(0);
});

test('a study name is shown as text, not run as HTML, and the R script is offered', async ({ page }) => {
  await open(page);
  await page.locator('#living-data').fill('<img src=x onerror=window.__x=1>,2001,-1.0,0.1\nB,2002,-1,0.1');
  await page.getByRole('button', { name: 'Replay updates' }).click();
  await expect(page.locator('#living-looks')).toContainText('<img src=x');
  expect(await page.evaluate(() => window.__x)).toBeUndefined();
  await page.getByText('R script', { exact: false }).first().click();
  await expect(page.locator('#living-r')).toContainText('library(metafor)');
});

test('no sideways scroll at 390 px; every control has a label; ids are unique', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  const r = await page.evaluate(() => ({
    w: document.documentElement.scrollWidth,
    unlabelled: [...document.querySelectorAll('#living-page input, #living-page textarea, #living-page select')].filter(e => !e.labels.length).length,
    dup: [...document.querySelectorAll('[id]')].map(e => e.id).filter((x, i, a) => a.indexOf(x) !== i),
  }));
  expect(r).toEqual({ w: r.w, unlabelled: 0, dup: [] });
  expect(r.w).toBeLessThanOrEqual(390);
});
