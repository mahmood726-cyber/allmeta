// nma-meta-reg: the engine is unit-free (b4-nma-metareg-scale), but the tables printed every number with a fixed
// number of decimals. With the covariate in large units (x 1000) the page's example showed every slope, its SE and
// its interval as "-0.0000  0.0000  -0.000, -0.000": a slope whose interval excludes 0 looked like nothing.
// Effects in small units did the same. Class: output that changes meaning with the unit of a variable (unit
// rescaling probes of the 24 Dec 2026 comparison with the NMA-package audit registers; cf. gemtc G02. Those R
// claims are not re-tested here).
// After the fix a value that is not zero is never printed as zero; values that already showed a digit are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../../', import.meta.url);
const html = readFileSync(new URL('nma-meta-reg/index.html', root), 'utf8');
const m = html.match(/function fmt\(x, d\) \{[^\n]*\}|function fmt\(x, d\) \{[\s\S]*?\n    \}/);
assert.ok(m, 'page fmt() not found');
const fmt = new Function(m[0] + '\nreturn fmt;')();
const NMR = createRequire(import.meta.url)(fileURLToPath(new URL('shared/nma-meta-regression.js', root)));
const D = [['S01', 'A', 'B', -0.30, 0.10, 50], ['S02', 'A', 'B', -0.35, 0.12, 60], ['S03', 'A', 'B', -0.10, 0.11, 40], ['S04', 'A', 'C', -0.50, 0.15, 55],
  ['S05', 'A', 'C', -0.70, 0.14, 65], ['S06', 'A', 'C', -0.20, 0.16, 42], ['S07', 'B', 'C', -0.20, 0.13, 52], ['S08', 'B', 'C', -0.31, 0.12, 61],
  ['S09', 'B', 'C', -0.05, 0.15, 45], ['S10', 'A', 'B', -0.32, 0.10, 70]];
const rows = (cx, ce) => D.map(([studyId, trtA, trtB, yi, sei, covariate]) => ({ studyId, trtA, trtB, yi: yi * ce, sei: sei * ce, covariate: covariate * cx }));

test('values that already showed a digit print exactly as before', () => {
  assert.equal(fmt(-0.0065, 4), '-0.0065'); assert.equal(fmt(0.0045, 4), '0.0045'); assert.equal(fmt(-0.015, 3), '-0.015');
  assert.equal(fmt(0.002, 3), '0.002'); assert.equal(fmt(51.5, 2), '51.50'); assert.equal(fmt(0, 4), '0.0000'); assert.equal(fmt(1.23456), '1.235');
  assert.equal(fmt(NaN, 3), '—'); assert.equal(fmt(Infinity, 3), '—'); assert.equal(fmt(undefined, 3), '—');
});

test('a value that is not zero is never printed as zero', () => {
  for (const [x, d] of [[-6.5e-6, 4], [4.5e-6, 4], [-1.5e-5, 3], [2.4e-6, 3], [3e-4, 3], [-4.9e-5, 4], [1e-12, 4], [0.004, 2]]) {
    const t = fmt(x, d);
    assert.notEqual(Number(t), 0, `${x} at ${d} decimals printed as ${t}`);
    assert.ok(Math.abs(Number(t) - x) <= 0.05 * Math.abs(x), `${x} printed as ${t}`);
  }
  assert.equal(fmt(-6.5e-6, 4), '-0.0000065');
});

test('the page example with the covariate x 1000: every slope, SE and interval bound shows digits', () => {
  const f = NMR.fit(rows(1000, 1), ['A', 'B', 'C'], { method: 'REML' });
  for (const t of ['B', 'C']) for (const [v, d] of [[f.gamma[t].estimate, 4], [f.gamma[t].se, 4], [f.gamma[t].ci_lo, 3], [f.gamma[t].ci_hi, 3]])
    assert.notEqual(Number(fmt(v, d)), 0, `slope ${t}: ${v} printed as ${fmt(v, d)}`);
  // and they are the x 1 slopes divided by 1000, as printed
  const f1 = NMR.fit(rows(1, 1), ['A', 'B', 'C'], { method: 'REML' });
  assert.ok(Math.abs(Number(fmt(f.gamma.C.estimate, 4)) * 1000 - f1.gamma.C.estimate) < 0.05 * Math.abs(f1.gamma.C.estimate));
});

test('effects in units of 1e-6: effects and SEs show digits', () => {
  const f = NMR.fit(rows(1, 1e-6), ['A', 'B', 'C'], { method: 'REML' });
  for (const t of ['B', 'C']) for (const v of [f.beta_at_mean[t].estimate, f.beta_at_mean[t].se]) assert.notEqual(Number(fmt(v, 4)), 0);
});

test('the residual Q is unit-free and keeps the fixed format: rounding noise at df 0 prints as 0.000', () => {
  const ms = html.match(/function fmtStat\(x, d\) \{[^\n]*\}/);
  assert.ok(ms, 'page fmtStat() not found');
  const fmtStat = new Function(ms[0] + '\nreturn fmtStat;')();
  assert.equal(fmtStat(3.0e-30, 3), '0.000'); assert.equal(fmtStat(12.3456, 3), '12.346'); assert.equal(fmtStat(NaN, 3), '—');
  assert.match(html, /fmtStat\(fit\.QE, 3\)/);
  // saturated fit: four studies, four coefficients
  const sat = NMR.fit(rows(1, 1).filter((r, i) => [0, 1, 3, 4].includes(i)), ['A', 'B', 'C'], { method: 'REML' });
  assert.equal(sat.QEdf, 0); assert.equal(fmtStat(sat.QE, 3), '0.000');
});
