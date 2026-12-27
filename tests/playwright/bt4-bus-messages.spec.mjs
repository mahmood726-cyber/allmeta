import { test, expect } from '@playwright/test';

// "Load from bus" / "Save to bus" report through window.Toast (shared/toast.js). Twelve pages used
// it without loading the file, so the buttons gave no answer at all: an empty bus, a save, a failed
// save and, on gosh-metareg, shared studies left out for want of a moderator, all looked the same.

const KEY = 'ma-studies-v1';
const LOAD = ['bayesian-mcmc', 'copas', 'gosh', 'gosh-metareg', 'influence', 'limit-ma', 'pet-peese', 'pubbias-tests'];
const SAVE = ['bayesian-mcmc', 'bma-tau-priors', 'copas', 'cross-design', 'gosh', 'gosh-metareg', 'influence', 'limit-ma', 'pet-peese', 'pubbias-tests'];
const SEND = ['mh-peto', 'proportion-ma'];

const press = (page, name) => page.evaluate(n => {
  const b = [...document.querySelectorAll('button')].find(e => e.textContent.trim() === n);
  if (!b) throw new Error(`no button "${n}"`);
  b.click();
}, name);
const toast = page => page.locator('.toast-item').last();

for (const app of LOAD) {
  test(`${app}: Load from bus says that nothing is shared yet`, async ({ page }) => {
    await page.goto(`/${app}/index.html`);
    await page.evaluate(k => localStorage.removeItem(k), KEY);
    await press(page, 'Load from bus');
    await expect(toast(page)).toContainText(/no .*studies/i);
  });
}

for (const [apps, name] of [[SAVE, 'Save to bus'], [SEND, 'Send to bus']]) {
  for (const app of apps) {
    test(`${app}: ${name} confirms what was saved`, async ({ page }) => {
      await page.goto(`/${app}/index.html`);
      await page.waitForTimeout(600);
      await press(page, name);
      await expect(toast(page)).toContainText(/\d+/);
      await expect(toast(page)).toContainText(/bus/i);
    });
  }
}

test('gosh-metareg: shared studies without a moderator are reported, not dropped in silence', async ({ page }) => {
  await page.goto('/gosh-metareg/index.html');
  await page.waitForTimeout(300);
  const share = rows => page.evaluate(r => MaStudies.write(r), rows);
  const rows = [1, 2, 3, 4, 5].map(i => ({ label: 'S' + i, est: 0.1 * i, se: 0.1, moderator: i }));
  await share([...rows, { label: 'No mod', est: 0.5, se: 0.1 }]);
  await press(page, 'Load from bus');
  await expect(toast(page)).toContainText('1 shared studies have no moderator and were not loaded');
  await share([{ label: 'No mod', est: 0.5, se: 0.1 }]);
  await press(page, 'Load from bus');
  await expect(toast(page)).toContainText('nothing was loaded');
});

// pubbias-tests used the shared button helper, whose "effect, SE, label" lines the page refuses, and which
// saved 2x2 counts as they stand: 12 events of 150 went to the bus as effect 12 with SE 150.
test('pubbias-tests: studies loaded from the bus are analysed, with their names', async ({ page }) => {
  await page.goto('/pubbias-tests/index.html');
  await page.waitForTimeout(300);
  await page.locator('#format').selectOption('binary');
  const labels = ['Aronson 1948', 'Smith, 2010', '2015', '<img src=x>', 'E; F', 'G'];
  await page.evaluate(ls => MaStudies.write(ls.map((label, i) => ({ label, est: 0.1 * i - 0.2, se: 0.1 + 0.02 * i }))), labels);
  await press(page, 'Load from bus');
  await expect(page.locator('#format')).toHaveValue('te-se');
  await expect(page.locator('body')).not.toContainText('could not be read');
  const seen = await page.evaluate(() => window.__almValidatorStudies().map(s => [s.est, s.se]));
  expect(seen).toEqual(labels.map((_, i) => [0.1 * i - 0.2, 0.1 + 0.02 * i]));
  await press(page, 'Save to bus');
  expect(await page.evaluate(() => MaStudies.read().map(s => s.label))).toEqual(['Aronson 1948', 'Smith 2010', 'Study 2015', '<img src=x>', 'E F', 'G']);
});

test('pubbias-tests: 2x2 counts are saved as log odds ratios, not as effect and SE', async ({ page }) => {
  await page.goto('/pubbias-tests/index.html');
  await page.waitForTimeout(300);
  await page.locator('#format').selectOption('binary');
  await page.locator('#src').fill('7, 90, 15, 88\n0, 40, 3, 41\n9, 60, 4, 62\n11, 120, 20, 118\n6, 75, 9, 70');
  await press(page, 'Save to bus');
  await expect(toast(page)).toContainText('Saved 5 studies to shared bus as log odds ratios.');
  const rows = await page.evaluate(() => MaStudies.read());
  const e = Math.log((7 / 83) / (15 / 73)), v = 1 / 7 + 1 / 83 + 1 / 15 + 1 / 73;   // R: escalc(measure = "OR")
  expect(rows[0].est).toBeCloseTo(e, 12);
  expect(rows[0].se).toBeCloseTo(Math.sqrt(v), 12);
  expect(rows[0].measure).toBe('OR');
  await page.locator('#src').fill('7, 90, 15');
  await press(page, 'Save to bus');
  await expect(toast(page)).toContainText('Not saved.');
  expect(await page.evaluate(() => MaStudies.read().length)).toBe(5);
});
