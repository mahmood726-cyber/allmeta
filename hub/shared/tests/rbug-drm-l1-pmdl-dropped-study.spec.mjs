// dose-response-ma, Paule-Mandel and DerSimonian-Laird (linear, two-stage, GL). These two options pool
// per-study slopes from the older DR.fit path, whose own Greenland-Longnecker loop drops a study it
// cannot reconstruct. The page used to report "k = 7 studies" with a slope pooled from six.
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP = ALM_BASE_URL + '/dose-response-ma/index.html';
// Study X: fitDR reconstructs it (cases 90.999/15.624/6.377); the old loop's first step leaves the range.
const X = ['X, 0, 3, 100, 0, , cc', 'X, 1, 50, 100, -4, 0.316228, cc', 'X, 2, 60, 100, -5, 0.316228, cc'].join('\n');

async function analyse(page, text, method) {
  await page.goto(APP, { waitUntil: 'load' });
  const example = await page.locator('#f-data').inputValue();
  await page.locator('#f-data').fill(text(example));
  await page.locator('#f-method').selectOption(method);
  await page.locator('#btn-run').click();
  return page.evaluate(() => ({ last: window._almLastDoseResponse(), msg: document.getElementById('msgs').textContent, head: document.getElementById('headline').textContent }));
}

for (const method of ['DL', 'PM']) {
  test(`${method}: a study the linear-trend routine cannot reconstruct is not dropped in silence`, async ({ page }) => {
    const six = await analyse(page, (ex) => ex, method);
    expect(six.last.k).toBe(6);
    const seven = await analyse(page, (ex) => ex + '\n' + X, method);
    // Either all seven studies are pooled, or nothing is and the page says which study failed.
    if (seven.last) {
      expect(seven.last.k).toBe(7);
      expect(seven.last.slope).not.toBe(six.last.slope);
    } else {
      expect(seven.msg).toContain('study X');
      expect(seven.msg).toContain('Nothing was pooled');
      expect(seven.head).toBe('');
    }
  });
}

test('REML fits the same seven studies, and the six example studies are unchanged under DL and PM', async ({ page }) => {
  const reml = await analyse(page, (ex) => ex + '\n' + X, 'REML');
  expect(reml.last.k).toBe(7);
  const dl = await analyse(page, (ex) => ex, 'DL'), pm = await analyse(page, (ex) => ex, 'PM');
  // origin/main at 0426cb1
  // Relative 1e-12, not bit equality: Math.exp and Math.log differ in the last digit between machines and browsers (the CI machines gave ...2385 for ...238).
  const rel = (x, ref) => Math.abs(x / ref - 1);
  expect(rel(dl.last.slope, MAIN_DL)).toBeLessThan(1e-12); expect(rel(pm.last.slope, MAIN_PM)).toBeLessThan(1e-12);
});
const MAIN_DL = -0.004371862286860238, MAIN_PM = -0.0042818188124840485;
