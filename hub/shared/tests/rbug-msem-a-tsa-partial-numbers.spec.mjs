import { test, expect } from '@playwright/test';
// metaSEM 2.0 register classes M10 (input typing) and M1 (a study row that cannot be read must not be pooled
// without a message). tsa/index.html read the estimate and SE with parseFloat, so a cell that only STARTS with a
// number was pooled as that number with no warning: "1.95x" -> 1.95, "1 950" (space as thousands separator) -> 1,
// "0.5.1" -> 0.5, "12%" -> 12. A first row whose effect is "NA" was dropped with no warning at all (the header
// allowance skipped any unreadable row among the first three lines).
//
// Reference values, computed by hand (fixed-effect inverse-variance pool, the page's default model):
//   rows  (-0.31, 0.12) (0.42, 0.21) (-0.05, 0.15) (0.63, 0.18) (0.11, 0.09)       [row 3 of 6 left out]
//   w = 1/se^2 = 69.4444, 22.6757, 44.4444, 30.8642, 123.4568 ; sum w = 290.8856
//   sum w*y = -21.5278 + 9.5238 - 2.2222 + 19.4444 + 13.5802 = 18.7985 ; mu = 0.064625
const ROWS = ['Study1, -0.31, 0.12', 'Study2, 0.42, 0.21', 'Study3, 1.95, 0.80', 'Study4, -0.05, 0.15', 'Study5, 0.63, 0.18', 'Study6, 0.11, 0.09'];
const MU_WITHOUT_ROW3 = 0.064625;

async function run(page, lines) {
  await page.goto('/tsa/index.html');
  await page.fill('#f-data', lines.join('\n'));
  await page.dispatchEvent('#f-data', 'input');
  return page.evaluate(() => {
    // the studies the page pools (its own parser on the box) and the fixed-effect mean of exactly those
    const st = window.__almReceiptStudies();
    let sw = 0, swy = 0;
    for (const s of st) { sw += 1 / (s.se * s.se); swy += s.est / (s.se * s.se); }
    return { k: st.length, mu: st.length ? swy / sw : null, warn: document.getElementById('warn-banner').innerText };
  });
}

for (const cell of ['1.95x', '1 950', '0.5.1', '12%', '1.95e', '0x10']) {
  test(`an estimate cell "${cell}" is not pooled as the number it starts with`, async ({ page }) => {
    const rows = ROWS.slice(); rows[2] = `Study3, ${cell}, 0.80`;
    const r = await run(page, rows);
    expect(r.warn).toMatch(/Line 3/);
    expect(r.k).toBe(5);
    expect(r.mu).toBeCloseTo(MU_WITHOUT_ROW3, 5);
  });
}

test('an SE cell "0.80 (se)" is not read as 0.80', async ({ page }) => {
  const rows = ROWS.slice(); rows[2] = 'Study3, 1.95, 0.80 (se)';
  const r = await run(page, rows);
  expect(r.warn).toMatch(/Line 3/);
  expect(r.k).toBe(5);
});

test('a first study with a missing effect ("NA") is named, not dropped in silence', async ({ page }) => {
  const rows = ROWS.slice(); rows[0] = 'Study1, NA, 0.12';
  const r = await run(page, rows);
  expect(r.k).toBe(5);
  expect(r.warn).toMatch(/Line 1/);
});

test('a header line and complete rows are read as before', async ({ page }) => {
  const r = await run(page, ['label, est, se'].concat(ROWS.filter((_, i) => i !== 2)));
  expect(r.k).toBe(5);
  expect(r.mu).toBeCloseTo(MU_WITHOUT_ROW3, 5);
  expect(r.warn).not.toMatch(/Line \d/);
});
