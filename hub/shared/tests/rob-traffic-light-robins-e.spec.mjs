/**
 * The traffic-light page reads every judgement name that the ROBINS-E page shows.
 * "Very high" and "No information" were unrecognised: empty circles, left out of the summary bar.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

const fills = (page) => page.$$eval('#svg-host circle', (cs) => cs.map((c) => c.getAttribute('fill').toLowerCase()));

test('the names in the ROBINS-E page source are all recognised', async ({ page, request }) => {
  const src = await (await request.get(ALM_BASE_URL + '/robins-e/')).text();
  const names = [...src.match(/const NAMES = \{([^}]*)\}/)[1].matchAll(/: "([^"]+)"/g)].map((m) => m[1]);
  expect(names).toEqual(['Low', 'Some concerns', 'High', 'Very high', 'No information']);
  await page.goto(ALM_BASE_URL + '/rob-traffic-light/');
  await page.fill('#f-domains', 'D1, D2, D3, D4, D5');
  await page.fill('#f-data', 'Trial A, ' + names.join(', '));
  expect(await fills(page)).toEqual(['#02c100', '#e2df07', '#bf0000', '#bf0000', '#888888']);
  const notes = await page.textContent('#warn-banner');
  expect(notes).not.toContain('unrecognized');
  // the fold is said, not silent
  expect(notes).toContain('Line 1 col 5: "Very high" drawn as High');
  // with the ROBINS-E setting there is no fold
  await page.selectOption('#f-tool', 'robins-e');
  expect(await fills(page)).toEqual(['#02c100', '#e2df07', '#bf0000', '#820000', '#888888']);
  await expect(page.locator('#warn-banner')).not.toContainText('Line');
});

test('Very high and No information count in the summary bar', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/rob-traffic-light/');
  await page.selectOption('#f-view', 'bar');
  await page.fill('#f-domains', 'D1');
  await page.fill('#f-data', 'A, Low\nB, Low\nC, Very high\nD, No information');
  const pct = await page.$$eval('#svg-host text', (ts) => ts.map((t) => t.textContent).filter((t) => /^\d+%$/.test(t) && t !== '0%'));
  expect(pct).toEqual(['50%', '25%', '25%', '100%']);   // the last one is the axis label
});

test('an unknown word is still reported and left blank', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/rob-traffic-light/');
  await page.fill('#f-domains', 'D1');
  await page.fill('#f-data', 'A, Very low');
  expect(await fills(page)).toEqual(['#fff']);
  expect(await page.textContent('#warn-banner')).toContain('unrecognized rating "Very low"');
});
