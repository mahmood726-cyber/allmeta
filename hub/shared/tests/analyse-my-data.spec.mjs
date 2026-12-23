// "Analyse my data" in the browser: every example is recognised, the checks speak, the numbers shown equal the engine,
// pasted messy data is caught, and the page does not scroll sideways on a phone.
import { test, expect } from '@playwright/test';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/analyse-my-data/index.html');
  await expect(page.locator('#example')).toBeVisible();
  return errors;
}
const want = { 'binary-bcg': 'Binary outcome in two groups', continuous: 'Continuous outcome', 'effect-se': 'Effect sizes with standard errors',
  'effect-ci-hr': 'Effect sizes with confidence limits', correlation: 'Correlations', dta: 'Diagnostic test accuracy', network: 'Network of treatments',
  'dose-response': 'Dose-response', proportion: 'Single-group proportions' };

test('each example is recognised, analysed or routed, with no script error', async ({ page }) => {
  const errors = await open(page);
  for (const [k, title] of Object.entries(want)) {
    await page.locator('#example').selectOption(k);
    await expect(page.locator('#out .panel').first()).toContainText(title);
    await expect(page.locator('#out')).toContainText('Recommended analysis');
  }
  expect(errors).toEqual([]);
});

test('BCG example: pooled odds ratio, a prediction interval, a methods paragraph and an R script appear', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  await expect(page.locator('#out')).toContainText('Pooled OR: 0.475 (95% CI 0.316 to 0.713)');
  await expect(page.locator('#out')).toContainText('prediction interval');
  await expect(page.locator('#methods')).toContainText('REML');
  await expect(page.locator('#out pre').first()).toContainText('rma(measure = "OR"');
  await page.locator('#mbin').selectOption('RR');
  await expect(page.locator('#out')).toContainText('Pooled RR: 0.4');
  expect(errors).toEqual([]);
});

test('messy pasted data is caught with the rows named, and rows that cannot be used are left out', async ({ page }) => {
  await open(page);
  await page.locator('#example').selectOption('messy');
  const out = page.locator('#out');
  await expect(out).toContainText('More events than participants');
  await expect(out).toContainText('non-numeric');
  await expect(out).toContainText('more than once');
  await expect(out).toContainText('could not be used and were left out');
});

test('unrecognised data is told so, not guessed', async ({ page }) => {
  await open(page);
  await page.locator('#data').fill('foo,bar\n1,2\n3,4');
  await page.locator('#go').click();
  await expect(page.locator('#out')).toContainText('Not recognised');
  await expect(page.locator('#out')).toContainText('Expected columns');
});

test('no sideways scroll on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  await expect(page.locator('#out')).toContainText('Pooled OR');
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1] + 1);
});

test('methods paragraph comes from the shared writer: results sentence, items still to add, references', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  const m = page.locator('#methods');
  await expect(m).toContainText('restricted maximum likelihood');
  await expect(m).toContainText('Hartung-Knapp');
  await expect(m).toContainText('pooled OR was 0.47');
  await expect(m).not.toContainText('checked against R'); // not claimed before the R check has run
  await expect(page.locator('#methods-notes')).toContainText('Still to add');
  await expect(page.locator('#methods-notes')).toContainText('reporting bias');
  await expect(page.locator('#methods-notes details')).toContainText('Viechtbauer');
  expect(errors).toEqual([]);
});

test('an extra check from the shared checker names the right pasted row (arms swapped)', async ({ page }) => {
  const errors = await open(page);
  const rows = ['study,events_treatment,n_treatment,events_control,n_control'];
  for (let i = 0; i < 10; i++) rows.push(`S${i + 1},${20 + i % 3},200,${50 + i % 4},200`);
  rows[7] = 'S7,52,200,22,200'; // row 7 has its arms the wrong way round
  await page.locator('#data').fill(rows.join('\n'));
  await page.locator('#go').click();
  await expect(page.locator('#out')).toContainText('opposite way');
  await expect(page.locator('#out')).toContainText('Row 7');
  expect(errors).toEqual([]);
});

test('moderator panel: latitude regression matches metafor, switching to a group column gives a subgroup test, none when no extra column', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  await expect(page.locator('#mod-col')).toHaveCount(0);
  await page.locator('#example').selectOption('binary-bcg-latitude');
  await page.locator('#mbin').selectOption('RR'); // the metafor reference below is for the risk ratio
  await expect(page.locator('#mod-out')).toContainText('Slope per unit of latitude: -0.029');
  await expect(page.locator('#mod-out')).toContainText('R-squared 75.6%');
  await expect(page.locator('#mod-out')).toContainText('p = 0.005');
  const t = (await page.locator('#data').inputValue()).split('\n').map((l, i) => i === 0 ? l + ',zone' : l ? l + ',' + (Number(l.split(',').pop()) < 30 ? 'low' : 'high') : l).join('\n');
  await page.locator('#data').fill(t); await page.locator('#go').click();
  await expect(page.locator('#mod-col option')).toHaveCount(2);
  await page.locator('#mod-col').selectOption({ label: 'zone (groups: subgroup analysis)' });
  await expect(page.locator('#mod-out')).toContainText('Q = 3.52 on 1 df, p = 0.060');
  expect(errors).toEqual([]);
});
