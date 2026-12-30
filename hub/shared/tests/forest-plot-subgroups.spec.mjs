import { test, expect } from '@playwright/test';
// Subgroup rows and extra input columns on the forest plot. The subgroup pooled rows and the test for subgroup
// differences are checked against the R reference of the cumulative-subgroup module (meta 8.3 metagen(subgroup =,
// method.tau = "PM", tau.common = FALSE, method.random.ci = "HK") on metadat datasets; fixtures/subgroup-tests-reference.json).
test.beforeEach(async ({ page }) => {
  await page.goto('/forest-plot/index.html');
  await page.evaluate(() => localStorage.clear());
});
const csvOf = (d, extra) => 'label, est, se, subgroup' + (extra ? ', note' : '') + '\n' +
  d.yi.map((y, i) => `S${i + 1}, ${y}, ${Math.sqrt(d.vi[i])}, ${d.g[i]}` + (extra ? `, n${i}` : '')).join('\n');
const fill = async (page, text) => { await page.fill('#f-data', text); await page.dispatchEvent('#f-data', 'input'); };

test('subgroup pooled rows and the test for differences equal meta (PM, separate tau2, HK) on real datasets', async ({ page, request }) => {
  const fx = await (await request.get('/hub/shared/tests/fixtures/subgroup-tests-reference.json')).json();
  const cases = fx.meta.filter(c => c.method === 'PM' && c.tau === 'separate' && c.ci === 'HK').slice(0, 6);
  expect(cases.length).toBeGreaterThanOrEqual(4);
  await page.evaluate(() => window.AlmForestOpts.set({ estDecimals: 6, showLower: true, showUpper: true }));
  for (const c of cases) {
    const d = fx.datasets.find(x => x.id === c.id);
    await fill(page, csvOf(d));
    const texts = await page.locator('#svg-host svg text').allTextContents();
    const joined = texts.join('\n');
    const m = joined.match(/Q = ([\d.]+), df = (\d+), p = ([<\d.]+)/);
    expect(m, c.id).not.toBeNull();
    expect(+m[1]).toBeCloseTo(c.Qb[0], 1);   // Q is shown to 2 decimals
    expect(+m[2]).toBe(c.Qbdf[0]);
    expect(+m[3]).toBeCloseTo(c.Qbp[0], 3);
    const subs = texts.filter(t => /^-?\d+\.\d{6} \[/.test(t));
    // the subgroup rows come in the order of first appearance; match by estimate
    for (let j = 0; j < c.levels.length; j++) {
      const hit = subs.some(t => Math.abs(+t.split(' ')[0] - c.est[j]) < 2e-6);
      expect(hit, `${c.id} ${c.levels[j]} estimate ${c.est[j]}`).toBe(true);
      const lowHit = texts.some(t => /^-?\d+\.\d{6}$/.test(t) && Math.abs(+t - c.lo[j]) < 2e-6);
      expect(lowHit, `${c.id} ${c.levels[j]} lower ${c.lo[j]}`).toBe(true);
    }
  }
});

test('extra input columns appear as columns; headings and the test row are drawn; no subgroup column = plain plot', async ({ page }) => {
  await fill(page, 'label, est, se, subgroup, note\nA, -0.2, 0.1, X, first\nB, -0.3, 0.12, X, second\nC, 0.1, 0.2, Y, third\nD, 0.0, 0.15, Y, fourth');
  const t = (await page.locator('#svg-host svg text').allTextContents());
  for (const w of ['note', 'first', 'fourth', 'X', 'Y']) expect(t).toContain(w);
  expect(t.join('|')).toMatch(/Test for subgroup differences/);
  expect(t.join('|')).toMatch(/Subtotal \(RE\)/);
  await page.evaluate(() => window.AlmForestOpts.set({ subgroupShow: false }));
  expect((await page.locator('#svg-host svg text').allTextContents()).join('|')).not.toMatch(/Subtotal/);
});

test('a header with extra columns but a row without a subgroup is refused', async ({ page }) => {
  await fill(page, 'label, est, se, subgroup\nA, -0.2, 0.1, X\nB, -0.3, 0.12, \nC, 0.1, 0.2, Y');
  await expect(page.locator('#warn-banner')).toContainText('subgroup is empty');
});
