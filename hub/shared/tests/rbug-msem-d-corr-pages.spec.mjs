// Bug-bench against the metaSEM 2.0 register, lane D: correlation inputs and constrained-model tests on three pages,
// through the page itself. These pin that the pages do NOT show the metaSEM faults on the tested inputs.
//   correlation-ma           M6 rows 35, 32, 79: SE of an average correlation; negative n; |r| > 1
//   multivariate-ma          M6 rows 4, 79-81: units of a covariance input; |r| > 1; non-positive-definite study matrix
//   surrogate-validation     M3/M6: units of the bivariate model; within-trial correlation outside (-1, 1)
//   nma-global-inconsistency M8 rows 3, 70: df and p of a test between a constrained and an unconstrained model
// References are hand calculations, given beside each check.
import { test, expect } from '@playwright/test';

test('correlation-ma: SE of the pooled correlation is the SE of the average; bad n and r are refused by line', async ({ page }) => {
  await page.goto('/correlation-ma/index.html');
  await page.waitForFunction(() => typeof window._almLastCorrMA === 'function' && window._almLastCorrMA());
  const run = async (txt) => { await page.fill('#f-data', txt); await page.waitForTimeout(350);
    return page.evaluate(() => ({ head: document.getElementById('headline').innerText, last: window._almLastCorrMA(), notice: (document.getElementById('f-notice') || {}).innerText || '', foot: document.body.innerText })); };
  // 20 studies, n = 100, r = .3: SE(z) = 1/sqrt(20 * 97) = .0227038; on the r scale (1 - .09) * SE(z) = .0206605.
  // The SE of ONE study is 1/sqrt(97) = .1015 (z) or .0924 (r); metaSEM uniR1 printed .0914 as the SE of the average.
  let r = await run(Array.from({ length: 20 }, (_, i) => `S${i}, 0.3, 100`).join('\n'));
  expect(r.last.k).toBe(20);
  expect(Math.abs(r.last.se_z - 1 / Math.sqrt(1940))).toBeLessThan(1e-9);
  expect(Math.abs((1 - r.last.r ** 2) * r.last.se_z - 0.0206605)).toBeLessThan(1e-6);
  expect(Math.abs(r.last.r - 0.3)).toBeLessThan(1e-9);
  // CI [tanh(atanh(.3) - 1.96*.0227038), tanh(atanh(.3) + 1.96*.0227038)] = [.2591, .3398]
  expect(Math.abs(r.last.r_lo - Math.tanh(Math.atanh(0.3) - 1.959963984540054 / Math.sqrt(1940)))).toBeLessThan(1e-9);
  expect(r.head).toContain('[0.259, 0.340]');
  // the scale of pooling is stated (Fisher z), not left as "average r"
  expect(r.foot).toMatch(/Fisher z: z = atanh\(r\), variance 1\/\(n−3\)/);

  // n = 100, -5, 100, 100 (metaSEM row 32 pooled this as r = .925). The three valid rows: z-bar =
  // (atanh .3 + atanh .25 + atanh .3)/3 with equal weights 97 -> r = tanh(0.291479) = .28350
  const zbar = (2 * Math.atanh(0.3) + Math.atanh(0.25)) / 3;
  for (const [row, why] of [['B, .35, -5', 'n <= 3'], ['B, .35, 0', 'n <= 3'], ['B, .35, 3', 'n <= 3'], ['B, 1.7, 100', '|r| >= 1'], ['B, 1, 50', '|r| >= 1'], ['B, -1.2, 50', '|r| >= 1']]) {
    r = await run(`A, .3, 100\n${row}\nC, .25, 100\nD, .3, 100`);
    expect(r.last.k, row).toBe(3);
    expect(Math.abs(r.last.r - Math.tanh(zbar)), row).toBeLessThan(1e-9);
    expect(r.notice, row).toContain('1 row was excluded (3 accepted)');
    expect(r.notice, row).toContain(`Line 2 (${row}): ${why}`);
  }
  // a non-integer n is pooled but flagged
  r = await run('A, .3, 100\nB, .35, 55.5\nC, .25, 100\nD, .3, 100');
  expect(r.last.k).toBe(4);
  expect(r.notice).toContain('n = 55.5 is not a whole number');
});

test('multivariate-ma: covariance input in other units gives the same correlation; |r| >= 1 is refused or omitted', async ({ page }) => {
  await page.goto('/multivariate-ma/index.html');
  await page.waitForSelector('#f-mode');
  const rows = [['S1', .30, .020, .10, .030, .6], ['S2', .52, .040, .35, .035, .5], ['S3', -.05, .015, -.20, .025, .4], ['S4', .44, .050, .31, .045, .7], ['S5', .18, .022, .02, .030, .3], ['S6', .61, .060, .28, .050, .5], ['S7', .25, .018, .22, .028, .6]];
  const run = async (mode, txt) => { await page.selectOption('#f-mode', mode); await page.fill('#f-data', txt); await page.waitForTimeout(700);
    return page.evaluate(() => ({ head: document.getElementById('headline').innerText, omitted: document.getElementById('omitted').innerText, stats: document.getElementById('stats').innerText.replace(/\s+/g, ' ') })); };
  const cov = (c, rr) => rows.map((r, i) => [r[0], r[1] * c, r[2] * c * c, r[3] * c, r[4] * c * c, (rr && i === 1 ? rr : r[5]) * Math.sqrt(r[2] * r[4]) * c * c].join(', ')).join('\n');
  const nums = (s) => (s.match(/-?\d+\.\d+/g) || []).map(Number);
  const asR = await run('r', rows.map((r) => r.join(', ')).join('\n'));
  const c1 = await run('cov', cov(1)), c2 = await run('cov', cov(30000));
  // the same matrices entered as correlations or as covariances: identical output
  expect(c1.stats).toBe(asR.stats);
  // y x 30000 and covariances x 30000^2: pooled means, CIs and between-study SDs scale by 30000 and the between-study
  // correlation is unchanged. REML logLik changes by -(n - p) log c = -12 log 30000 = -123.7074 (n = 14 rows, p = 2).
  const a = nums(c1.stats), b = nums(c2.stats);
  expect(a.length).toBe(b.length); expect(a.length).toBeGreaterThanOrEqual(9);
  const rho1 = a[a.length - 1], rho2 = b[b.length - 1];
  expect(rho2).toBe(rho1);
  for (let i = 0; i < a.length - 1; i++) expect(Math.abs(b[i] / 30000 - a[i]), 'value ' + i).toBeLessThan(6e-4);   // 3-4 printed decimals
  const ll = (s) => Number(s.match(/logLik = (-?[\d.]+)/)[1]);
  expect(Math.abs(ll(c2.head) - (ll(c1.head) - 12 * Math.log(30000)))).toBeLessThan(2e-3);
  // study 2 with a covariance implying r = 1.7: not positive definite, refused with the line
  const bad = await run('cov', cov(1, 1.7));
  expect(bad.head).toContain('Refused: Within-study covariance must be positive definite');
  expect(bad.head).toContain('line 2');
  // the same as a correlation: the row is omitted and named, the other six are pooled
  const badR = await run('r', rows.map((r, i) => [...r.slice(0, 5), i === 1 ? 1.7 : r[5]].join(', ')).join('\n'));
  expect(badR.omitted).toContain('k used = 6; 1 row omitted: line 2 (within-study r must satisfy |r| < 1)');
  expect(badR.head).toContain('k = 6 studies');
});

test('nma-global-inconsistency: df of the consistency constraints, Q difference and p equal a hand WLS fit', async ({ page }) => {
  await page.goto('/nma-global-inconsistency/index.html');
  await page.waitForSelector('#btn-run');
  const run = async (rows) => { await page.fill('#src', rows.map((r) => r.join(', ')).join('\n')); await page.click('#btn-run'); await page.waitForTimeout(300);
    return page.evaluate(() => ({ cmp: document.getElementById('cmp-body').innerText, lr: document.getElementById('lr-result').innerText })); };
  // 4 treatments, 5 designs (PQ x2, PR, QR x2, RS, PS x2), 8 two-arm contrasts. Hand WLS (weights 1/SE^2):
  //   consistency model, 3 basic parameters: Q = 9.966117 on 8 - 3 = 5 df
  //   design model, one mean per design:     Q = 4.512403 on 8 - 5 = 3 df
  //   difference 5.453713 on 5 - 3 = 2 df (designs - (treatments - 1)); p = exp(-5.453713/2) = .065425
  const fresh = [['P', 'Q', 0.42, 0.11], ['P', 'Q', 0.18, 0.09], ['P', 'R', 0.65, 0.14], ['Q', 'R', -0.10, 0.12], ['Q', 'R', 0.05, 0.16], ['R', 'S', 0.30, 0.10], ['P', 'S', 0.55, 0.13], ['P', 'S', 0.80, 0.20]];
  let r = await run(fresh);
  expect(r.cmp).toContain('Consistency\t9.97\t5'); expect(r.cmp).toContain('Design (full)\t4.51\t3');
  expect(r.lr).toContain('ΔQ = 5.45, Δdf = 2, p = 0.065');
  // a tree (no closed loop): the constrained and unconstrained models coincide; 0 df must not be shown as a test
  r = await run([['A', 'B', .1, .1], ['A', 'B', .2, .1], ['B', 'C', .3, .1], ['B', 'C', .1, .1]]);
  expect(r.lr).toContain('not testable'); expect(r.lr).toContain('Δdf = 0'); expect(r.lr).not.toMatch(/p = /);
  // a disconnected network: refused, no table with a wrong df
  r = await run([['A', 'B', .1, .1], ['A', 'C', .2, .1], ['B', 'C', .3, .1], ['D', 'E', .1, .1], ['D', 'E', .4, .1]]);
  expect(r.cmp).toBe(''); expect(r.lr).toMatch(/singular/i);
});

test('surrogate-validation: bivariate model is unit-free and a within-trial correlation of 1.7 or 1 is refused by line', async ({ page }) => {
  test.setTimeout(90_000);   // five fits with profile intervals
  await page.goto('/surrogate-validation/index.html');
  await page.waitForSelector('#btn-run');
  await page.selectOption('#f-format', '6');
  // label, surrogate, final, SE(surrogate), SE(final), within-trial r (fresh numbers)
  const T = [['T1', -.30, -.22, .10, .08, .4], ['T2', -.10, -.05, .12, .10, .3], ['T3', -.52, -.41, .15, .11, .5], ['T4', .05, .08, .09, .07, .4], ['T5', -.25, -.12, .11, .09, .2], ['T6', -.61, -.50, .14, .12, .5], ['T7', -.15, -.18, .10, .08, .3], ['T8', -.40, -.25, .13, .10, .4]];
  // the page's column order is label, surrogate, final, SE(final), SE(surrogate), r
  const mk = (c, rr) => T.map((t, i) => [t[0], t[1] * c, t[2] * c, t[4] * c, t[3] * c, rr && i === 1 ? rr : t[5]].join(', ')).join('\n');
  const run = async (txt) => { await page.fill('#f-data', txt); await page.click('#btn-run'); await page.waitForTimeout(2500);
    return page.evaluate(() => ({ issues: document.getElementById('input-issues').innerText, biv: document.getElementById('biv-result').innerText.replace(/\s+/g, ' ') })); };
  const grab = (s, label) => { const m = s.match(new RegExp(label + ' (-?[\\d.]+)(?: to (-?[\\d.]+))?')); return m ? m.slice(1).filter(Boolean).map(Number) : null; };
  const a = await run(mk(1)), b = await run(mk(30000));
  // every effect and SE x 30000: R2, the correlation, their intervals and the slope are unchanged; the intercept scales
  for (const label of ['TRIAL-LEVEL R² \\(REML\\)', '95% INTERVAL FOR R²', 'BETWEEN-TRIAL CORRELATION', 'SLOPE \\(TRUE EFFECTS\\)']) {
    expect(grab(a.biv, label), label).not.toBeNull();
    expect(grab(b.biv, label), label).toEqual(grab(a.biv, label));
  }
  expect(Math.abs(grab(b.biv, 'INTERCEPT')[0] / 30000 - grab(a.biv, 'INTERCEPT')[0])).toBeLessThan(1e-4);
  expect(a.issues).toBe('');
  for (const rr of [1.7, 1, -1.2]) {
    const bad = await run(mk(1, rr));
    expect(bad.issues, String(rr)).toContain('line 2: within-trial correlation must lie strictly between -1 and 1');
  }
});
