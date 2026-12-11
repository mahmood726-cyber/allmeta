const assert = require('node:assert/strict');
const path = require('node:path');
const fixture = require('./fixtures/p31-oracle.json');
const pool = require('./input-harness.cjs')(path.join(__dirname,'../index.html')).window.__almGoshParityFit;
const api = () => require('../parity-p31.js');
const rows = c => c.yi.map((te,i)=>({te,se:Math.sqrt(c.vi[i])}));
function close(a,b) { const relative=Math.abs(a-b)/(Math.abs(b)||1); assert.ok(relative<=1e-6,`${a} vs ${b}; relative ${relative}`); return relative; }
async function check(key) {
 let max=0;
 for(const c of Object.values(fixture.cases)) {
  if(!(key in c.summary) || (c.method==='FE' && ['tau','tau2'].includes(key))) continue;
  const r=rows(c), p=api();
  // Replay R's sampled memberships, avoiding any claim of equal RNG streams.
  const out=c.incl ? p.summarize(p.columns(c.incl.map(m=>pool(r.filter((_,i)=>m[i]),c.method)),c.method),c.method)
    : (await p.run(r,c.method,2**r.length-1,pool,42)).summary;
  for(const [stat,value] of Object.entries(c.summary[key])) max=Math.max(max,close(out[key][stat],value));
 }
 console.log(key+' max relative difference '+max);
}
module.exports={fixture,pool,api,rows,close,check};
