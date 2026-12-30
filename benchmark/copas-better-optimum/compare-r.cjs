// Compares shared/copas-core.js (default = metasens parity, and better_optimum_stage4 opt-in) with the stored
// metasens 1.5-3 results on the 21 cases. usage: node compare-r.cjs <copas-fix-21-cases-with-R.json>
const fs=require('fs'),path=require('path');
const CC=require(path.resolve(__dirname,'../../shared/copas-core.js'));
const fx=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const rel=(a,b)=>(a==null||Number.isNaN(a))&&(b==null||Number.isNaN(b))?0:(Number.isNaN(a)||Number.isNaN(b)||a==null||b==null?Infinity:Math.abs(a-b)/Math.max(1,Math.abs(b)));
const keys=[['TE_adjust','TE_adjust'],['seTE_adjust','seTE_adjust'],['lower_adjust','lower_adjust'],['upper_adjust','upper_adjust'],['pval_rsb_adj','pval_rsb_adj'],['TE_slope','TE_slope'],['pval_rsb','pval_rsb_unord']];
const rows=[];
for(const c of fx.cases){const t=CC.metaforREML(c.y,c.se);
 const b={TE:c.y,seTE:c.se,TE_random:t.TE_random,seTE_random:t.seTE_random,tau:t.tau,ngrid:20,sign_rsb:0.1,level_ma:0.95};
 for(const mode of ['default','better_optimum_stage4']){
  const f=CC.copas(mode==='default'?b:Object.assign({better_optimum_stage4:true},b));
  const row={data:c.data,mode};
  for(const [rk,pk] of keys){const R=[].concat(c.copas[rk]),P=[].concat(f[pk===('TE_slope')?'TEslope':pk]||f[pk]||[]);
   let m=0;if(R.length===1&&P.length>=1&&!Array.isArray(f[pk]))m=rel(P[0],R[0]);else for(let i=0;i<R.length;i++)m=Math.max(m,rel(P[i],R[i]));row[rk]=m;}
  rows.push(row);}}
console.log(JSON.stringify(rows));
