// Predictive p-value panel (bayesian-ma/ppp.js) through the page: it appears, runs on the studies in the box,
// refuses bad settings, and clears its result when an input changes. The engine itself is checked against
// bayesmeta::pppvalue in bayesian-ma/tests/ppp*.test.*.
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = ALM_BASE_URL + '/bayesian-ma/';

async function open(page) {
  const errs = [];
  const benign = (t) => (t.includes('frame-ancestors') && t.includes('Content Security Policy')) || t.includes('ERR_CONNECTION_REFUSED');
  page.on('console', (m) => { if (m.type() === 'error' && !benign(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => { if (!benign(e.message)) errs.push(e.message); });
  await page.goto(APP_URL);
  await page.waitForSelector('#ppp-panel');
  await page.locator('#ppp-panel summary').click();
  return errs;
}

test('the panel runs on the page studies and reports a p-value between 0 and 1 with its seed', async ({ page }) => {
  const errs = await open(page);
  await page.locator('#ppp-n').fill('1000');
  await page.locator('#ppp-seed').fill('7');
  await page.locator('#ppp-run').click();
  const out = page.locator('#ppp-result');
  await expect(out).toContainText('p-value');
  await expect(out).toContainText('seed 7');
  const txt = await out.innerText();
  const p = Number(/p-value\s*([0-9.]+(?:e-?\d+)?)/i.exec(txt)?.[1]);
  expect(p).toBeGreaterThanOrEqual(0); expect(p).toBeLessThanOrEqual(1);
  // the same seed gives the same number
  await page.locator('#ppp-run').click();
  expect(await out.innerText()).toBe(txt);
  expect(errs, errs.join('; ')).toEqual([]);
});

test('bad replicate counts are refused and changed inputs clear the result', async ({ page }) => {
  await open(page);
  await page.locator('#ppp-n').fill('0');
  await page.locator('#ppp-run').click();
  await expect(page.locator('#ppp-result')).toContainText('Replicates must be between 1 and 20000');
  await page.locator('#ppp-n').fill('500');
  await page.locator('#ppp-run').click();
  await expect(page.locator('#ppp-result')).toContainText('p-value');
  await page.locator('#f-data').fill('A, 0.1, 0.1\nB, 0.3, 0.2\nC, 0.2, 0.15');
  await expect(page.locator('#ppp-result')).toContainText('Inputs changed');
  await page.locator('#ppp-run').click();
  await expect(page.locator('#ppp-result')).toContainText('p-value');
  await page.locator('#f-data').fill('A, 0.1, abc');
  await page.locator('#ppp-run').click();
  await expect(page.locator('#ppp-result')).toContainText('Not run');
});

test('the panel controls are labelled and not saved by autosave', async ({ page }) => {
  await open(page);
  for (const id of ['param', 'value', 'alt', 'stat', 'n', 'seed', 'prior']) {
    const label = await page.locator('#ppp-' + id).evaluate((el) => (el.labels && el.labels.length ? el.labels[0].innerText.trim() : ''));
    expect(label, id).not.toBe('');
  }
  await expect(page.locator('#ppp-panel')).toHaveAttribute('data-alm-noautosave', '');
});
