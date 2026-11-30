const fs = require('node:fs');
const P = require('../parity-b1.js');
const data = JSON.parse(fs.readFileSync('_cx/parity-oracle.json','utf8'));
const results = {};
function visit(a,b,row) {
 if(typeof b==='number') { row.comparisons++; row.maxRelativeDifference=Math.max(row.maxRelativeDifference, a===b?0:Math.abs(a-b)/Math.max(Math.abs(b),Number.MIN_VALUE)); }
 else if(b && typeof b==='object') for(const k of Object.keys(b)) visit(a[k],b[k],row);
}
for(const c of data.cases) {
 const r = results[c.group] ||= {cases:0,comparisons:0,maxRelativeDifference:0}; r.cases++;
 if(!c.expected.error) visit(P.calculate(c.fun,c.args),c.expected,r);
}
fs.writeFileSync('_cx/differences.json',JSON.stringify(results,null,2)+'\n');
console.log(results);
