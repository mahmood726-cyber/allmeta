"use strict";
// How the page's normDOI() reads the DOI column of each set, against a parse that drops PubMed's trailing " [doi]"/" [pii]" tag.
//   node doi_audit.cjs <csv dir> <page html>
const fs = require("fs"), L = require("./lib.cjs"), [dir, page] = process.argv.slice(2);
const U = L.loadPage(fs.readFileSync(page, "utf8")).__almDedupUtil, TAG = /\s*\[(?:doi|pii)\]\s*$/i;
for (const s of L.SETS) {
  const recs = L.readRecords(dir, s); let withDoi = 0, tagged = 0, changed = 0; const byG = new Map(), ex = [];
  for (const r of recs) {
    if (!r.doi) continue; withDoi++; if (/\[[a-z]+\]/i.test(r.doi)) tagged++;
    const a = U.normDOI(r.doi), b = U.normDOI(r.doi.replace(TAG, "")); if (a !== b) { changed++; if (ex.length < 3) ex.push([r.doi, a, b]); }
    if (b) { let l = byG.get(r.g); if (!l) byG.set(r.g, l = []); l.push([a, b]); }
  }
  let split = 0; for (const l of byG.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i][1] === l[j][1] && l[i][0] !== l[j][0]) split++;
  console.log(JSON.stringify({ set: s, records: recs.length, doiCells: withDoi, bracketTag: tagged, parseChanges: changed, truePairsWithSameDoiReadAsDifferent: split, examples: ex }));
}
