// builds oracle.R (data literals + the R analysis) from page-results.json
const fs=require('fs');const P=JSON.parse(fs.readFileSync(__dirname+'/page-results.json'));
const v=a=>'c('+a.map(x=>x===null?'NA':(Number.isFinite(x)?x.toPrecision(17):'NA')).join(',')+')';
const cases=P.filter(p=>!p.refused).map(p=>`list(name="${p.data}",y=${v(p.y)},se=${v(p.se)},left=${p.left?'TRUE':'FALSE'},g0=${v(p.g0)},g1=${v(p.g1)},pl1=${v(p.loglik1)},pl2=${v(p.loglik2)},pTE=${p.TE_adjust===null||!Number.isFinite(p.TE_adjust)?'NA':p.TE_adjust.toPrecision(17)},pp=${p.pval_rsb_adj==null||!Number.isFinite(p.pval_rsb_adj)?'NA':p.pval_rsb_adj.toPrecision(17)})`);
let r=fs.readFileSync(__dirname+'/oracle-body.R','utf8').replace('@@CASES@@',cases.join(',\n'));
r=r.replace('@@ONLY@@',process.argv[2]||'NULL').replace('@@PART@@',process.argv[3]||'NULL');
fs.writeFileSync(process.argv[4]||'/tmp/oracle.R',r);
