// multilevel-ma: the method-of-moments comparison table must not depend on the unit of the
// outcome (metaSEM 2.0 register class M3, rows 5 and 6: variance components that change when
// the outcome is rescaled).
//
// The moment estimates are ratios of Q-type sums, so multiplying every effect and SE by c
// must multiply tau2_study and tau2_within by c^2 and leave the three shares unchanged. The
// page stopped its iteration on an ABSOLUTE change below 1e-6, so with small units (effects
// around 1e-5) it stopped after the first pass, where tau2_study is still computed from the
// starting value of tau2_within instead of the pooled one.
//
// Reference: the values the same page gives at c = 1 for the data below (tau2_study
// 0.04342483, tau2_within 0.01258249, shares 53.97 % / 15.64 % / 30.39 %, pooled 0.30451356).
// At c = 1e-5 the unfixed page gives tau2_study / c^2 = 0.0331 (-23.7 %).
import { test, expect } from '@playwright/test';

const D = [['A', 0.31, 0.14], ['A', 0.52, 0.17], ['A', 0.12, 0.21], ['B', -0.08, 0.11], ['B', 0.15, 0.19], ['C', 0.74, 0.25], ['C', 0.41, 0.13], ['C', 0.66, 0.16], ['C', 0.93, 0.3], ['D', 0.05, 0.09], ['E', 0.37, 0.22], ['E', -0.21, 0.18], ['F', 0.58, 0.12], ['F', 0.29, 0.15], ['G', 0.02, 0.2], ['G', 0.44, 0.24]];
const text = (c) => D.map((r) => [r[0], r[1] * c, r[2] * c].join(', ')).join('\n');
const near = (got, want, rel, what) => expect(Math.abs(got - want), `${what}: ${got} vs ${want}`).toBeLessThanOrEqual(rel * Math.abs(want));

test('multilevel-ma method-of-moments table is the same in any unit of the outcome', async ({ page }) => {
  await page.goto('/multilevel-ma/index.html');
  await page.waitForFunction(() => window._almLastMlma);
  const run = (src) => page.evaluate((src) => { document.getElementById('src').value = src; document.getElementById('btn-run').click(); return JSON.parse(JSON.stringify(window._almLastMlma())); }, src);
  const base = await run(text(1));
  near(base.tau2_study, 0.04342483, 1e-6, 'tau2_study at c=1'); near(base.tau2_within, 0.01258249, 1e-6, 'tau2_within at c=1');
  near(base.I2_study, 0.53973038, 1e-6, 'I2_study at c=1'); near(base.mom_mu, 0.30451356, 1e-6, 'mom_mu at c=1');
  for (const c of [30000, 1e4, 1e6, 1e-5, 1e-6]) {
    const o = await run(text(c));
    near(o.tau2_study / c / c, base.tau2_study, 1e-8, `tau2_study at c=${c}`);
    near(o.tau2_within / c / c, base.tau2_within, 1e-8, `tau2_within at c=${c}`);
    near(o.I2_study, base.I2_study, 1e-8, `I2_study at c=${c}`);
    near(o.I2_within, base.I2_within, 1e-8, `I2_within at c=${c}`);
    near(o.I2_sampling, base.I2_sampling, 1e-8, `I2_sampling at c=${c}`);
    near(o.mom_mu / c, base.mom_mu, 1e-8, `mom_mu at c=${c}`);
    near(o.mom_seMu / c, base.mom_seMu, 1e-8, `mom_seMu at c=${c}`);
    near(o.mom_pi_lb / c, base.mom_pi_lb, 1e-8, `mom_pi_lb at c=${c}`);
  }
});
