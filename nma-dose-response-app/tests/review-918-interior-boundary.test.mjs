import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { load } = createRequire(import.meta.url)('./limitations-helper.cjs');
const anchor = '  init();\n})();';
const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const near = (actual, expected, tol = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${actual}, expected ${expected}`);

// Synthetic review fixture, not study records. Balanced +/-0.18 deviations at
// each dose leave the interior Emax=12, ED50=99.995 optimum unchanged.
const csv = 'study,treatment,dose,effect,se\n' + Array.from({ length: 8 }, (_, i) => {
  const dose = i % 2 ? 20 : 5;
  const offset = i * .02;
  const effect = offset + 12 * dose / (99.995 + dose) + (i % 4 < 2 ? .18 : -.18);
  return `${i + 1},Placebo,0,${offset},0.1\n${i + 1},A,${dose},${effect},0.1`;
}).join('\n');

const page = (async () => {
  const p = await load(source.replace(anchor, '  window.__boundary = { curveParamsAtBound, jointAICc };\n' + anchor));
  const el = id => p.document.getElementById(id);
  el('csvInput').value = csv;
  el('modelSelect').value = 'emax';
  for (const id of ['randomEffectsToggle', 'baselineToggle', 'multiArmToggle', 'covariateToggle']) el(id).checked = false;
  el('tau2Method').value = 'reml';
  el('referenceSelect').value = 'Placebo';
  el('targetDose').value = '10';
  el('parseCsv').click();
  return p;
})();

test('near-limit interior ED50 and Hill slopes remain free at either limit and in any dose unit', async () => {
  const p = await page;
  for (const scale of [1e-6, 1, 1e6]) {
    for (const delta of [5e-5, 5e-10]) {
      for (const [ed50, hill] of [[100 * (1 - delta), 100 * (1 - delta)], [.05 * (1 + delta), .1 * (1 + delta)]]) {
        const bound = p.ctx.__boundary.curveParamsAtBound({ model: 'hill', ed50: ed50 * scale, hill }, [5 * scale, 20 * scale]);
        assert.equal(bound.ed50, false, `interior ED50 ${ed50}, dose scale ${scale}`);
        assert.equal(bound.hill, false, `interior Hill slope ${hill}`);
      }
    }
  }
});

test('actual search endpoints remain fixed despite log/exp roundoff', async () => {
  const p = await page;
  for (const scale of [1e-6, 1, 1e6]) {
    for (const [logEd50, logHill] of [[Math.log(5), Math.log(100)], [Math.log(5 / 20) + Math.log(.01), Math.log(.1)]]) {
      const bound = p.ctx.__boundary.curveParamsAtBound({ model: 'hill', ed50: Math.exp(logEd50) * 20 * scale, hill: Math.exp(logHill) }, [5 * scale, 20 * scale]);
      assert.equal(bound.ed50, true);
      assert.equal(bound.hill, true);
    }
  }
});

test('interior Emax retains its residual df and significant Q test', async t => {
  const p = await page;
  const s = p.ctx.__p61.state;
  const pv = p.ctx.AlmTail.pchisqUpper(s.globalQ, s.residualDf);
  t.diagnostic(JSON.stringify({ ed50: s.fits.A.ed50, Q: s.globalQ, df: s.residualDf, p: pv }));
  near(s.fits.A.ed50, 99.995, 1e-5);
  near(s.globalQ, 12.96);
  assert.equal(s.residualDf, 6); // 16 arms - 8 study offsets - Emax - ED50.
  // R pchisq(12.96, 6, lower.tail=FALSE).
  near(pv, 0.0436755658558999);
});

test('interior Emax retains its ED50 Jacobian column for REML', async () => {
  const p = await page;
  // Equal known arm variances: REML = residual SS / df - .01.
  near(p.ctx.__p61.state.globalTau2, 12.96 * .01 / 6 - .01);
});

test('joint AICc counts interior ED50 for Auto model selection', async () => {
  const p = await page;
  const s = p.ctx.__p61.state;
  const score = p.ctx.__boundary.jointAICc(s.rawData, s.fits, false);
  near(score.aicc, 16 * Math.log(2 * Math.PI * .01) + 12.96 + 2 * 10 * 16 / (16 - 10 - 1));
});

test('page does not warn that an interior ED50 is held at its limit', async () => {
  const p = await page;
  assert.doesNotMatch(p.ctx.__p61.state.validation.warnings.join(' '), /held at that limit|at its search limit/i);
});
