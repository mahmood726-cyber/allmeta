import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const C=require('../../../../shared/rob2-check.js');
const VALUES=['Y','PY','PN','N','NI'], cls=v=>v==='Y'||v==='PY'?'Y':v==='N'||v==='PN'?'N':'I';
// ---- Independent re-implementation: first-match decision TABLES (rows = allowed answer classes per question), not nested ifs ----
const T={
  D1:{qs:['1.1','1.2','1.3'],rows:[['*','N','*','high'],['*','I','Y','high'],['*','I','NI','some'],['*','Y','Y','some'],['N','Y','NI','some'],['YI','Y','NI','low']]},
  D3:{qs:['3.1','3.2','3.3','3.4'],rows:[['Y','*','*','*','low'],['NI','Y','*','*','low'],['NI','NI','N','*','low'],['NI','NI','YI','N','some'],['NI','NI','YI','YI','high']]},
  D4:{qs:['4.1','4.2','4.3','4.4','4.5'],rows:[['Y','*','*','*','*','high'],['NI','Y','*','*','*','high'],
    ['NI','N','N','*','*','low'],['NI','N','YI','N','*','low'],['NI','N','YI','YI','N','some'],['NI','N','YI','YI','YI','high'],
    ['NI','I','N','*','*','some'],['NI','I','YI','N','*','some'],['NI','I','YI','YI','N','some'],['NI','I','YI','YI','YI','high']]},
  D5:{qs:['5.1','5.2','5.3'],rows:[['*','Y','*','high'],['*','*','Y','high'],['Y','N','N','low'],['I','N','N','some'],['N','N','N','some'],['*','I','*','some'],['*','*','I','some']]},
  D2a:{qs:['2.1','2.2','2.3','2.4','2.5'],rows:[['N','N','*','*','*','low'],['YI','*','N','*','*','low'],['*','YI','N','*','*','low'],['YI','*','I','*','*','some'],['*','YI','I','*','*','some'],
    ['YI','*','Y','N','*','some'],['*','YI','Y','N','*','some'],['YI','*','Y','YI','Y','some'],['*','YI','Y','YI','Y','some'],['YI','*','Y','YI','NI','high'],['*','YI','Y','YI','NI','high']]},
  D2b:{qs:['2.6','2.7'],rows:[['Y','*','low'],['NI','N','some'],['NI','YI','high']]}
};
const match=(pat,c)=>pat==='*'||pat.includes(c==='I'?'I':c)||(pat==='YI'&&(c==='Y'||c==='I'))||(pat==='NI'&&(c==='N'||c==='I'));
function table(t,a){ for(const r of t.rows){ if(t.qs.every((q,i)=>match(r[i],cls(a[q])))) return r[r.length-1]; } throw new Error('no table row for '+JSON.stringify(a)); }
const worse=(a,b)=>a==='high'||b==='high'?'high':a==='some'||b==='some'?'some':'low';
const indep=(d,a)=>d==='D2'?worse(table(T.D2a,a),table(T.D2b,a)):table(T[d],a);
function* combos(qs){ const n=qs.length,idx=Array(n).fill(0); for(;;){ const a={}; qs.forEach((q,i)=>a[q]=VALUES[idx[i]]); yield a; let k=n-1; while(k>=0&&++idx[k]===5){idx[k]=0;k--;} if(k<0)return; } }

test('every answer combination of every domain: implemented algorithm equals the independent decision tables (82,125 combinations)',()=>{
  let total=0; const per={};
  for(const d of C.ORDER){ let n=0; for(const a of combos(C.DOMAINS[d].qs)){ const got=C.derive(d,a).judgement, want=indep(d,a); assert.equal(got,want,d+' '+JSON.stringify(a)); n++; } per[d]=n; total+=n; }
  assert.deepEqual(per,{D1:125,D2:78125,D3:625,D4:3125,D5:125}); assert.equal(total,82125);
});
test('overall: every combination of five domain verdicts (low/some/high/not judged = 1,024) follows the stated rule',()=>{
  const L=['low','some','high','ni']; let n=0;
  for(let i=0;i<1024;i++){ const v=[0,1,2,3,4].map(k=>L[(i>>(2*k))&3]); const want=v.includes('ni')?'ni':v.every(x=>x==='low')?'low':v.includes('high')?'high':'some'; assert.equal(C.overall(v),want); n++; }
  assert.equal(n,1024);
});
test('path lists exactly the questions read, in order; unanswered and unreached questions are reported',()=>{
  const r=C.derive('D1',{'1.1':'Y','1.2':'N','1.3':'N'}); assert.equal(r.judgement,'high'); assert.deepEqual(r.path.map(p=>p.q),['1.2']); assert.deepEqual(r.unreached,['1.1','1.3']);
  const u=C.derive('D1',{'1.1':'Y'}); assert.equal(u.judgement,'ni'); assert.deepEqual(u.unanswered,['1.2']);
  const p=C.derive('D2',{'2.1':'N','2.2':'N','2.3':'Y','2.6':'Y'}); assert.equal(p.judgement,'low'); assert.deepEqual(p.unreached,['2.3']);
});
const LOWALL={D1:{'1.1':'Y','1.2':'Y','1.3':'N'},D2:{'2.1':'N','2.2':'N','2.6':'Y'},D3:{'3.1':'Y'},D4:{'4.1':'N','4.2':'N','4.3':'N'},D5:{'5.1':'Y','5.2':'N','5.3':'N'}};
test('consistent assessments raise no error or warning; contradictions are flagged with the question path',()=>{
  const ok=C.check({answers:LOWALL,manual:{D1:'low',D2:'low',D3:'low',D4:'low',D5:'low',overall:'low'}}); assert.deepEqual(ok.issues.filter(i=>i.severity!=='info'),[]);
  const bad=C.check({answers:{...LOWALL,D1:{'1.1':'Y','1.2':'N','1.3':'N'}},manual:{D1:'low',overall:'low'}});
  const m=bad.issues.find(i=>i.code==='DOMAIN_MISMATCH'); assert.equal(m.severity,'error'); assert.match(m.msg,/1\.2=N/); assert.equal(m.derived,'high');
  assert.ok(bad.issues.some(i=>i.code==='OVERALL_TOO_LOW'));
  const up=C.check({answers:LOWALL,manual:{D1:'some',overall:'some'}}); assert.equal(up.issues.find(i=>i.code==='DOMAIN_MISMATCH').severity,'warn');
  assert.equal(C.check({answers:LOWALL,manual:{overall:'high'}}).issues.find(i=>i.code==='OVERALL_TOO_HIGH').manual,'high');
});
test('overall High from several Some-concerns domains is allowed (guidance) and reported as information only',()=>{
  const a={...LOWALL,D1:{'1.1':'N','1.2':'Y','1.3':'N'},D5:{'5.1':'N','5.2':'N','5.3':'N'}};
  const r=C.check({answers:a,manual:{overall:'high'}}); assert.deepEqual(r.issues.filter(i=>i.severity!=='info').map(i=>i.code),[]); assert.ok(r.issues.some(i=>i.code==='OVERALL_UPGRADED'));
});
test('overall Low is flagged as soon as one domain is High, even before the other domains are answered',()=>{
  const r=C.check({answers:{D1:{'1.1':'Y','1.2':'N','1.3':'N'}},manual:{overall:'low'}}); assert.ok(r.issues.some(i=>i.code==='OVERALL_TOO_LOW'));
  assert.ok(!C.check({answers:{D1:{'1.1':'Y','1.2':'Y','1.3':'N'}},manual:{overall:'low'}}).issues.some(i=>i.code==='OVERALL_TOO_LOW'));
});

test('questions the guidance always asks are never reported as "not reached"; skipped follow-ups are',()=>{
  const codes=(answers)=>C.check({answers,manual:{}}).issues.filter(i=>i.code==='ANSWER_NOT_USED').map(i=>i.msg);
  assert.deepEqual(codes({D1:{'1.1':'Y','1.2':'N','1.3':'N'}}),[]);
  assert.deepEqual(codes({D2:{'2.1':'Y','2.2':'Y','2.3':'N','2.6':'Y'}}),[]);
  assert.deepEqual(codes({D5:{'5.1':'Y','5.2':'Y','5.3':'N'}}),[]);
  const m=codes({D2:{'2.1':'N','2.2':'N','2.3':'Y','2.6':'Y'}}); assert.equal(m.length,1); assert.match(m[0],/2\.3 answered but not used/);
});
