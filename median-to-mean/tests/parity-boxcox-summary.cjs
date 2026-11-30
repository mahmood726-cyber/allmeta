"use strict";
const fixtures=require('fixtures/boxcox-oracle.json');
const api=require('../parity-b1.js').create(require('./page-harness.cjs').page().ctx);
const max={};let compared=0,refusals=0;
for(const c of fixtures){
 if(c.result.error){refusals++;continue;}
 const got=api.boxCox(c.input);compared++;
 for(const k of ['est.mean','est.sd','location','scale','shape']){
  const relative=Math.abs(got[k]-c.result[k])/Math.max(1e-12,Math.abs(c.result[k]));
  if(!max[k]||max[k].relative<relative)max[k]={relative,case:c.id,actual:got[k],oracle:c.result[k]};
 }
}
console.log(JSON.stringify({compared,refusals,tolerance:1e-4,max},null,2));
