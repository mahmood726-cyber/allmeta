// Runs shared/copas-core.js (the engine behind the Copas page) on the 21-case file with the HTA page's settings
// (metaforREML start, ngrid 20, sign_rsb 0.1, level 0.95). Writes page-results.json.
// usage: node page-run.cjs <cases.json> [out.json]
const fs=require('fs'),path=require('path');
const C=require(path.resolve(__dirname,'../../../shared/copas-core.js'));
const fx=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const out=fx.cases.map(c=>{
  const t=C.metaforREML(c.y,c.se);
  const f=C.copas({TE:c.y,seTE:c.se,TE_random:t.TE_random,seTE_random:t.seTE_random,tau:t.tau,ngrid:20,sign_rsb:0.1,level_ma:0.95});
  if(f.refused) return {data:c.data,k:c.y.length,y:c.y,se:c.se,refused:f.refused};
  return {data:c.data,k:c.y.length,y:c.y,se:c.se,TE_random:t.TE_random,tau0:t.tau,
    left:f.left,g0:f.gamma0_slope,g1:f.gamma1_slope,loglik1:f.loglik1,loglik2:f.loglik2,par1:f.par_without_beta,par2:f.par_with_beta,
    conv1:f.convergence_slope,conv2:f.convergence_rsb,second_start_better:f.rsb_second_start_better,
    pval_rsb_unord:f.pval_rsb_unord,TE_adjust:f.TE_adjust,pval_rsb_adj:f.pval_rsb_adj,tau_adjust:f.tau_adjust,
    seTE_adjust:f.seTE_adjust,lower_adjust:f.lower_adjust,upper_adjust:f.upper_adjust,N_unpubl_adj:f.N_unpubl_adj};
});
fs.writeFileSync(process.argv[3]||'page-results.json',JSON.stringify(out));
console.log(out.map(o=>o.data+':'+(o.refused||o.g0.length+'pts')).join(' '));
