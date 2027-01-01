// B10 (paper: a network entered on one page can be sent to the others through the shared study list).
// transitivity and cinema had no reader for the shared network (ma-comparisons-v1). Each now has "Load from bus":
//  - transitivity loads trial and node (treatment) rows, plus publication year where the list has it; effect-modifier
//    covariates (age, BMI, ...) are not in the shared schema and must still be entered; the page says so.
//  - cinema loads the comparison labels (every pair of treatments); the six domain ratings are not in the shared
//    schema, so every domain is loaded as Unclear (unresolved) and no rating is invented.
// Both report what they loaded, and refuse an empty or unusable bus visibly, leaving the data on screen alone.
import { test, expect } from '@playwright/test';

const KEY = 'ma-comparisons-v1';
const env = (studies) => ({ _schema: KEY, effectMeasure: 'OR', studies });
const arm = (treatment, events, n) => ({ treatment, events, n });
const NET = env([
  { id: 'S1', year: 2010, arms: [arm('A', 10, 100), arm('B', 20, 100)] },
  { id: 'S2', year: 2014, arms: [arm('B', 15, 100), arm('C', 25, 100)] },
]);
async function seed(page, url, value) {
  await page.goto(url);
  await page.evaluate(([k, v]) => { localStorage.clear(); if (v) localStorage.setItem(k, JSON.stringify(v)); }, [KEY, value]);
  await page.reload();
}

test.describe('cinema: Load from bus', () => {
  const heads = (page) => page.locator('#body tr td:first-child input').evaluateAll(els => els.map(e => e.value));
  test('page says plainly it does not receive the network automatically', async ({ page }) => {
    await page.goto('/cinema/index.html');
    await expect(page.locator('body')).toContainText('does not receive the network from the other pages automatically');
  });
  test('empty bus: refused visibly, rows untouched', async ({ page }) => {
    await seed(page, '/cinema/index.html', null);
    const before = await heads(page);
    await page.locator('#btn-bus-load').click();
    await expect(page.locator('#bus-status')).toContainText('Shared network bus is empty');
    expect(await heads(page)).toEqual(before);
  });
  test('valid bus: one row per treatment pair, all domains Unclear, nothing rated, counts reported', async ({ page }) => {
    await seed(page, '/cinema/index.html', NET);
    await page.locator('#btn-bus-load').click();
    expect(await heads(page)).toEqual(['A vs B', 'A vs C', 'B vs C']);   // demo rows are replaced
    const sel = await page.locator('#body select[data-key="within"]').evaluateAll(els => els.map(e => e.value));
    expect(sel).toEqual(['unclear', 'unclear', 'unclear']);
    await expect(page.locator('#body tr').first()).toContainText('Not fully assessed');
    const s = await page.locator('#bus-status').innerText();
    expect(s).toContain('3 comparisons');
    expect(s).toContain('2 with direct evidence');
    expect(s).toContain('1 indirect only');
    expect(s).toContain('ratings are not in the shared list');
  });
  test('rows the reviewer already rated are kept, not overwritten', async ({ page }) => {
    await seed(page, '/cinema/index.html', NET);
    await page.locator('#btn-demo').click();           // untouched demo rows
    await page.locator('#btn-add').click();
    const last = page.locator('#body tr').last().locator('td:first-child input');
    await last.fill('B vs A');
    await last.dispatchEvent('input');
    await page.locator('#body tr').last().locator('select[data-key="within"]').selectOption('major');
    await page.locator('#btn-bus-load').click();
    const h = await heads(page);
    expect(h).toEqual(['B vs A', 'A vs C', 'B vs C']);   // reversed label is the same comparison: kept once, with its rating, and not added again
    await expect(page.locator('#bus-status')).toContainText('1 kept');
    const w = await page.locator('#body select[data-key="within"]').first().inputValue();
    expect(w).toBe('major');
  });
  test('unusable bus: refused, named, rows untouched', async ({ page }) => {
    await seed(page, '/cinema/index.html', env([{ id: 'S1', arms: [arm('A', 1, 10), arm('A', 2, 10)] }]));
    const before = await heads(page);
    await page.locator('#btn-bus-load').click();
    await expect(page.locator('#bus-status')).toContainText('fewer than 2 distinct treatments');
    expect(await heads(page)).toEqual(before);
    await seed(page, '/cinema/index.html', env([{ id: 'S1', arms: [arm('A vs B', 1, 10), arm('C', 2, 10)] }]));
    await page.locator('#btn-bus-load').click();
    await expect(page.locator('#bus-status')).toContainText('A vs B');
    expect(await heads(page)).toEqual(before);
  });
});
