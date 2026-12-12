const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const cases = ['heterogeneous', 'homogeneous', 'pair'];
function csv(name) {
  const [header,...lines] = fs.readFileSync(path.join(__dirname,'fixtures/parity',name+'.csv'),'utf8').trim().split(/\r?\n/);
  const keys=header.replaceAll('"','').split(',');
  return lines.map(line=>Object.fromEntries(line.split(',').map((v,i)=>[keys[i],Number(v)])));
}
function rows(name) {return csv(name+'-plots').map((r,i)=>({est:r.y,se:r.se,label:'Study '+(i+1),row:i+1}));}
let max=0;
// Closed-form tolerance: |app-R| / max(1, |R|) <= 1e-6.
function near(a,b) {const d=Math.abs(a-b)/Math.max(1,Math.abs(b)); max=Math.max(max,d);assert.ok(d<=1e-6,`${a} vs ${b}; scaled difference ${d}`);}
function fit(a,b) {for(const key of Object.keys(b)) if(key!=='row') near(a[key],b[key]);}
process.on('exit',()=>console.log('Maximum scaled relative difference:',max));
module.exports={csv,rows,cases,near,fit};
