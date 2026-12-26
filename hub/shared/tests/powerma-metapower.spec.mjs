import { test, expect } from '@playwright/test';
// The "Power of a meta-analysis" panel (#alm-metapower): what a user sees equals the R reference
// (powerma/validate/metapower-reference.json, metapower 0.2.2; the unit test powerma-metapower-r.test.mjs
// compares the engine with all 2,572 calls), the page's own table is untouched, bad input is refused in words.
test.beforeEach(async ({ page }) => { await page.goto('/powerma/index.html'); });
const val = async (page, key) => Number(await page.locator(`#mp-body td[data-key="${key}"]`).getAttribute('data-value'));
const run = (page) => page.getByRole('button', { name: 'Calculate meta-analysis power', exact: true });
const refCall = (page, want) => page.evaluate(async (w) => {
  const j = await (await fetch('validate/metapower-reference.json')).json();
  return j.calls.find((c) => Object.keys(w).every((k) => JSON.stringify(c[k]) === JSON.stringify(w[k])));
}, want);

test('keyboard user: pooled-effect power for the default inputs equals metapower; the page table above is unchanged', async ({ page }) => {
  await expect(page.locator('#mp-body tr')).toHaveCount(0);
  await expect(page.locator('#mp-csv')).toBeDisabled();
  const before = await page.locator('#tbl-body').innerHTML();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#mp-status')).toHaveText('Calculated: Pooled effect, k = 10 studies of 40 participants.');
  const c = await refCall(page, { fn: 'mpower', es_type: 'd', effect_size: 0.25, study_size: 40, k: 10, i2: 0.5, test_type: 'two-tailed', p: 0.05 });
  expect(Math.abs(await val(page, 'fixed.r') - c.fixed)).toBeLessThan(1e-12);
  expect(Math.abs(await val(page, 'random.r') - c.random)).toBeLessThan(1e-9);
  await expect(page.locator('#mp-body td[data-key="variance.r"]')).toHaveText('0.10078');
  await expect(page.locator('#mp-curve tr[data-k="10"] th')).toHaveText('10 (planned)');
  await expect(page.locator('#mp-rcode')).toHaveText('library(metapower)\nmpower(effect_size = 0.25, study_size = 40, k = 10, i2 = 0.5, es_type = "d")');
  expect(await page.locator('#tbl-body').innerHTML()).toBe(before);
  await expect(page.locator('#mp-csv')).toBeEnabled();
});

test('correlations, one-sided: metapower value and the value without its rounding of Fisher z', async ({ page }) => {
  await page.selectOption('#mp-es', 'r'); await page.locator('#mp-effect').fill('0.3'); await page.locator('#mp-n').fill('50');
  await page.locator('#mp-k').fill('5'); await page.locator('#mp-i2').fill('0.5'); await page.selectOption('#mp-tails', 'one-tailed');
  await run(page).click();
  const c = await refCall(page, { fn: 'mpower', es_type: 'r', effect_size: 0.3, study_size: 50, k: 5, i2: 0.5, test_type: 'one-tailed' });
  expect(Math.abs(await val(page, 'fixed.r') - c.fixed)).toBeLessThan(1e-12);
  expect(Math.abs(await val(page, 'random.r') - c.random)).toBeLessThan(1e-9);
  await expect(page.locator('#mp-body td[data-key="effect.r"]')).toHaveText('0.31');
  await expect(page.locator('#mp-body td[data-key="effect.exact"]')).toHaveText('0.30952');
  await expect(page.locator('#mp-warn')).toContainText('rounds Fisher’s z to 2 decimals');
  await expect(page.locator('#mp-rcode')).toContainText('test_type = "one-tailed"');
});

test('homogeneity test: metapower value shown beside the exact one; NaN from R is said in words', async ({ page }) => {
  await page.selectOption('#mp-test', 'homogen_power');
  await expect(page.locator('#mp-tails')).toBeHidden();
  await run(page).click();
  const c = await refCall(page, { fn: 'homogen_power', es_type: 'd', effect_size: 0.25, study_size: 40, k: 10, i2: 0.5, p: 0.05 });
  for (let i = 1; i <= 5; i++) expect(Math.abs(await val(page, `fixed${i}.r`) - c.fixed[i - 1])).toBeLessThan(1e-12);
  expect(Math.abs(await val(page, 'random.r') - c.random)).toBeLessThan(1e-11);
  expect(Math.abs(await val(page, 'random.exact') - c.exactRandom)).toBeLessThan(1e-13);
  expect(Math.abs(await val(page, 'random.exact') - await val(page, 'random.r'))).toBeGreaterThan(0.05);
  await expect(page.locator('#mp-warn')).toContainText('scale and shape interchanged');
  await page.locator('#mp-n').fill('1000'); await run(page).click();
  await expect(page.locator('#mp-body td[data-key="random.r"]')).toHaveText('NaN (R gives no value)');
  await expect(page.locator('#mp-body td[data-key="random.exact"]')).toHaveAttribute('data-value', /^0\.48858/);
  await expect(page.locator('#mp-warn')).toContainText('R returns NaN');
});

test('subgroups and moderators, including odds ratios from 2x2 tables', async ({ page }) => {
  await page.selectOption('#mp-test', 'subgroup_power');
  await expect(page.locator('#mp-effect')).toBeHidden(); await expect(page.locator('#mp-effects')).toBeVisible();
  await page.locator('#mp-effects').fill('0 0.3 0.6'); await page.locator('#mp-n').fill('120'); await page.locator('#mp-k').fill('12'); await page.locator('#mp-i2').fill('0.75');
  await run(page).click();
  let c = await refCall(page, { fn: 'subgroup_power', es_type: 'd', effect_sizes: [0, 0.3, 0.6], study_size: 120, k: 12, i2: 0.75 });
  expect(Math.abs(await val(page, 'fixed.r') - c.fixed)).toBeLessThan(1e-10);
  expect(Math.abs(await val(page, 'random.r') - c.random)).toBeLessThan(1e-10);
  await page.selectOption('#mp-test', 'mod_power'); await page.selectOption('#mp-es', 'or');
  await expect(page.locator('#mp-effects')).toBeHidden();
  await page.locator('#mp-table').fill('10 10 5 15\n12 8 6 14'); await page.locator('#mp-n').fill('80'); await page.locator('#mp-k').fill('24'); await page.locator('#mp-i2').fill('0.5');
  await run(page).click();
  c = await refCall(page, { fn: 'mod_power', es_type: 'or', con_table: [10, 10, 5, 15, 12, 8, 6, 14], k: 24, i2: 0.5 });
  expect(Math.abs(await val(page, 'fixed.r') - c.fixed)).toBeLessThan(1e-10);
  expect(Math.abs(await val(page, 'random.r') - c.random)).toBeLessThan(1e-10);
  await expect(page.locator('#mp-rcode')).toContainText('con_table = list(g1 = c(10, 10, 5, 15), g2 = c(12, 8, 6, 14))');
});

test('bad input is refused in words; changes clear the result; CSV download', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#mp-body tr')).toHaveCount(4);
  await page.locator('#mp-effect').fill('0,25');
  await expect(page.locator('#mp-body tr')).toHaveCount(0);
  await expect(page.locator('#mp-status')).toHaveText('Not calculated for the current input.');
  await run(page).click();
  await expect(page.locator('#mp-status')).toContainText('decimal point');
  for (const [id, v, msg] of [['#mp-effect', '-0.2', '0 or above'], ['#mp-k', '1', 'at least 2'], ['#mp-i2', '1', 'between 0 and 0.9999'], ['#mp-n', 'abc', 'not a number'], ['#mp-alpha', '', 'is empty']]) {
    await page.locator('#mp-effect').fill('0.25'); await page.locator('#mp-k').fill('10'); await page.locator('#mp-i2').fill('0.5'); await page.locator('#mp-n').fill('40'); await page.locator('#mp-alpha').fill('0.05');
    await page.locator(id).fill(v); await run(page).click();
    await expect(page.locator('#mp-status')).toContainText('Not calculated: '); await expect(page.locator('#mp-status')).toContainText(msg);
    await expect(page.locator('#mp-body tr')).toHaveCount(0);
  }
  await page.locator('#mp-alpha').fill('0.05');
  await page.selectOption('#mp-es', 'or'); await page.locator('#mp-table').fill('10 10 5 14'); await run(page).click();
  await expect(page.locator('#mp-status')).toContainText('must add up to 40');
  await page.locator('#mp-table').fill('10 10 5 15'); await run(page).click();
  await expect(page.locator('#mp-status')).toContainText('Calculated: Pooled effect');
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#mp-csv').click()]);
  expect(d.suggestedFilename()).toBe('meta-analysis-power.csv');
  const text = (await (await import('node:fs/promises')).readFile(await d.path(), 'utf8')).trim().split('\r\n');
  expect(text[0]).toBe('quantity,as_metapower,without_rounding');
  expect(text[1].startsWith('"Common-effect model",0.')).toBe(true);
  expect(text.some((l) => l.startsWith('"Random-effects power with 20 studies"'))).toBe(true);
});
