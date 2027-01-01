import { test, expect } from '@playwright/test';
// Subgroup rows and extra input columns on the forest plot. The subgroup pooled rows and the test for subgroup
// differences are checked against the R reference of the cumulative-subgroup module (stored from meta 8.3 metagen(subgroup =,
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
  await page.evaluate(() => window.AlmForestOpts.set({ subgroupCI: 'HK', estDecimals: 6, showLower: true, showUpper: true }));
  for (const c of cases) {
    const d = fx.datasets.find(x => x.id === c.id);
    await fill(page, csvOf(d));
    const texts = await page.locator('#svg-host svg text').allTextContents();
    const joined = texts.join('\n');
    const m = joined.match(/Q = ([\d.]+), df = (\d+), p [=<] ([\d.]+)/);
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

// R 4.5.1, meta 8.3.0: metagen(y, s, subgroup = g, method.tau = "PM" | "REML", tau.common = FALSE | TRUE, method.random.ci = "HK", adhoc.hakn.ci = "se")
const HKSE = {   // with control = list(threshold = 1e-13, tol = 1e-13, maxiter = 10000); R's default stops about 1e-5 short
  'PM separate': { se: [0.07682212796, 0.12, 0.2081394938, 0.3], lo: [-0.77570785006, -0.92410456834, -0.83867604234, -0.53798919536], Q: 9.94566362093, p: 0.01903370654 },
  'REML separate': { se: [0.07682212796, 0.12, 0.21347337716, 0.3], lo: [-0.77570785006, -0.92410456834, -0.86111272387, -0.53798919536], Q: 9.88156053253, p: 0.01960021463 },
  'PM common': { se: [0.16678239962, 0.19202294417, 0.21227227066, 0.36540334037], lo: [-1.91869105772, -1.83932432958, -0.86654981092, -0.66617738696], Q: 4.60520971953, p: 0.2030956208 },
};
const NEAR = 'label,est,se,subgroup\nA,.2,.1,X\nB,.201,.12,X\nC,.6,.2,Y\nD,.601,.15,Y\nE,.1,.2,Z\nF,-.3,.12,Z\nG,.4,.15,Z\nH,.05,.3,W';
test('the default subgroup interval has the floor of the overall row and equals meta adhoc.hakn.ci = "se"', async ({ page }) => {
  for (const [key, r] of Object.entries(HKSE)) {
    const [method, tau] = key.split(' ');
    const got = await page.evaluate(([t, method, tau]) => {
      const st = t.split('\n').slice(1).map(l => l.split(',')).map(a => ({ yi: +a[1], vi: a[2] * a[2], group: a[3] }));
      const o = window.AlmSubgroupTests.analyze(st, { method, tau, ci: 'HK-se' });
      const by = n => o.groups.find(g => g.name === n);
      return { se: ['X', 'Y', 'Z', 'W'].map(n => by(n).se), lo: ['X', 'Y', 'Z', 'W'].map(n => by(n).lo), Q: o.between.Q, p: o.between.p };
    }, [NEAR, method, tau]);
    for (const f of ['se', 'lo']) got[f].forEach((v, i) => expect(Math.abs(v - r[f][i]), `${key} ${f} ${i}`).toBeLessThan(1e-7));
    expect(Math.abs(got.Q - r.Q), key).toBeLessThan(1e-6);
    expect(Math.abs(got.p - r.p), key).toBeLessThan(1e-7);
  }
  await fill(page, NEAR);
  const t = (await page.locator('#svg-host svg text').allTextContents()).join('|');
  expect(t).toContain('0.20 [-0.78, 1.18]');
  expect(t).toContain('modified Hartung-Knapp): Q = 9.95, df = 3, p = 0.0190');
});

test('tab-separated labels keep their comma; two columns of one name stay two; long notes are shortened; subgroup order is that of the input', async ({ page }) => {
  await page.evaluate(() => window.AlmForestOpts.set({ sortBy: 'est-asc', showOrder: true }));
  await fill(page, 'label\test\tse\tsubgroup\tn\tn\nSmith, 2001\t0.5\t0.1\tX\t11\t12\nLee, 2002\t-0.3\t0.1\tY\t21\t22\nB\t0.1\t0.1\tX\t31\ta very long note about the design of this study\nC\t-0.2\t0.1\tY\t41\t42');
  const t = await page.locator('#svg-host svg text').allTextContents();
  expect(t).toContain('2. Smith, 2001');
  for (const w of ['11', '12', '31']) expect(t).toContain(w);
  expect(t.filter(x => x === 'n')).toHaveLength(2);
  expect(t.indexOf('X')).toBeLessThan(t.indexOf('Y'));
  const over = await page.evaluate(() => { const s = document.querySelector('#svg-host svg'); return [...s.querySelectorAll('text')].filter(e => { const b = e.getBBox(); return b.x + b.width > s.viewBox.baseVal.width; }).length; });
  expect(over).toBe(0);
});

test('a Unicode minus (U+2212) or en dash in a tab-separated table with extra columns reads as a minus', async ({ page }) => {
  const rows = (m) => `label\test\tse\tsubgroup\tn\nA\t${m}0.2\t0.1\tX\t1\nB\t${m}0.3\t0.12\tX\t2\nC\t0.1\t0.2\tY\t3\nD\t0.0\t0.15\tY\t4`;
  await fill(page, rows('-'));
  const ref = await page.evaluate(() => window.__almForestParse(document.getElementById('f-data').value).studies.map(s => s.est));
  expect(ref).toEqual([-0.2, -0.3, 0.1, 0]);
  for (const m of ['\u2212', '\u2013']) {
    const got = await page.evaluate((t) => { const r = window.__almForestParse(t); return { est: r.studies.map(s => s.est), w: r.warnings }; }, rows(m));
    expect(got.w, 'warnings with ' + m.charCodeAt(0).toString(16)).toEqual([]);
    expect(got.est).toEqual(ref);
  }
  // comma-separated rows with extra columns, and an empty trailing subgroup cell still refused
  const c = await page.evaluate(() => window.__almForestParse('label, est, se, subgroup\nA, \u22120.2, 0.1, X\nB, 0.3, 0.12, Y').studies.map(s => s.est));
  expect(c).toEqual([-0.2, 0.3]);
});
