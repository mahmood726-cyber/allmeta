// Generates an R comparison from the actual page outputs, never an invented oracle.
const fs=require('node:fs'); const path=require('node:path');
const {load}=require('./worker-harness.cjs'); const D=require('../../shared/canonical-datasets.js');
const out=[];
for(const [name,data,prior] of [['default',null,'1'],['BCG',D.toForestPlotText(D.get('bcg')),'1'],['tail','Tail, -10, 1','1'],['zero','Zero, 1, .2','1']]) {
 const h=load(); if(data)h.el('f-data').value=data;h.el('f-tau0').value=prior;
 if(name==='tail') {h.el('f-mu0').value='-10';h.el('f-tau-method').value='0';}
 if(name==='zero')h.el('f-rope').value='0';
 h.api.render();h.rcheck();
 out.push(`# Generated case: ${name}\n`+h.c.__almBayesMARScript()+'\nstopifnot(nrow(.res)>0, all(.res$ok))\n');
 if(name==='tail')out.push('stopifnot(page$pInside > 0, abs(page$pInside / (pnorm((post_mu+rope)/post_sd)-pnorm((post_mu-rope)/post_sd))-1) < 1e-9)\n');
}
fs.writeFileSync(path.join(__dirname,'conditional-checks.R'),out.join('\n'));
