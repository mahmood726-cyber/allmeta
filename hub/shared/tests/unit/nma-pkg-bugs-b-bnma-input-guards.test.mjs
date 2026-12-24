// bayesian-nma MCMC panel: values that cannot be data are refused before the chains run.
// Classes (23 Dec audit of NMA packages): infinite values accepted (multinma 88); variance and standard error mixed
// up in multi-arm contrast data (gemtc G01). On this page before the fix:
//  - "5, Infinity" (binomial) and "Infinity, 10" (Poisson) were accepted and the sampler never returned;
//  - a three-arm contrast study whose baseline SE is not smaller than the SE of a difference (impossible: Var(diff) =
//    Var(baseline) + Var(arm); typical of variances typed as SEs, or the SE of the wrong arm) was accepted, its
//    covariance matrix is not positive definite, and the run gave effects of order 1e50;
//  - "0x10" was read as 16, and a first line "s1, A, Infinity, Infinity" was skipped as a column header.
// Nothing here runs a chain on a refused input (on main two of them do not return).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../../../../bayesian-nma/mcmc-panel.js');
const E = require('../../../../bayesian-nma/mcmc-engine.js');
const refused = (text, kind, re) => { const p = P.parse(text, kind); assert.ok(p.errors.length > 0, `accepted: ${JSON.stringify(text)}`); if (re) assert.match(p.errors.join(' | '), re); };

test('infinite counts, sample sizes and exposures are refused by line', () => {
  refused('1, A, 5, Infinity\n1, B, 5, 10', 'binom', /Line 1/);
  refused('1, A, 5, 1e400\n1, B, 5, 10', 'binom', /Line 1/);
  refused('1, A, 3, 10\n1, B, Infinity, Infinity', 'binom', /Line 2/);
  refused('1, A, 3, 10\n1, B, Infinity, 10', 'poisson', /Line 2/);
  refused('1, A, 1e999, 10\n1, B, 5, 10', 'poisson', /Line 1/);
  refused('1, A, 3, Infinity\n1, B, 5, 10', 'poisson', /Line 1/);
  // the engine refuses them too (it is also called without the panel)
  assert.throws(() => E.model({ ab: [{ study: 1, treatment: 'A', responders: 5, sampleSize: Infinity }, { study: 1, treatment: 'B', responders: 5, sampleSize: 10 }] }, { likelihood: 'binom' }), /study 1/);
  assert.throws(() => E.model({ ab: [{ study: 1, treatment: 'A', responders: Infinity, exposure: 10 }, { study: 1, treatment: 'B', responders: 5, exposure: 10 }] }, { likelihood: 'poisson' }), /study 1/);
  assert.throws(() => E.model({ ab: [{ study: 1, treatment: 'A', mean: 1, stdErr: Infinity }, { study: 1, treatment: 'B', mean: 2, stdErr: 1 }] }, { likelihood: 'normal' }), /study 1/);
});

test('a first line of infinities is data to refuse, not a header to skip', () => {
  refused('s1, A, Infinity, Infinity\ns1, B, 5, 10\ns1, C, 6, 10', 'binom', /Line 1/);
  refused('s1, A, -Inf, Inf\ns1, B, 5, 1\ns1, C, 6, 1', 'normal', /Line 1/);
  const ok = P.parse('study, treatment, responders, sampleSize\ns1, A, 4, 10\ns1, B, 5, 10', 'binom');   // a real header is still skipped
  assert.deepEqual(ok.errors, []); assert.equal(ok.rows.length, 2);
});

test('numbers are plain decimals: hexadecimal, binary and blank-padded forms are refused', () => {
  refused('1, A, 0x10, 0x20\n1, B, 5, 32', 'binom', /Line 1/);
  refused('1, A, 0b11, 10\n1, B, 5, 10', 'binom', /Line 1/);
  refused('1, A, 1.5, 0x1\n1, B, 2.5, 1', 'normal', /Line 1/);
  refused('1, A, NA, NA\n1, B, 0x2, 1', 'contrast', /Line 2/);
  for (const [text, kind] of [['1, A, 1e1, 2e1\n1, B, 5, 20', 'binom'], ['1, A, +1.5, .2\n1, B, -2., 0.2', 'normal'], ['1, A, NA, .\n1, B, 1E-1, 2e-1', 'contrast']]) assert.deepEqual(P.parse(text, kind).errors, [], text);
});

test('multi-arm contrast study: a baseline SE that is not below the SE of each difference is refused', () => {
  refused('1, A, NA, 0.5\n1, B, 1, 0.3\n1, C, 1.2, 0.3\n2, A, NA, NA\n2, B, 1, 0.2', 'contrast', /Study 1.*baseline/);
  refused('1, A, NA, 0.3\n1, B, 1, 0.3\n1, C, 1.2, 0.4', 'contrast', /Study 1.*baseline/);            // equal: an arm with variance 0
  const re = [{ study: 1, treatment: 'A', diff: null, stdErr: 0.5 }, { study: 1, treatment: 'B', diff: 1, stdErr: 0.3 }, { study: 1, treatment: 'C', diff: 1.2, stdErr: 0.3 }];
  assert.throws(() => E.model({ ab: [], re }, { likelihood: 'normal' }), /study 1.*baseline/i);
  // a possible one is analysed, and in a two-arm study the baseline SE plays no part
  assert.deepEqual(P.parse('1, A, NA, 0.2\n1, B, 1, 0.3\n1, C, 1.2, 0.3', 'contrast').errors, []);
  assert.deepEqual(P.parse('1, A, NA, 0.9\n1, B, 1, 0.3', 'contrast').errors, []);
});

test('multi-arm contrast data: the same study written from another baseline gives the same answer', () => {
  const run = { linearModel: 'fixed', reference: 'A', nChain: 4, nAdapt: 1000, nIter: 10000, seed: 3 };
  const a = '1, A, NA, 0.1\n1, B, -1.2, 0.3\n1, C, 0.8, 0.4\n2, A, NA, NA\n2, B, -1, 0.3\n3, B, NA, NA\n3, C, 1.9, 0.4';
  // study 1 from baseline B: Var(B) = 0.3^2 - 0.1^2; A - B = 1.2 (SE 0.3); C - B = 2.0, Var = Var(C) + Var(B) = 0.4^2 + 0.3^2 - 2 * 0.1^2
  const b = `1, B, NA, ${Math.sqrt(0.09 - 0.01)}\n1, A, 1.2, 0.3\n1, C, 2, ${Math.sqrt(0.16 + 0.09 - 0.02)}\n2, A, NA, NA\n2, B, -1, 0.3\n3, B, NA, NA\n3, C, 1.9, 0.4`;
  const ra = P.analyse(a, 'contrast', run), rb = P.analyse(b, 'contrast', run);
  ra.vsRef.forEach((c, i) => { assert.equal(c.name, rb.vsRef[i].name); assert.ok(Math.abs(c.mean - rb.vsRef[i].mean) < 6 * Math.hypot(c.mcse, rb.vsRef[i].mcse), `${c.name}: ${c.mean} vs ${rb.vsRef[i].mean}`); assert.ok(Math.abs(c.sd / rb.vsRef[i].sd - 1) < 0.03); });
  assert.ok(Math.abs(ra.dic.Dbar - rb.dic.Dbar) < 0.1 && Math.abs(ra.dic.pD - rb.dic.pD) < 0.1, 'residual deviance and pD do not depend on the baseline');
});
