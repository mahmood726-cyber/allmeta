import { test, expect } from '@playwright/test';

async function analyse(page, est, lo, hi) {
  await page.goto('/reverse-bayes/index.html');
  await page.locator('#scale').selectOption('diff');
  await page.locator('#est').fill(est);
  await page.locator('#lo').fill(lo);
  await page.locator('#hi').fill(hi);
  await page.locator('#alpha').fill('0.05');
  await page.locator('#run').click();
  return (await page.locator('#verdict').innerText()).replace(/\s+/g, ' ');
}

test('credibility sentence never prints a comparison that is false as written (|z|=2.77 < 2.77)', async ({ page }) => {
  await page.goto('/reverse-bayes/index.html');
  const txt = await analyse(page, '0.2771', '0.0811', '0.4731');
  // whichever sentence is shown, its two printed numbers must differ in the direction it claims
  const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  const mm = /\|z\|=([\d.]+) (<|≥) ([\d.]+)/.exec(body);
  expect(mm, 'credibility sentence present: ' + txt + body.slice(0, 200)).not.toBeNull();
  const a = parseFloat(mm[1]), b = parseFloat(mm[3]);
  if (mm[2] === '<') expect(a).toBeLessThan(b); else expect(a).toBeGreaterThanOrEqual(b);
});

test('two-decimal display is kept when the two numbers already differ', async ({ page }) => {
  await analyse(page, '1.60', '1.15', '2.23');  // default ratio-style example is unchanged input
  const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  const mm = /\|z\|=([\d.]+) (<|≥) ([\d.]+)/.exec(body);
  expect(mm).not.toBeNull();
  expect(mm[1]).toMatch(/^\d+\.\d{2}$/);
  expect(mm[3]).toMatch(/^\d+\.\d{2}$/);
});
