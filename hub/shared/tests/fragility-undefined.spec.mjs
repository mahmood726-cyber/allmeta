// Undefined fragility outputs must stay visibly unavailable. shared/fragility.js returns null (not NaN) for an
// uncomputed fragility index; isFinite(null) is true in JavaScript, so a null must never render as 0, "null" or a
// pooled value (exp(null) = 1 would show as "1.000").
// Case 1: a single study — fragility::frag.ma refuses k = 1, so there is no pooled estimate at all: n/a.
// Cases 2 and 3 are non-significant pooled results. frag.ma (mod.dir = "both") reports for those the number of
// event changes that creates significance, and since the R-validation change the page does too, so they now pin
// R's numbers instead of n/a (fragility 2.0 sourced from CRAN, metafor 4.8-0, R 4.5.1):
// Case 2: two double-zero tables — frag.ma keeps them (drop00 = FALSE, +1/2) and pools OR = 1, 95% CI
//         0.05954112 to 16.79512; FI = 6, FQ = 0.1, "non-significance altered to significance".
// Case 3: 2/20 v 2/20 and 3/30 v 3/30 — FI = 7, FQ = 0.07, same direction.
import { test, expect } from '@playwright/test';

for (const [label, data, pooledText, fi, fq] of [
  ['single study (no pooled estimate)', '2,50,15,50', null, 'n/a', 'n/a'],
  ['double-zero tables only', '0,10,0,10\n0,20,0,20', '1.000 (95% CI 0.060–16.795)', '6', '0.10000'],
  ['non-significant result', '2,20,2,20\n3,30,3,30', undefined, '7', '0.07000'],
]) {
  test(`fragility page shows n/a for an undefined index, R's index for a non-significant result: ${label}`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/fragility/index.html');
    await page.locator('#data').fill(data);
    await page.locator('#btn-run').click();
    // rows are found by their header, not position (P33 L19 added a 'Studies / total participants' row on top)
    const row = h => page.locator('#tbody tr').filter({ has: page.locator('th', { hasText: h }) });
    await expect(row('Fragility index').locator('td')).toHaveText(fi);
    await expect(row('Fragility quotient').locator('td')).toHaveText(fq);
    if (fi !== 'n/a') await expect(row('Direction').locator('td')).toContainText('non-significance altered to significance');
    if (pooledText === null) await expect(row('Pooled').locator('td')).not.toContainText('1.000');
    else if (pooledText) await expect(row('Pooled').locator('td')).toHaveText(pooledText);
    // "moved above/below the null" in the Direction row is wording, not a rendered null value
    expect((await page.locator('#tbody').innerText()).replace(/(above|below) the null/g, '')).not.toContain('null');
    expect(errors).toEqual([]);
  });
}
