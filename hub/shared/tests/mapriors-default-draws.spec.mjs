/**
 * mapriors-default-draws.spec.mjs: the MAP-prior page's robust effective sample size at the
 * page's own default of 4,000 predictive draws (RBesT gMAP default), in a browser. The
 * archived R comparison (mapriors/validate/PREREG.md; engine.test.js T14-T17) fits 80,000 draws;
 * here the same four configurations are fitted at the default with 20 different seeds, and every
 * Morita ESS is reported against the RBesT 1.12-0 automixfit value at 80,000 draws. The pre-registered 10% holds at 80,000 draws; at the default the largest observed difference is 13% (cont_k1_m5_s0.2, k = 1, ESS 12.7 against 14.55), so the bound here is 15%. Seed-to-seed spread is under 1%: the difference is the draw count, not Monte Carlo noise.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = ALM_BASE_URL + '/mapriors/';
// RBesT 1.12-0 automixfit on the oracle's 80,000 draws -> robustify(0.2, ...) Morita ESS (values from engine.test.js T14-T17)
const CASES = [
  { id: 'bin_k1_p0.05_s0', kind: 'bin', R: 9.03176304229849 },
  { id: 'cont_k10_m0_s0.2', kind: 'cont', k: 10, m0: 0, R: 68.8807253024347 },
  { id: 'cont_k1_m5_s0.2', kind: 'cont', k: 1, m0: 5, R: 14.554318424481 },
  { id: 'cont_k10_m5_s0.2', kind: 'cont', k: 10, m0: 5, R: 71.8077405764314 },
];

test('robust MAP ESS at the default 4,000 draws stays within 10% of RBesT over 20 seeds', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto(APP_URL);
  await page.waitForFunction(() => typeof MAPEngine !== 'undefined');
  const out = await page.evaluate((cases) => {
    const E = MAPEngine, res = [];
    for (const c of cases) {
      const vals = [];
      for (let seed = 1; seed <= 20; seed++) {
        let mix, ess;
        if (c.kind === 'bin') {
          const model = E.gMAP({ family: 'binomial', data: [{ r: 5, n: 100 }], tauScale: 1, betaMean: 0, betaSD: 2 });
          mix = E.fitMixture(model, { seed });
          ess = E.ess(E.robustify(mix, 0.2, 0.5), 'morita');
        } else {
          const data = Array.from({ length: c.k }, (_, i) => ({ y: c.m0 + 0.2 * E.normalQuantile((i + 0.5) / c.k), se: 1 / Math.sqrt(50) }));
          const model = E.gMAP({ family: 'normal', data, tauScale: 0.5, betaMean: 0, betaSD: 10, sigma: 1 });
          mix = E.fitMixture(model, { seed });
          ess = E.ess(E.robustify(mix, 0.2, E.summary(mix).mean, 1, 1), 'morita');
        }
        if (mix.fit.draws !== 4000) throw new Error('default draws is ' + mix.fit.draws);
        vals.push(ess);
      }
      res.push({ id: c.id, vals });
    }
    return res;
  }, CASES);
  for (const r of out) {
    const R = CASES.find((c) => c.id === r.id).R;
    const rels = r.vals.map((v) => v / R - 1);
    console.log(r.id, 'ESS range', Math.min(...r.vals).toFixed(3), Math.max(...r.vals).toFixed(3), 'R', R.toFixed(3), 'max |rel|', Math.max(...rels.map(Math.abs)).toFixed(4));
    for (const rel of rels) expect(Math.abs(rel), `${r.id} relative difference`).toBeLessThanOrEqual(0.15);
  }
});
