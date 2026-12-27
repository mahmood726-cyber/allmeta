import { test, expect } from '@playwright/test';
// component-nma (and its three panels), cross-network, personalised-te, nma-global-inconsistency, transported-nma and
// surrogate-validation printed effects in
// small units with three or four decimals whatever their size: every effect, SE and limit was "-0.000" or "0.000".
// Reference: the page itself on the same data in units 10,000 times larger, where main prints the digits. The fits are
// unit-free (R tests of each page), so the small-unit numbers must be the large-unit numbers / 10,000.
const K = 1e-4;
const scale = (text, sep, first, squared) => text.split('\n').map((l) => {
  const c = l.split(sep); if (!Number.isFinite(Number(c[first]))) return l;
  c[first] = ' ' + Number((c[first] * K).toPrecision(12)) + ' '; c[first + 1] = ' ' + Number((c[first + 1] * (squared ? K * K : K)).toPrecision(12));
  return c.join(sep);
}).join('\n');
const nums = (t) => (t.match(/[-+]?\d+\.\d+(?:e[-+]?\d+)?/g) || []).map(Number);
const errors = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(String(e))); });
test.afterEach(() => expect(errors).toEqual([]));

// Every number of the cells: the small-unit one * 10,000 is the large-unit one, to the digits the latter shows.
async function compare(page, sel, before, tol = 0.00061) {
  const after = await page.locator(sel).allTextContents(), a = nums(before.join(' ')), b = nums(after.join(' '));
  expect(a.length).toBeGreaterThan(3); expect(b.length).toBe(a.length);
  a.forEach((x, i) => expect(Math.abs(b[i] / K - x), `${sel} ${i}: ${b[i]} against ${x}`).toBeLessThanOrEqual(tol));
}

test('component-nma: main panel, multi-arm, interactions and contributions', async ({ page }) => {
  await page.goto('/component-nma/index.html');
  const main = '#comp-body td:nth-child(n+2), #int-body td:nth-child(n+2)';
  const eff = (id) => `#${id} td:nth-child(2), #${id} td:nth-child(3), #${id} td:nth-child(4)`;
  const all = async () => {
    await page.click('#btn-run'); await page.click('#cma-run');
    await page.fill('#cia-src', 'drug+exercise'); await page.click('#cia-run'); await page.click('#ccn-run');
    await expect(page.locator('#ccn-paths tbody tr').first()).toBeVisible();
  };
  const sels = [main, eff('cma-comp-body'), eff('cma-comb-body'), eff('cia-comp-body'), '#ccn-paths td:nth-child(3)'];
  await all(); const before = []; for (const s of sels) before.push(await page.locator(s).allTextContents());
  const src = await page.inputValue('#src'), cma = await page.inputValue('#cma-src');
  await page.fill('#src', scale(src, '|', 2)); await page.fill('#cma-src', scale(cma, '|', 3)); await all();
  for (let i = 0; i < sels.length; i++) await compare(page, sels[i], before[i]);
});

for (const [name, sep, first, squared, sel] of [
  ['cross-network', ',', 1, true, '#results td:nth-child(n+2):nth-child(-n+7)'],
  ['personalised-te', ',', 2, true, '#subgroups td:nth-child(2), #subgroups td:nth-child(3), #subgroups td:nth-child(4), #pred strong'],
  ['nma-global-inconsistency', ',', 2, false, '#per-body td:nth-child(n+2)'],
]) test(name + ': effects in small units show their digits', async ({ page }) => {
  await page.goto(`/${name}/index.html`); await page.click('#btn-run');
  const before = await page.locator(sel).allTextContents();
  await page.fill('#src', scale(await page.inputValue('#src'), sep, first, squared)); await page.click('#btn-run');
  await compare(page, sel, before);
});

test('variances of small-unit data are not shown as 0.0000', async ({ page }) => {
  await page.goto('/personalised-te/index.html');
  await page.fill('#src', scale(await page.inputValue('#src'), ',', 2, true)); await page.click('#btn-run');
  await expect(page.locator('#overall')).toContainText(/2\.4\d+e-10/);
  await page.goto('/nma-global-inconsistency/index.html');
  await page.fill('#src', 'A, B, 0.0001, 0.00002\nA, B, 0.0002, 0.00002\nA, C, 0.0001, 0.00002\nB, C, 0.0001, 0.00003'); await page.click('#btn-run');
  await expect(page.locator('#cmp-body')).not.toContainText('0.0000');
});

test('transported-nma: the league shows its digits', async ({ page }) => {
  await page.goto('/transported-nma/index.html'); await page.click('#btn-example');
  const before = await page.locator('#league td:nth-child(n+2)').allTextContents();
  await page.fill('#f-contrasts', scale(await page.inputValue('#f-contrasts'), ',', 3)); await page.click('#btn-run');
  await compare(page, '#league td:nth-child(n+2)', before);
});

test('surrogate-validation: slope and null crossing with the surrogate in units 1,000 times smaller or larger', async ({ page }) => {
  await page.goto('/surrogate-validation/index.html'); await page.click('#btn-example');
  const src = await page.inputValue('#f-data'), stat = (k) => page.locator('.stat', { hasText: k }).first().locator('.v, .bv').first();
  await expect(stat('Slope')).toHaveText('0.013'); await expect(stat('Fitted null crossing')).toHaveText('9.37');
  const by = (k) => src.split('\n').map((l) => { const c = l.split(','); if (l.startsWith('#')) return l; c[1] = ' ' + Number((c[1] * k).toPrecision(12)); return c.join(','); }).join('\n');
  await page.fill('#f-data', by(1000)); await page.click('#btn-run');
  await expect(stat('Slope')).toHaveText('0.0000126');
  await page.fill('#f-data', by(0.001)); await page.click('#btn-run');
  await expect(stat('Fitted null crossing')).toHaveText('0.00937');
});
