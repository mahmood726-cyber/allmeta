// Planted defects (protocol section 6): each mutation of the engine source must make the oracle comparison fail.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const Module = require("module");
const { compare } = require("./compare.cjs");

const FILE = path.join(__dirname, "..", "..", "shared", "competing-risks-ma.js");
const SRC = fs.readFileSync(FILE, "utf8");

function load(src) {
  const m = new Module(FILE, null);
  m.filename = FILE;
  m.paths = Module._nodeModulePaths(path.dirname(FILE));
  m._compile(src, FILE);
  return m.exports;
}
function mutate(pairs) {
  let s = SRC;
  for (const [a, b] of pairs) {
    assert.ok(s.includes(a), "mutation anchor not found: " + a);
    s = s.split(a).join(b);
  }
  return s;
}

const DEFECTS = [
  ["1 PI uses qnorm instead of qt(k-1)", [["out.pi = { lb: muR - qtk * sp, ub: muR + qtk * sp", "out.pi = { lb: muR - Z975 * sp, ub: muR + Z975 * sp"]]],
  ["2 CIF variance without tie correction", [["t5 = nd2 > 1 ? 1 - (nd2 - 1) / (rs - 1) : 1;", "t5 = 1;"], ["t5 = nd1 > 1 ? 1 - (nd1 - 1) / (rs - 1) : 1;", "t5 = 1;"]]],
  ["3 Fine-Gray risk set without competing-event subjects", [["var W0 = atRisk0 + Gm[g] * B0, W1 = atRisk1 + Gm[g] * B1;", "var W0 = atRisk0, W1 = atRisk1;"]]],
  ["4 CIF computed as 1 - KM", [["var Sn = S * (rs - nd) / rs;", "var Sn = S * (rs - nd1) / rs;"]]],
  ["5 Cox ties by Breslow instead of Efron", [["var phi = r / d;", "var phi = 0;"]]],
  ["6 sHR SE without the censoring (psi) term", [["var useCensTerm = !opts.naiveVariance;", "var useCensTerm = false;"]]],
  ["7 separation check and monotone-likelihood guard removed (finite non-converged estimate, as crr)", [
    ["} else if (res.n_cause1[0] === 0 || res.n_cause1[1] === 0) {", "} else if (false) {"],
    ["if (!opts.noSeparationCheck && (nz1 === 0 || nz0 === 0))", "if (false)"],
    ["if (Math.abs(hi) > BMAX) return {", "if (Math.abs(hi) > 8) return { ok: true, b: hi, it: 10 }; if (false) return {"]]],
];

let detected = 0;
for (const [name, pairs] of DEFECTS) {
  test("planted defect detected: " + name, () => {
    const api = load(mutate(pairs));
    const fails = compare(api).filter((c) => !c.pass && c.kind !== "r-default-convergence");
    assert.ok(fails.length > 0, "mutation not detected");
    detected++;
    console.log(`  ${name}: ${fails.length} failing checks, e.g. ${fails[0].id}`);
  });
}
test("summary", () => { console.log(`planted defects detected: ${detected}/${DEFECTS.length}`); assert.strictEqual(detected, DEFECTS.length); });

test("unmutated engine loads through the same path and passes", () => {
  const api = load(SRC);
  assert.strictEqual(compare(api).filter((c) => !c.pass && c.kind !== "r-default-convergence").length, 0);
});
