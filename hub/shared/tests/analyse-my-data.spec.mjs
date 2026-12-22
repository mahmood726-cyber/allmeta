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

test('a shared link reopens the same analysis, including the chosen measure, and recomputes it', async ({ page, context }) => {
  const errors = await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  await page.locator('#mbin').selectOption('RR');
  await expect(page.locator('#out')).toContainText('Pooled RR');
  await page.locator('#share').click();
  const url = await page.locator('#share-url').inputValue();
  expect(url).toContain('#a=');
  await expect(page.locator('#share-out')).toContainText('anyone who has the link can read it');
  const p2 = await context.newPage();
  const e2 = []; p2.on('pageerror', e => e2.push(String(e)));
  await p2.goto(url);
  await expect(p2.locator('#out')).toContainText('Pooled RR');
  await expect(p2.locator('#mbin')).toHaveValue('RR');
  await expect(p2.locator('#data')).toHaveValue(/Aronson 1948/);
  await expect(p2.locator('#share-out')).toContainText('recomputed here');
  expect(e2).toEqual([]); expect(errors).toEqual([]);
});

test('a damaged or foreign link says so and loads nothing; an empty page cannot make a link', async ({ page }) => {
  await open(page);
  await page.goto('/analyse-my-data/index.html#a=AAAA');
  await expect(page.locator('#out')).toContainText('Link could not be opened');
  await expect(page.locator('#data')).toHaveValue('');
  await page.locator('#share').click();
  await expect(page.locator('#share-out')).toContainText('Nothing to share yet');
});

test('a table too large for a link is refused with a reason', async ({ page }) => {
  await open(page);
  let big = 'study,events_treatment,n_treatment,events_control,n_control\n';
  for (let i = 0; i < 800; i++) big += `Study number ${i} ${Math.random().toString(36).slice(2)},${i % 50},${1000 + i},${(i * 7) % 90},${1000 + i}\n`;
  await page.locator('#data').fill(big);
  await page.locator('#share').click();
  await expect(page.locator('#share-out')).toContainText('too large for a link');
});
