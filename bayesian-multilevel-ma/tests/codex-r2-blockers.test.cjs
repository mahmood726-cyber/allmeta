// Codex review of #796 (364e2d34), five blockers. Fail-first on that head.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ENGINE = path.join(__dirname, "..", "..", "shared", "bayesian-multilevel-ma.js");
const B = require(ENGINE);

test("posterior is translation-invariant (effects ~1e7): SD 0.291197, interval [-0.366025, 0.864945] after shifting back", () => {
  const off = 10000000;
  const rows = [["a", .1], ["a", .2], ["b", .3], ["b", .4]].map(([c, y]) => ({ cluster: c, y: y + off, v: 0.02 }));
  const r = B.fit(rows, { muPrior: { type: "normal", mean: off, sd: 10 } });
  assert.ok(r.ok, r.reason);
  assert.ok(Math.abs(r.mu.sd - 0.291197) < 1e-5, String(r.mu.sd));
  assert.ok(Math.abs(r.mu.lo - off - -0.366025) < 1e-5, String(r.mu.lo - off));
  assert.ok(Math.abs(r.mu.hi - off - 0.864945) < 1e-5, String(r.mu.hi - off));
});

test("cluster selector cannot be given attributes or markup by a cluster name", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const fn = html.slice(html.indexOf("function refreshClusters"), html.indexOf("function clear("));
  assert.doesNotMatch(fn, /innerHTML/);
  // run it against a stub DOM and check the evil name is the option's value, verbatim
  const opts = [];
  const sel = { value: "", firstChild: null, removeChild() {}, appendChild(o) { opts.push(o); } };
  const ctx = vm.createContext({ document: { createElement: () => ({}) }, $: () => sel });
  vm.runInContext(fn + "; this.refreshClusters = refreshClusters;", ctx);
  const evil = 'a" onmouseover="alert(1)';
  ctx.refreshClusters([{ cluster: evil }, { cluster: evil }, { cluster: "b" }]);
  assert.deepEqual(opts.map((o) => o.value), [evil, "b"]);
});

test("a first observation of NA is refused, not taken as a header", () => {
  const r = B.parseText("a, NA, 0.02\na, 0.2, 0.02\nb, 0.3, 0.02\nb, 0.4, 0.02", "vi");
  assert.ok(r.error, "expected a refusal"); assert.match(r.error, /Line 1/);
  const h = B.parseText("cluster, yi, vi\na, 0.2, 0.02\nb, 0.3, 0.02", "vi");
  assert.equal(h.rows.length, 2);
});

test("cluster names that are Object.prototype keys work (Bayesian fit and REML panel)", () => {
  const rows = [["constructor", .1], ["constructor", .2], ["toString", .3], ["toString", .35], ["__proto__", .4], ["__proto__", .5]]
    .map(([c, y]) => ({ cluster: c, y, v: 0.02 }));
  const r = B.fit(rows, {});
  assert.ok(r.ok, r.reason);
  assert.deepEqual(r.clusterNames, ["constructor", "toString", "__proto__"]);
  assert.ok(r.reml && r.reml.ok !== false);
});

test("mixed-prior R export parses: no inline comment inside list(...), substitution disclosed", () => {
  const s = B.rScript([{ cluster: "a", y: .1, v: .02 }, { cluster: "a", y: .2, v: .02 }],
    { sbPrior: { type: "invgamma", shape: 2, scale: 0.05 }, swPrior: { type: "halfnormal", scale: 0.5 } });
  // a comment may only start where every parenthesis is closed, else it swallows the closing ones
  let depth = 0;
  for (const line of s.split("\n")) {
    const code = line.replace(/"[^"]*"/g, (m) => "x".repeat(m.length));
    for (const ch of code) {
      if (ch === "#") { assert.equal(depth, 0, "comment inside an open expression: " + line); break; }
      if (ch === "(") depth++;
      if (ch === ")") depth--;
    }
  }
  assert.equal(depth, 0);
  assert.match(s, /NOT the app's prior/);
});

// Codex and agy reviews of #796 (94a43e7a)
const R4 = [["a", .1], ["a", .2], ["b", .3], ["b", .4]].map(([cluster, y]) => ({ cluster, y, v: .02 }));
const HC = { type: "halfcauchy", scale: 0.5 };

test("posterior SDs that do not exist are not reported", () => {
  const r = B.fit(R4, { muPrior: { type: "flat" }, sbPrior: HC });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.mu.sd, null); assert.equal(r.sigmaBetween.sd, null); assert.equal(r.sigmaBetween.varianceMean, null);
  assert.ok(Number.isFinite(r.mu.median) && Number.isFinite(r.sigmaBetween.mean) && Number.isFinite(r.sigmaWithin.sd));
  assert.ok(r.warnings.some((w) => /not reported/.test(w)));
  // what is reported does not depend on the quadrature's starting grid
  const g = B.fit(R4, { muPrior: { type: "flat" }, sbPrior: HC, initGrid: 10 });
  for (const key of ["lo", "median", "hi"]) assert.ok(Math.abs(g.mu[key] - r.mu[key]) < 1e-6, key);
});

test("posterior SDs that do exist are reported, and do not depend on the starting grid", () => {
  for (const o of [{}, { sbPrior: HC }, { muPrior: { type: "flat" } }]) {
    const a = B.fit(R4, o), b = B.fit(R4, { ...o, initGrid: 10 });
    assert.ok(a.ok && a.mu.sd > 0 && a.sigmaBetween.sd > 0);
    for (const f of [(x) => x.mu.sd, (x) => x.sigmaBetween.sd, (x) => x.sigmaBetween.varianceMean, (x) => x.sigmaWithin.sd]) assert.ok(Math.abs(f(a) / f(b) - 1) < 1e-5, `${f(a)} vs ${f(b)}`);
  }
});

test("the R script states a flat prior for mu instead of leaving brms's default", () => {
  assert.match(B.rScript(R4, { muPrior: { type: "flat" } }), /prior\("", class = Intercept\)/);
});

test("a missing effect or variance is refused, not read as 0", () => {
  for (const bad of [null, "", " ", true, undefined, []]) {
    const r = B.fit([{ cluster: "a", y: bad, v: .02 }, ...R4]); assert.equal(r.ok, false, String(bad)); assert.match(r.reason, /row 1/);
    assert.equal(B.fit([{ cluster: "a", y: .1, v: bad }, ...R4]).ok, false);
  }
});

test("the REML panel and the R script use the same clusters as the Bayesian fit", () => {
  const rows = [{ ...R4[0], cluster: "﻿ a " }, ...R4.slice(1)], a = B.fit(rows), b = B.fit(R4);
  assert.equal(a.nClusters, 2);
  for (const key of ["mu", "se", "sigma2Between", "sigma2Within"]) assert.ok(Math.abs(a.reml[key] - b.reml[key]) < 1e-12, key);
  assert.equal(B.rScript(rows), B.rScript(R4));
});

// Codex review of 794ef8b4: a flat mu prior became Normal(0, 1e8) in the MCMCglmm export, which on monetary data
// (yi 1e4..4e4, vi 1e6, IG(2, 1e8) variances) pulled the posterior mean from 25,000 to 14,492.
test("flat mu prior in the MCMCglmm export stays negligible against the data on any scale", () => {
  const rows = [["a", 10000], ["a", 20000], ["b", 30000], ["b", 40000]].map(([cluster, y]) => ({ cluster, y, v: 1e6 }));
  const ig = { type: "invgamma", shape: 2, scale: 1e8 };
  const s = B.rScript(rows, { muPrior: { type: "flat" }, sbPrior: ig, swPrior: ig });
  const V = Number(s.match(/B = list\(mu = 0, V = diag\(1\) \* ([^)]+)\)/)[1]);
  // precision of mu from the data at the variance priors' modes (b / (a + 1)), against the prior's precision
  const mode = ig.scale / (ig.shape + 1), dataPrec = 2 / (mode + (mode + 1e6) / 2);
  assert.ok((1 / V) / dataPrec < 1e-6, `prior precision ${1 / V} vs data ${dataPrec}`);
  assert.match(s, /flat/i);
});
