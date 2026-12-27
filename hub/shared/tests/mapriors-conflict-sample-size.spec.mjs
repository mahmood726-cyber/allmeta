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

const REF = [[0, 25, 7.565061, 8.346, 'Prior-Data Conflict'], [0.4, 10, -2.735496, 94.014, 'Possible Conflict'], [0, 10, 2.004361, 59.486, 'No Conflict'],
  [0.4, 50, 5.747319, 18.432, 'Prior-Data Conflict'], [1, 30, 97.524152, 0, 'Prior-Data Conflict'], [0.18, 50, -6.557060, 99.067, 'No Conflict']];
test('binary: the conflict measure and the MAP weight use the binomial probability of the events', async ({ page }) => {
  // R 4.5.1, integrate(dbinom(x, n, plogis(t)) * dnorm(t, mu, sd)) for the MAP prior and for the vague N(0, 10^2), weight 0.8.
  // The normal curve of the observed logit gave 3.423 and 41.9% for 0 of 25, and the verdict "Possible Conflict".
  await page.goto('/mapriors/index.html');
  await quick(page);
  for (const [obs, n, box, weight, verdict] of REF) {
    const r = await check(page, obs, n);
    const cell = row => page.locator('#pdcContent tr', { hasText: row }).locator('td').nth(1).innerText().then(parseFloat);
    expect(await cell('Box Conflict Measure'), `${obs} of ${n}`).toBeCloseTo(box, 2);
    expect(await cell('Posterior MAP Weight'), `${obs} of ${n}`).toBeCloseTo(weight, 1);
    expect(r.verdict, `${obs} of ${n}`).toBe(verdict);
  }
});
test('the new trial size and the observed value are read as written or refused', async ({ page }) => {
  await page.goto('/mapriors/index.html');
  await quick(page);
  const text = async (obs, n) => { await page.evaluate(([o, m]) => { document.getElementById('pdcObserved').value = o; document.getElementById('pdcNewN').value = m; runPDC(); }, [obs, n]); return page.locator('#pdcContent').innerText(); };
  expect(await text('0.5', '1e3')).toMatch(/Prior-Data Conflict[\s\S]*500 events in 1000 patients/);   // was read as 1 patient: "No Conflict"
  for (const n of ['0', '-5']) expect(await text('0.4', n)).toBe('Not checked: the new trial needs at least 1 patient.');
  expect(await text('0.4', '')).toBe('Not checked: the size of the new trial is empty.');
  expect(await text('0.4', '10.9')).toBe('Not checked: the size of the new trial "10.9" is not a whole number.');
  expect(await text('', '10')).toBe('Not checked: the observed value is empty.');
  expect(await text('40', '10')).toBe('Not checked: the observed rate must be between 0 and 1.');
});

test('full model: the vague part of the check is that of the robust prior in use (SD 3.14, not 10)', async ({ page }) => {
  await page.goto('/mapriors/index.html');
  await page.click('#runBtn');
  await expect(page.locator('#results')).toBeVisible({ timeout: 90_000 });
  await check(page, 0, 25);
  const [box, want] = await page.evaluate(() => {   // Simpson in logit, both components, independent of pdcLogMarginal
    const m = (mu, sd) => { let s = 0; const h = 0.002; for (let i = -20000; i <= 20000; i++) { const t = i * h; s += Math.exp(-25 * Math.log1p(Math.exp(t)) - 0.5 * ((t - mu) / sd) ** 2) / sd * h; } return s; };
    return [parseFloat([...document.querySelectorAll('#pdcContent tr')].find((t) => /Box/.test(t.textContent)).cells[1].textContent), -2 * Math.log(m(mapResult.map_mu, mapResult.map_se) / m(mapResult.vague_mu, Number(mapResult.vague_se)))]; });
  expect(box).toBeCloseTo(want, 2);
});
