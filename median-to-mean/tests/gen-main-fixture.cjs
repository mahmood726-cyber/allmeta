// Run against an origin/main copy of median-to-mean (no workflow.js): records main's outputs for flagged inputs.
const {page}=require('./page-harness.cjs');
const out={rscriptDefault:page().ctx.__almM2MRScript()};
const snap=p=>({results:JSON.parse(JSON.stringify(p.ctx.__almLastM2M())),warnHTML:p.document.getElementById('warn-slot').innerHTML,rscript:p.ctx.__almM2MRScript()});
for(const [field,value] of [['q1',''],['m','Infinity'],['b','9oops'],['q3','2']]){const p=page();p.set({[field]:value});out[field]=snap(p);}
{const p=page();p.set({q1:'4.8'});out.tie=snap(p);}
process.stdout.write(JSON.stringify(out,null,1)+'\n');
