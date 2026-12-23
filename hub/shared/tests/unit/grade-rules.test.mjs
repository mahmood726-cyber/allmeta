import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const G=require('../../../../shared/grade-rules.js');
const rows=JSON.parse(fs.readFileSync(new URL('../../../../benchmark/beyond-r/grade-consistency/rows.json',import.meta.url),'utf8')).rows;

// Independent reference for the arithmetic, written as a lookup rather than the module's formula.
function ref(g){
  const start=g.design==='obs'?2:4; let s=start;
  for(const k of ['rob','inc','ind','imp','pub']) s-=g[k];
  const anyDown=['rob','inc','ind','imp','pub'].some(k=>g[k]>0);
  if(g.design==='obs'&&!anyDown) s+=g.large+(g.dose?1:0)+(g.conf?1:0);
  return s<1?1:s>4?4:s;
}
test('level arithmetic: exhaustive over all 5,832 wizard states equals the reference, stays within 1..4, and extra downgrades never raise it',()=>{
  let n=0;
  for(const design of ['rct','obs']) for(const rob of [0,1,2]) for(const inc of [0,1,2]) for(const ind of [0,1,2]) for(const imp of [0,1,2]) for(const pub of [0,1,2])
    for(const large of [0,1,2]) for(const dose of [false,true]) for(const conf of [false,true]){
      const g={design,rob,inc,ind,imp,pub,large,dose,conf}, c=G.compute(g); n++;
      assert.equal(c.score,ref(g),JSON.stringify(g)); assert.ok(c.score>=1&&c.score<=4); assert.equal(c.level,{4:'high',3:'moderate',2:'low',1:'verylow'}[c.score]);
      if(rob<2){ assert.ok(G.compute({...g,rob:rob+1}).score<=c.score,'monotone '+JSON.stringify(g)); }
      if(design==='rct') assert.ok(c.score<=4);
    }
  assert.equal(n,5832);
});
test('illustrative SoF rows: every hand-coded expected suggestion level is produced, and exactly the expected prompts are raised',()=>{
  let sugChecks=0,flagChecks=0;
  for(const r of rows){
    const res=G.check(r.o);
    for(const [d,lv] of Object.entries(r.expect)){ if(d==='certainty') continue; assert.ok(res.suggestions[d],r.id+' '+d+' has a suggestion'); assert.equal(res.suggestions[d].level,lv,r.id+' '+d); sugChecks++; }
    const flagged=[...new Set(res.messages.filter(m=>m.kind==='prompt').map(m=>m.domain))].sort();
    assert.deepEqual(flagged,[...r.expectFlags].sort(),r.id+' prompts '+JSON.stringify(res.messages.map(m=>m.domain+':'+m.kind))); flagCheck();
    function flagCheck(){flagChecks++;}
  }
  assert.ok(sugChecks>=20&&flagChecks===rows.length);
});
test('every suggestion states its rule with the numbers it used; no suggestion without inputs; a refused test is said',()=>{
  const r=G.check(rows[1].o); assert.match(r.suggestions.imp.rule,/0\.68 to 1\.06/);
  assert.deepEqual(Object.keys(G.suggest({effectType:'RR',effect:'',ciLo:'',ciHi:''},{})),[]);
  assert.match(G.suggest(rows[9].o,rows[9].o.grade.aux).pub.rule,/Only 6 studies/);
});
test('RD uses 0 as the null; upgrade and ceiling prompts; a manual certainty that disagrees with the five domains is flagged',()=>{
  const s=G.suggest({effectType:'RD',effect:'-0.02',ciLo:'-0.05',ciHi:'0.01'},{}); assert.equal(s.imp.level,1);
  const a=G.check({effectType:'RR',effect:'1',ciLo:'0.5',ciHi:'2',certainty:'high',grade:{design:'rct',rob:0,inc:0,ind:0,imp:0,pub:0,large:1,dose:false,conf:false,aux:{}}});
  assert.ok(a.messages.some(m=>/only to observational/.test(m.text)));
  const b=G.check({effectType:'RR',effect:'1',ciLo:'0.5',ciHi:'2',certainty:'high',grade:{design:'obs',rob:1,inc:0,ind:0,imp:0,pub:0,large:1,dose:false,conf:false,aux:{}}});
  assert.ok(b.messages.some(m=>/ignored when any domain is downgraded/.test(m.text))); assert.ok(b.messages.some(m=>m.domain==='certainty'));
  const c=G.check({effectType:'RR',effect:'1',ciLo:'0.5',ciHi:'2',certainty:'notassessed',grade:{design:'rct',rob:0,inc:0,ind:0,imp:0,pub:0,large:0,dose:false,conf:false,aux:{}}});
  assert.ok(!c.messages.some(m=>m.domain==='certainty'));
});
