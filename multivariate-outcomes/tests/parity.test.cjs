// Parity with metafor 5.2.1 rma.mv(struct = "UN") and mvmeta 1.0.3 on the pre-registered corpus.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/multivariate-outcomes.js");
const { runComparison, summarise, ORACLE } = require("./compare.cjs");

const checks = runComparison(E);
const by = summarise(checks);

test("oracle fixture records R and package versions", () => {
  assert.match(ORACLE.meta.R, /^R version 4\.6\.0/);
  assert.equal(ORACLE.meta.metafor, "5.2.1");
  assert.equal(ORACLE.meta.mvmeta, "1.0.3");
  assert.equal(ORACLE.meta.metadat, "1.6.0");
});

for (const key of ["corpus/metafor", "corpus/mvmeta", "edge/metafor", "edge/design", "sensitivity/metafor"]) {
  test(`${key}: every scored check within tolerance`, () => {
    const fails = checks.filter((c) => `${c.group}/${c.ref}` === key && c.pass === false);
    assert.equal(fails.length, 0, fails.map((c) => `${c.id} app=${c.app} R=${c.r} tol=${c.tol}`).join("\n"));
    assert.ok(by[key].pass > 0);
  });
}

test("denominators are the enumerated ones (6 datasets x 2 methods; p = 3,6,3,4,2,3)", () => {
  // per fit vs metafor: p x (mu, se, tau, ci_lb, ci_ub, pi_lb, pi_ub, bos) + identified pairs + logLik
  const pairs = (p) => (p * (p - 1)) / 2;
  const ps = { C1: 3, C2: 6, C3: 3, C4: 4, C5: 2, C6: 3 };
  let expMetafor = 0, expMvmeta = 0;
  for (const [id, p] of Object.entries(ps)) for (const m of ["REML", "ML"]) {
    expMetafor += 8 * p + pairs(p) + 1;
    expMvmeta += 3 * p + pairs(p) + (m === "ML" ? 1 : 0);
  }
  const n = (key) => checks.filter((c) => `${c.group}/${c.ref}` === key && c.pass !== null).length;
  assert.equal(n("corpus/metafor"), expMetafor);
  assert.equal(n("corpus/mvmeta"), expMvmeta);
  assert.equal(n("sensitivity/metafor"), 4 * 4 * 2);
});

test("Riley 2008 mode vs metamisc::riley: estimates agree; SE differences are the documented specification ambiguity", () => {
  const r = checks.filter((c) => c.group === "riley");
  assert.ok(r.length >= 14);
  for (const c of r) {
    if (c.qty === "se" && c.pass === false) assert.equal(c.cls, "specification ambiguity", c.id);
    else assert.equal(c.pass, true, `${c.id} app=${c.app} R=${c.r}`);
  }
});
