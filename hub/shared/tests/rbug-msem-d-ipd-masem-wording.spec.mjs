// Bug-bench against the metaSEM 2.0 register, lane D, class M7 ("mislabelled proportion mediated", sign conventions).
// IPD-Meta-Pro > Analysis > MASEM Mediation, the "Proportion Mediated" row and the interpretation sentence.
//
// Faults on main (numbers are the closed forms a = r_xm, b = (r_my - r_xm r_xy)/(1 - r_xm^2), c' = (r_xy - r_xm r_my)/(1 - r_xm^2)):
//  1. r_xm=.7, r_xy=.7, r_my=.8: indirect .4255, direct .2745. The page said "Full mediation detected ... the direct
//     effect (0.275) is negligible", because it called the direct effect negligible whenever it was smaller than the
//     indirect effect.
//  2. r_xm=.5, r_xy=-.05, r_my=.5: indirect .5*.7 = .35, direct (-.05-.25)/.75 = -.40, total -.05. The page printed
//     "Proportion Mediated -700.0%" and "Approximately -700.0% of the total effect operates through the mediator".
//  3. r_xm=.5, r_xy=0, r_my=.5: indirect .3333, direct -.3333, total 0. The page printed "Proportion Mediated 0.0%" and
//     "Full mediation ... the direct effect (-0.333) is negligible. Approximately 0.0% of the total effect is mediated."
// A proportion mediated (indirect / total) is a share only when the direct and indirect effects have the same sign.
import { test, expect } from '@playwright/test';
import { csv, openPage, runDialog, num } from './_rbug_msem_d_ipd.mjs';

const four = (r) => csv([1, 2, 3, 4].map((i) => ({ id: 'S' + i, n: 100, r })));

test('a direct effect of .27 is not called negligible, and .13 is not "full mediation"', async ({ page }) => {
  await openPage(page);
  let out = await runDialog(page, four([0.7, 0.7, 0.8]));
  expect(num(out.cells["Direct (c')"][0])).toBeCloseTo(0.2745, 4);
  expect(out.text).not.toMatch(/Full mediation/); expect(out.text).not.toMatch(/negligible/);
  expect(out.text).toMatch(/Partial mediation/);
  expect(out.text).not.toContain('p=0.0000');                       // z = 12: p is not zero, print p<0.0001
  expect(out.cells['Proportion Mediated'][0]).toBe('60.8%');        // .4254902/.7
  out = await runDialog(page, four([0.5, 0.3, 0.4]));
  expect(out.text).not.toMatch(/Full mediation/); expect(out.text).toMatch(/Partial mediation/);
  expect(out.cells['Proportion Mediated'][0]).toBe('55.6%');        // .1666667/.3
  // a direct effect that is small in standardised units (below .1) may still be described as such:
  // r_xm=.6, r_my=.6, r_xy=.38: b = (.6-.228)/.64 = .58125, indirect .34875, direct (.38-.36)/.64 = .03125
  out = await runDialog(page, four([0.6, 0.38, 0.6]));
  expect(num(out.cells["Direct (c')"][0])).toBeCloseTo(0.0313, 3);
  expect(out.cells['Proportion Mediated'][0]).toBe('91.8%');        // .34875/.38
});

test('opposite signs of direct and indirect effect: no negative or zero "proportion mediated"', async ({ page }) => {
  await openPage(page);
  let out = await runDialog(page, four([0.5, -0.05, 0.5]));
  expect(num(out.cells['Indirect (a×b)'][0])).toBeCloseTo(0.35, 4);
  expect(num(out.cells["Direct (c')"][0])).toBeCloseTo(-0.4, 4);
  expect(out.text).not.toContain('-700.0%');
  expect(out.cells['Proportion Mediated'][0]).toMatch(/not defined/i);
  expect(out.text).toMatch(/opposite signs/i);
  expect(out.text).not.toMatch(/% of the total effect/);
  out = await runDialog(page, four([0.5, 0, 0.5]));
  expect(num(out.cells['Indirect (a×b)'][0])).toBeCloseTo(0.3333, 4);
  expect(out.cells['Proportion Mediated'][0]).toMatch(/not defined/i);
  expect(out.text).not.toMatch(/Full mediation/); expect(out.text).not.toMatch(/negligible/);
  expect(out.text).not.toMatch(/% of the total effect/);
});
