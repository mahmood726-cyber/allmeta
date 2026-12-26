// mapriors prior-data conflict check: the observed value is an estimate from N new patients, so the tail probability is
// the prior PREDICTIVE one (Box 1980) and depends on N. On main N was ignored: 4/10 against a historical 17.7% gave
// tail 0.00% and "Strong prior-data conflict" beside "Posterior MAP Weight 93%: data consistent".
// Expected values: R integrate() of dbinom(x, n, plogis(t)) * dnorm(t, mu, se); continuous: metafor 4.8 REML pool.
import { test, expect } from '@playwright/test';

async function check(page, obs, n) {
  await page.fill('#pdcObserved', String(obs));
  await page.fill('#pdcNewN', String(n));
  await page.click('button[onclick="runPDC()"]');
  const cell = row => page.locator('#pdcContent tr', { hasText: row }).locator('td').nth(1).innerText().then(parseFloat);
  return { verdict: await page.locator('#pdcContent strong').first().innerText(), tail: await cell('Tail Probability'),
    p: await cell('Bayesian p-value'), resid: await cell('Standardized Residual') };
}
async function quick(page) {
  await page.selectOption('#engineMode', 'quick');
  await page.click('#runBtn');
  await expect(page.locator('#results')).toBeVisible();
}
test('binary: the verdict uses the size of the new sample', async ({ page }) => {
  await page.goto('/mapriors/index.html');   // Crohn's example, historical rate 17.7%
  await quick(page);
  const small = await check(page, 0.4, 10);
  expect(small.verdict).not.toBe('Prior-Data Conflict');
  expect(small.tail).toBeCloseTo(17.16, 2);
  expect(small.p).toBeCloseTo(0.1716, 4);
  expect(small.resid).toBeCloseTo(1.832, 3);
  const none = await check(page, 0, 10);
  expect(none.verdict).toBe('No Conflict');
  expect(none.tail).toBeCloseTo(28.61, 2);
  const large = await check(page, 0.4, 50);
  expect(large.verdict).toBe('Prior-Data Conflict');
  expect(large.tail).toBeCloseTo(0.06, 2);
});
test('continuous: predictive SD includes the new trial\'s sampling error', async ({ page }) => {
  await page.goto('/mapriors/index.html');
  await page.selectOption('#endpointType', 'continuous');
  await page.setInputFiles('#csvFileInput', { name: 'c.csv', mimeType: 'text/csv', buffer: Buffer.from('study,mean,sd,n\nA,5.2,2.1,121\nB,4.8,2.3,123\nC,5.5,1.9,149\n') });
  await quick(page);
  const r = await check(page, 6.5, 8);
  expect(r.tail).toBeCloseTo(11.19, 2);
  expect(r.resid).toBeCloseTo(1.590, 3);
  expect(r.verdict).toBe('Possible Conflict');
  // a very large new sample recovers the comparison with the MAP prior itself (0.027%)
  expect((await check(page, 6.5, 100000000)).tail).toBeCloseTo(0.03, 2);
});
test('a negative N is refused and does not leave the earlier verdict on screen', async ({ page }) => {
  await page.goto('/mapriors/index.html');
  await quick(page);
  await check(page, 0.4, 50);
  await page.fill('#pdcNewN', '-5');
  await page.click('button[onclick="runPDC()"]');
  await expect(page.locator('#pdcContent')).toHaveText('Not checked: the new trial needs at least 1 patient.');
});
