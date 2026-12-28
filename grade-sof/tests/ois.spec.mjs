// GRADE SoF page: OIS (imprecision) panel.
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on('pageerror', e => page.errors.push(String(e)));
  await page.goto('/grade-sof/index.html');
});
const fill = async (page, v) => {
  for (const [id, x] of Object.entries(v)) {
    const el = page.locator('#' + id);
    if (id === 'ois-type') await el.selectOption(x); else await el.fill(String(x));
  }
};

test('silent shortcut far below the OIS is named, with the numbers, and nothing is applied', async ({ page }) => {
  const before = await page.locator('select[data-field="certainty"]').evaluateAll(e => e.map(x => x.value));
  await fill(page, { 'ois-type': 'RR', 'ois-p0': 20, 'ois-rrr': 25, 'ois-n': 700, 'ois-lo': 0.4, 'ois-hi': 0.95 });
  const out = page.locator('#ois-out');
  await expect(out).toContainText('1,812');       // 2 x 906 (power.prop.test)
  await expect(out).toContainText('39%');
  await expect(out).toContainText('shortcut does not fire');
  await expect(out).toContainText('Prompt for your judgement');
  expect(await page.locator('select[data-field="certainty"]').evaluateAll(e => e.map(x => x.value))).toEqual(before);
  expect(page.errors).toEqual([]);
});
test('a wide CI with the OIS met prompts review of the assumptions', async ({ page }) => {
  await fill(page, { 'ois-type': 'RR', 'ois-p0': 20, 'ois-rrr': 25, 'ois-n': 4000, 'ois-lo': 0.4, 'ois-hi': 1.4 });
  await expect(page.locator('#ois-out')).toContainText('does not establish adequate precision');
});
test('continuous outcome uses 0.2 SD and total only', async ({ page }) => {
  await page.locator('#ois-type').selectOption('SMD');
  await expect(page.locator('#ois-p0')).toBeHidden();
  await page.locator('#ois-n').fill('300');
  await expect(page.locator('#ois-out')).toContainText('786');
  await expect(page.locator('#ois-out')).toContainText('38%');
});
test('fill from an outcome row reads participants and CI', async ({ page }) => {
  await page.locator('#btn-example').click();
  const row = page.locator('.outcome-row').first();
  const lo = await row.locator('[data-field="ciLo"]').inputValue();
  await page.locator('#ois-row').selectOption({ index: 1 });
  expect(await page.locator('#ois-lo').inputValue()).toBe(lo);
  expect(Number(await page.locator('#ois-n').inputValue())).toBeGreaterThan(0);
});
test('invalid input shows a reason and no percentages', async ({ page }) => {
  await fill(page, { 'ois-type': 'RR', 'ois-p0': 20, 'ois-rrr': 25, 'ois-n': 700, 'ois-lo': 0.95, 'ois-hi': 0.4 });
  await expect(page.locator('#ois-out')).toContainText('lower limit below the upper');
  await expect(page.locator('#ois-out')).not.toContainText('% of the OIS');
});
test('R script, labels, unique ids, no overflow at 390 px', async ({ page }) => {
  await fill(page, { 'ois-type': 'OR', 'ois-p0': 20, 'ois-rrr': 25, 'ois-n': 700, 'ois-lo': 0.4, 'ois-hi': 0.95 });
  await page.locator('#ois-r summary').click();
  await expect(page.locator('#ois-r pre')).toContainText('power.prop.test');
  const dup = await page.evaluate(() => { const c = {}; document.querySelectorAll('[id]').forEach(e => c[e.id] = (c[e.id] || 0) + 1); return Object.keys(c).filter(k => c[k] > 1); });
  expect(dup).toEqual([]);
  expect(await page.locator('#ois-panel input, #ois-panel select').evaluateAll(e => e.every(x => x.labels.length === 1))).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
