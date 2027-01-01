import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const E=require('../../../../shared/etd-core.js');
const G=require('../../../../shared/guideline-core.js');
const etd=(o={})=>{const s=E.blank(); s.title='Q title'; s.population='Adults'; s.intervention='Drug A'; s.comparator='Placebo';
  s.outcomes=[{outcome:'Stroke',kind:'harm',effectType:'RR',effect:'0.8',ciLo:'0.7',ciHi:'0.9',baseline:'100',importance:'8'}];
  s.criteria.certainty.judgement='moderate'; s.rec.type='cond_for'; s.rec.rationale='r'; s.refs=[{text:'Smith 2020'}]; return Object.assign(s,o);};
const etdLike=()=>etd();
const mk=()=>{const g=G.blank(); g.title='Guide'; G.addQuestion(g,etd()); G.addQuestion(g,etd({title:'Second'})); return g;};

test('questions: only etd-v1 files are taken, text only, ids count up', () => {
  const g=G.blank(); assert.equal(G.addQuestion(g,{}).ok,false); assert.equal(G.addQuestion(g,null).ok,false); assert.equal(G.addQuestion(g,{_schema:'other'}).ok,false);
  const r=G.addQuestion(g,etd()); assert.equal(r.id,'Q1'); assert.equal(G.addQuestion(g,etd()).id,'Q2');
  const q=g.questions[0]; assert.equal(q.certainty,'Moderate'); assert.match(q.outcomes[0],/20 fewer per 1,000.*rated 8 of 9/); assert.ok(q.plain.length>=1); assert.equal(q.refs.length,1);
  const hostile=etd({title:{toString:null},outcomes:[null,5,{outcome:{x:1}}],refs:[null,{text:5}],criteria:{certainty:{judgement:'__proto__'}}}); assert.equal(G.addQuestion(g,hostile).ok,true);
});
test('several recommendations per question, one recommendation over several questions', () => {
  const g=mk(); const a=G.addRec(g,{type:'cond_for',text:'A',questionIds:['Q1','Q2']}), b=G.addRec(g,{type:'cond_for',text:'B',questionIds:['Q1']});
  assert.equal(a.id,'R1'); assert.equal(b.id,'R2'); assert.deepEqual(G.check(g).filter(c=>c.level==='warn'),[]);
  g.recs.splice(0,1); const c=G.addRec(g); assert.equal(c.id,'R3');
});
test('checks: no text/type/link, strong with low certainty, differs from panel, gps with question, unlinked question', () => {
  const g=mk(); G.addRec(g,{type:'',text:'',questionIds:[]}); let t=G.check(g).map(c=>c.text).join('|');
  assert.match(t,/R1 has no text/); assert.match(t,/R1 has no type/); assert.match(t,/Q2 \(Second\) has no recommendation/);
  g.recs[0].type='strong_for'; g.recs[0].text='x'; g.recs[0].questionIds=['Q1']; t=G.check(g).map(c=>c.text).join('|'); assert.match(t,/panel's choice on Q1 was/);
  g.questions[0].certainty='Low'; assert.match(G.check(g).map(c=>c.text).join('|'),/strong while a linked question has low/);
  g.recs[0].type='gps'; assert.match(G.check(g).map(c=>c.text).join('|'),/good practice statement but a question was asked/);
  g.recs[0].type='cond_for'; g.recs[0].questionIds=[]; assert.match(G.check(g).map(c=>c.text).join('|'),/not linked to a question/);
});
test('vote form: self-contained, escapes text, no network, ids safe', () => {
  const g=mk(); G.addRec(g,{type:'cond_for',text:'<img src=x onerror=alert(1)> "q" </script>',questionIds:['Q1']}); g.title='T</script><b>';
  const h=G.voteFormHtml(g); assert.doesNotMatch(h,/<img src=x/); assert.doesNotMatch(h,/<b>/); assert.match(h,/default-src 'none'/); assert.doesNotMatch(h,/https?:\/\//);
  assert.equal((h.match(/<\/script>/g)||[]).length,1);
});
test('votes: merged by known ids only, bad names and shapes refused, tally ignores abstentions for agreement', () => {
  const g=mk(); G.addRec(g,{type:'cond_for',text:'A',questionIds:['Q1']}); const of=G.mark(g.recs[0],g.gid), f=(m,v)=>{ Object.values(v).forEach(x=>{x.of=of;}); return {_schema:'guideline-votes-v1',member:m,votes:v}; };
  assert.equal(G.mergeVotes(g,{}).taken,0); assert.match(G.mergeVotes(g,f('__proto__',{R1:{vote:'agree'}})).why,/cannot be used/); assert.match(G.mergeVotes(g,{_schema:'guideline-votes-v1',member:'A',votes:[]}).why,/no votes/);
  assert.equal(G.mergeVotes(g,f('Ann',{R1:{vote:'agree'},R9:{vote:'agree'},R1x:{vote:'agree'}})).taken,1);
  G.mergeVotes(g,f('Bo',{R1:{vote:'disagree',comment:'c'}})); G.mergeVotes(g,f('Cy',{R1:{vote:'abstain'}})); G.mergeVotes(g,f('Di',{R1:{vote:'maybe'}}));
  const t=G.voteTally(g,'R1'); assert.deepEqual([t.agree,t.disagree,t.abstain,t.n,t.agreed],[1,1,1,2,false]);
  G.mergeVotes(g,f('Ann',{R1:{vote:'disagree'}})); assert.equal(G.voteTally(g,'R1').disagree,2); // a second file replaces that member's votes
});
test('network table: absolute effects, point decimals only, bad lines skipped', () => {
  const p=G.parseNma('# c\nTreatment,Effect,Lo,Hi\nA,0.8,0.7,0.9,Low\nB,1.2,0.5,2.6,high,2\nbad line\nC,0,1'); assert.equal(p.rows.length,2); assert.equal(p.skipped,2); assert.equal(p.rows[0].certainty,'low');
  const t=G.nmaTable({effectType:'RR',baseline:'100',rows:p.rows}); assert.match(t[0].abs,/^20 fewer per 1,000/); assert.doesNotMatch(t[0].abs,/say whether/); assert.match(t[1].abs,/includes no effect/);
  assert.equal(G.nmaTable({effectType:'',baseline:'100',rows:p.rows})[0].abs,''); assert.equal(G.nmaTable({effectType:'RR',baseline:'100',rows:[{treatment:'D',effect:'0,8',lo:'0.7',hi:'0.9'}]})[0].abs,'');
});
test('published view and Markdown: escaped, offline (no external addresses), recommendations link to questions', () => {
  const g=mk(); g.title='<script>x</script>'; G.addRec(g,{type:'cond_for',text:'Use <b>A</b> | now',questionIds:['Q1']}); g.recs[0].notes='n';
  const h=G.publishedHtml(g), m=G.toMarkdown(g); assert.doesNotMatch(h,/<script>x|<b>A/); assert.match(h,/href="#Q1"/); assert.doesNotMatch(h,/(src|href)="https?:/); assert.match(h,/default-src 'none'/);
  assert.doesNotMatch(m,/<b>/); assert.match(m,/Use &lt;b&gt;A&lt;\/b&gt; \\\| now/);
});
test('feed has no votes or comments; embed snippet needs https', () => {
  const g=mk(); G.addRec(g,{type:'cond_for',text:'A',questionIds:['Q1']}); G.mergeVotes(g,{_schema:'guideline-votes-v1',member:'Ann',votes:{R1:{vote:'agree',comment:'secret',of:G.mark(g.recs[0],g.gid)}}});
  const f=G.toFeed(g); assert.doesNotMatch(JSON.stringify(f),/secret|Ann/); assert.equal(f.recommendations[0].questions[0],'Q1');
  assert.equal(G.embedSnippet('http://x.org/a',''),''); assert.equal(G.embedSnippet('https://x.org/a" onload="x',''),''); assert.match(G.embedSnippet('https://x.org/a.html','T'),/^<iframe src="https:\/\/x\.org\/a\.html"/);
});
test('load: refuses other files, keeps shape, drops bad ids and names', () => {
  assert.equal(G.load({}),null); assert.equal(G.load(null),null);
  const g=mk(); G.addRec(g,{type:'cond_for',text:'A',questionIds:['Q1','bad']}); g.votes={__proto__x:{},Ann:{R1:{vote:'agree'}},Bo:{R1:{vote:'zzz'}}};
  const l=G.load(JSON.parse(JSON.stringify(g))); assert.equal(l.questions.length,2); assert.deepEqual(l.recs[0].questionIds,['Q1']); assert.equal(l.votes.Ann.R1.vote,'agree'); assert.deepEqual(l.votes.Bo,{});
  const evil=JSON.parse('{"_schema":"guideline-v1","questions":[{"id":"Q1","outcomes":[5,{"a":1}]}],"recs":[{"id":"R1","type":"x","text":{"a":1}}],"votes":{"__proto__":{"R1":{"vote":"agree"}}}}'); const e=G.load(evil); assert.equal(e.recs[0].text,''); assert.equal(Object.keys(e.votes).length,0);
});
test('a vote counts only for the wording and type it was given on', () => {
  const g=mk(); G.addRec(g,{type:'cond_for',text:'A',questionIds:['Q1']}); const file=(m,vote)=>({_schema:'guideline-votes-v1',member:m,votes:{R1:{vote,comment:'why',of:G.mark(g.recs[0],g.gid)}}});
  G.mergeVotes(g,file('Ann','agree')); assert.deepEqual(G.voteTally(g,'R1').comments,[{member:'Ann',vote:'agree',text:'why'}]); const old=file('Bo','agree');
  g.recs[0].text='Not A'; let t=G.voteTally(g,'R1'); assert.equal(t.n,0); assert.equal(t.old,1); assert.ok(G.check(g).some(c=>/changed after 1 member/.test(c.text)));
  const r=G.mergeVotes(g,old); assert.equal(r.taken,0); assert.match(r.why,/another wording or type/); assert.equal(g.votes.Bo,undefined);
  G.removeRec(g,'R1'); const n2=G.addRec(g,{type:'gps',text:'Something else'}); assert.equal(n2.id,'R2','a removed number is not used again'); assert.equal(G.voteTally(g,'R1').n,0); assert.equal(g.votes.Ann.R1,undefined,'votes go with the removed recommendation');
});
test('network lines: commas in names need another separator, decimal commas and impossible intervals are skipped; the table is exported', () => {
  const p=G.parseNma('Drug A, 10 mg; 0.8; 0.7; 0.9; low\nB, 0,8, 0,7, 0,9\nDrug C, 5 mg, 0.8, 0.7, 0.9\nD\t1.2\t1.3\t1.5\nE, 0.5, 0.4, 0.6, lowish'); assert.deepEqual(p.rows.map(r=>r.treatment),['Drug A, 10 mg']); assert.equal(p.skipped,4);
  const g=mk(); g.nma={rows:p.rows,reference:'<i>P</i>',effectType:'RR',baseline:'100',outcome:'Stroke'}; const m=G.toMarkdown(g), h=G.publishedHtml(g);
  assert.match(m,/## Network table: Stroke \(RR\)/); assert.match(m,/\| Drug A, 10 mg vs &lt;i&gt;P/); assert.match(h,/20 fewer per 1,000/); assert.doesNotMatch(h,/<i>P/); assert.match(h,/Q1 \[R1\]: Smith 2020/);
});


test('Codex round 3 (guideline): votes are bound to this guideline, an empty file wipes nothing, large ids and hostile objects survive load, markdown cannot embed images', () => {
  const g=mk(); G.addRec(g,{type:'cond_for',text:'A',questionIds:['Q1']}); const of=G.mark(g.recs[0],g.gid);
  G.mergeVotes(g,{_schema:'guideline-votes-v1',member:'Ann',votes:{R1:{vote:'agree',of}}}); assert.equal(G.voteTally(g,'R1').agree,1);
  const other=G.blank(); other.questions=g.questions; G.addRec(other,{type:'cond_for',text:'A',questionIds:['Q1']}); assert.notEqual(other.gid,g.gid);
  assert.equal(G.mergeVotes(other,{_schema:'guideline-votes-v1',member:'Ann',votes:{R1:{vote:'agree',of}}}).taken,0,'a ballot for another guideline is not counted');
  assert.equal(G.mergeVotes(g,{_schema:'guideline-votes-v1',member:'Ann',votes:{}}).taken,0); assert.equal(G.voteTally(g,'R1').agree,1);
  const big=G.blank(); big.recs=[{id:'R1000',type:'gps',text:'x',notes:'',questionIds:[]}]; big.nextRec=1001; const l=G.load(JSON.parse(JSON.stringify(big))); assert.equal(l.recs.length,1); assert.equal(G.addRec(l,{text:'y'}).id,'R1001');
  const q=etdLike(); q.living={generated:{toString:null},newPublications:{valueOf:null},verdict:'x'}; assert.equal(G.addQuestion(G.blank(),q).ok,true);
  assert.doesNotThrow(()=>G.load({_schema:'guideline-v1',threshold:{valueOf:null,toString:null},gid:{toString:null}}));
  const md=G.toMarkdown((()=>{const h=mk(); G.addRec(h,{type:'gps',text:'![x](https://example.org/pixel) [a](https://b.org)'}); return h;})()); assert.doesNotMatch(md,/!\[x\]\(/); assert.doesNotMatch(md,/[^\\]\]\(https/);
  const links=G.blank(); G.addQuestion(links,etdLike()); const r=G.addRec(links,{text:'t',questionIds:Array.from({length:60},(_,i)=>'Q'+(i+1))}); assert.equal(G.load(JSON.parse(JSON.stringify(links))).recs[0].questionIds.length,60);
});
test('a recommendation is never given a number that a saved file would lose', () => {
  const g=G.load({_schema:'guideline-v1',recs:[{id:'R9998',text:'a',type:'gps'}]}); assert.equal(G.addRec(g,{text:'b'}).id,'R9999'); assert.equal(G.addRec(g,{text:'c'}),null);
  assert.deepEqual(G.load(JSON.parse(JSON.stringify(g))).recs.map(r=>r.id),['R9998','R9999']); assert.equal(G.load({_schema:'guideline-v1',nextRec:5e5}).nextRec,1);
});
