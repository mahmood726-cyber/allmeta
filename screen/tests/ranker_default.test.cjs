// The Screen default ranker is the linear-SVM mode, not the older Naive Bayes mode.
// Evidence (held-out, 12 SYNERGY sets, vs the previous NB default): loss 0.0969 vs 0.1232 (p=0.001), WSS@95 0.557 vs 0.526.
// It is NOT claimed to beat ASReview ELAS u5 (not separable on the same sets).
//   node --test screen/tests/ranker_default.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const SRC = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");

function fn(name) {
  const m = new RegExp("function\\s+" + name + "\\s*\\(").exec(SRC);
  if (!m) throw new Error("function not found: " + name);
  let d = 0;
  for (let j = SRC.indexOf("{", m.index); j < SRC.length; j++) {
    if (SRC[j] === "{") d++; else if (SRC[j] === "}" && --d === 0) return SRC.slice(m.index, j + 1);
  }
  throw new Error("unbalanced " + name);
}
function stmt(name) {
  const m = new RegExp("var\\s+" + name + "\\s*=").exec(SRC);
  if (!m) throw new Error("var not found: " + name);
  let d = 0, q = "";
  for (let j = SRC.indexOf("=", m.index) + 1; j < SRC.length; j++) {
    const c = SRC[j];
    if (q) { if (c === q && SRC[j - 1] !== "\\") q = ""; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if ("([{".includes(c)) d++; else if (")]}".includes(c)) d--; else if (c === ";" && d === 0) return SRC.slice(m.index, j + 1);
  }
  throw new Error("no end " + name);
}
const FUNCS = ["dec", "clean", "splitAuthors", "freshId", "normalizeImported", "mlModeFor", "mlUnigrams", "mlTokenize", "mlText", "mlBuildVocab", "mlVector",
  "mlSvmCounts", "mlSvmVocab", "mlSvmVocabBuild", "mlSvmVector", "mlLsaBasis", "mlLsaVector", "mlSvmSolve", "mlSvmFit", "mlScoreAll",
  "sigmoid", "mlSampleWeights", "mlFit", "mlPredict", "_lgamma", "_logChoose", "_phyper", "mlBuscarP", "mulberry32", "simulateActiveLearning"];
const VARS = ["_autoId", "ML_STOP", "ML_TF", "ML_MODEL_MODE", "ML_SVM_MAX_RECORDS", "ML_NB_ALPHA", "ML_BALANCE_RATIO", "ML_NGRAM_MAX", "ML_DF_MAX_FRAC", "ML_SVM", "ML_SVM_LAST"];
let code = "'use strict';\n";
for (const v of VARS) code += stmt(v) + "\n";
for (const f of FUNCS) code += fn(f) + "\n";
code += "\nmodule.exports = { sim: simulateActiveLearning, mode: function () { return ML_MODEL_MODE; }, vocab: mlBuildVocab, modeFor: mlModeFor, cap: function () { return ML_SVM_MAX_RECORDS; }, setCap: function (n) { ML_SVM_MAX_RECORDS = n; }, cached: function () { return ML_SVM_LAST !== null; }, fit: mlFit, scoreAll: mlScoreAll, vector: mlSvmVector, weights: mlSampleWeights, cfg: ML_SVM };\n";
const sb = { W: { normalize: (r) => r }, module: { exports: {} }, performance: { now: () => 0 }, Math, Object, Array, String, Number, JSON, Float64Array, Int32Array, Map, Set, isFinite, parseInt, parseFloat, RegExp, Error };
vm.createContext(sb); vm.runInContext(code, sb);
const { sim, mode, vocab, modeFor, cap, setCap, cached, fit, scoreAll, vector, weights, cfg } = sb.module.exports;

// Synthetic corpus (not research data): relevant records share a topic vocabulary, the rest a different one.
function corpus(n, rel) {
  let s = 7; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const A = "stent angioplasty restenosis coronary artery lesion balloon".split(" "), B = "survey cohort registry questionnaire adolescent school nutrition".split(" "), C = "patients study trial outcome analysis effect".split(" ");
  const pick = (w, k) => Array.from({ length: k }, () => w[(rnd() * w.length) | 0]).join(" ");
  return Array.from({ length: n }, (_, i) => {
    const r = i < rel;
    return { id: "r" + i, title: pick(r ? A : B, 4) + " " + pick(C, 2), abstract: pick(r ? A : B, 12) + " " + pick(C, 8), keywords: [], gold: r ? 1 : 0 };
  });
}

test("the shipped default ranker mode is svm", () => {
  assert.equal(mode(), "svm");
});

test("a default run equals an explicit svm run and differs from nb", () => {
  const recs = () => corpus(160, 16);
  const run = (model) => sim(Object.assign({ records: recs(), batch: 1, rngSeed: 1234567 }, model ? { model } : {}));
  const d = run(), s = run("svm"), nb = run("nb");
  assert.ok(d && d.ok && s.ok && nb.ok, "all runs must be accepted");
  assert.equal(d.wss95, s.wss95);
  assert.equal(d.screenedAt95, s.screenedAt95);
  assert.notEqual(d.curve ? JSON.stringify(d.curve) : d.screenedAt95 + "|" + d.wss95, nb.curve ? JSON.stringify(nb.curve) : nb.screenedAt95 + "|" + nb.wss95, "svm and nb must rank differently on this corpus");
});

// Decided 26 Dec 2026: at 40,000 records the SVM ranker used about 1.7 GB and froze the tab for about 107 s.
test("the svm ranker is the default up to 20,000 records and naive Bayes above that", () => {
  assert.equal(cap(), 20000);
  assert.equal(modeFor(20000), "svm");
  assert.equal(modeFor(20001), "nb");
});

test("one record above the cap the features, fit and ranking are the naive Bayes ones", () => {
  const recs = () => corpus(160, 16);
  const run = (model) => sim(Object.assign({ records: recs(), batch: 1, rngSeed: 1234567 }, model ? { model } : {}));
  const nb = run("nb"), svm = run("svm");
  try {
    setCap(160);
    assert.equal(vocab(recs()).mode, "svm");
    assert.deepEqual(run(), svm);
    setCap(159);
    assert.notEqual(vocab(recs()).mode, "svm");
    assert.equal(cached(), false, "the svm features of the smaller set must be released");
    assert.deepEqual(run(), nb);
    assert.deepEqual(run("svm"), svm, "a mode asked for by name is not capped");
  } finally { setCap(20000); }
});

// Third review, 26 Dec 2026 (#1850): two faults of the scores shown on the page.
const logit = (p) => Math.log(p / (1 - p));
test("the margin of a labelled record includes the words that occur in no other record (dual optimality of the squared-hinge SVM)", () => {
  const lsa = cfg.lsa; cfg.lsa = 0;                       // the linear SVM alone: the score is sigmoid(margin)
  try {
    const recs = corpus(40, 10).map((r, i) => ({ ...r, abstract: r.abstract + " uniqueword" + i + "a uniqueword" + i + "b" }));
    const lab = [0, 1, 2, 3, 10, 11, 12, 13, 14, 15].map((i) => [recs[i], recs[i].gold]), V = vocab(recs), m = fit(lab, V);
    const sw = weights(lab.map((p) => p[1]), cfg.ratio), f = scoreAll(lab.map((p) => p[0]), m, V).map(logit);
    let seen = 0;
    lab.forEach(([r, g], i) => {
      const a = m.svm.alpha.get(r) || 0, y = g ? 1 : -1; assert.ok(vector(r, V).self > 0);
      if (a) { seen++; assert.ok(Math.abs(y * f[i] - (1 - Math.abs(a) * 0.5 / (cfg.C * sw[i]))) < 1e-2, r.id + ": margin " + f[i]); }  // y f = 1 - alpha / (2 C weight)
      else assert.ok(y * f[i] >= 1 - 1e-2);
    });
    assert.ok(seen >= 5);
  } finally { cfg.lsa = lsa; }
});
test("the unread records get the same scores and order whether or not the labelled ones are scored with them (page = benchmark)", () => {
  const recs = corpus(160, 16), V = vocab(recs);
  for (const nLab of [6, 40, 90]) {
    const pick = [0, 1, 2, 3, 4].concat(Array.from({ length: nLab }, (_, i) => 20 + i)), lab = pick.map((i) => [recs[i], recs[i].gold]);
    const m = fit(lab, V), done = new Set(pick), rest = recs.filter((_, i) => !done.has(i));
    const page = scoreAll(recs, m, V), bench = scoreAll(rest, m, V);          // mlTrain scores the whole stage, the simulation the unread rest
    assert.deepEqual(recs.map((r, i) => [r, page[i]]).filter(([r]) => rest.includes(r)).map((p) => p[1]), bench);
  }
  // everything labelled: still finite scores, relevant above irrelevant
  const all = scoreAll(recs, fit(recs.map((r) => [r, r.gold]), V), V);
  assert.ok(all.every(Number.isFinite)); assert.ok(Math.min(...all.slice(0, 16)) > Math.max(...all.slice(16)));
});
