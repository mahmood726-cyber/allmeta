(function (global) {
"use strict";
function numeric(s) { return typeof s === "string" && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s) && Number.isFinite(Number(s)); }
    var parseIssues = [], parseWarnings = [];
    function parseCriteria(text) {
      var out = [], seen = Object.create(null);
      String(text || "").split(/\r?\n/).forEach(function (ln, row) {
        ln = ln.trim(); if (!ln || ln[0] === "#") return;
        var c = ln.split(",").map(function (s) { return s.trim(); });
        if ((c.length !== 4 && c.length !== 6) || c.some(function (v) { return !v || /"/.test(v); }) || !/^(benefit|harm)$/.test(c[2]) || (!numeric(c[3]) || (c.length === 6 && (!numeric(c[4]) || !numeric(c[5]))))) {
          parseIssues.push("Criteria line " + (row + 1) + " (" + ln + "): expected id, name, benefit|harm, finite weight, optional paired worst and best"); return;
        }
        var type = c[2], w = Number(c[3]);
        if (seen[c[0]]) { parseIssues.push("duplicate criterion id \u201c" + c[0] + "\u201d (its cells would count twice)"); return; }
        seen[c[0]] = true;
        var criterion = { id: c[0], name: c[1], type: type, weight: w };
        if (c.length === 6) { criterion.worst = Number(c[4]); criterion.best = Number(c[5]); }
        out.push(criterion);
      });
      return out;
    }
    function parsePerf(text, criteria) {
      var tmap = Object.create(null), order = [], known = Object.create(null);
      (criteria || []).forEach(function (c) { known[c.id] = true; });
      String(text || "").split(/\r?\n/).forEach(function (ln, row) {
        ln = ln.trim(); if (!ln || ln[0] === "#") return;
        var c = ln.split(",").map(function (s) { return s.trim(); });
        if (c.length < 3 || c.length > 4 || !c[0] || !c[1] || /"/.test(ln) || !numeric(c[2]) ||
            (c.length === 4 && c[3] !== "" && (!numeric(c[3]) || Number(c[3]) < 0))) {
          parseIssues.push("Performance line " + (row + 1) + " (" + ln + "): expected treatment, criterion, finite mean, optional nonnegative SE"); return;
        }
        var tname = c[0], cid = c[1], mean = Number(c[2]), se = c[3] ? Number(c[3]) : 0;
        if (!known[cid]) parseWarnings.push(tname + ", \u201c" + cid + "\u201d");
        if (!tmap[tname]) { tmap[tname] = { id: tname, name: tname, perf: Object.create(null) }; order.push(tname); }
        if (tmap[tname].perf[cid]) { parseIssues.push("duplicate row " + tname + ", " + cid + " (it would overwrite the first)"); return; }
        tmap[tname].perf[cid] = isFinite(se) && se > 0 ? { mean: mean, se: se } : { mean: mean };
      });
      return order.map(function (t) { return tmap[t]; });
    }

function parse(criteriaText, perfText) {
  parseIssues = []; parseWarnings = [];
  var criteria = parseCriteria(criteriaText), treatments = parsePerf(perfText, criteria);
  return { criteria: criteria, treatments: treatments, issues: parseIssues, warnings: parseWarnings };
}
function controls(iterations, seed) {
  var n = Number(iterations), s = Number(seed), issues = [];
  if (!numeric(iterations) || !Number.isSafeInteger(n) || n < 1000 || n % 1000 !== 0)
    issues.push("Iterations must be a safe integer multiple of 1000, at least 1000");
  if (!numeric(seed) || !Number.isInteger(s) || s < 0 || s > 4294967295)
    issues.push("Seed must be an integer from 0 to 4294967295");
  return { iterations: n, seed: s, issues: issues };
}
var api = { parse: parse, controls: controls };
if (typeof module !== "undefined" && module.exports) module.exports = api;
global.AlmBRInput = api;
})(typeof window !== "undefined" ? window : globalThis);
