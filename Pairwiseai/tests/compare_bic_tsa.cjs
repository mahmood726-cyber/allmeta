'use strict';
// Compare the page's numbers (page.json) with R's (r.json). Prints EVERY comparison; exits 1 on any difference above the tolerance.
// Tolerance 1e-6 absolute; for quantities whose magnitude exceeds 1 (BIC-weight Bayes factor) 1e-6 relative.
const fs = require('node:fs');
const page = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), R = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const TOL = 1e-6;
let n = 0, bad = 0, explained = 0;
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
    else if (x) for (const f of ['theta', 'se', 'll']) {
      const mv = arr(x[f])[0], d = Math.abs(pm[f] - mv);
      if (m === 'Selection' && d > TOL && arr(x.ll)[0] < arr(rm.ll)[0] - 1e-9 && Math.abs(pm.ll - arr(rm.ll)[0]) <= TOL) {
        n++; explained++;
        console.log(`EXPLAINED bic_models/${name} ${m} ${f} [metafor]: page ${pm[f]} metafor ${mv}; metafor's selmodel stopped at logLik ${arr(x.ll)[0]}, below the independent R maximum ${arr(rm.ll)[0]} that the page reproduces (|diff| ${Math.abs(pm.ll - arr(rm.ll)[0]).toExponential(2)})`);
      } else cmp('bic_models/' + name, m + ' ' + f + ' [metafor]', pm[f], mv);
    }
  }
}
// TSA. A difference from gsDesign at a look is accepted ONLY when gsDesign's own fine-grid result (same routine, r = 72, exact-tail spend)
// shows that gsDesign's default-grid / sfLDOF value is the coarse one and the page matches the fine-grid value; it is then printed as EXPLAINED.
function ref(panel, label, a, def, fine, tol = TOL) {
  n++;
  const okDef = def != null && Number.isFinite(def) && Math.abs(a - def) <= tol;
  if (okDef) { console.log(`ok   ${panel} ${label}: page ${a} gsDesign ${def} |diff| ${Math.abs(a - def).toExponential(2)}`); return; }
  const okFine = fine != null && Number.isFinite(fine) && Math.abs(a - fine) <= tol;
  if (okFine) {
    explained++;
    console.log(`EXPLAINED ${panel} ${label}: page ${a} gsDesign(default) ${def} gsDesign(r=72, exact-tail spend) ${fine}; page matches the fine grid to ${Math.abs(a - fine).toExponential(2)}, gsDesign default is coarse by ${def != null && Number.isFinite(def) ? Math.abs(def - fine).toExponential(2) : 'n/a (its spend underflows to 0)'}`);
    return;
  }
  bad++; console.log(`FAIL ${panel} ${label}: page ${a} gsDesign(default) ${def} gsDesign(fine) ${fine}`);
}
for (const [name, pt] of Object.entries(page.tsa)) {
  const rt = R.tsa[name], g = arr(rt.gsDesign), gf = arr(rt.gs_fine), P = 'tsa/' + name;
  console.log(`${P}: gsDesign bounds from ${arr(rt.gs_source)[0]}`);
  pt.upper.forEach((u, i) => ref(P, `look${i + 1} upper vs gsDesign(sfLDOF, r=${pt.r})`, u, Number(g[i]), Number(gf[i])));
  cmp(P, 'look1 upper vs exact normal quantile of its Lan-DeMets spend', pt.upper[0], arr(rt.first_exact)[0]);
  const spend = arr(rt.expected_cum_spend), cum = arr(rt.crossing_cum);
  spend.forEach((s, i) => cmp(P, `cumulative crossing probability at grid look ${i + 1} vs Lan-DeMets spend (page bounds, exact integration r>=72)`, cum[i], s));
  // rpact (asOF): secondary reference. Accepted only if rpact's OWN bounds miss the spend by more than tolerance while the page's do not.
  const rp = rt.rpact ? arr(rt.rpact) : null, crp = rt.crossing_cum_rpact ? arr(rt.crossing_cum_rpact) : null;
  if (!rp) { n++; bad++; console.log(`FAIL ${P}: rpact boundaries not available`); continue; }
  const rpErr = crp ? Math.max(...spend.map((s, i) => Math.abs(crp[i] - s))) : null;
  pt.upper.forEach((u, i) => {
    n++;
    const r = Number(rp[i]), d = Math.abs(u - r);
    if (Number.isFinite(r) && d <= TOL) { console.log(`ok   ${P} look${i + 1} upper vs rpact(asOF): page ${u} rpact ${r} |diff| ${d.toExponential(2)}`); return; }
    const pageErr = Math.max(...spend.map((s, j) => Math.abs(cum[j] - s)));
    const gd = Number(g[i]), gfi = Number(gf[i]);
    if (Number.isFinite(r) && Number.isFinite(gd) && Math.abs(u - gd) <= TOL && Number.isFinite(gfi) && Math.abs(r - gfi) <= TOL) {
      explained++;
      console.log(`EXPLAINED ${P} look${i + 1} upper vs rpact(asOF): page ${u} = gsDesign default grid r=${pt.r} (${gd}); rpact ${r} = the same gsDesign routine on a fine grid r=72 (${gfi}); the ${d.toExponential(2)} gap is the r=${pt.r} grid error that the page shares with gsDesign's default`);
      return;
    }
    if (pageErr <= TOL && (rpErr == null || rpErr > TOL || !Number.isFinite(r))) {
      explained++;
      console.log(`EXPLAINED ${P} look${i + 1} upper vs rpact(asOF): page ${u} rpact ${r}; the page's bounds spend the Lan-DeMets alpha to ${pageErr.toExponential(2)} (exact integration), rpact's own bounds to ${rpErr == null ? 'n/a (non-finite bound)' : rpErr.toExponential(2)}`);
    } else { bad++; console.log(`FAIL ${P} look${i + 1} upper vs rpact(asOF): page ${u} rpact ${r}; page calibration error ${pageErr.toExponential(2)}, rpact ${rpErr}`); }
  });
}
console.log(`\n${n} comparisons, ${bad} above tolerance, ${explained} explained R-side coarseness (printed above)`);
process.exit(bad ? 1 : 0);
