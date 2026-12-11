// The REML panel reports the best of several starts: one start stopped in a local maximum of the restricted likelihood.
"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const B = require("../../shared/bayesian-multilevel-ma.js");

// R 4.6.0, metafor 5.2.1: rma.mv(yi, vi, random = ~ 1 | cl/id): mu -1.60300081, SE 1.16084689, logLik -4.41203802,
// sigma^2 = (0, 3.6120). The single start reported mu -2.6015, SE 0.1044, logLik -5.1890.
test("REML panel: local maximum of the restricted likelihood is not reported", () => {
  const r = B.remlPanel([{ cluster: "1", y: -2.7295536, v: 0.0042936967 }, { cluster: "2", y: -2.5350856, v: 0.0020439576 },
    { cluster: "1", y: 1.4120744, v: 1.6829351867 }]);
  assert.ok(Math.abs(r.logLik - -4.412038) < 1e-5, "logLik " + r.logLik);
  assert.ok(Math.abs(r.mu - -1.603001) < 1e-4, "mu " + r.mu);
  assert.ok(Math.abs(r.se - 1.160847) < 1e-4, "se " + r.se);
  assert.ok(Math.abs(r.sigma2Within - 3.612028) < 1e-3 && r.sigma2Between < 1e-6);
});
