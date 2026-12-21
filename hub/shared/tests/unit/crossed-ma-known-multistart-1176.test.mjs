// Synthetic 15-row counterexample recovered from the PR #1176 adversarial review.
// Expected maximum independently checked with local metafor 5.2-1,
// Rscale="none", control=list(sigma2.init=c(1,1e-8)); not clinical data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const G = require('../../../../shared/crossed-ma.js');
const input = {
  "yi": [
    0.4747,
    0.3431,
    -1.152,
    -1.6415,
    -0.3045,
    -1.506,
    -0.9916,
    1.8019,
    -0.3193,
    0.0527,
    1.927,
    0.3,
    -0.5869,
    -1.3131,
    -1.8953
  ],
  "vi": [
    0.1723898808611557,
    0.14447440159507097,
    0.13134902190882713,
    0.10872677689418196,
    0.31634377466049046,
    0.499550739293918,
    0.07235719530377537,
    0.23854700312018395,
    0.32840261060278864,
    0.23344759316183628,
    0.23304169193375857,
    0.10030002588406205,
    0.27861865480896086,
    0.09442987198941409,
    0.2607071659201756
  ],
  "columns": {
    "g": [
      "g0",
      "g1",
      "g2",
      "g3",
      "g4",
      "g0",
      "g1",
      "g2",
      "g3",
      "g4",
      "g0",
      "g1",
      "g2",
      "g3",
      "g4"
    ],
    "h": [
      "g0",
      "g1",
      "g2",
      "g3",
      "g4",
      "g0",
      "g1",
      "g2",
      "g3",
      "g4",
      "g0",
      "g1",
      "g2",
      "g3",
      "g4"
    ]
  },
  "terms": [
    "g",
    "h"
  ],
  "R": {
    "g": {
      "labels": [
        "g0",
        "g1",
        "g2",
        "g3",
        "g4"
      ],
      "matrix": [
        [
          1,
          0.5162225467364848,
          0.2883903776981701,
          0.37710047960959614,
          -0.04298160656678828
        ],
        [
          0.5162225467364848,
          1,
          0.4619554670449606,
          0.06395931731613648,
          0.4768637151806748
        ],
        [
          0.2883903776981701,
          0.4619554670449606,
          1,
          -0.5544243330509222,
          0.8415890402274938
        ],
        [
          0.37710047960959614,
          0.06395931731613648,
          -0.5544243330509222,
          1,
          -0.578407965294438
        ],
        [
          -0.04298160656678828,
          0.4768637151806748,
          0.8415890402274938,
          -0.578407965294438,
          1
        ]
      ]
    }
  },
  "profile": false,
  "method": "REML"
};
const expected = {
  "sigma2": [
    0.9338703130560622,
    0
  ],
  "beta": [
    -0.9311371554558714
  ],
  "se": [
    0.44695325444066203
  ],
  "pval": [
    0.037224000785580635
  ],
  "logLik": -40.50127236715428
};
const near = (a, b, name) => assert.ok(Math.abs(a - b) < 1e-6, name + ': ' + a + ' vs ' + b);

for (const scale of [1, 100]) {
  for (const reverse of [false, true]) {
    test('known-matrix fit selects the higher boundary maximum; scale=' + scale + ', reversed=' + reverse, () => {
      const data = { ...input, terms: reverse ? [...input.terms].reverse() : input.terms,
        R: { g: { ...input.R.g, matrix: input.R.g.matrix.map(row => row.map(v => v * scale)) } } };
      const fit = G.fit(data);
      assert.equal(fit.converged, true);
      near(fit.logLik, expected.logLik, 'log-likelihood');
      near(fit.beta[0], expected.beta[0], 'mean');
      near(fit.se[0], expected.se[0], 'SE');
      near(fit.pval[0], expected.pval[0], 'p-value');
      const g = reverse ? 1 : 0, h = 1 - g;
      near(fit.sigma2[g] * scale, expected.sigma2[0], 'known variance');
      assert.equal(fit.sigma2[h], 0);
      assert.ok(Math.abs(fit.gradient[g] * fit.sigma2[g]) < 1e-7);
      assert.ok(fit.gradient[h] <= 0);
      assert.ok(Math.abs(fit.profileDeviance(g, fit.sigma2[g])) < 1e-7);
    });
  }
}
