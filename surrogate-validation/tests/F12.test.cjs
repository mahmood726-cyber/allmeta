const {test}=require('node:test');const assert=require('node:assert/strict');
const {read,example}=require('./helpers.cjs');const S=require('../../shared/surrogate-v1.js');
test('F12: full precision result details and JSON retain all labelled deletions',()=>{
 const V=require('../view.js'), pairs=example(),r=S.analyze({pairs});
 const html=V.details(r); for(const k of ['intercept','Q','df']) assert.ok(html.includes(String(r[k])));
 for(const l of r.loo) {assert.ok(html.includes(l.left_out));assert.ok(html.includes(String(l.r2)));}
 const custom={...r,loo:[{left_out:'<unsafe>',r2:null}]};assert.match(V.details(custom),/undefined/);assert.match(V.details(custom),/&lt;unsafe&gt;/);
 const saved=JSON.parse(V.exportJSON(pairs,r));assert.deepEqual(saved.pairs,pairs);assert.deepEqual(saved.result,r);
 assert.throws(()=>V.exportJSON(pairs,null),/current/);
 const page=read('surrogate-validation/index.html');assert.match(page,/src="view.js"/);assert.match(page,/AlmSurrogateView.details\(r\)/);assert.match(page,/AlmSurrogateView.exportJSON/);
});
