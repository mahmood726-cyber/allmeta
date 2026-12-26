'use strict';
// Prints the page-vs-R comparison table (the numbers quoted in the paper). Usage: node nma-dose-response-app/tests/mbnmadose-report.cjs
const { compareDataset, DATASETS, maxAbs, maxRel, maxSd, maxMcse } = require('./mbnmadose-compare.cjs');
(async () => {
  for (const ds of DATASETS) {
    const c = await compareDataset(ds);
    console.log(`== ${ds}  (${c.versions.R}; MBNMAdose ${c.versions.MBNMAdose}; JAGS ${c.versions.JAGS}; n.iter ${c.mcmc['n.iter']}, chains ${c.mcmc['n.chains']})`);
    const f = x => x.toExponential(2);
    console.log(` log-linear   page vs independent R: max|diff| ${f(maxAbs(c.loglinear.vsIndep))}   page vs MBNMAdose: max|diff| ${f(maxAbs(c.loglinear.vsMbnma))}  = ${maxSd(c.loglinear.vsMbnma).toFixed(3)} posterior SD, ${maxMcse(c.loglinear.vsMbnma).toFixed(2)} MCSE`);
    console.log(` FP (page powers ${JSON.stringify(c.fp.pagePowers)})  page vs independent R same model: ${f(maxRel(c.fp.vsIndepPageStyle))} (relative);  page vs independent R with f(0)=0 constraint: ${f(maxAbs(c.fp.vsIndepConstrained))}`);
    if (c.fp.vsMbnma) console.log(`   MBNMAdose (f(0)=0 model): vs independent f(0)=0 ${maxSd(c.fp.mbnmaVsIndepConstrained).toFixed(3)} SD / ${maxMcse(c.fp.mbnmaVsIndepConstrained).toFixed(2)} MCSE;  page vs MBNMAdose max|diff| ${f(maxAbs(c.fp.vsMbnma))} = ${maxSd(c.fp.vsMbnma).toFixed(2)} SD`);
    else console.log(`   MBNMAdose not fitted: ${c.fp.mbnma.not_fitted}`);
    console.log(` Emax         page vs independent R: max|diff| ${f(maxAbs(c.emax.vsIndep))}   page vs MBNMAdose: max|diff| ${f(maxAbs(c.emax.vsMbnma))} = ${maxSd(c.emax.vsMbnma).toFixed(2)} SD`);
    console.log(` Emax profile SSE: page parameters ${c.emaxPage.sse.toFixed(5)}  vs independent R optimum ${c.emaxPage.indepSse.toFixed(5)}; page inside MBNMAdose 95% CrI in ${c.emax.vsMbnma.filter(r => r.page >= r.q025 && r.page <= r.q975).length}/${c.emax.vsMbnma.length} contrasts; min ESS ${Math.min(...c.emax.vsMbnma.map(r => r.ess)).toFixed(0)}`);
    for (const k of ['loglinear', 'emax']) for (const r of c[k].vsMbnma) console.log(`   ${k} ${r.agent} d=${r.dose}: page ${r.page.toFixed(5)}  MBNMAdose ${r.ref.toFixed(5)} (sd ${r.sd.toFixed(4)}, mcse ${r.mcse.toFixed(5)})`);
    if (c.fp.vsMbnma) for (const r of c.fp.vsMbnma) console.log(`   fp ${r.agent} d=${r.dose}: page ${r.page.toFixed(5)}  MBNMAdose ${r.ref.toFixed(5)} (sd ${r.sd.toFixed(4)})`);
  }
})();
