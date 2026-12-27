// bayesian-nma MCMC panel, random effects with exactly as many study contrasts as effects (one study, or a tree of
// single studies): the model runs (class "exactly one random effect", 23 Dec audit of NMA packages, multinma 20,
// reported there as a crash), but the data hold no information on heterogeneity. The heterogeneity SD is then its
// prior and every interval is as wide as that prior makes it. Before the fix the panel showed this like any other
// result, R-hat 1.00 and no message.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../../../../bayesian-nma/mcmc-panel.js');
const RUN = { nChain: 4, nAdapt: 1000, nIter: 10000, seed: 1 };
const said = r => r.warnings.some(w => /no information on heterogeneity/.test(w));

test('one study, random effects: runs, the heterogeneity SD is its prior, and the panel says so', () => {
  const r = P.analyse('1, A, 10, 100\n1, B, 20, 100', 'binom', RUN);
  assert.ok(Number.isFinite(r.vsRef[0].mean) && r.maxRhat < 1.05);
  assert.ok(Math.abs(r.sd.mean / (r.sdUpper / 2) - 1) < 0.05, `sd mean ${r.sd.mean}, prior mean ${r.sdUpper / 2}`);        // Uniform(0, U): mean U/2
  assert.ok(Math.abs(r.sd.q975 / (0.975 * r.sdUpper) - 1) < 0.03, `sd 97.5% ${r.sd.q975}, prior ${0.975 * r.sdUpper}`);
  assert.ok(said(r), JSON.stringify(r.warnings));
});

test('a tree of single studies and a single three-arm study are told the same; fixed effect is not', () => {
  assert.ok(said(P.analyse('1, A, 10, 100\n1, B, 20, 100\n2, B, 15, 100\n2, C, 30, 100', 'binom', RUN)));
  assert.ok(said(P.analyse('1, A, 10, 100\n1, B, 20, 100\n1, C, 30, 100', 'binom', RUN)));
  assert.ok(said(P.analyse('1, A, NA, NA\n1, B, 0.5, 0.2', 'contrast', RUN)));
  assert.ok(!said(P.analyse('1, A, 10, 100\n1, B, 20, 100', 'binom', { ...RUN, linearModel: 'fixed' })));
});

test('as soon as one comparison has two studies, or a loop closes, nothing is said', () => {
  assert.ok(!said(P.analyse('1, A, 10, 100\n1, B, 20, 100\n2, A, 12, 100\n2, B, 19, 100', 'binom', RUN)));
  assert.ok(!said(P.analyse('1, A, 10, 100\n1, B, 20, 100\n2, B, 15, 100\n2, C, 30, 100\n3, A, 9, 100\n3, C, 28, 100', 'binom', RUN)));
  assert.ok(!said(P.analyse(P.EXAMPLES.parkinson.text, 'normal', RUN)));
});
