const {test}=require('node:test'), assert=require('node:assert/strict');
const {page,clone}=require('./page-harness.cjs');
test('L07 exact columns, decimal syntax and quoted CSV; omissions retain identity',()=>{
 const {w}=page(), parse=w.AlmMvPage.parse;
 for(const row of ['Extra,1,2,3,4,0,999','Decimal,0,1,0,2,0,3,0,4,0,0','Hex,0x10,2,3,4,0','Binary,0b10,2,3,4,0','Bad,"x,1,2,3,4,0']) {
  const p=parse(row,'cov',0); assert.equal(p.rows.length,0,row); assert.equal(p.omitted.length,1); assert.equal(p.omitted[0].line,1);
 }
 const p=parse('"Trial, ""A""","1e-1",2,.3,4,0','cov',0);
 assert.equal(p.rows.length,1); assert.equal(p.rows[0].label,'Trial, "A"'); assert.equal(p.rows[0].y[0],.1);
 for(const mode of ['cov','r','rhoW']) {
  const tail=mode==='rhoW'?'':',0'; const p=parse('label,y1,v1,y2,v2'+(mode==='rhoW'?'':','+mode)+'\nA,1,2,3,4'+tail,mode,.5);
  assert.equal(p.rows.length,1); assert.equal(p.omitted.length,0);
 }
});
