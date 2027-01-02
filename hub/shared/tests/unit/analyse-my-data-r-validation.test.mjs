// "Analyse my data" vs R, for every pairwise data type the page pools:
//   analyse-my-data-r-validation.R -> .json  (metafor escalc / rma / predict; effect + limits in base R)
//   212 generated data sets: binary OR/RR/RD (a third with zero cells), continuous SMD/MD, correlation (Fisher z),
//   proportion (logit, with 0 and all events), effect + SE (identity and ratio header), effect + confidence limits.
//   Each is fitted four ways (REML + Hartung-Knapp, REML + Wald, DL + HK, ML + HK), with the t(k-1) prediction interval.
// The test pastes the same rows as CSV into the page's own pipeline (parseTable, detect, toEffects, analyse),
// so the data-type recognition, effect-size conversion and pooling are all compared with R.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
const R = JSON.parse(readFileSync(new URL('./analyse-my-data-r-validation.json', import.meta.url), 'utf8'));
const csv = c => [`study,${c.header}`, ...c.rows.map((r, i) => `S${i + 1},${r.join(',')}`)].join('\n');
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const T = { effects: 1e-9, fit: 1e-5 };   // fit: REML iterated by the page and by metafor (threshold 1e-8)

test('reference covers 212 data sets of 6 data types and the page recognises each type', () => {
  assert.match(R._reference, /metafor 4\./);
  assert.equal(R.cases.length, 212);
  assert.equal(new Set(R.cases.map(c => c.type)).size, 6);
  for (const c of R.cases) assert.equal(A.detect(A.parseTable(csv(c))).type, c.type, c.id);
});

test('study effects and variances equal escalc / the base-R conversion for every data set', () => {
  for (const c of R.cases) {
    const t = A.parseTable(csv(c)), fx = A.toEffects(t, A.detect(t), ['binary', 'continuous'].includes(c.type) ? { measure: c.measure } : {});
    assert.equal(fx.studies.length, c.k, c.id);
    fx.studies.forEach((s, i) => {
      assert.ok(near(s.yi, c.yi[i], T.effects), `${c.id} yi[${i}] ${s.yi} vs ${c.yi[i]}`);
      assert.ok(near(s.vi, c.vi[i], T.effects), `${c.id} vi[${i}] ${s.vi} vs ${c.vi[i]}`);
    });
  }
});

test('pooled estimate, SE, CI, tau2, I2, Q and prediction interval equal rma / predict for every fit', () => {
  let n = 0, skipped = 0, worst = 0;
  for (const c of R.cases) {
    const t = A.parseTable(csv(c)), fx = A.toEffects(t, A.detect(t), ['binary', 'continuous'].includes(c.type) ? { measure: c.measure } : {});
    for (const f of c.fits) {
      if (f.failed) { skipped++; continue; }   // metafor itself did not converge (listed in the next test)
      const an = A.analyse(fx, { method: f.method, knha: f.knha, knhaFloor: false });
      const chk = (name, got, want, tol) => { assert.ok(near(got, want, tol), `${c.id} ${f.method}${f.knha ? '+HK' : ''} ${name}: page ${got} vs R ${want}`); worst = Math.max(worst, Math.abs(got - want) / Math.max(1, Math.abs(want))); n++; };
      chk('mu', an.mu, f.mu, T.fit); chk('se', an.se, f.se, T.fit); chk('lo', an.lo, f.lo, T.fit); chk('hi', an.hi, f.hi, T.fit);
      chk('tau2', an.tau2, f.tau2, T.fit); chk('I2', an.I2, f.I2, 1e-3); chk('Q', an.Q, f.Q, T.fit);
      if (f.pitlo !== null) {   // predict() is used for HK fits (t quantile); the Wald fit's predict() is z-based, the page is t(k-1) by design
        if (f.knha) { chk('pi lo (predict)', an.pi.lo, f.pilo, T.fit); chk('pi hi (predict)', an.pi.hi, f.pihi, T.fit); }
        chk('pi lo (t k-1)', an.pi.lo, f.pitlo, T.fit); chk('pi hi (t k-1)', an.pi.hi, f.pithi, T.fit);
      } else assert.equal(an.pi, null, c.id);
    }
  }
  console.log(`analyse-my-data vs R: ${n} numbers compared, largest relative difference ${worst.toExponential(2)}, ${skipped} fits skipped (metafor did not converge)`);
  assert.ok(n > 6000);
});

test('fits where the REML of metafor does not converge (2 of 848) are still finite on the page', () => {
  const failed = R.cases.flatMap(c => c.fits.filter(f => f.failed).map(f => [c.id, f.method, f.knha]));
  assert.ok(failed.length <= 4, JSON.stringify(failed));
  for (const [id, method, knha] of failed) {
    const c = R.cases.find(x => x.id === id), t = A.parseTable(csv(c)), fx = A.toEffects(t, A.detect(t), ['binary', 'continuous'].includes(c.type) ? { measure: c.measure } : {});
    const an = A.analyse(fx, { method, knha }); assert.ok(Number.isFinite(an.mu) && Number.isFinite(an.tau2), id);
  }
});
