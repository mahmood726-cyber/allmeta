/** Result tables keep enough digits when effects are per small unit (0.0012, SE 0.0004): never "0.001, SE 0.000". */
import { test, expect } from '@playwright/test';

const Y = [1.2, 2.1, 0.8, 1.6, 1.1], SE = [0.4, 0.6, 0.3, 0.5, 0.7];
const line = { plain: (y, s) => `${y}, ${s}`, label: (y, s, i) => `S${i + 1}, ${y}, ${s}`, ml: (y, s, i) => `${i < 2 ? 1 : i}, ${y}, ${s}, o${i}` };
// copas: the adjusted effect and its limits only. Its tau^2 follows metafor's REML stopping rule, which is not scale-free.
// result cells that hold effects, SEs or their limits
const PAGES = {
  'limit-ma': ['#src', 'plain', '#body td:not(:first-child)'],
  'pet-peese': ['#src', 'plain', '#res-body td:nth-child(n+2):nth-child(-n+4)'],
  copas: ['#src', 'plain', '#summary tr:nth-child(3) td, #summary tr:nth-child(4) td'],
  'multilevel-ma': ['#src', 'ml', '#body td:nth-last-child(3), #body td:nth-last-child(2), #summary .headline'],
  influence: ['#src', 'plain', '#body tr[data-i] td:nth-child(3), #body td.mc:nth-child(12), #body tr[data-i] td:nth-child(11)'],
  heterogeneity: ['#f-data', 'label', '#loo-table td:nth-child(3), #loo-table td:nth-child(4)'],
};
async function numbers(page, app, scale) {
  const [src, kind, cells] = PAGES[app];
  await page.goto(`/${app}/`);
  await page.locator(src).fill(Y.map((y, i) => line[kind](+(y * scale).toFixed(7), +(SE[i] * scale).toFixed(7), i)).join('\n'));
  if (await page.locator('#btn-run').count()) await page.locator('#btn-run').click();
  await page.waitForTimeout(app === 'copas' ? 6000 : 600);
  const text = await page.locator(cells).allInnerTexts();
  return text.flatMap(t => (t.match(/-?\d+\.\d+/g) || []).map(Number));
}
for (const app of Object.keys(PAGES)) {
  test(`${app}: effects 1000 times smaller show the same figures`, async ({ page }) => {
    test.setTimeout(60000);
    const big = await numbers(page, app, 1), small = await numbers(page, app, 0.001);
    expect(small.length).toBe(big.length);
    expect(small.length).toBeGreaterThan(3);
    small.forEach((v, i) => expect(Math.abs(v * 1000 - big[i]), `value ${i}: ${v} against ${big[i]} / 1000`).toBeLessThanOrEqual(0.0111));
  });
}

test('median-to-mean: a mean and SD in small units keep three figures of the SD', async ({ page }) => {
  await page.goto('/median-to-mean/');
  await page.locator('#scenario').selectOption('C1');
  const run = async f => {
    for (const [id, v] of Object.entries({ n: 50, a: 1 * f, q1: 2.1 * f, m: 3 * f, q3: 4.4 * f, b: 9 * f })) await page.locator('#' + id).fill(String(+v.toFixed(7)));
    await page.locator('#btn-run').click();
    return (await page.locator('#results-body tr').first().locator('td').allInnerTexts()).slice(2).map(Number);
  };
  const big = await run(1), small = await run(0.001);
  small.forEach((v, i) => expect(Math.abs(v * 1000 / big[i] - 1)).toBeLessThan(0.005));
});

test('effect-size-converter: a risk difference of -0.0012 is not shown as -0.001', async ({ page }) => {
  await page.goto('/effect-size-converter/');
  await page.locator('#in-type').selectOption('RD');
  await page.locator('#in-est').fill('-0.0012');
  await page.locator('#in-se').fill('0.0004');
  await page.locator('#btn-convert').click();
  await expect(page.locator('tr', { has: page.locator('code', { hasText: /^RD$/ }) }).first()).toContainText('-0.00120');
  await expect(page.locator('tr', { has: page.locator('code', { hasText: /^RD$/ }) }).first()).toContainText('[-0.00198, -4.16e-4]');
});

test('mh-peto: the risk difference of rare events is not shown as -0.000 [-0.001, -0.000]', async ({ page }) => {
  await page.goto('/mh-peto/');
  await page.locator('#src').fill('1, 5000, 4, 5000\n2, 8000, 6, 8000\n1, 6000, 3, 6000');
  await page.locator('#measure').selectOption('RD');
  await page.locator('#btn-run').click();
  // metafor::rma.mh(measure = "RD"): beta -0.000473684, 95% CI -0.000898884 to -0.000048485
  await expect(page.locator('#pooled-body tr').first()).toContainText('-0.00047');
  await expect(page.locator('#pooled-body tr').first()).toContainText('[-0.00090, -0.00005]');
  await expect(page.locator('#per-body')).toContainText('[-0.00148, 0.00028]');
});
