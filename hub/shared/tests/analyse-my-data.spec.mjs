// "Analyse my data" in the browser: every example is recognised, the checks speak, the numbers shown equal the engine,
// pasted messy data is caught, and the page does not scroll sideways on a phone.
import { test, expect } from '@playwright/test';

test('share output clears when opening a saved outcome, editing data or changing measure', async ({ page }) => {
  await open(page);
  await page.locator('#data').fill(await page.evaluate(() => window.AlmAnalyseExamples['binary-bcg'].text));
  await page.locator('#outcome-name').fill('Binary outcome');
  await page.locator('#go').click();
  await page.locator('#example').selectOption('continuous');
  await page.locator('#share').click();
  await expect(page.locator('#share-url')).toBeVisible();
  await page.getByRole('button', { name: 'Open Binary outcome', exact: true }).click();
  await expect(page.locator('#share-out')).toBeEmpty();

  await page.locator('#share').click();
  await expect(page.locator('#share-url')).toBeVisible();
  await page.locator('#mbin').selectOption('RR');
  await expect(page.locator('#share-out')).toBeEmpty();

  await page.locator('#share').click();
  await expect(page.locator('#share-url')).toBeVisible();
  await page.locator('#data').fill('study,yi,sei\nA,0.2,0.1\nB,0.3,0.2');
  await expect(page.locator('#share-out')).toBeEmpty();
});

test('share link round trip keeps measure and saved plan, and recomputes after checks', async ({ page }) => {
  await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  await page.locator('#mbin').selectOption('RR');
  await page.locator('#go-plan').click();
  await page.locator('.plan-item[data-id="loo"]').getByRole('checkbox').uncheck();
  await page.locator('#plan-run').click();
  const before = await page.locator('[data-result="main"]').innerText();
  const text = await page.locator('#data').inputValue();
  await page.locator('#share').click();
  await expect(page.locator('#share-url')).toBeVisible();
  const url = await page.locator('#share-url').inputValue();
  expect(url).toContain('#a=');
  expect(new URL(url).search).toBe('');
  await expect(page.locator('#share-out')).toContainText('anyone who has the link can read it');
  await page.evaluate(() => localStorage.clear());
  await page.goto(url);
  await expect(page.locator('#data')).toHaveValue(text);
  await expect(page.locator('#mbin')).toHaveValue('RR');
  await expect(page.locator('#out')).toContainText('Checks on your data');
  await expect(page.locator('.plan-item[data-id="loo"]').getByRole('checkbox')).not.toBeChecked();
  await expect(page.locator('[data-result="main"]')).toHaveCount(0);
  await page.locator('#plan-run').click();
  await expect(page.locator('[data-result="main"]')).toHaveText(before, { useInnerText: true });
});

test('share link rejects damaged links', async ({ page }) => {
  for (const hash of ['#a=!', '#a=', '#a=abcd']) {
    await page.goto('/analyse-my-data/index.html' + hash);
    await expect(page.locator('#out')).toContainText('Link could not be opened');
    await expect(page.locator('#data')).toHaveValue('');
  }
});

test('share link refuses a too-large table with a reason', async ({ page }) => {
  await open(page);
  await page.locator('#data').evaluate(el => { el.value = 'study,yi,sei\n' + 'A,0.2,0.1\n'.repeat(22000); });
  await page.locator('#share').click();
  await expect(page.locator('#share-out')).toContainText('too large for a link');
  await expect(page.locator('#share-url')).toHaveCount(0);
});

test('share link on an empty page explains that there is nothing to share', async ({ page }) => {
  await open(page);
  await page.locator('#share').click();
  await expect(page.locator('#share-out')).toContainText('Nothing to share');
  await expect(page.locator('#share-url')).toHaveCount(0);
});

test('share link keeps a saved plan for generic effects', async ({ page }) => {
  await open(page);
  await page.locator('#example').selectOption('effect-se');
  await page.locator('#go-plan').click();
  await page.locator('#plan-run').click();
  await page.locator('#share').click();
  await expect(page.locator('#share-url')).toBeVisible();
  const url = await page.locator('#share-url').inputValue();
  await page.goto(url);
  await expect(page.locator('#plan')).toBeVisible();
  await expect(page.locator('#out')).not.toContainText('Link could not be opened');
  await page.locator('#go').click();
  await expect(page.locator('#few-studies')).toBeVisible();
});

test('share link opens legacy text and measure, ignores supplied results and retains safeguards', async ({ page }) => {
  await open(page);
  const packed = await page.evaluate(() => window.AlmUrlPack.pack({ v: 1,
    text: window.AlmAnalyseExamples['binary-bcg'].text, measure: 'RR', result: { est: 999999 } }));
  await page.goto('/analyse-my-data/index.html#a=' + packed);
  await expect(page.locator('#mbin')).toHaveValue('RR');
  await expect(page.locator('#out')).toContainText('Checks on your data');
  await page.locator('#go').click();
  await expect(page.locator('#out')).toContainText('Pooled RR: 0.489');
  await expect(page.locator('#out')).not.toContainText('999999');
  const small = await page.evaluate(() => window.AlmUrlPack.pack({ v: 1, text: window.AlmAnalyseExamples['effect-se'].text }));
  await page.goto('/analyse-my-data/index.html#a=' + small);
  await expect(page.locator('#plan')).toBeVisible();
  await page.locator('#go').click();
  await expect(page.locator('#few-studies')).toBeVisible();
});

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

test('a row with more fields than the header is named and left out, never analysed with shifted columns', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#data').fill('study,est,se\nSmith, 2020,0.3,0.2\nB,0.5,0.1\nC,0.1,0.15\nD,0.2,0.2');
  await page.locator('#go').click();
  const out = page.locator('#out');
  await expect(out).toContainText('Row 1 (4 fields) does not have the 3 fields of the header');
  await expect(out).toContainText('must be in double quotes');
  await expect(out).toContainText('3 studies');                       // before the fix: 4 studies, the first with effect 2020
  await expect(out).not.toContainText('2020.');
  await page.locator('#data').fill('study,est,se\n"Smith, 2020",0.3,0.2\nB,0.5,0.1\nC,0.1,0.15\nD,0.2,0.2');
  await page.locator('#go').click();
  await expect(out).toContainText('4 studies');
  await expect(out).not.toContainText('does not have the 3 fields');
  expect(errors).toEqual([]);
});

test('effect + SE table: an SE far off scale and a repeated study are named, with the row numbers intact', async ({ page }) => {
  const errors = await open(page);
  const rows = ['study,yi,sei']; for (let i = 0; i < 12; i++) rows.push('S' + i + ',' + (0.2 + 0.05 * (i % 4)) + ',' + (0.1 + 0.02 * (i % 5)));
  rows[4] = 'S3,0.25,0.01'; rows[8] = 'S7,0.3,3';
  await page.locator('#data').fill(rows.join('\n'));
  await page.locator('#go').click();
  await expect(page.locator('#out')).toContainText('standard error in row 4 is much smaller');
  await expect(page.locator('#out')).toContainText('standard error in row 8 is much larger');
  expect(errors).toEqual([]);
});

test('several effects per study and few studies: the safeguard tables appear and the shown result is unchanged', async ({ page }) => {
  const errors = await open(page);
  const data = 'study,yi,sei\nA,0.30,0.20\nA,0.35,0.22\nB,0.10,0.18\nB,0.15,0.20\nC,0.50,0.25\nD,0.20,0.15\nD,0.25,0.17\nE,0.40,0.20';
  await page.locator('#data').fill(data); await page.locator('#go').click();
  await expect(page.locator('#cluster-check')).toContainText('cluster-robust');
  await expect(page.locator('#cluster-check tbody tr')).toHaveCount(4);
  await expect(page.locator('#out')).toContainText('0.258 (95% CI 0.099 to 0.417)'); // rma(test = "adhoc"); plain Hartung-Knapp gives 0.156 to 0.360;
  await page.locator('#data').fill('study,yi,sei\nA,0.30,0.20\nB,0.10,0.18\nC,0.50,0.25\nD,0.20,0.15');
  await page.locator('#go').click();
  await expect(page.locator('#few-studies')).toContainText('Hartung-Knapp');
  await expect(page.locator('#cluster-check')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('effect + SE with log odds ratios (negative values): normal rows are not skipped or called outliers; a bad SE is still named', async ({ page }) => {
  const errors = await open(page);
  const rows = ['study,logOR,se']; const y = [-0.35, -0.2, 0.05, -0.5, -0.1, -0.3, -0.25, 0.1, -0.4, -0.15];
  y.forEach((v, i) => rows.push('S' + i + ',' + v + ',' + (0.15 + 0.02 * (i % 4))));
  await page.locator('#data').fill(rows.join('\n')); await page.locator('#go').click();
  await expect(page.locator('#out')).toContainText('Pooled');
  await expect(page.locator('#out')).not.toContainText('far from what the other studies predict');
  await expect(page.locator('#out')).not.toContainText('much smaller than in the other studies');
  rows[3] = 'S2,0.05,0.002';
  await page.locator('#data').fill(rows.join('\n')); await page.locator('#go').click();
  await expect(page.locator('#out')).toContainText('standard error in row 3 is much smaller');
  expect(errors).toEqual([]);
});

test('match the paper: choose DerSimonian-Laird with the z interval, see it beside the shown result and the R call', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  await expect(page.locator('#out')).toContainText('Pooled OR: 0.475 (95% CI 0.316 to 0.713)');
  await expect(page.locator('#as-published')).toContainText('rma(yi, vi, method = "DL", test = "z")');
  await page.locator('#ap-est').selectOption('PM'); await page.locator('#ap-ci').selectOption('hk');
  await expect(page.locator('#as-published')).toContainText('rma(yi, vi, method = "PM", test = "knha")');
  await expect(page.locator('#as-published tbody tr')).toHaveCount(21);
  await page.locator('#ap-preset').selectOption('REML|hk'); await expect(page.locator('#ap-est')).toHaveValue('REML'); await expect(page.locator('#ap-ci')).toHaveValue('hk');
  await page.locator('#ap-est').selectOption('SJ'); await expect(page.locator('#ap-preset')).toHaveValue(''); // the menu does not go on naming a setting that is no longer shown
  await page.locator('#ap-est').selectOption('DL'); await expect(page.locator('#ap-preset')).toHaveValue('DL|hk');
  await expect(page.locator('#out')).toContainText('Pooled OR: 0.475 (95% CI 0.316 to 0.713)');
  expect(errors).toEqual([]);
});
