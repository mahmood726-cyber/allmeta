import { test, expect } from '@playwright/test';
// The "Categorical moderators, contrasts and permutation tests" panel on meta-regression: what a user sees equals the
// R-validated module (unit/metareg-factors-r.test.mjs checks the module against metafor 4.8-0 rma, anova and
// permutest), and the page's own results and the estimator panel never change.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/meta-regression/index.html');
});
const fitButton = (page) => page.locator('#mrfac-run');
// one category per study of the page's example, cycling a, b, c
const groups = async (page) => page.evaluate(() => 'group\n' + window._almLastStudies().map((_, i) => ['a', 'b', 'c'][i % 3]).join('\n'));

test('categorical moderator: coded automatically, shown values equal the module, main results untouched', async ({ page }) => {
  await expect(page.locator('#mrfac-status')).toHaveText('Not fitted for the current input.');
  await expect(page.locator('#mrfac-csv')).toBeDisabled();
  const mainBefore = await page.locator('#stats-wrap').innerHTML();
  await page.fill('#mrfac-cols', await groups(page));
  await page.locator('#mrfac-usex').uncheck();
  await fitButton(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#mrfac-coef tbody tr')).toHaveCount(3);
  await expect(page.locator('#mrfac-coef tbody th')).toHaveText(['intrcpt', 'groupb', 'groupc']);
  const shown = await page.locator('#mrfac-coef tbody td:nth-child(2)').allTextContents();
  const expected = await page.evaluate(() => {
    const s = window._almLastStudies(), F = window.AlmMetaRegFactors;
    const cols = F.parseColumns(document.getElementById('mrfac-cols').value, s.length);
    const r = F.analyse({ yi: s.map((x) => x.est), vi: s.map((x) => x.v), x: null, columns: cols, method: 'REML', test: 'z', hypText: '', perm: null });
    return { est: r.fit.coef.map((c) => c.estimate.toFixed(4)), pairs: r.terms[0].pairs.map((p) => p.estimate.toFixed(4)), means: r.means.map((m) => m.estimate.toFixed(4)) };
  });
  expect(shown).toEqual(expected.est);
  await expect(page.locator('table.mrfac-term tbody tr')).toHaveCount(3);
  await expect(page.locator('table.mrfac-term tbody th')).toHaveText(['b − a', 'c − a', 'c − b']);
  expect(await page.locator('table.mrfac-term tbody td:nth-child(2)').allTextContents()).toEqual(expected.pairs);
  expect(await page.locator('#mrfac-means tbody td:nth-child(2)').allTextContents()).toEqual(expected.means);
  await expect(page.locator('table.mrfac-term caption')).toContainText('reference a');
  await expect(page.locator('#mrfac-r')).toContainText('mods = ~ group, data = dat, method = "REML", test = "z"');
  await expect(page.locator('#mrfac-r')).toContainText('levels = c("a", "b", "c")');
  await expect(page.locator('#mrfac-r')).toContainText('anova(res, btt = 2:3)');
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(mainBefore);
  await expect(page.locator('#mrfac-csv')).toBeEnabled();
});

test('keeping x gives x plus the category terms; a chosen reference level reorders them', async ({ page }) => {
  await page.fill('#mrfac-cols', (await groups(page)).replace('group', 'group[ref=c]'));
  await fitButton(page).click();
  await expect(page.locator('#mrfac-coef tbody th')).toHaveText(['intrcpt', 'x', 'groupa', 'groupb']);
  await expect(page.locator('#mrfac-means')).toHaveCount(0);
  await expect(page.locator('table.mrfac-term caption')).toContainText('All coefficients (3:4) together');
});

test('linear hypotheses: each row and the joint test; a wrong length is refused by name', async ({ page }) => {
  await page.fill('#mrfac-cols', await groups(page));
  await page.locator('#mrfac-usex').uncheck();
  await page.fill('#mrfac-hyp', '0, 1, -1\n1, 0.5, 0.5 = 0.2');
  await page.selectOption('#mrfac-test', 'knha');
  await fitButton(page).click();
  await expect(page.locator('#mrfac-hyptab tbody tr')).toHaveCount(2);
  await expect(page.locator('#mrfac-hyptab tbody th')).toHaveText(['groupb - groupc = 0', 'intrcpt + 0.5*groupb + 0.5*groupc = 0.2']);
  await expect(page.locator('#mrfac-hyptab caption')).toContainText('All rows together: F(df1 = 2, df2 =');
  await expect(page.locator('#mrfac-r')).toContainText('anova(res, X = rbind(c(0, 1, -1), c(1, 0.5, 0.5)), rhs = c(0, 0.2))');
  await page.fill('#mrfac-hyp', '0, 1');
  await expect(page.locator('#mrfac-coef')).toHaveCount(0);
  await fitButton(page).click();
  await expect(page.locator('#mrfac-status')).toContainText('Not fitted: Hypotheses, line 1: 2 numbers, but the model has 3 coefficients');
  await expect(page.locator('#mrfac-status')).toHaveClass(/mrfac-refused/);
});

test('permutation test: random for the example, exact on request for the model without moderators', async ({ page }) => {
  await page.locator('#mrfac-perm').check();
  await page.fill('#mrfac-iter', '500');
  await fitButton(page).click();
  await expect(page.locator('#mrfac-coef thead th')).toHaveText(['Term', 'Estimate', 'SE', 'z', 'p', 'Permutation p', '95% CI']);
  await expect(page.locator('[data-mrfac="perm"]')).toContainText('500 random permutations');
  const [shown, mod] = await page.evaluate(() => {
    const r = window.AlmMetaRegFactors.last();
    return [Array.from(document.querySelectorAll('#mrfac-coef tbody td:nth-child(6)')).map((e) => e.textContent), r.perm.pval.map((v) => v.toFixed(4))];
  });
  expect(shown).toEqual(mod);
  // the model without moderators: sign flips; exact needs 2^k patterns
  await page.locator('#mrfac-usex').uncheck();
  await page.fill('#f-data', 'A, 0.10, 0.20, 1\nB, 0.30, 0.15, 2\nC, -0.05, 0.25, 3\nD, 0.42, 0.18, 4\nE, 0.20, 0.22, 5\nF, 0.31, 0.12, 6');
  await page.locator('#btn-run').click();
  await page.locator('#mrfac-exact').check();
  await fitButton(page).click();
  await expect(page.locator('#mrfac-coef tbody th')).toHaveText(['intrcpt']);
  await expect(page.locator('[data-mrfac="perm"]')).toContainText('Exact: all 64 distinct sign patterns');
  await expect(page.locator('#mrfac-r')).toContainText('permutest(res, exact = TRUE)');
  await expect(page.locator('#mrfac-r')).not.toContainText('mods =');
});

test('refusals: mixed column, wrong row count; result clears when the data above change; CSV download', async ({ page }) => {
  const k = await page.evaluate(() => window._almLastStudies().length);
  await page.fill('#mrfac-cols', 'g\n' + Array.from({ length: k }, (_, i) => (i === 2 ? 'x1' : String(i))).join('\n'));
  await fitButton(page).click();
  await expect(page.locator('#mrfac-status')).toContainText('"x1" is not a number but ' + (k - 1) + ' other values are');
  await page.fill('#mrfac-cols', 'g\na\nb');
  await fitButton(page).click();
  await expect(page.locator('#mrfac-status')).toContainText('2 data rows, but the page analysed ' + k + ' studies');
  await page.fill('#mrfac-cols', await groups(page));
  await fitButton(page).click();
  await expect(page.locator('#mrfac-coef')).toHaveCount(1);
  const dl = page.waitForEvent('download');
  await page.locator('#mrfac-csv').click();
  expect((await dl).suggestedFilename()).toBe('meta-regression-factors.csv');
  const data = await page.locator('#f-data').inputValue();
  await page.fill('#f-data', data + '\n');
  await expect(page.locator('#mrfac-coef')).toHaveCount(0);
  await expect(page.locator('#mrfac-status')).toHaveText('Not fitted for the current input.');
});

test('the panel leaves autosave and the estimator panel alone', async ({ page }) => {
  await page.fill('#mrfac-cols', await groups(page));
  await page.fill('#mrfac-hyp', '0,1,0,0');
  await fitButton(page).click();
  await expect(page.locator('#mrfac-coef')).toHaveCount(1);
  await expect(page.locator('#mrest-status')).toHaveText('Not fitted for the current input.');
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => /mrfac/.test(k) || /mrfac/.test(localStorage.getItem(k) || '')));
  expect(keys).toEqual([]);
});
