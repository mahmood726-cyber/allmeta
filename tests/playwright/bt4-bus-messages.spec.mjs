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
