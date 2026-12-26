"use strict";
// Pure comparison maths shared by asysd-compare.cjs (builds the stored files) and the unit test (recomputes from them).
// A "partition" is a Map record_id -> cluster label for records in clusters of size >= 2; every other record is a singleton.
const C2 = v => v * (v - 1) / 2;
function readGroupsTSV(text) {
  const m = new Map(); const lines = text.split(/\r?\n/).filter(Boolean); const h = lines.shift().split("\t");
  const ir = h.indexOf("record_id"), ic = h.indexOf("cluster");
  if (ir < 0 || ic < 0) throw new Error("groups TSV needs record_id and cluster columns");
  for (const l of lines) { const f = l.split("\t"); m.set(f[ir], f[ic]); }
  return m;
}
function writeGroupsTSV(part) { return "record_id\tcluster\n" + [...part].map(([r, c]) => r + "\t" + c).join("\n") + "\n"; }
function sizes(part) { const c = new Map(); for (const g of part.values()) c.set(g, (c.get(g) || 0) + 1); return c; }
function pairsOf(part) { let s = 0; for (const v of sizes(part).values()) s += C2(v); return s; }
// pairs together in both partitions
function jointPairs(a, b) {
  const cell = new Map();
  for (const [r, ga] of a) { const gb = b.get(r); if (gb === undefined) continue; const k = ga + "\u0001" + gb; cell.set(k, (cell.get(k) || 0) + 1); }
  let s = 0; for (const v of cell.values()) s += C2(v); return s;
}
function prf(tp, nPred, nTrue) { const P = nPred ? tp / nPred : 1, R = nTrue ? tp / nTrue : 1; return { tp, fp: nPred - tp, fn: nTrue - tp, P, R, F1: P + R ? 2 * P * R / (P + R) : 0 }; }
function removed(n, part) { return [...sizes(part).values()].reduce((s, v) => s + v - 1, 0); }
function exactClusterAgreement(a, b) { // share of a's multi-record clusters that b reproduces as exactly the same record set
  const key = part => { const g = new Map(); for (const [r, c] of part) (g.get(c) || g.set(c, []).get(c)).push(r); return new Set([...g.values()].map(x => x.sort().join("\u0001"))); };
  const A = key(a), B = key(b); let same = 0; for (const k of A) if (B.has(k)) same++; return { a: A.size, b: B.size, identical: same };
}
function compare(n, page, asysd, truth) {
  const pT = pairsOf(truth), pP = pairsOf(page), pA = pairsOf(asysd);
  const pageVsTruth = prf(jointPairs(page, truth), pP, pT), asysdVsTruth = prf(jointPairs(asysd, truth), pA, pT);
  const both = jointPairs(page, asysd);
  return {
    n, truthPairs: pT, truthRemoved: removed(n, truth),
    page: { ...pageVsTruth, removed: removed(n, page) },
    asysd: { ...asysdVsTruth, removed: removed(n, asysd) },
    pageVsAsysd: { pairsBoth: both, pairsOnlyPage: pP - both, pairsOnlyAsysd: pA - both, jaccard: (pP + pA - both) ? both / (pP + pA - both) : 1,
      clusters: exactClusterAgreement(page, asysd) },
  };
}
module.exports = { readGroupsTSV, writeGroupsTSV, compare, pairsOf, jointPairs };
