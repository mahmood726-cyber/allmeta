/**
 * Review pipeline hand-off (SENTENCES item 4): PICO's Boolean skeleton split on commas inside parentheses, so
 * "aspirin (ASA, acetylsalicylic acid)" came out as ("aspirin (ASA" OR "acetylsalicylic acid)") with unbalanced
 * parentheses that a database rejects when pasted into the Search page.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

const depthOk = (s) => { let d = 0; for (const ch of s) { if (ch === '(') d++; if (ch === ')') { d--; if (d < 0) return false; } } return d === 0; };

test('PICO Boolean skeleton keeps parenthesised synonyms together and balanced', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/pico/');
  await page.fill('#P', 'adults with type 2 diabetes (T2DM, NIDDM), hypertension');
  await page.fill('#I', 'aspirin (ASA, acetylsalicylic acid) or clopidogrel');
  await page.fill('#C', 'placebo');
  await page.fill('#O', 'stroke; myocardial infarction (MI, heart attack)');
  await page.check('#optional-co');   // comparison and outcome are left out of the search unless asked for
  const bool = await page.locator('#bool').innerText();
  expect(depthOk(bool), 'unbalanced parentheses in:\n' + bool).toBe(true);
  expect(bool).toContain('"aspirin (ASA, acetylsalicylic acid)" OR clopidogrel');
  expect(bool).toContain('"adults with type 2 diabetes (T2DM, NIDDM)" OR hypertension');
  expect(bool).toContain('stroke OR "myocardial infarction (MI, heart attack)"');
});

test('plain comma lists still split', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/pico/');
  await page.fill('#P', 'asthma, COPD');
  await page.fill('#I', 'inhaled steroid');
  const bool = await page.locator('#bool').innerText();
  expect(bool).toContain('(asthma OR COPD)');
});

test('"or" inside a word does not split it, and an unclosed bracket does not stop splitting', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/pico/');
  await page.fill('#P', 'tumor size or doctor visits');
  await page.fill('#I', 'factor VIII concentrate, SGLT2 inhibitor');
  await page.fill('#C', 'aspirin (ASA or warfarin');
  await page.check('#optional-co');   // comparison and outcome are left out of the search unless asked for
  const bool = await page.locator('#bool').innerText();
  expect(bool).toContain('("tumor size" OR "doctor visits")');
  expect(bool).toContain('("factor VIII concentrate" OR "SGLT2 inhibitor")');
  expect(bool).toContain('OR warfarin');
});
