import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const D=require('../../../../shared/data-checks.js');
const BCG=[[4,123,11,139],[6,306,29,303],[3,231,11,220],[62,13598,248,12867],[33,5069,47,5808],[180,1541,372,1451],[8,2545,10,629],[505,88391,499,88391],[29,7499,45,7277],[17,1716,65,1665],[186,50634,141,27338],[5,2498,3,2341],[27,16913,29,17854]]
 .map((r,i)=>({label:'b'+i,ev1:r[0],n1:r[1],ev0:r[2],n0:r[3]}));
const codes=(f)=>f.map(x=>x.code);

test('the real BCG trials raise no finding',()=>assert.deepEqual(D.checkBinary(BCG),[]));
test('events above total, with the row named',()=>{
  const d=BCG.map(x=>({...x})); [d[4].ev1,d[4].n1]=[d[4].n1,d[4].ev1];
  const f=D.checkBinary(d).find(x=>x.code==='EVENTS_GT_TOTAL'); assert.deepEqual(f.rows,[5]); assert.equal(f.severity,'error');
});
test('duplicate study, identical arms (>=10 events only), percentage as count',()=>{
  const d=BCG.map(x=>({...x})); d.push({...d[3]});
  assert.deepEqual(D.checkBinary(d).find(x=>x.code==='DUPLICATE_STUDY').rows,[14]);
  const e=BCG.map(x=>({...x})); e[5].ev0=e[5].ev1; e[5].n0=e[5].n1; assert.ok(codes(D.checkBinary(e)).includes('IDENTICAL_ARMS'));
  const z=BCG.map(x=>({...x})); z[0].ev0=z[0].ev1=2; z[0].n0=z[0].n1=100; assert.ok(!codes(D.checkBinary(z)).includes('IDENTICAL_ARMS'));
  const p=BCG.map(x=>({...x})); p[2].ev1=1.3; assert.ok(codes(D.checkBinary(p)).includes('FRACTIONAL_COUNT'));
});
test('an arm-swapped study that clearly disagrees is reported as swapped',()=>{
  const d=[]; for(let i=0;i<10;i++) d.push({label:'s'+i,ev1:20+i%3,n1:200,ev0:50+i%4,n0:200});
  const s=d[6]; [s.ev1,s.n1,s.ev0,s.n0]=[s.ev0,s.n0,s.ev1,s.n1];
  const f=D.checkBinary(d).find(x=>x.code==='ARMS_SWAPPED'); assert.deepEqual(f.rows,[7]);
});
test('GRIM: known possible and impossible means',()=>{
  assert.equal(D.grimOk(3.45,20,2),true); assert.equal(D.grimOk(3.47,20,2),false);
  assert.equal(D.grimOk(5.18,28,2),true); assert.equal(D.grimOk(5.19,28,2),false);
  assert.equal(D.grimOk(2.5,2,1),true);
});
test('continuous: SD of zero, SE typed as SD, GRIM only when scores are whole numbers',()=>{
  const d=[]; for(let i=0;i<10;i++) d.push({label:'c'+i,m1:5.5,sd1:3+0.1*(i%3),n1:40,m0:6.2,sd0:3.1,n0:40});
  d[2].sd1=0; assert.equal(D.checkContinuous(d).find(x=>x.code==='SD_NOT_POSITIVE').severity,'error');
  d[2].sd1=3; d[4].sd1=+(3/Math.sqrt(40)).toFixed(2); assert.deepEqual(D.checkContinuous(d).find(x=>x.code==='SD_TOO_SMALL').rows,[5]);
  d[4].sd1=3; d[6].m1=5.46; d[6].integerScale=true; assert.ok(codes(D.checkContinuous(d)).includes("GRIM")); // 5.46*40 = 218.4, neighbours 5.45 and 5.475
  d[6].integerScale=false; assert.ok(!codes(D.checkContinuous(d)).includes('GRIM'));
});
test('effect with CI: asymmetric limit and p that does not fit; correct rounded rows pass',()=>{
  const ok={est:0.80,lo:0.65,hi:0.98,ratio:true,p:0.03};
  assert.deepEqual(D.checkEffectCI([ok]),[]);
  assert.ok(codes(D.checkEffectCI([{...ok,hi:1.40}])).includes('CI_ASYMMETRIC'));
  assert.ok(codes(D.checkEffectCI([{...ok,p:0.40}])).includes('P_MISMATCH'));
  assert.ok(codes(D.checkEffectCI([{...ok,est:1.2}])).includes('CI_NOT_AROUND_ESTIMATE'));
});
test('check() dispatches by type and ignores unknown types',()=>{
  assert.deepEqual(D.check('network',[]),[]); assert.deepEqual(D.check('binary',BCG),[]);
});

test('effect + SE: SE far off scale, duplicate row, quiet on clean data',()=>{
  const d=[];for(let i=0;i<12;i++)d.push({label:'s'+i,est:0.2+0.05*(i%4),se:0.1+0.02*(i%5)});
  assert.deepEqual(D.checkEffectSE(d),[]);
  const a=d.map(x=>({...x}));a[3].se=0.01;a[7].se=3;a[9]={...a[2],label:'s9'};
  const f=D.checkEffectSE(a);
  assert.deepEqual(f.filter(x=>x.code==='SE_SCALE_ODD').map(x=>x.rows),[[4],[8]]);
  assert.deepEqual(f.find(x=>x.code==='DUPLICATE_STUDY').rows,[10]);
  assert.deepEqual(D.check('effect-se',d.slice(0,5)),[]); // too few studies for the scale test
});
test('effect + SE: ratio rows use the log scale and skip bad SEs without throwing',()=>{
  const d=[];for(let i=0;i<8;i++)d.push({label:'r'+i,est:Math.exp(-0.2+0.03*i),se:0.1+0.01*i,ratio:true});
  d[2].est=-1; d[4].se=0;
  assert.doesNotThrow(()=>D.checkEffectSE(d));
});
