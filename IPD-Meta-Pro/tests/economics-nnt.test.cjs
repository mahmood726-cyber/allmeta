const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
function grab(src, name) {
 const start = src.indexOf('function ' + name + '(');
 if (start < 0) throw Error(name);
 const m = /\)\s*\{/.exec(src.slice(start));
 let d=0, j=start+m.index+m[0].length-1;
 for(let k=j;k<src.length;k++) { if(src[k]==='{')d++; else if(src[k]==='}' && --d===0)return src.slice(start,k+1); }
 throw Error('unbalanced '+name);
}
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, `${a} != ${b}`);

const src=fs.readFileSync(path.join(__dirname,'../ipd-meta-pro.html'),'utf8');
const c=vm.createContext({}); vm.runInContext(grab(src,'calculateNNT'),c);
test('NNT refuses RR implying risk above one',()=>{ assert.match(c.calculateNNT(Math.log(3),'RR',.5).error,/risk/i); });
test('NNT refuses RD implying negative risk',()=>{ assert.match(c.calculateNNT(-.3,'RD',.2).error,/risk/i); });
test('NNT valid RR preserves exact reciprocal ARR',()=>{ near(c.calculateNNT(Math.log(.5),'RR',.2).NNT,1/(.2-.2*.5)); });
