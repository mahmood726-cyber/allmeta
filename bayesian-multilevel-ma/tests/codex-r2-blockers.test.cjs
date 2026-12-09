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
