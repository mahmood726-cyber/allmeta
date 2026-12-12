// Beats-R claims 4/5 (Amendment A5): E4, outcomes o1 and o3 are never reported by the same study, so their
// between-study correlation is not identified. metafor fixes it to 0 and returns a between-study covariance matrix
// with a negative eigenvalue (not a valid covariance matrix); mvmeta stops with an error. The app keeps Sigma
// positive semi-definite by its Cholesky parameterisation, reports the o1-o3 correlation as "not identified", and
// agrees with metafor on everything that is identified.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/multivariate-outcomes.js");
const { ORACLE } = require("./compare.cjs");

const d = ORACLE.edges.E4;

test("E4 design: o1 and o3 are never co-reported", () => {
  assert.equal(d.studies.filter((s) => s.y[0] !== null && s.y[2] !== null).length, 0);
});

test("E4: metafor returns a non-PSD between-study covariance; mvmeta errors", () => {
  const R = d.fits.REML.metafor, MV = d.fits.REML.mvmeta;
  assert.equal(R.ok, true);
  assert.ok(Math.min(...R.eigen_G) < -1e-4, `min eigenvalue ${Math.min(...R.eigen_G)}`);
  assert.equal(R.G[0][2], 0);
  assert.match([].concat(R.warnings).join(" "), /never occurred/);
  assert.equal(MV.ok, false);
});

test("E4: the app's Sigma is PSD, o1-o3 is 'not identified', identified parts match metafor", () => {
  const f = E.fit(d), R = d.fits.REML.metafor;
  assert.equal(f.ok, true);
  assert.ok(f.eigenSigma[f.eigenSigma.length - 1] >= -1e-12);
  assert.equal(f.rho[0][2], null);
  assert.match(f.rhoStatus[0][2], /no study reports both outcomes/);
  for (const [a, b] of [[0, 0], [1, 1], [2, 2], [0, 1], [1, 2]]) assert.ok(Math.abs(f.Sigma[a][b] - R.G[a][b]) < 1e-6, `${a},${b}`);
  assert.ok(Math.abs(f.logLik - R.logLik) < 1e-4);
  assert.ok(f.warnings.some((w) => /not identified for: o1-o3/.test(w)));
});
