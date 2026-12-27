// Classify every row where |page - RBesT|/max(1,|RBesT|) > 1e-6 by which side is within 1e-6 (same relative form) of the MPFR third value.
const fs = require('fs'); const TOL = 1e-6; const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
let rows = []; for (const f of fs.readdirSync('.').filter(f => /^part_\d+\.json$/.test(f))) rows = rows.concat(JSON.parse(fs.readFileSync(f)).rows);
rows.sort((a, b) => a.index - b.index || a.mixture.localeCompare(b.mixture));
const out = { tolerance: TOL, rowsComputed: rows.length, unconverged: rows.filter(r => r.integ_unconverged).map(r => r.id + ' ' + r.mixture), counts: {}, byMixture: {}, floorFlagged: [], rows: [] };
let maxP = 0, maxR = 0, maxProw, maxRrow;
for (const r of rows) {
  const t = r.third_num, dPR = rel(r.page, r.rbest);
  r.page_vs_third = rel(r.page, t); r.rbest_vs_third = rel(r.rbest, t); r.differs = dPR > TOL;
  if (r.differs) {
    const pOK = r.page_vs_third <= TOL, rOK = r.rbest_vs_third <= TOL;
    r.verdict = pOK && !rOK ? 'page-accurate' : (!pOK && rOK ? 'rbest-accurate' : (pOK && rOK ? 'both-within-tol' : 'neither'));
    // floor case: RBesT equals the integral restricted to |logit p| <= 745 while the full integral differs
    r.floorCase = r.restricted745 != null && rel(r.rbest, r.restricted745) <= TOL && rel(r.page, r.restricted745) > TOL;
    out.counts[r.verdict] = (out.counts[r.verdict] || 0) + 1; const m = (out.byMixture[r.mixture] ||= { differs: 0 }); m.differs++; m[r.verdict] = (m[r.verdict] || 0) + 1;
    if (r.floorCase) out.floorFlagged.push(r.id + ' ' + r.mixture);
  }
  if (r.page_vs_third > maxP) { maxP = r.page_vs_third; maxProw = r.id + ' ' + r.mixture; }
  if (r.rbest_vs_third > maxR) { maxR = r.rbest_vs_third; maxRrow = r.id + ' ' + r.mixture; }
  out.rows.push(r);
}
out.largest = { page_vs_third: { rel: maxP, row: maxProw }, rbest_vs_third: { rel: maxR, row: maxRrow } };
out.differingTotal = rows.filter(r => r.differs).length; out.floorFlaggedCount = out.floorFlagged.length;
fs.writeFileSync('elir_third_classified.json', JSON.stringify(out, null, 1));
const { rows: _, ...sum } = out; console.log(JSON.stringify(sum, null, 1));
