import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "p-uniform*" panel of the p-curve page: what a user sees equals the exact maximisation in R and puni_star
// (p-curve/validate/puni-star-reference.json), results clear when an input changes, unbounded intervals and data
// without a maximum are said in words, and the p-curve analysis above is untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'p-curve', 'validate', 'puni-star-reference.json'), 'utf8'));
const exact = (set, side = 'right', alpha = 0.05) => ref.exact.find((x) => x.set === set && x.side === side && x.alpha === alpha);
const shipped = (set, side = 'right', alpha = 0.05) => ref.r.find((x) => x.set === set && x.side === side && x.alpha === alpha);
const data = (set, se) => { const s = ref.sets.find((q) => q.set === set); return s.yi.map((y, i) => `Trial ${i + 1}, ${y}, ${se ? Math.sqrt(s.vi[i]) : s.vi[i]}`).join('\n'); };
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/p-curve/index.html');
  await expect(page.locator('#pst-run')).toBeVisible();
});
const value = async (page, row, key) => Number(await page.locator(`#pst-body tr[data-row="${row}"] td[data-key="${key}"]`).getAttribute('data-value'));
const interval = async (page, row) => (await page.locator(`#pst-body tr[data-row="${row}"] td[data-key="interval"]`).getAttribute('data-value')).split(' ').map(Number);

test('keyboard user runs the example: estimates, limits and tests equal R; R code and CSV are offered', async ({ page }) => {
  await expect(page.locator('#pst-status')).toHaveText('Not calculated.');
  await expect(page.locator('#pst-csv')).toBeDisabled();
  const pcurveBefore = await page.locator('#tests-body').innerHTML(), puBefore = await page.locator('#pu-body').innerHTML();
  await page.locator('#pst-run').focus(); await page.keyboard.press('Enter');
  const x = exact('sim6'), r = shipped('sim6');
  await expect(page.locator('#pst-status')).toHaveText('p-uniform* fitted to 20 studies (14 significant).');
  expect(Math.abs(await value(page, 'effect', 'estimate') - x.est)).toBeLessThan(1e-8);
  expect(Math.abs(await value(page, 'tau2', 'estimate') - x.tau2)).toBeLessThan(1e-8);
  expect(Math.abs(await value(page, 'tau', 'estimate') - Math.sqrt(x.tau2))).toBeLessThan(1e-8);
  const ci = await interval(page, 'effect'), ti = await interval(page, 'tau2');
  expect(Math.abs(ci[0] - x.lb95)).toBeLessThan(1e-9); expect(Math.abs(ci[1] - x.ub95)).toBeLessThan(1e-9);
  expect(ti[0]).toBe(0); expect(Math.abs(ti[1] - x['tau2.ub95'])).toBeLessThan(1e-9);
  expect(Math.abs(await value(page, 'effect', 'statistic') - x['L.0'])).toBeLessThan(1e-9);
  expect(Math.abs(await value(page, 'effect', 'p') - x['pval.0'])).toBeLessThan(1e-10);
  expect(Math.abs(await value(page, 'tau2', 'statistic') - x['L.het'])).toBeLessThan(1e-9);
  expect(Math.abs(await value(page, 'tau2', 'p') - x['pval.het'])).toBeLessThan(1e-10);
  // puni_star as shipped agrees to its own stopping tolerance
  expect(Math.abs(await value(page, 'effect', 'estimate') - r.est)).toBeLessThan(1e-4);
  expect(Math.abs(ci[0] - r['ci.lb'])).toBeLessThan(5e-4); expect(Math.abs(ci[1] - r['ci.ub'])).toBeLessThan(5e-4);
  await expect(page.locator('#pst-body tr[data-row="effect"] td[data-key="estimate"]')).toHaveText(String(Number(x.est.toPrecision(5))));
  await expect(page.locator('#pst-ci-head')).toHaveText('95% interval (profile likelihood)');
  await expect(page.locator('#pst-studies tr')).toHaveCount(20);
  await expect(page.locator('#pst-studies tr td[data-key="significant"][data-value="1"]')).toHaveCount(14);
  await expect(page.locator('#pst-used')).toContainText('20 studies, 14 of them statistically significant in the positive direction');
  await expect(page.locator('#pst-rcall')).toContainText('puni_star(yi = yi, vi = vi, side = "right", alpha = 0.05, method = "ML")');
  expect(await page.locator('#tests-body').innerHTML()).toBe(pcurveBefore); expect(await page.locator('#pu-body').innerHTML()).toBe(puBefore);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#pst-csv').click()]);
  expect(download.suggestedFilename()).toBe('p-uniform-star.csv');
  const lines = (await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'))).trim().split(/\r?\n/);
  expect(lines[0]).toBe('quantity,estimate,lower,upper,statistic,p');
  expect(Math.abs(Number(lines[1].split(',')[1]) - x.est)).toBeLessThan(1e-8);
  expect(lines.filter((l) => /^"Study \d+",/.test(l))).toHaveLength(20);
  expect(lines[lines.length - 1]).toContain('puni_star(yi = yi, vi = vi');
});

test('standard errors, the negative side, another level and significance level: equal R; results clear when an input changes', async ({ page }) => {
  await page.fill('#pst-data', data('bcg', true));
  await page.selectOption('#pst-scale', 'se'); await page.selectOption('#pst-side', 'left');
  await page.fill('#pst-alpha', '0.1'); await page.fill('#pst-level', '0.8');
  await page.click('#pst-run');
  const x = exact('bcg', 'left', 0.1);
  expect(Math.abs(await value(page, 'effect', 'estimate') - x.est)).toBeLessThan(1e-8);
  const ci = await interval(page, 'effect'), ti = await interval(page, 'tau2');
  expect(Math.abs(ci[0] - x.lb80)).toBeLessThan(1e-8); expect(Math.abs(ci[1] - x.ub80)).toBeLessThan(1e-8);
  expect(Math.abs(ti[0] - x['tau2.lb80'])).toBeLessThan(1e-8); expect(Math.abs(ti[1] - x['tau2.ub80'])).toBeLessThan(1e-8);
  await expect(page.locator('#pst-ci-head')).toHaveText('80% interval (profile likelihood)');
  await expect(page.locator('#pst-studies tr').first().locator('th')).toHaveText('Trial 1');
  await expect(page.locator('#pst-used')).toContainText(`13 studies, ${x.ksig} of them statistically significant in the negative direction`);
  await expect(page.locator('#pst-rcall')).toContainText('side = "left", alpha = 0.1');
  await page.fill('#pst-level', '0.95');
  await expect(page.locator('#pst-out')).toBeHidden();
  await expect(page.locator('#pst-status')).toHaveText('Inputs changed: press Run p-uniform*.');
  await expect(page.locator('#pst-csv')).toBeDisabled();
});

test('every study significant: the missing limits are said in words; data without a maximum and bad input are refused', async ({ page }) => {
  await page.fill('#pst-data', data('all.significant'));
  await page.click('#pst-run');
  const x = exact('all.significant');
  expect(x.lb95).toBe('-Inf'); expect(x['tau2.ub95']).toBe('Inf');
  expect(Math.abs(await value(page, 'effect', 'estimate') - x.est)).toBeLessThan(1e-8);
  await expect(page.locator('#pst-body tr[data-row="effect"] td[data-key="interval"]')).toContainText('no lower limit to');
  await expect(page.locator('#pst-body tr[data-row="tau2"] td[data-key="interval"]')).toContainText('to no upper limit');
  await expect(page.locator('#pst-notes')).toContainText('The interval for the effect has no lower limit and the between-study variance has no upper limit: every study is significant');
  await page.fill('#pst-data', data('no.maximum'));
  await page.click('#pst-run');
  await expect(page.locator('#pst-status')).toContainText('Refused: Every study is statistically significant, and for these effects the likelihood keeps rising');
  await expect(page.locator('#pst-out')).toBeHidden();
  await page.fill('#pst-data', 'A 0,3 0.1\nB 0.2 0.1');
  await page.click('#pst-run');
  await expect(page.locator('#pst-status')).toContainText('Refused: line 1');
  // decimal commas are never read as two numbers ("A; 0,5; 0,04" was once read as effect 0, variance 04)
  for (const text of ['A; 0,5; 0,04\nB; 0,2; 0,03', 'A, 0,5, 0,04\nB, 0,2, 0,03', 'A, 1,5, 2,5\nB, 0,2, 0,03', '0,5 0,04\n0,2 0,03']) {
    await page.fill('#pst-data', text); await page.click('#pst-run');
    await expect(page.locator('#pst-status')).toContainText(/Refused: line 1 .*(decimal commas|decimal point)/); await expect(page.locator('#pst-out')).toBeHidden();
  }
  await page.fill('#pst-data', 'Smith, 2020, 0.5, 0.04\nJones, 2021, 0.2, 0.03'); await page.click('#pst-run');
  await expect(page.locator('#pst-status')).toContainText('p-uniform* fitted to 2 studies');
  await page.fill('#pst-data', 'A 0.3 0.1');
  await page.click('#pst-run');
  await expect(page.locator('#pst-status')).toContainText('Refused: enter at least two studies');
  await page.fill('#pst-data', 'A 0.3 0.1\nB 0.2 -0.1');
  await page.click('#pst-run');
  await expect(page.locator('#pst-status')).toContainText('Refused: line 2: the variance must be above 0.');
  await page.fill('#pst-data', data('sim6')); await page.fill('#pst-alpha', '5');
  await page.click('#pst-run');
  await expect(page.locator('#pst-status')).toContainText('Refused: The significance level must be a number between 0 and 1');
  await expect(page.locator('#pst-csv')).toBeDisabled();
});

test('a one-word first line is a data row and refused, not dropped as a heading; a real heading is still skipped', async ({ page }) => {
  await page.fill('#pst-data', 'Alpha\nA, 0.5, 0.2\nB, 0.4, 0.15\nC, 0.6, 0.25');
  await page.click('#pst-run');
  await expect(page.locator('#pst-status')).toContainText('Refused: line 1 ("Alpha") needs an effect');
  await expect(page.locator('#pst-out')).toBeHidden();
  // The scale above is the default, variance, so the heading must name a variance: an 'se' heading under the variance scale is now refused (headingProblem).
  await page.fill('#pst-data', 'study, effect, variance\nA, 0.5, 0.2\nB, 0.4, 0.15\nC, 0.6, 0.25');
  await page.click('#pst-run');
  await expect(page.locator('#pst-status')).toContainText('p-uniform* fitted to 3 studies');
});
