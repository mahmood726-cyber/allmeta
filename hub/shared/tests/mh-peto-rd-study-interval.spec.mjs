// mh-peto, risk difference: the per-study interval of a table with a zero cell.
//
// Before this change the per-study RD rows used the plain binomial SE of the counts as entered. A table with no
// events in either group (or events in everyone) then got SE 0 and the row read "0.000 [0.000, 0.000]"; a table
// with one zero cell got an interval narrower than the one R reports. Those intervals are also what the page hands
// to other pages (window.__mhPetoBusStudies recovers each SE from the interval), so a no-event table was dropped
// there and a zero-cell table was passed on with too small an SE.
//
// R reference (R 4.5.1 in webR, meta 8.3-0 and metafor 4.8-0 agree on every SE):
//   e1 <- c(0,1,5,0,30,12); n1 <- c(25,50,40,20,30,60); e2 <- c(0,0,9,3,30,12); n2 <- c(25,50,40,20,30,60)
//   m <- meta::metabin(e1, n1, e2, n2, sm = "RD", method = "Inverse"); cbind(m$TE, m$seTE, m$lower, m$upper)
//   sqrt(metafor::escalc("RD", ai = e1, n1i = n1, ci = e2, n2i = n2, add = 1/2, to = "only0", drop00 = FALSE)$vi)
// meta keeps the risk difference of the counts as entered and takes its SE from the counts with 0.5 added to every
// cell of a table that has a zero; tables without a zero are untouched. The page now does the same.
import { test, expect } from '@playwright/test';

const DATA = 'A, 0, 25, 0, 25\nB, 1, 50, 0, 50\nC, 5, 40, 9, 40\nD, 0, 20, 3, 20\nE, 30, 30, 30, 30\nF, 12, 60, 12, 60';
const R = [ // TE, seTE, lower, upper
  [0.00, 0.03808992068, -0.07465487271, 0.07465487271],
  [0.02, 0.02738774504, -0.03367899389, 0.07367899389],
  [-0.10, 0.08422440264, -0.26507679579, 0.06507679579],
  [-0.15, 0.08786665202, -0.32221547340, 0.02221547340],
  [0.00, 0.03199686131, -0.06271269579, 0.06271269579],
  [0.00, 0.07302967433, -0.14313553150, 0.14313553150],
];
const f3 = (x) => { const s = x.toFixed(3); return s === '-0.000' ? '0.000' : s; };

test('per-study risk differences: zero-cell tables get the interval R reports, never a zero-width one', async ({ page }) => {
  await page.goto('/mh-peto/index.html');
  await page.locator('#src').fill(DATA);
  await page.locator('#measure').selectOption('RD');
  await page.locator('#btn-run').click();
  await expect(page.locator('#per-body tr')).toHaveCount(6);
  const cells = await page.locator('#per-body tr').evaluateAll((trs) => trs.map((tr) => Array.from(tr.cells).slice(3).map((td) => td.textContent)));
  expect(cells).toEqual(R.map((r) => [f3(r[0]), `[${f3(r[2])}, ${f3(r[3])}]`]));
  await expect(page.locator('#per-caption')).toHaveText('Per-study risk differences with 95% CIs (counts as entered; the interval adds 0.5 to every cell of a table with a zero)');
  await expect(page.locator('#zero-note')).toContainText('Per-study risk differences are those of the counts as entered; their intervals add 0.5 to every cell of a table that contains a zero');
});

test('the studies handed to other pages keep every table, each with the SE R reports', async ({ page }) => {
  await page.goto('/mh-peto/index.html');
  await page.locator('#src').fill(DATA);
  await page.locator('#measure').selectOption('RD');
  await page.locator('#btn-run').click();
  await page.waitForFunction(() => window.MaStudies && window.__mhPetoBusStudies);
  const bus = await page.evaluate(() => window.__mhPetoBusStudies());
  expect(bus.map((s) => s.label)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
  bus.forEach((s, i) => { expect(s.est).toBeCloseTo(R[i][0], 10); expect(s.se).toBeCloseTo(R[i][1], 9); });
});
