import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const S=require('../../../../shared/entry-slips.js'), A=require('../../../../shared/analyse-my-data.js'), X=require('../../../../analyse-my-data/examples.js');
const {cases}=require('../../../../benchmark/beyond-r/check-first/r-cases.cjs');
const load=(k,m)=>{const t=A.parseTable(typeof X[k]==='object'?X[k].text:k),d=A.detect(t);return {t,d,r:S.run(t,d,{measure:m})};};
const texts=(raw,role,kind,n)=>S.candidates(raw,role,n).filter(c=>c.kind===kind).map(c=>c.text);

test('every single slip leads back to the number that was meant',()=>{
  // forwards: meant -> typed; the list made from the typed text must contain what was meant
  for(const [meant,typed,kind,role] of [['41','14','swap'],['41','47','digit'],['41','441','doubled'],['41','411','doubled'],['141','41','missed'],['0.25','0.52','swap'],['0.25','2.5','point'],['12.5','1.25','point'],['12.05','12.5','missed'],['-0.42','0.42','sign','est'],['88391','8391','missed'],['1.5','15',null]]){
    const c=S.candidates(typed,role||'ev1').find(x=>Number(x.text)===Number(meant));
    if(kind===null) continue; assert.ok(c,`${typed} should lead back to ${meant}`);
  }
  assert.deepEqual(texts('10.5','sd1','se',16),['42']);
  assert.deepEqual(texts('5','ev1','sign'),[]);                      // counts have no sign
  assert.ok(S.candidates('41','ev1').every(c=>/^[1-9]\d*$|^0$/.test(c.text)));
  assert.equal(new Set(S.candidates('4.41','m1').map(c=>Number(c.text))).size,S.candidates('4.41','m1').length);
  assert.deepEqual(S.candidates('1e5','n1'),[]); assert.deepEqual(S.candidates('12%','ev1'),[]);
});
test('300 slips re-run in metafor from the raw numbers: same estimate, limits and conclusion',()=>{
  const ref=Object.fromEntries(fs.readFileSync(new URL('../../../../benchmark/beyond-r/check-first/r-out.tsv',import.meta.url),'utf8').trim().split('\n').map(l=>{const a=l.trim().split('\t');return [a[0],a.slice(1).filter(x=>x!=='').map(Number)];}));
  let used=0,refused=0;
  for(const c of cases()){const t=A.parseTable(X[c.name].text),d=A.detect(t),k=t.rows.length; t.rows[c.slip[0]-1][c.slip[1]]=c.slip[2];
    const fx=A.toEffects(t,d,{measure:c.measure}); if(fx.studies.length<k){refused++; assert.ok(Number.isNaN(ref[c.id][0]),c.id+' refused by the page, accepted by metafor'); continue;}
    const an=A.analyse(fx,{knhaFloor:false}) /* r-out.tsv holds metafor's plain test = "knha" */,R=ref[c.id]; used++; assert.equal(R.length,3,c.id);
    [an.mu,an.lo,an.hi].forEach((v,i)=>assert.ok(Math.abs(v-R[i])<=1e-6*Math.max(1,Math.abs(R[i])),`${c.id} ${v} ${R[i]}`));
    assert.equal(Math.sign(an.lo)===Math.sign(an.hi),Math.sign(R[1])===Math.sign(R[2]));}
  assert.equal(used+refused,300); assert.ok(used>250,String(used));
});
test('the flip counts and the examples are real: every slip typed into the table gives the same count',()=>{
  for(const [k,m] of [['binary-bcg','OR'],['correlation',undefined]]){ // one result below no effect, one above
    const {d,r}=load(k,m); assert.ok(r.decisive>0&&r.decisive<r.total);
    for(const c of r.cells){const t2=A.parseTable(X[k].text); let flips=0,tried=0;
      for(const cd of S.candidates(c.typed,c.role)){t2.rows[c.row-1][c.col]=cd.text; const fx=A.toEffects(t2,d,{measure:m}); if(fx.studies.length<t2.rows.length) continue; const an=A.analyse(fx,{}),side=an.lo>0?1:an.hi<0?-1:0; tried++; if(side!==r.side) flips++;
        if(c.example&&c.example.text===cd.text){assert.notEqual(side,r.side); assert.ok(Math.abs(an.shown.est-c.example.shown.est)<1e-12);}}
      assert.equal(`${flips}/${tried}`,`${c.flips}/${c.tried}`,c.study+' '+c.column);}}
});
test('numbers left off the list: none of their slips changes the conclusion (checked by re-running all of them)',()=>{
  const {t,d,r}=load('continuous','MD'); let n=0;
  for(const c of r.cells.filter(c=>!c.flips)) for(const cd of S.candidates(c.typed,c.role,Number(t.rows[c.row-1][c.role==='sd1'?d.mapping.n1:d.mapping.n0]))){
    const t2=A.parseTable(X.continuous.text); t2.rows[c.row-1][c.col]=cd.text; const fx=A.toEffects(t2,d,{measure:'MD'}); if(fx.studies.length<5) continue; const an=A.analyse(fx,{}); n++;
    assert.equal(an.lo>0?1:an.hi<0?-1:0,r.side,`${c.study} ${c.column} ${cd.text}`);}
  assert.ok(n>100,String(n));
});
test('order: decisive numbers first, then by how far a slip can move the result; swapped arms are named',()=>{
  const {r}=load('binary-bcg','OR'), f=r.cells.map(c=>c.flips>0); assert.equal(f.lastIndexOf(true)+1,r.decisive);
  assert.deepEqual(r.arms.map(a=>a.study).sort(),['Ferguson & Simes 1949','Hart & Sutherland 1977','Rosenthal 1961']);
  assert.match(S.summary(r).join(' '),/not how likely any number is to be wrong/);
});
test('a pooled proportion has no no-effect value, so nothing is called decisive',()=>{
  const {r}=load('proportion'); assert.equal(r.hasNull,false); assert.equal(r.decisive,0); assert.equal(r.arms.length,0);
  assert.ok(r.cells[0].maxShift>=r.cells.at(-1).maxShift); assert.match(S.summary(r)[1],/no 'no effect' value/);
});
test('the page version (in slices) gives the same answer and stops when cancelled',async()=>{
  const t=A.parseTable(X['effect-ci-hr'].text),d=A.detect(t); let last=0;
  const a=await S.runAsync(t,d,{progress:i=>{last=i;}}), b=S.run(t,d,{}); assert.equal(JSON.stringify(a),JSON.stringify(b)); assert.equal(last,b.total);
  assert.equal(await S.runAsync(t,d,{cancelled:()=>true}),null);
});
test('a decimal point left out altogether is not tried, and the summary says so',()=>{
  // S1's SD of 19 is not listed, yet 1.9 would change the conclusion
  const T='study,mean1,sd1,n1,mean0,sd0,n0\nS0,-8,9,32,0,19,72\nS1,-3,19,31,-2,18,64\nS2,-10,17,40,0,16,45\nS3,-10,14,72,-1,17,39', {t,d,r}=load(T,'MD');
  assert.equal(r.cells.find(c=>c.study==='S1'&&c.column==='sd1').flips,0);
  t.rows[1][2]='1.9'; const an=A.analyse(A.toEffects(t,d,{measure:'MD'}),{}); assert.ok(r.base.hi<0&&an.hi>0);
  assert.match(S.summary(r).join(' '),/decimal point left out altogether \(15 for 1\.5\) was not tried: 14 of the measured values/);
  assert.doesNotMatch(S.summary(load('binary-bcg','OR').r).join(' '),/left out altogether/);
});
