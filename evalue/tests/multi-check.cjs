const assert=require('node:assert/strict');
module.exports=function(group) {
 const api=require('../parity-b3.js'), fixture=require('./fixtures/multi-'+group+'.json');
 assert.equal(fixture.version,'4.1.4');let max=0;
 for(const [i,c] of fixture.cases.entries()) {
  const label=group+' row '+(i+1)+' '+JSON.stringify(c);
  if(c.expected.error) {assert.throws(()=>api.calculate(c.measure,c.args,c.set),/row.*=/,label);continue;}
  const actual=api.calculate(c.measure,c.args,c.set);
  for(const [k,v] of Object.entries(c.expected)) {
   if(v==='NA') assert.equal(actual[k],null,label);
   else {const diff=Math.abs(actual[k]-v)/Math.abs(v);max=Math.max(max,diff);assert.ok(diff<=1e-4,label+' '+k+' actual='+actual[k]+' diff='+diff);}
  }
 }
 console.log(group+': '+fixture.cases.length+' oracle cases; max relative difference '+max);
};
