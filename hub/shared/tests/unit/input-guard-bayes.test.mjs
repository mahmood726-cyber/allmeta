import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const G = require("../../../../shared/input-guard.js");
const rd = (p) => readFileSync(new URL("../../../../" + p, import.meta.url), "utf8");

test("bayesian-ma: year read as SE with an extra column is refused", () => {
  assert.ok(G.check("label,n,estimate,se,year\nA,100,0.5,0.11,2001").problems.length);
});
test("bayesian-ma: SE before estimate, variance last, natural-scale OR are refused; the plain table passes", () => {
  assert.ok(G.check("label,se,estimate\nA,0.11,0.5").problems.length);
  assert.ok(G.check("label,estimate,variance\nA,0.5,0.0121").problems.length);
  assert.ok(G.check("label,OR,se\nA,1.65,0.2").problems.length);
  assert.equal(G.check("label,estimate,se\nA,0.5,0.11").problems.length, 0);
});
test("bayesian-multilevel-ma: variance is expected last when the variance option is chosen, an SE heading then is refused", () => {
  assert.equal(G.check("cluster,yi,vi\nA,0.5,0.01", { last: "variance" }).problems.length, 0);
  assert.ok(G.check("cluster,yi,se\nA,0.5,0.1", { last: "variance" }).problems.length);
  assert.ok(G.check("cluster,yi,variance\nA,0.5,0.01", { last: "se" }).problems.length);
});
test("bayesian-multilevel-ma: semicolon-separated tables with decimal points still pass when the page allows them", () => {
  assert.equal(G.check("cluster;yi;se\nA;0.5;0.1", { allowSemicolon: true }).problems.length, 0);
  assert.ok(G.check("cluster;yi;se\nA;0.5;0.1").problems.length);
});
test("multivariate-ma: swapped, SE and ratio headings are refused; the exact heading and a headerless table pass", () => {
  assert.equal(G.checkMv("study,y1,v1,y2,v2,cov\nA,1,.1,2,.2,.01", "cov").length, 0);
  assert.equal(G.checkMv("A,1,.1,2,.2,.01", "cov").length, 0);
  assert.match(G.checkMv("study,v1,y1,y2,v2,cov\nA,.1,1,2,.2,.01", "cov")[0].reason, /swapped/);
  assert.match(G.checkMv("study,y1,se1,y2,se2,cov\nA,1,.3,2,.4,.01", "cov")[0].reason, /not the columns/);
  assert.match(G.checkMv("study,y1,se,y2,v2,cov\nA,1,.3,2,.4,.01", "cov")[0].reason, /standard error/);
  assert.match(G.checkMv("study,OR,v1,y2,v2,cov\nA,1.6,.1,2,.2,.01", "cov")[0].reason, /ratio/);
});
test("the three pages load the guard and call it before the reader", () => {
  for (const [p, call] of [["bayesian-ma/index.html", "AlmInputGuard.check(text)"], ["bayesian-multilevel-ma/index.html", "AlmInputGuard.check(text, {"], ["multivariate-ma/index.html", "AlmInputGuard.checkMv(text, mode)"]]) {
    const h = rd(p);
    assert.ok(h.includes('src="../shared/input-guard.js"'), p);
    assert.ok(h.includes(call), p);
  }
});
test("multivariate-ma: a first row whose value cells are empty is an incomplete study, not a heading", () => {
  assert.equal(G.checkMv("missing,,,,,\na,.1,.2,.3,.4,0", "cov").length, 0);
});
test("multivariate-ma: a first study whose values are all NA is a study, not a heading; a real heading is still refused", () => {
  for (const m of ["NA", "na", "N/A", "NaN", ".", "-", ""]) {
    const first = ["S0", m, m, m, m, m].join(",");
    assert.deepEqual(G.checkMv(first + "\nA,1,.1,2,.2,.01\nB,1.2,.1,2.1,.2,.01", "cov"), [], m);
  }
  assert.match(G.checkMv("study,v1,NA,y2,v2,cov\nA,.1,1,2,.2,.01", "cov")[0].reason, /not the columns/);
});
