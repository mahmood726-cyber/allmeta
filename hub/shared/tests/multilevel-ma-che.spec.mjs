import { test, expect } from '@playwright/test';
// The "Correlated and hierarchical effects" panel (#alm-che): what a user sees equals the R reference
// (multilevel-ma/validate/che-reference.json: metafor + clubSandwich + exact maximum; the unit test
// multilevel-che-r.test.mjs checks the engine against all of it), the original tables are untouched,
// stale results clear, and bad input is refused in words.
test.beforeEach(async ({ page }) => { await page.goto('/multilevel-ma/index.html'); });
const val = async (page, sel) => Number(await page.locator(sel).getAttribute('data-value'));
const run = (page) => page.getByRole('button', { name: 'Fit correlated effects model', exact: true });

test('keyboard user fits the example; the page tables above do not change', async ({ page }) => {
  await expect(page.locator('#che-body tr')).toHaveCount(0);
  await expect(page.locator('#che-csv')).toBeDisabled();
  const before = await page.locator('#summary').innerHTML();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#che-status')).toHaveText('Calculated: CHE, REML, assumed correlation 0.6, k = 13 effect sizes in 6 studies.');
  await expect(page.locator('#che-body tr')).toHaveCount(3);
  await expect(page.locator('#che-sens tr')).toHaveCount(6);
  const expected = await page.evaluate(() => {
    const rows = window.__almMlmaParse(document.getElementById('src').value).map((r) => ({ cluster: r.study, y: r.te, v: r.se * r.se }));
    return AlmCHE.fit(rows, { rho: 0.6 });
  });
  expect(await val(page, '#che-body td[data-key="cr2.se"]')).toBe(expected.cr2.se);
  expect(await val(page, '#che-body td[data-key="cr2.df"]')).toBe(expected.cr2.df);
  expect(await val(page, '#che-body td[data-key="cr1.df"]')).toBe(5);
  expect(await page.locator('#summary').innerHTML()).toBe(before);
  await expect(page.locator('#che-csv')).toBeEnabled();
  await expect(page.locator('#che-rcode')).toContainText('V <- vcalc(vi, cluster = study, obs = esid, data = dat, rho = 0.6)');
  await expect(page.locator('#che-rcode')).toContainText('coef_test(res, vcov = "CR2", cluster = dat$study)');
});

test('dat.assink2016 typed into the box gives the values R gives (clubSandwich CR2, Satterthwaite df)', async ({ page }) => {
  const ref = await page.evaluate(async () => {
    const j = await (await fetch('validate/che-reference.json')).json(), s = j.sets.assink2016;
    document.getElementById('src').value = s.study.map((c, i) => c + ', ' + s.yi[i] + ', ' + Math.sqrt(s.vi[i])).join('\n');
    return j.fits.filter((f) => f.set === 'assink2016' && f.rho === 0.6);
  });
  for (const [model, method] of [['CHE', 'REML'], ['CE', 'ML']]) {
    await page.selectOption('#che-model', model); await page.selectOption('#che-method', method);
    await run(page).click();
    await expect(page.locator('#che-status')).toContainText('k = 100 effect sizes in 17 studies');
    const f = ref.find((x) => x.model === model && x.method === method), x = f.exact;
    expect(Math.abs(await val(page, '#che-body td[data-key="cr2.mu"]') - x.mu)).toBeLessThan(1e-9);
    expect(Math.abs(await val(page, '#che-body td[data-key="cr2.se"]') - x.club.se)).toBeLessThan(1e-9);
    expect(Math.abs(await val(page, '#che-body td[data-key="cr2.df"]') - x.club.df)).toBeLessThan(1e-7);
    expect(Math.abs(await val(page, '#che-body td[data-key="cr2.p"]') - x.club.p)).toBeLessThan(1e-9);
    expect(Math.abs(await val(page, '#che-body td[data-key="cr2.lower"]') - x.club.lower)).toBeLessThan(1e-8);
    expect(Math.abs(await val(page, '#che-body td[data-key="cr2.upper"]') - x.club.upper)).toBeLessThan(1e-8);
    expect(Math.abs(await val(page, '#che-comp td[data-key="tau2"]') - x.tau2)).toBeLessThan(1e-9);
    expect(Math.abs(await val(page, '#che-comp td[data-key="omega2"]') - x.omega2)).toBeLessThan(1e-9);
    expect(Math.abs(await val(page, '#che-comp td[data-key="logLik"]') - x.ll)).toBeLessThan(1e-8);
    expect(Math.abs(await val(page, '#che-body td[data-key="cr1.se"]') - f.shipped.cr1.se)).toBeLessThan(1e-5);
    expect(Math.abs(await val(page, '#che-body td[data-key="model.se"]') - x.se)).toBeLessThan(1e-9);
  }
  // 90% interval
  await page.selectOption('#che-level', '0.9'); await run(page).click();
  const f = ref.find((x) => x.model === 'CE' && x.method === 'ML');
  expect(Math.abs(await val(page, '#che-body td[data-key="cr2.lower"]') - f.exact.club90.lower)).toBeLessThan(1e-8);
  await expect(page.locator('#che-rcode')).toContainText('level = 0.9');
});

test('changing an option, the correlation or the data clears the result; a custom correlation joins the table', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#che-body tr')).toHaveCount(3);
  await page.selectOption('#che-method', 'ML');
  await expect(page.locator('#che-body tr')).toHaveCount(0);
  await expect(page.locator('#che-status')).toHaveText('Not calculated for the current input.');
  await page.locator('#che-rho').fill('0.5'); await run(page).click();
  await expect(page.locator('#che-sens tr')).toHaveCount(7);
  await expect(page.locator('#che-sens tr[data-rho="0.5"] th')).toHaveText('0.5 (chosen)');
  await page.locator('#src').fill('1, 0.3, 0.1\n1, 0.2, 0.1\n2, 0.5, 0.2\n2, 0.4, 0.1\n3, 0.1, 0.1');
  await expect(page.locator('#che-body tr')).toHaveCount(0);
  await expect(page.locator('#che-csv')).toBeDisabled();
});

test('bad input is refused in words, never computed', async ({ page }) => {
  for (const [rho, msg] of [['0,6', 'decimal point'], ['1', 'at least 0 and below 1'], ['-0.2', 'at least 0 and below 1'], ['abc', 'must be a number'], ['', 'must be a number']]) {
    await page.locator('#che-rho').fill(rho); await run(page).click();
    await expect(page.locator('#che-status')).toContainText('Not calculated: '); await expect(page.locator('#che-status')).toContainText(msg);
    await expect(page.locator('#che-body tr')).toHaveCount(0);
  }
  await page.locator('#che-rho').fill('0.6');
  await page.locator('#src').fill('A; 0,35; 0,12\nA; 0,28; 0,11\nB; 0,18; 0,09\nB; 0,22; 0,10');
  await run(page).click();
  await expect(page.locator('#che-status')).toContainText('contains a semicolon or a tab');
  await page.locator('#src').fill('1, 0.3, 0.1\n2, 0.2, 0.1\n3, 0.5, 0.2\n4, 0.4, 0.1');
  await run(page).click();
  await expect(page.locator('#che-status')).toContainText('Every study has one effect size');
  await page.selectOption('#che-model', 'CE'); await run(page).click();
  await expect(page.locator('#che-status')).toContainText('Calculated: CE');
  await page.locator('#src').fill('1, 0.3, 0.1\n1, 0.2, 0.1\n1, 0.5, 0.2');
  await run(page).click();
  await expect(page.locator('#che-status')).toContainText('At least two studies are needed');
});

test('CSV download holds the chosen fit and the correlation table; few studies are flagged', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#che-warn')).toContainText('Across the assumed correlations');
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#che-csv').click()]);
  expect(d.suggestedFilename()).toBe('multilevel-correlated-effects.csv');
  const text = (await (await import('node:fs/promises')).readFile(await d.path(), 'utf8')).trim().split('\r\n');
  expect(text[0].startsWith('rho,model,method,k,studies,mu,tau2,omega2,logLik,se_model,se_cr2,df_satterthwaite')).toBe(true);
  expect(text.length).toBe(7);
  expect(text[1].startsWith('0.6,CHE,REML,13,6,')).toBe(true);
  await page.locator('#src').fill('1, 0.3, 0.1\n1, 0.2, 0.1\n2, 0.5, 0.2\n2, 0.4, 0.1\n3, 0.1, 0.1');
  await run(page).click();
  await expect(page.locator('#che-warn')).toContainText('Satterthwaite degrees of freedom are below 4');
});

test('the panel inputs are not written into the page autosave', async ({ page }) => {
  await page.locator('#che-rho').fill('0.33');
  await page.selectOption('#che-model', 'CE');
  await page.waitForTimeout(800);
  const stored = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
  expect(stored).not.toContain('0.33');
});

test('a row whose SE is "0.2junk" is dropped with a named note, never read as 0.2', async ({ page }) => {
  // The page parser (#763) refuses the token and the headline fits the other rows; the panel does the same and says which row.
  await page.evaluate(() => { document.getElementById('src').value = 'A, 0.5, 0.2\nA, 0.7, 0.2junk\nB, 0.1, 0.3\nB, 0.4, 0.3\nC, 0.9, 0.25\nC, 0.2, 0.25'; });
  await run(page).click();
  await expect(page.locator('#che-status')).toContainText('k = 5 effect sizes');
  await expect(page.locator('#che-warn')).toContainText('Row 2 is not read by the main analysis');
});
