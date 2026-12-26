const assert = require('node:assert/strict');
const oracle = require('./fixtures/selection-oracle.json');
module.exports = function check(group) {
 const api = require('../parity-b2.js');
 assert.equal(oracle.version,'4.1.4');
 const cases = oracle.cases.filter(c => c.group === group);
 assert.ok(cases.length);
 let max = 0;
 for (const [i,c] of cases.entries()) {
  const label = `${group} row ${i+1} ${JSON.stringify(c.args)}`;
  if(c.expected.error) { assert.throws(() => api.calculate(c.measure,c.args),/row.*=/,label); continue; }
  const result = api.calculate(c.measure,c.args);
  for(const [k,v] of Object.entries(c.expected)) {
   if(v === 'NA') assert.equal(result[k],null,label+'.'+k);
   else if(v === 'Inf') assert.equal(result[k],Infinity,label+'.'+k);
   else if(v === 'NaN') assert.ok(Number.isNaN(result[k]),label+'.'+k);
   else { const delta = Math.abs(result[k]-v)/Math.max(Math.abs(v),Number.MIN_VALUE); max=Math.max(max,delta); assert.ok(delta<=1e-6,`${label}.${k}: ${result[k]} vs ${v}`); }
  }
 }
 console.log(`${group}: ${cases.length} oracle cases; max relative difference ${max}`);
};
