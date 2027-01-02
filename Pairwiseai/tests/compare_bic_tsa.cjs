'use strict';
// Compare the page's numbers (page.json) with R's (r.json). Prints EVERY comparison; exits 1 on any difference above the tolerance.
// Tolerance 1e-6 absolute; for quantities whose magnitude exceeds 1 (BIC-weight Bayes factor) 1e-6 relative.
const fs = require('node:fs');
const page = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), R = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const TOL = 1e-6;
let n = 0, bad = 0;
const arr = (x) => (Array.isArray(x) ? x : [x]);
function cmp(panel, label, a, b, tol = TOL, rel = false) {
  n++;
  if (b == null || !Number.isFinite(b)) { bad++; console.log(`FAIL ${panel} ${label}: R value missing (${b}), page ${a}`); return; }
  const d = Math.abs(a - b), lim = rel ? tol * Math.max(1, Math.abs(b)) : tol, ok = d <= lim;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${panel} ${label}: page ${a} R ${b} |diff| ${d.toExponential(2)} (tol ${lim.toExponential(1)})`);
}
console.log('R:', JSON.stringify(R.versions));
for (const [name, pc] of Object.entries(page.bic)) {
  const rc = R.bic[name], mf = R.bic_metafor[name];
  for (const f of ['theta', 'se', 'pEffect', 'pBias']) cmp('bic_models/' + name, f, pc[f], arr(rc[f])[0]);
  cmp('bic_models/' + name, 'bf10 (relative)', pc.bf10, arr(rc.bf10)[0], TOL, true);
  for (const [m, pm] of Object.entries(pc.models)) {
    const rm = rc.models[m];
    if (pm.excluded) { n++; bad++; console.log(`FAIL bic_models/${name} ${m}: excluded by the page (${pm.reason}) but R fits it`); continue; }
    for (const f of ['theta', 'se', 'll', 'bic', 'weight']) cmp('bic_models/' + name, m + ' ' + f, pm[f], arr(rm[f])[0]);
    const x = mf[m];
    if (x && x.error) { n++; bad++; console.log(`FAIL bic_models/${name} ${m} metafor: ${arr(x.error)[0]}`); }
    else if (x) for (const f of ['theta', 'se', 'll']) cmp('bic_models/' + name, m + ' ' + f + ' [metafor]', pm[f], arr(x[f])[0]);
  }
}
for (const [name, pt] of Object.entries(page.tsa)) {
  const rt = R.tsa[name], g = arr(rt.gsDesign);
  console.log(`tsa/${name}: gsDesign bounds from ${arr(rt.gs_source)[0]}`);
  pt.upper.forEach((u, i) => cmp('tsa/' + name, `look${i + 1} upper vs gsDesign(sfLDOF, r=${pt.r})`, u, g[i]));
  if (!rt.rpact) { n++; bad++; console.log(`FAIL tsa/${name}: rpact boundaries not available`); }
  if (rt.rpact) pt.upper.forEach((u, i) => cmp('tsa/' + name, `look${i + 1} upper vs rpact(asOF)`, u, arr(rt.rpact)[i]));
  cmp('tsa/' + name, 'look1 upper vs exact qnorm(1 - sfLDOF spend)', pt.upper[0], arr(rt.first_exact)[0]);
  const spend = arr(rt.expected_cum_spend), cum = arr(rt.crossing_cum);
  spend.forEach((s, i) => cmp('tsa/' + name, `cumulative crossing probability at grid look ${i + 1} vs sfLDOF spend (page bounds, exact integration)`, cum[i], s));
}
console.log(`\n${n} comparisons, ${bad} above tolerance`);
process.exit(bad ? 1 : 0);
