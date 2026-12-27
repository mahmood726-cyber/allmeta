// Bug-bench against the metaSEM 2.0 register, lane D, classes M6 / M7 (row 35: a printed SE that is not the SE of
// the pooled quantity; "SE of ab"). IPD-Meta-Pro > Analysis > MASEM Mediation. The first commit of this branch is
// this test, failing; the second replaces the SEs by the delta method from the covariance matrix of the pooled
// correlations (third test below). Point estimates are unchanged.
//
// What the page did:   SE(a) = sqrt((1 - a^2)/(N - 2)),  SE(b) = sqrt((1 - b^2)/(N - 3)),  SE(c') = sqrt((1 - c'^2)/(N - 3)),
//                       N = all participants; Sobel SE(ab) = sqrt(a^2 SE(b)^2 + b^2 SE(a)^2).
//   Fault 1: b and c' are partial regression coefficients, not correlations; (1 - b^2)/(N - 3) is not their variance.
//   Fault 2: stage 1 is a random-effects pool, yet the between-study variance never reaches any SE: only total N does.
//
// Two independent references (node, no page code), both given so that either repair passes:
//   OLS   pooled R treated as the covariance matrix of N cases: SE(b) = SE(c') = sqrt((1 - R2)/((1 - r_xm^2)(N - 3))),
//         R2 = b r_my + c' r_xy.
//   TSSEM Becker / Cheung stage 1 by GLS with the large-sample covariance of correlations
//         cov(r_ij, r_kl) = [r_ij r_kl (r_ik^2 + r_il^2 + r_jk^2 + r_jl^2)/2 + r_ik r_jl + r_il r_jk
//                            - (r_ij r_ik r_il + r_ji r_jk r_jl + r_ki r_kj r_kl + r_li r_lj r_lk)] / n,
//         then the delta method for a, b, c', ab (the mediation model is saturated, so stage 2 is a transformation).
//
//   4 studies of 100, r_xm=.5, r_xy=.3, r_my=.4 (a=.5, b=.3333, c'=.1333, ab=.1667):
//       SE(b):  page .04732   OLS .05269   TSSEM .05030
//       SE(c'): page .04974   OLS .05269   TSSEM .05218
//       SE(ab): page .02773   OLS .03006   TSSEM .02872
//   4 studies of 100, r_xm=.5, r_xy=0, r_my=.5 (b=.6667, c'=-.3333):
//       SE(b):  page .03741   OLS .04732   TSSEM .03967
//   20 studies of 100, r_xm = .05, .08, ..., .62 (r_xy = r_my = .3): Fisher z has mean .362243 and SD .206961, so the
//       SE of the mean z is .206961/sqrt(20) = .046278 (DerSimonian-Laird gives the same: tau2 = .032523,
//       sqrt((1/97 + tau2)/20) = .046278) and SE(pooled r_xm) = (1 - .347189^2) x .046278 = .04070.
//       The page prints SE(a) = sqrt((1 - a^2)/1998) = .02098: half, as if the 20 studies were one sample of 2000.
import { test, expect } from '@playwright/test';
import { csv, openPage, runDialog, engine, num } from './_rbug_msem_d_ipd.mjs';

const four = (r) => csv([1, 2, 3, 4].map((i) => ({ id: 'S' + i, n: 100, r })));

test('SE of b, c\' and ab lie between the regression and the TSSEM reference', async ({ page }) => {
  await openPage(page);
  let out = await runDialog(page, four([0.5, 0.3, 0.4])), e = await engine(page);
  expect(Math.abs(e.paths.b.estimate - 1 / 3)).toBeLessThan(1e-9);
  expect(e.paths.b.se, 'SE(b)').toBeGreaterThan(0.0495); expect(e.paths.b.se).toBeLessThan(0.0535);
  expect(e.paths.cPrime.se, "SE(c')").toBeGreaterThan(0.0513); expect(e.paths.cPrime.se).toBeLessThan(0.0535);
  expect(e.effects.indirect.se, 'SE(ab)').toBeGreaterThan(0.0282); expect(e.effects.indirect.se).toBeLessThan(0.0306);
  expect(num(out.cells['M → Y'][1]), 'printed SE(b)').toBeGreaterThan(0.0495);
  out = await runDialog(page, four([0.5, 0, 0.5])); e = await engine(page);
  expect(Math.abs(e.paths.b.estimate - 2 / 3)).toBeLessThan(1e-9);
  expect(e.paths.b.se, 'SE(b), r_xy = 0').toBeGreaterThan(0.039); expect(e.paths.b.se).toBeLessThan(0.048);
});

test('between-study variance of a pooled correlation reaches the SE of path a', async ({ page }) => {
  await openPage(page);
  const out = await runDialog(page, csv(Array.from({ length: 20 }, (_, i) => ({ id: 'T' + i, n: 100, r: [0.05 + 0.03 * i, 0.3, 0.3] }))));
  const e = await engine(page);
  expect(Math.abs(e.paths.a.estimate - 0.3471885)).toBeLessThan(1e-6);         // tanh(mean z): equal weights
  expect(out.cells['X ↔ M'][1]).toBe('75.9%');                               // I2 = (78.94 - 19)/78.94: the page knows
  expect(e.paths.a.se, 'SE(a); reference .0407').toBeGreaterThan(0.035);
  expect(e.paths.a.se).toBeLessThan(0.047);
  expect(num(out.cells['X → M'][1]), 'printed SE(a)').toBeGreaterThan(0.035);
});

test('delta-method SEs equal an independent calculation; the dialog says how they are obtained', async ({ page }) => {
  // 20 studies of 100; r_xm = .05 + .03 i, r_xy = .45 - .02 i, r_my = .2 + .02 ((7 i) mod 20), i = 0..19.
  // Independent calculation (node, own code): per correlation, DerSimonian-Laird on Fisher z gives
  //   tau2 = .0325235, .0061758, .0098753 and pooled r = .3471885, .2638175, .3963457;
  //   Cov(zbar_s, zbar_t) = sum_i w_si w_ti c_i / (W_s W_t), w = 1/(1/97 + tau2), c_i = 1/97 + tau2_s (s = t) or
  //   rho_st / 97 (s != t), rho_st = the Olkin-Siotani correlation between two sample correlations at the pooled
  //   matrix; times (1 - r_s^2)(1 - r_t^2) for the r scale; then g' V g with a numerical gradient of a, b, c', ab.
  //   Result: SE(a) .04069952, SE(b) .03048940, SE(c') .03192507, SE(ab) .01751372
  //   (before the fix: .02098, .02098, .02214, .01031).
  await openPage(page);
  const out = await runDialog(page, csv(Array.from({ length: 20 }, (_, i) => ({ id: 'T' + i, n: 100, r: [0.05 + 0.03 * i, 0.45 - 0.02 * i, 0.2 + 0.02 * ((i * 7) % 20)] }))));
  const e = await engine(page);
  expect(Math.abs(e.paths.a.estimate - 0.3471885242536809)).toBeLessThan(1e-9);
  expect(Math.abs(e.paths.b.estimate - 0.3465208881943613)).toBeLessThan(1e-9);
  expect(Math.abs(e.effects.indirect.estimate - 0.12030807579527505)).toBeLessThan(1e-9);
  expect(Math.abs(e.paths.a.se - 0.04069951572066218)).toBeLessThan(1e-8);
  expect(Math.abs(e.paths.b.se - 0.030489400685353333)).toBeLessThan(1e-8);
  expect(Math.abs(e.paths.cPrime.se - 0.03192507176724268)).toBeLessThan(1e-8);
  expect(Math.abs(e.effects.indirect.se - 0.01751371635830057)).toBeLessThan(1e-8);
  // interval = estimate -+ 1.959964 SE = [.0860, .1546]
  expect(out.cells['Indirect (a×b)'][1]).toBe('[0.0860, 0.1546]');
  expect(out.cells['X → M'][1]).toBe('0.0407'); expect(out.cells['M → Y'][1]).toBe('0.0305'); expect(out.cells['X → Y (direct)'][1]).toBe('0.0319');
  // homogeneous check, 4 x 100 at .5/.3/.4: SE(a) = .75/sqrt(388) = .0380755, b .0510673, c' .0529785, ab .0291595
  await runDialog(page, four([0.5, 0.3, 0.4]));
  const h = await engine(page);
  expect(Math.abs(h.paths.a.se - 0.75 / Math.sqrt(388))).toBeLessThan(1e-9);
  expect(Math.abs(h.paths.b.se - 0.051067265418381025)).toBeLessThan(1e-8);
  expect(Math.abs(h.paths.cPrime.se - 0.05297848735132429)).toBeLessThan(1e-8);
  expect(Math.abs(h.effects.indirect.se - 0.029159506565335294)).toBeLessThan(1e-8);
  // the method is stated in the dialog and with the results
  expect(out.modal).toMatch(/Standard errors: delta method from the covariance matrix of the pooled correlations/);
  expect(out.modal).toMatch(/Olkin & Siotani/); expect(out.modal).toMatch(/between-study variance/);
  expect(out.text).toMatch(/delta method[^.]*between-study variance/);
});

test('a study of 3 patients (Fisher z has no variance) or with a constant variable is left out by name; no result is judged from NaN', async ({ page }) => {
  await openPage(page);
  const base = four([0.5, 0.3, 0.4]), want = await (async () => { await runDialog(page, base); return engine(page); })();
  const tiny = '\nTiny,0.1,0.4,0.2\nTiny,-0.3,0.9,-1\nTiny,0.8,-0.5,0.7', flat = '\nFlat,1,0.4,0.2\nFlat,1,0.9,-1\nFlat,1,-0.5,0.7\nFlat,1,0.1,0.3\nFlat,1,0.6,0.5';
  for (const [extra, name] of [[tiny, 'Tiny \\(n = 3 with complete data; at least 4 needed\\)'], [flat, 'Flat \\(a variable is constant']]) {
    const out = await runDialog(page, base.trimEnd() + extra), e = await engine(page);
    expect(out.text).toMatch(new RegExp('Left out: ' + name)); expect(out.text).not.toMatch(/NaN|Infinity/);
    expect(e.nStudies).toBe(4); expect(e.totalN).toBe(400);
    expect(e.effects.indirect.p).toBeCloseTo(want.effects.indirect.p, 12); expect(e.paths.b.se).toBeCloseTo(want.paths.b.se, 12);
    expect(out.text).toMatch(/mediation detected/); expect(out.text).not.toMatch(/No significant mediation/);
  }
  const none = await runDialog(page, base.split('\n')[0] + tiny);
  expect(none.text).not.toMatch(/mediation detected/);
  // one usable study: finite, no heterogeneity to estimate
  await runDialog(page, csv([{ id: 'S1', n: 100, r: [0.5, 0.3, 0.4] }]).trimEnd() + tiny);
  const one = await engine(page); expect(one.nStudies).toBe(1); expect(Number.isFinite(one.effects.indirect.p)).toBe(true);
});

test('missing values are not zeros, an invalid selection clears the old result, and names are text', async ({ page }) => {
  await openPage(page);
  const base = four([0.5, 0.3, 0.4]).trimEnd(); await runDialog(page, base); const want = await engine(page);
  const out = await runDialog(page, base + '\nS1,,5,5\nS2,7,,-9\nS3,-8,8,'), e = await engine(page);
  expect(e.totalN).toBe(400); expect(e.excludedParticipants).toBe(3);
  for (const k of ['a', 'b', 'cPrime']) { expect(e.paths[k].estimate).toBeCloseTo(want.paths[k].estimate, 12); expect(e.paths[k].se).toBeCloseTo(want.paths[k].se, 12); }
  expect(out.text).toContain('3 participants without a value for all three variables not used.');
  await page.selectOption('#semMediator', 'X'); await page.click('button[onclick="runMASEMAnalysis()"]');
  expect(await page.locator('#masemResults').innerText()).toBe('');
  const named = base.replace('study,X,M,Y', 'study,X<b>1</b>,M,Y');
  const n = await runDialog(page, named, { X: 'X<b>1</b>', M: 'M', Y: 'Y', study: 'study' });
  expect(n.text).toContain('X<b>1</b>'); expect(await page.locator('#masemResults b').count()).toBe(0);
});
