// Bug-bench against the metaSEM 2.0 register, lane D: a label that claims more than the estimator does.
// IPD-Meta-Pro > Analysis > MASEM Mediation is headed "Two-Stage Structural Equation Modeling (TSSEM) ... the pooled
// correlation matrix approach (Cheung, 2015)". What it computes is simpler:
//   stage 1: each correlation pooled on its own (Fisher z, DerSimonian-Laird), not the joint GLS/ML pooling of the
//            correlation vectors with their sampling covariances;
//   stage 2: closed-form paths of the saturated X -> M -> Y model; SEs from the total N as one sample.
// On 4 fresh studies (n 80, 120, 60, 150; r_xm .5, .4, .6, .45) the page pools r_xm = .46925 where GLS pooling of the
// raw correlations gives .46707, and with heterogeneous studies its SEs are about half the random-effects SE
// (rbug-msem-d-ipd-masem-se.spec.mjs). The numbers are kept; the dialog and the result must say what they are.
import { test, expect } from '@playwright/test';
import { csv, openPage, runDialog } from './_rbug_msem_d_ipd.mjs';

test('the dialog and the results state the simplification next to the TSSEM name', async ({ page }) => {
  await openPage(page);
  const out = await runDialog(page, csv([1, 2, 3, 4].map((i) => ({ id: 'S' + i, n: 100, r: [0.5, 0.3, 0.4] }))));
  // dialog text
  expect(out.modal).toMatch(/each correlation (is )?pooled (separately|on its own)/i);
  expect(out.modal).toMatch(/Fisher z/); expect(out.modal).toMatch(/DerSimonian.Laird/);
  expect(out.modal).toMatch(/not the multivariate TSSEM/i);
  // results: the SEs are flagged as approximate, in the results panel itself (it is what gets copied)
  expect(out.text).toMatch(/standard errors[^.]*approximate/i);
  expect(out.text).toMatch(/between-study/i);
  expect(out.text).not.toMatch(/Results \(TSSEM\)/);
  // numbers unchanged: a = .5, b = (.4 - .15)/.75 = .3333, indirect .1667
  expect(out.cells['Indirect (a×b)'][0]).toBe('0.1667');
});
