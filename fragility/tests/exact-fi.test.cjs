const {test}=require('node:test'); const assert=require('node:assert/strict'); const fs=require('node:fs'); const vm=require('node:vm'); const path=require('node:path');
const root=path.resolve(__dirname,'../..');
function load(){const ctx={console,Math};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
 for(const f of ['shared/ma-core.js','shared/fragility.js','fragility/parity-engine.js','fragility/exact-fi.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),ctx);return ctx;}
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/B3.json'),'utf8'));
const byId=id=>fx.cases.find(c=>c.id===id);
test('exact FI is never above the greedy FI and its change set really flips significance',()=>{
 const ctx=load();
 for(const id of ['heterogeneous OR','heterogeneous RR','zero RD']){
  const c=byId(id), r=ctx.FragilityExact.exactFI(c.studies,c.options||{},{maxEvals:2e5});
  assert.ok(r.proven,id); assert.ok(r.exactFI<=r.greedyFI,id);
  // apply the reported modifications and confirm the CI now contains the null
  const rows=c.studies.map(s=>({...s}));
  for(const m of r.modifications){const key=m.arm==='control'?'e0':'e1';rows[m.study-1][key]+=m.dir*(m.n===undefined?1:m.n);}
  const o=r.options,p=ctx.FragilityParity.pool(rows,o),nv=o.measure==='RD'?o.nullValue:Math.log(o.nullValue);
  assert.ok(p.lo<=nv&&nv<=p.hi,id+' reported change set does not flip significance');
  const total=r.modifications.reduce((a,m)=>a+(m.n===undefined?1:m.n),0); assert.equal(total,r.exactFI,id);
 }
});
test('exact search finds a smaller FI than the greedy path (RR heterogeneous: 6 vs 7)',()=>{
 const ctx=load(), c=byId('heterogeneous RR'), r=ctx.FragilityExact.exactFI(c.studies,c.options||{},{maxEvals:2e5});
 assert.equal(r.greedyFI,7); assert.equal(r.exactFI,6);
});
test('a search that runs out of budget fails closed and does not report a minimum',()=>{
 const ctx=load(), c=byId('base OR'), r=ctx.FragilityExact.exactFI(c.studies,c.options||{},{maxEvals:50});
 assert.equal(r.proven,false); assert.equal(r.exactFI,null); assert.ok(r.greedyFI>0); assert.match(r.status,/not completed/);
});
test('non-significant input has no FI',()=>{
 const ctx=load(), c=byId('null OR'), r=ctx.FragilityExact.exactFI(c.studies,c.options||{});
 assert.equal(r.greedyFI,null); assert.equal(r.exactFI,null);
});
test('a single change away from the null that removes significance is found (two studies, RR: minimum 1, not 2)',()=>{
 const ctx=load(), studies=[{e1:8,n1:71,e0:8,n0:31},{e1:2,n1:21,e0:19,n0:40}];
 for(const measure of ['RR']){
  const r=ctx.FragilityExact.exactFI(studies,{measure,method:'DL'});
  assert.equal(r.greedyFI,2); assert.equal(r.exactFI,1); assert.equal(r.towardNullFI,2); assert.ok(r.anyDirection.smaller);
  const rows=studies.map(s=>({...s})); for(const m of r.modifications){rows[m.study-1][m.arm==='control'?'e0':'e1']+=m.dir*m.n;}
  const o=r.options,p=ctx.FragilityParity.pool(rows,o),nv=Math.log(o.nullValue); assert.ok(p.lo<=nv&&nv<=p.hi);
 }
 const r2=ctx.FragilityExact.exactFI([{e1:8,n1:64,e0:7,n0:24},{e1:2,n1:19,e0:23,n0:45}],{measure:'OR',method:'DL'});
 assert.equal(r2.exactFI,1);
});
test('when the either-direction search cannot finish, the result says so and keeps the toward-null minimum',()=>{
 const ctx=load(), c=byId('heterogeneous RD'), r=ctx.FragilityExact.exactFI(c.studies,c.options||{},{maxEvals:45000});
 assert.equal(r.exactFI,8); assert.equal(r.anyDirection.complete,false); assert.ok(r.anyDirection.searchedUpTo<7);
});
