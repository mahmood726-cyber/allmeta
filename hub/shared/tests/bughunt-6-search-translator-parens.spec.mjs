import { test, expect } from '@playwright/test';
const URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '') + '/search-translator/';

async function warnFor(page, src) {
  await page.goto(URL);
  await page.locator('#src').fill(src);
  await page.locator('#btn-run').click();
  return (await page.locator('#out-warn').textContent()).trim();
}

test('an unclosed parenthesis or quote is named, not reported as "No warnings."', async ({ page }) => {
  expect(await warnFor(page, '(asthma[tiab] OR wheeze[tiab]')).toMatch(/parenthes/i);
  expect(await warnFor(page, 'asthma[tiab]) AND wheeze[tiab]')).toMatch(/parenthes/i);
  expect(await warnFor(page, '"asthma attack[tiab] AND wheeze[tiab]')).toMatch(/quot/i);
});

test('balanced parentheses and quotes, also across lines, still give no warning', async ({ page }) => {
  expect(await warnFor(page, '(asthma[tiab] OR\nwheeze[tiab])\nAND "bronchial spasm"[tiab]')).toBe('No warnings.');
});
