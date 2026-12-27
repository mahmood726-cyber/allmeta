import { test, expect } from '@playwright/test';
// The cinema page read from a network: what a user sees for Senn 2013 equals the R-checked module
// (unit/b10-cinema-data-r.test.mjs checks cinema/cinema-data.js against netmeta 3.4), no domain starts at
// "no concerns", what the data cannot show stays unresolved, and a hand-entered judgement counts only with a reason.
const twoArm = (text) => text.split('\n').filter((l) => !/^Willms1999/.test(l)).join('\n');
const rowOf = (page, label) => page.locator('#body tr').filter({ has: page.locator(`input[value="${label}"]`) });

test('a new comparison starts unresolved and is not rated', async ({ page }) => {
  await page.goto('/cinema/index.html');
  await page.click('#btn-add');
  const row = page.locator('#body tr').last();
  for (const d of ['within', 'reporting', 'indirect', 'imprecision', 'hetero', 'incoherence']) await expect(row.locator(`select[data-key="${d}"]`)).toHaveValue('unclear');
  await expect(row.locator('.sugg .chip')).toHaveText('Not fully assessed');
});

test('Senn 2013 without its three-arm trial (the B10 use case): data-derived judgements, unresolved domains, reasons', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/cinema/index.html');
  await page.click('#btn-senn');
  await page.fill('#net-data', twoArm(await page.inputValue('#net-data')));
  await page.fill('#net-delta', '0.5');
  await page.locator('#btn-assess').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#net-status')).toContainText('25 studies, 10 treatments, 45 comparisons; random effects, tau-squared 0.1144');
  await expect(page.locator('#net-status')).toContainText('Design-by-treatment test Q = 22.38 on 5 df, p = 0.0004');
  await expect(page.locator('#net-status')).toContainText('25 of 25 studies have no risk of bias rating');
  await expect(page.locator('#body tr')).toHaveCount(45);
  const row = rowOf(page, 'plac vs rosi');
  // what the page shows equals the module on the same rows
  const exp = await page.evaluate(() => {
    const rows = AlmCinemaData.parseRows(document.getElementById('net-data').value).rows;
    const c = AlmCinemaData.assess(rows, { model: 'random', delta: 0.5 }).comparisons.find((x) => x.label === 'plac vs rosi');
    return { imprecision: c.domains.imprecision, hetero: c.domains.hetero, incoherence: c.domains.incoherence };
  });
  for (const d of ['imprecision', 'hetero', 'incoherence']) {
    await expect(row.locator(`select[data-key="${d}"]`)).toHaveValue(exp[d].level);
    await expect(row.locator(`select[data-key="${d}"]`).locator('xpath=..')).toContainText('From data: ' + exp[d].text);
  }
  await expect(row.locator('select[data-key="imprecision"]').locator('xpath=..')).toContainText('95% CI 0.974 to 1.488; clinically important difference 0.500');
  await expect(row.locator('select[data-key="incoherence"]').locator('xpath=..')).toContainText('Direct 1.180 (0.886 to 1.474), indirect 1.397 (0.867 to 1.927), difference p = 0.4819');
  for (const d of ['within', 'reporting', 'indirect']) {
    await expect(row.locator(`select[data-key="${d}"]`)).toHaveValue('unclear');
    await expect(row.locator(`select[data-key="${d}"]`).locator('xpath=..')).toContainText('Not assessed from data');
  }
  await expect(row.locator('.sugg')).toContainText('Unresolved: Within-study bias, Reporting bias, Indirectness');
  // rating by hand without reasons gives no rating; reasons complete it
  await row.locator('select[data-key="within"]').selectOption('none');
  await rowOf(page, 'plac vs rosi').locator('select[data-key="reporting"]').selectOption('undetected');
  await rowOf(page, 'plac vs rosi').locator('select[data-key="indirect"]').selectOption('none');
  const r2 = rowOf(page, 'plac vs rosi');
  await expect(r2.locator('.sugg .chip')).toHaveText('Not fully assessed');
  await expect(r2.locator('.final-status')).toContainText('Not justified: no rationale for Within-study bias, Reporting bias, Indirectness');
  for (const d of ['within', 'reporting', 'indirect']) await r2.locator(`input[data-rationale="${d}"]`).fill('reason for ' + d);
  await expect(r2.locator('.sugg .chip')).toHaveText('High');
  await expect(r2.locator('.final-status .chip')).toHaveText('High');
  // changing a data-derived judgement makes it the reviewer's, and it then needs a reason
  await r2.locator('select[data-key="hetero"]').selectOption('some');
  const r3 = rowOf(page, 'plac vs rosi');
  await expect(r3.locator('select[data-key="hetero"]').locator('xpath=..')).toContainText('Changed by reviewer. Data rule gives No concerns');
  await expect(r3.locator('.sugg .chip')).toHaveText('Not fully assessed');
  expect(errors).toEqual([]);
});

test('study ratings in the rows give within-study bias and indirectness; bad input is refused and the table kept', async ({ page }) => {
  await page.goto('/cinema/index.html');
  await page.click('#btn-senn');
  const rated = twoArm(await page.inputValue('#net-data')).split('\n').map((l) => l + (/rosi/.test(l) ? ', 3, 1' : ', 1, 1')).join('\n');
  await page.fill('#net-data', rated);
  await page.fill('#net-delta', '0.5');
  await page.selectOption('#net-rob-rule', 'highest');
  await page.click('#btn-assess');
  const row = rowOf(page, 'plac vs rosi');
  await expect(row.locator('select[data-key="within"]')).toHaveValue('major');
  await expect(row.locator('select[data-key="within"]').locator('xpath=..')).toContainText('From data: Contribution of studies at low / moderate / high risk of bias');
  await expect(row.locator('select[data-key="indirect"]')).toHaveValue('none');
  await expect(row.locator('.sugg')).toContainText('Unresolved: Reporting bias');
  await page.fill('#net-delta', '-1');
  await page.click('#btn-assess');
  await expect(page.locator('#net-status')).toContainText('must be a number above 0');
  await page.fill('#net-delta', '0.5');
  await page.fill('#net-data', 'S1, a, b, 0.1, 0');
  await page.click('#btn-assess');
  await expect(page.locator('#net-status')).toContainText('Not assessed: Row 1: the standard error must be a number above 0.');
  await expect(page.locator('#body tr')).toHaveCount(45);
});

test('a label turned round turns the shown estimate round; another label clears it', async ({ page }) => {
  await page.goto('/cinema/index.html', { waitUntil: 'networkidle' });
  await page.locator('#net-data').fill('S1,A,B,0.5,0.1\nS2,A,B,0.5,0.1\nS3,A,B,0.5,0.1');
  await page.locator('#net-delta').fill('0.2');
  await page.locator('#btn-assess').click();
  const label = page.locator('#body input[data-key="comparison"]').first();
  await expect(page.locator('#body')).toContainText('-0.613 to -0.387');
  await label.fill('B vs A'); await label.press('Tab');
  await expect(page.locator('#body')).toContainText('0.387 to 0.613');
  await expect(page.locator('#body')).not.toContainText('-0.613');
  await label.fill('A vs C'); await label.press('Tab');
  await expect(page.locator('#body')).not.toContainText('0.387');
  await expect(page.locator('#net-status')).toContainText('were cleared');
});
