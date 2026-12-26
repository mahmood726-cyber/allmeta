import { test, expect } from '@playwright/test';

// Paper Studio took the last pooled result on the shared list for "the primary outcome", whatever it
// was called, and did not say so: with Death and then Nausea sent, the paper reported Nausea.

const R = (label, pointEstimate, ciLo, ciHi) => ({ label, pointEstimate, ciLo, ciHi, scale: 'ratio', measure: 'OR', k: 4 });

async function open(page, results, outcome) {
  await page.goto('/paper/index.html');
  await page.evaluate(([rs, out]) => {
    localStorage.clear();
    rs.forEach(r => MaPooled.add(r));
    if (out) localStorage.setItem('sr-project-v1', JSON.stringify({ pico: { out } }));
  }, [results, outcome]);
  await page.reload();
}
const primary = page => page.locator('#paperCanvas p', { hasText: 'Primary result.' }).first();

test('the result named like the primary outcome is the one reported', async ({ page }) => {
  await open(page, [R('Death', 0.8, 0.7, 0.92), R('Nausea', 1.8, 1.7, 1.92)], 'death');
  await expect(primary(page)).toContainText('0.80');
});

test('with several results the page says which one is used and lets the writer change it', async ({ page }) => {
  await open(page, [R('Death', 0.8, 0.7, 0.92), R('"Nausea" <3 days', 1.8, 1.7, 1.92)]);
  const pick = page.locator('#resultSourcePick');
  await expect(pick).toHaveValue('"Nausea" <3 days');
  await expect(primary(page)).toContainText('1.80');
  await pick.selectOption('Death');
  await expect(primary(page)).toContainText('0.80');
  await page.reload();
  await expect(primary(page)).toContainText('0.80');
  await expect(pick).toHaveValue('Death');
});

test('one result needs no choice', async ({ page }) => {
  await open(page, [R('Death', 0.8, 0.7, 0.92)]);
  await expect(primary(page)).toContainText('0.80');
  await expect(page.locator('#resultSource')).toHaveCount(0);
});
