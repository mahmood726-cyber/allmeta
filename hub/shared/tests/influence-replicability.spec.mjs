import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Replicability" panel of the influence page: what a user sees equals R (metarep 1.2.1 and the definitions in base R;
// unit/b1-influence-replicability-r.test.mjs checks the module on every reference call), and it never touches the main table.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'influence', 'validate', 'replicability-reference.json'), 'utf8'));
const text = (set) => ref.sets[set].te.map((te, i) => `${te}, ${ref.sets[set].se[i]}, S${i + 1}`).join('\n');
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300));
const mainHtml = async (page) => (await page.locator('#body').innerHTML()).replace(/ data-autosave-index="\d+"/g, '');

test.beforeEach(async ({ page }) => {
  await page.goto('/influence/index.html');
  await expect(page.locator('#body tr').first()).toBeVisible();
});

test('keyboard user: the page example, default claim; r-value, bounds and curve equal R; main table unchanged', async ({ page }) => {
  const before = await mainHtml(page);
  await expect(page.locator('#repl-status')).toHaveText('Not calculated.');
  await expect(page.locator('#repl-csv')).toBeDisabled();
  await page.locator('#repl-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#repl-status')).toHaveText('Calculated for 10 studies.');
  const c = ref.calls.find((q) => q.set === 'page.example' && q.u === 2 && q.t === 0.05 && q.alternative === 'two-sided');
  expect(rel(Number(await page.locator('#repl-result').getAttribute('data-r')), c.own)).toBeLessThan(1e-10);
  expect(rel(Number(await page.locator('#repl-result').getAttribute('data-r')), c.r)).toBeLessThan(1e-10);
  await expect(page.locator('#repl-result')).toHaveAttribute('data-side', c.side);
  await expect(page.locator('#repl-result')).toContainText('Truncated Pearson (t = 0.05)');
  const um = ref.umax.find((q) => q.set === 'page.example' && q.t === 0.05 && q.alternative === 'two-sided' && q.confidence === 0.95);
  await expect(page.locator('#repl-bounds')).toHaveAttribute('data-u-less', String(um['own.uL']));
  await expect(page.locator('#repl-bounds')).toHaveAttribute('data-u-greater', String(um['own.uR']));
  await expect(page.locator('#repl-body tr')).toHaveCount(10);
  for (const side of ['less', 'greater']) for (const q of ref.calls.filter((x) => x.set === 'page.example' && x.t === 0.05 && x.alternative === side)) {
    expect(rel(Number(await page.locator(`#repl-body td[data-key="${side}.${q.u}"]`).getAttribute('data-value')), q.own), `${side} u=${q.u}`).toBeLessThan(1e-10);
  }
  await expect(page.locator('#repl-notes')).toContainText('R was not run');
  await expect(page.locator('#repl-r')).toContainText("metarep(m, u = 2, t = 0.05, alternative = 'two-sided', report.u.max = TRUE, confidence = 0.95)");
  expect(await mainHtml(page)).toBe(before);
  await expect(page.locator('#repl-csv')).toBeEnabled();
});

test('u = 7 on the page example: tied z-values, the page follows the definition and labels the metarep emulation', async ({ page }) => {
  await page.fill('#repl-u', '7'); await page.selectOption('#repl-alt', 'greater');
  await page.getByRole('button', { name: 'Calculate replicability' }).click();
  const c = ref.calls.find((q) => q.set === 'page.example' && q.u === 7 && q.t === 0.05 && q.alternative === 'greater');
  expect(rel(Number(await page.locator('#repl-result').getAttribute('data-r')), c.own)).toBeLessThan(1e-10);
  expect(c.r / c.own).toBeGreaterThan(27);
  await expect(page.locator('#repl-notes')).toContainText('emulated metarep statistic is ' + c.r.toFixed(4));
  await expect(page.locator('#repl-notes')).toContainText('identical z-values');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download replicability CSV' }).click()]);
  expect(download.suggestedFilename()).toBe('replicability.csv');
  const csv = readFileSync(await download.path(), 'utf8');
  expect(csv).toContain('claim,greater,7,'); expect(csv).toContain('emulated_metarep_r_value,greater,7,' + String(c.r).slice(0, 12)); expect(csv).toContain('"Jones; Park; Garcia; Ahmed"');
});

test('reference data sets through the page, every assumption: equal to the definition in base R', async ({ page }) => {
  const sample = ref.calls.filter((q, i) => i % 23 === 0 && ['bcg', 'normand1999', 'hackshaw1998', 'sim5', 'sim9', 'very.strong', 'ties.three', 'mixed.directions'].includes(q.set));
  expect(sample.length).toBeGreaterThan(15);
  for (const q of sample) {
    await page.fill('#src', text(q.set));
    await page.fill('#repl-u', String(q.u)); await page.selectOption('#repl-alt', q.alternative);
    await page.selectOption('#repl-model', q.t === 1 ? 't1' : q.t === 0.05 ? 't0.05' : 'custom'); if (q.t === 0.5) await page.fill('#repl-t', '0.5');
    await page.click('#repl-run');
    await expect(page.locator('#repl-status')).toContainText('Calculated for');
    expect(rel(Number(await page.locator('#repl-result').getAttribute('data-r')), q.own), `${q.set} u=${q.u} t=${q.t} ${q.alternative}`).toBeLessThan(1e-10);
  }
  const cm = ref.common.filter((q, i) => i % 19 === 0);
  for (const q of cm) {
    await page.fill('#src', text(q.set)); await page.fill('#repl-u', String(q.u)); await page.selectOption('#repl-alt', q.alternative); await page.selectOption('#repl-model', 'common');
    await page.click('#repl-run');
    expect(rel(Number(await page.locator('#repl-result').getAttribute('data-r')), q.r), `common ${q.set} u=${q.u} ${q.alternative}`).toBeLessThan(1e-10);
    await expect(page.locator('#repl-result')).toContainText('Common-effect');
  }
});

test('changed input or option clears the result; bad entries are refused with a reason', async ({ page }) => {
  await page.click('#repl-run');
  await expect(page.locator('#repl-body tr')).toHaveCount(10);
  await page.selectOption('#repl-conf', '0.9');
  await expect(page.locator('#repl-out')).toBeEmpty();
  await expect(page.locator('#repl-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#repl-csv')).toBeDisabled();
  await page.click('#repl-run');
  await expect(page.locator('#repl-body tr')).toHaveCount(10);
  await page.fill('#src', (await page.locator('#src').inputValue()) + '\n0.1, 0.1, Extra');
  await expect(page.locator('#repl-out')).toBeEmpty();
  await page.click('#repl-run');
  await expect(page.locator('#repl-body tr')).toHaveCount(11);
  await page.fill('#repl-u', '12'); await page.click('#repl-run');
  await expect(page.locator('#repl-status')).toContainText('Not calculated:');
  await expect(page.locator('#repl-out')).toBeEmpty();
  await page.fill('#repl-u', '2,5'); await page.click('#repl-run');
  await expect(page.locator('#repl-status')).toHaveText('Not calculated: u must be a whole number.');
  await page.fill('#repl-u', '2'); await page.selectOption('#repl-model', 'custom');
  await expect(page.locator('#repl-t')).toBeEnabled();
  await page.fill('#repl-t', '0,5'); await page.click('#repl-run');
  await expect(page.locator('#repl-status')).toHaveText('Not calculated: Write the threshold with a decimal point.');
  await page.fill('#repl-t', '1.5'); await page.click('#repl-run');
  await expect(page.locator('#repl-status')).toContainText('Not calculated:');
  await page.fill('#src', '0.2, 0.1, A\nabc'); await page.fill('#repl-t', '0.5'); await page.click('#repl-run');
  await expect(page.locator('#repl-status')).toContainText('Not calculated:');
});

test('panel inputs are not saved by autosave and have accessible names', async ({ page }) => {
  await page.fill('#repl-u', '3'); await page.selectOption('#repl-alt', 'less');
  await page.waitForTimeout(700);
  const stored = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  await page.reload();
  await expect(page.locator('#repl-u')).toHaveValue('2');
  await expect(page.locator('#repl-alt')).toHaveValue('two-sided');
  expect(stored).not.toContain('repl-');
  await expect(page.getByLabel('Claim: at least u studies, u =')).toBeVisible();
  await expect(page.getByLabel('Assumption')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Replicability/ })).toBeVisible();
});
