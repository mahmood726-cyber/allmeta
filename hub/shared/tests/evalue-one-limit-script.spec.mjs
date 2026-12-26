// The page accepts one confidence limit; its R script used to treat such an interval as absent, so the
// script ended MISMATCH (3 of 5) under numbers that were right. The R run itself is in evalue/tests/test_r_check.py.
import { test, expect } from '@playwright/test';

const script = async (page, measure, point, lo, hi) => {
  await page.goto('/evalue/index.html');
  await page.locator('#measure').selectOption(measure);
  await page.locator('#point').fill(point);
  await page.locator('#lo').fill(lo);
  await page.locator('#hi').fill(hi);
  await expect(page.locator('#tbody')).not.toContainText('Analysis refused');
  return page.evaluate(() => window.__almEValueRScript());
};

for (const [name, measure, point, lo, hi] of [
  ['RR, lower limit only', 'RR', '2', '1.5', ''],
  ['RR, upper limit only', 'RR', '2', '', '2.7'],
  ['SMD, lower limit only', 'SMD', '0.5', '0.2', ''],
  ['SMD, upper limit only', 'SMD', '-0.5', '', '-0.2'],
]) {
  test('R script checks an interval with one limit: ' + name, async ({ page }) => {
    const s = await script(page, measure, point, lo, hi);
    // One limit is an interval, and the blank one reaches EValue as NA.
    expect(s).toContain('hasci <- !is.na(lo) || !is.na(hi)');
    expect(s).toContain(`lo = ${lo || 'NA'}, hi = ${hi || 'NA'}`);
    // Both limits the table shows are compared: the given one as a number, the blank one as NA (a dash).
    const value = key => (s.match(new RegExp(`\\n  ${key} = ([^,)\\n]+)`)) || [])[1];
    for (const [key, given] of [['rr_lo', lo], ['rr_hi', hi]]) {
      if (given) expect(Number(value(key))).toBeGreaterThan(0); else expect(value(key)).toBe('NA');
    }
  });
}

test('the scope note agrees with what the page accepts', async ({ page }) => {
  await script(page, 'RR', '2', '1.5', '');
  const note = page.locator('.note', { hasText: 'Scope:' });
  await expect(note).not.toContainText('incomplete');
  await expect(note).toContainText('One limit may be given alone unless a true value is entered');
  await page.locator('#truev').fill('1.2');
  await expect(page.locator('#tbody')).toContainText('Analysis refused');
});
