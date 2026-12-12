const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../parity-b5.js'),ref=require('./fixtures/parity-b5-prediction.json');
// Closed form tolerance: |app-R| / max(1,|R|) <= 1e-6.
test('F090 network prediction intervals match netmeta residual-Q df rule',()=>{
 let max=0;
 for(const c of ref.cases){const a=api.intervals(c.rows);assert.equal(a.df,c.df);assert.deepEqual(a.labels,c.labels);
 for(const k of ['lower','upper'])for(let i=0;i<c.labels.length;i++)for(let j=0;j<c.labels.length;j++)if(i!==j){
 const r=c[k][i][j],v=a.predict[k][i][j];if(r===null){assert.equal(v,null);continue;}
 const d=Math.abs(v-r)/Math.max(1,Math.abs(r));max=Math.max(max,d);assert.ok(d<=1e-6,c.id+' '+k+' '+d);
 }}console.log('F090 max relative difference',max);
});
test('R accepted exclusions are disclosed with row and value; infinite SE is refused',()=>{
 const rows=[.2,.5,.9].map((est,i)=>({est,se:.3,t1:'A',t2:'B',study:'s'+i}));
 for(const se of [-.1,0,null]){const a=api.intervals(rows.map((r,i)=>i?r:{...r,se}));assert.match(a.warnings.join(' '),/Row 1/);assert.ok(a.warnings.join(' ').includes(String(se)));}
 assert.throws(()=>api.intervals(rows.map((r,i)=>i?r:{...r,se:Infinity})),/Row 1.*SE.*Infinity/);
});

test('prediction uses t residual df, including tau=0, and never substitutes a normal CI',()=>{
 const rows=[.2,.2,.2].map((est,i)=>({est,se:.3,t1:'A',t2:'B',study:'s'+i}));
 const a=api.intervals(rows);assert.equal(a.df,2);assert.equal(a.tau2,0);
 assert.ok(a.predict.upper[0][1]>a.random.upper[0][1]);
 assert.equal(api.intervals(rows.slice(0,2)).predict.upper[0][1],null);
});
