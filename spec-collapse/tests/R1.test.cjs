const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
require('../../shared/ma-core.js'); require('../../shared/trimfill.js');
const sc=require('../../shared/spec-collapse.js'), rv=require('../r-verify.js');
test('R1/L15 advantage: equal-SE convention completes a check where default trimfill errors',()=>{
 assert.ok(process.env.RSCRIPT,'Set RSCRIPT to the installed Rscript executable');
 const studies=[-.45,-.12,.03,.26,.61].map((est,i)=>({est,se:.2,label:'S'+(i+1)}));
 const snap={input:{studies,scheme:'uniform'},result:sc.analyze(studies)};
 const script=rv.buildScript(snap);
 const probe='suppressPackageStartupMessages(library(metafor))\n'+
  'd <- tryCatch(trimfill(rma(c(-.45,-.12,.03,.26,.61), vi=rep(.04,5), method="DL")),error=function(e)e)\n'+
  'stopifnot(inherits(d,"error")); cat("DEFAULT_ERROR:",conditionMessage(d),"\\n")\n';
 const f=path.join(__dirname,'equal-se-check.R'); fs.writeFileSync(f,probe+script);
 const r=cp.spawnSync(process.env.RSCRIPT,['--vanilla',f],{encoding:'utf8',timeout:180000});
 fs.writeFileSync(path.join(require('node:os').tmpdir(),'spec-collapse-equal-se-R.txt'),r.stdout+r.stderr);  // log copy only (was the uncommitted _cx scratch folder)
 assert.equal(r.status,0,r.stdout+r.stderr);
 assert.match(r.stdout,/equal sampling variances.*left/);
 assert.match(r.stdout,/^MATCH 190\/190$/m);
});
