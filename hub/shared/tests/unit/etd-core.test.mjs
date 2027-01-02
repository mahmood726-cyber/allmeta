import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const E=require('../../../../shared/etd-core.js');
const near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<t,`${a} vs ${b}`);
const st=(j)=>{const s=E.blank(); Object.keys(j).forEach(k=>{s.criteria[k].judgement=j[k];}); return s;};

test('there are 12 criteria with unique ids and every option has a label',()=>{
  assert.equal(E.CRITERIA.length,12);
  assert.equal(new Set(E.CRITERIA.map(c=>c.id)).size,12);
  E.CRITERIA.forEach(c=>c.options.forEach(o=>assert.ok(o.label&&o.v)));
});
test('absolute effects: RR, OR and HR against hand calculation',()=>{
  let a=E.absolute('RR',0.8,0.7,0.9,100); assert.equal(a.diff,-20); assert.equal(a.diffLo,-30); assert.equal(a.diffHi,-10);
  a=E.absolute('OR',0.5,0.3,0.9,200); // odds .25*.5=.125 -> risk .11111 ; diff -88.889
  near(a.diff,-88.9,1e-9);
  a=E.absolute('HR',0.8,0.6,1.1,100); near(a.diff,Math.round((1-Math.pow(0.9,0.8)-0.1)*1e4)/10,1e-9);
  assert.equal(a.crosses,true);
});
test('absolute effects: refuses missing, impossible or reversed input',()=>{
  assert.equal(E.absolute('RR',0.8,0.7,0.9,0),null);
  assert.equal(E.absolute('RR',0.8,0.7,0.9,1000),null);
  assert.equal(E.absolute('RR',0.8,0.9,0.7,100),null);
  assert.equal(E.absolute('RD',0.8,0.7,0.9,100),null);
  assert.equal(E.absolute('RR','x',0.7,0.9,100),null);
  assert.equal(E.absolute('RR',0.8,0,0.9,100),null);
});
test('a harmful outcome with fewer events reads as desirable; more events as undesirable',()=>{
  const base={effectType:'RR',effect:0.8,ciLo:0.7,ciHi:0.9,baseline:100,outcome:'Stroke'};
  assert.match(E.outcomeLine({...base,kind:'harm'}),/20 fewer per 1,000.*desirable effect/);
  assert.match(E.outcomeLine({...base,kind:'benefit'}),/20 fewer per 1,000.*undesirable effect/);
  assert.match(E.outcomeLine({...base,effect:1.2,ciLo:1.1,ciHi:1.3,kind:'harm'}),/more per 1,000.*undesirable effect/);
});
test('an interval that includes no effect is never worded as no difference',()=>{
  const l=E.outcomeLine({outcome:'X',effectType:'RR',effect:0.9,ciLo:0.7,ciHi:1.2,baseline:100,kind:'benefit'});
  assert.match(l,/includes no effect/); assert.match(l,/benefit and a harm/); assert.match(l,/^X: 10 fewer per 1,000 \(95% CI 30 fewer to 20 more; from 100/); assert.doesNotMatch(l,/little or no difference|no difference\b(?!' is not)/);
});
test('tally: counts, tie, agreement level, ignores unknown answers',()=>{
  const v={a:{balance:'fi'},b:{balance:'fi'},c:{balance:'pfi'},d:{balance:'bogus'}};
  let t=E.tally(v,'balance',0.7); assert.equal(t.n,3); assert.equal(t.lead,'fi'); near(t.share,2/3); assert.equal(t.agreed,false);
  t=E.tally(v,'balance',0.6); assert.equal(t.agreed,true);
  t=E.tally({a:{balance:'fi'},b:{balance:'fc'}},'balance',0.5); assert.equal(t.tie,true); assert.equal(t.agreed,false);
  assert.equal(E.tally({},'balance',0.7).agreed,false);
});
test('suggest: nothing until balance is judged; none for varies, dk; either for neither',()=>{
  assert.equal(E.suggest(E.blank()).rec,'');
  ['varies','dk'].forEach(b=>assert.equal(E.suggest(st({balance:b})).rec,''));
  assert.equal(E.suggest(st({balance:'neither'})).rec,'cond_either');
});
test('suggest: strong needs clear balance, moderate+ certainty, nothing pointing the other way',()=>{
  assert.equal(E.suggest(st({balance:'fi',certainty:'high'})).rec,'strong_for');
  assert.equal(E.suggest(st({balance:'fi',certainty:'low'})).rec,'cond_for');
  assert.equal(E.suggest(st({balance:'pfi',certainty:'high'})).rec,'cond_for');
  assert.equal(E.suggest(st({balance:'fc',certainty:'moderate'})).rec,'strong_against');
  assert.equal(E.suggest(st({balance:'pfc',certainty:'high'})).rec,'cond_against');
  const s=st({balance:'fi',certainty:'high',costeff:'fc'}); assert.equal(E.suggest(s).rec,'cond_for'); assert.match(E.suggest(s).rule,/cost-effectiveness points the other way/);
  assert.equal(E.suggest(st({balance:'fi',certainty:'high',feasible:'no'})).rec,'cond_for');
});
test('check: strong with low certainty needs a reason; goes away when given',()=>{
  const s=st({balance:'fi',certainty:'low'}); s.rec.type='strong_for';
  assert.ok(E.check(s).some(c=>c.level==='warn'&&/paradigmatic/.test(c.text)));
  s.rec.paradigmatic='Life-threatening, no alternative.'; assert.ok(!E.check(s).some(c=>/paradigmatic/.test(c.text)));
});
test('check: recommendation against the balance, empty record, dont know',()=>{
  assert.ok(E.check(E.blank()).some(c=>/No recommendation chosen/.test(c.text)));
  const s=st({balance:'fc',problem:'dk'}); s.rec.type='cond_for';
  const ck=E.check(s); assert.ok(ck.some(c=>c.level==='warn'&&/against the balance/.test(c.text))); assert.ok(ck.some(c=>/Don't know/.test(c.text)));
  s.rec.rationale='Reason.'; assert.ok(!E.check(s).some(c=>/against the balance/.test(c.text)));
});
test('check: panel votes below the agreement level are flagged',()=>{
  const s=st({balance:'fi'}); s.rec.type='cond_for'; s.votes={a:{balance:'fi'},b:{balance:'fc'},c:{balance:'fi'}}; s.threshold=0.8;
  assert.ok(E.check(s).some(c=>/below the agreement level/.test(c.text)));
});
test('wording: strong recommends, conditional suggests, none, and empty',()=>{
  const s=st({certainty:'moderate'}); s.intervention='Drug A'; s.comparator='placebo'; s.population='adults with X';
  assert.equal(E.wording(s),'');
  s.rec.type='strong_for'; assert.equal(E.wording(s),'The panel recommends Drug A rather than placebo for adults with X (strong recommendation; certainty of the evidence: moderate).');
  s.rec.type='cond_against'; assert.match(E.wording(s),/suggests against Drug A compared with placebo for adults/);
  s.rec.type='cond_either'; assert.match(E.wording(s),/suggests either Drug A or placebo for adults with X \(conditional/);
  s.rec.type='none'; assert.match(E.wording(s),/makes no recommendation on Drug A.*for adults with X\.$/);
});
test('fromSof copies facts and offers certainty only when it is a real rating',()=>{
  const snap={outcomes:[{outcome:'Death',effectType:'RR',effect:'0.8',ciLo:'0.7',ciHi:'0.9',participants:'1000',studies:'5',certainty:'moderate'},{outcome:'B',certainty:'notassessed'}]};
  let r=E.fromSof(snap,0); assert.equal(r.certainty,'moderate'); assert.match(r.evidence,/RR 0.8 \(95% CI 0.7 to 0.9\)/); assert.deepEqual(r.outcomes,['Death','B']);
  assert.equal(E.fromSof(snap,1).certainty,null); assert.equal(E.fromSof({},0).evidence,'');
});
test('fromHta copies only fields present; missing cost-effectiveness fields give empty text',()=>{
  assert.equal(E.fromHta({}).evidence,''); assert.equal(E.fromHta(null).evidence,'');
  const r=E.fromHta({icer_per_qaly:15000,prob_ce_20k:0.62,budget_impact_year1:1200000,nice_reference_case_flags:['no discounting']});
  assert.match(r.evidence,/ICER 15000 per QALY/); assert.match(r.evidence,/probability cost-effective 62% at 20,000/); assert.match(r.evidence,/reference-case flags: no discounting/); assert.match(r.resources,/1200000/);
  assert.doesNotMatch(r.evidence,/NaN|undefined|null/);
});
test('merge: takes known answers only and refuses prototype-style names',()=>{
  let r=E.merge({},'Ann',{balance:'fi',problem:'bogus',nope:'yes'}); assert.equal(r.taken,1); assert.deepEqual(r.votes.Ann,{balance:'fi'});
  r=E.merge(r.votes,'__proto__',{balance:'fi'}); assert.equal(r.taken,0); assert.equal(({}).balance,undefined);
  r=E.merge(r.votes,'Ann',{balance:'fc'}); assert.equal(r.votes.Ann.balance,'fc');
});
test('pasted HTML is escaped in the HTML export and the pipe is neutralised in Markdown',()=>{
  const s=E.blank(); s.title='<img src=x onerror=alert(1)>'; s.criteria.problem.evidence='a|b <script>x</script>'; s.rec.rationale='<b>r</b>';
  s.outcomes=[{outcome:'<i>o</i>',effectType:'RR',effect:'0.8',ciLo:'0.7',ciHi:'0.9',baseline:'100',kind:'harm'}];
  const h=E.toHtml(s); assert.doesNotMatch(h,/<img|<script|<b>|<i>/); assert.match(h,/&lt;img/);
  const m=E.toMarkdown(s); assert.match(m,/a\\\|b/);
});
test('exports carry the draft notice and leave an unchosen recommendation unchosen',()=>{
  const m=E.toMarkdown(E.blank()); assert.match(m,/The panel decides/); assert.match(m,/Not yet chosen by the panel/);
});
test('absolute effects: a decimal comma or an estimate outside its interval is refused, never misread',()=>{
  assert.equal(E.absolute('RR','0,75','0,60','0,94',100),null); assert.equal(E.absolute('RR',0,0.7,0.9,100),null);
  assert.equal(E.absolute('RR',1.8,0.7,0.9,100),null); assert.equal(E.absolute('RR','0.8 or so',0.7,0.9,100),null);
  assert.equal(E.absolute('RR',0.8,0.7,0.9,70).baseline,70); assert.equal(E.absolute('OR',0.8,0.7,0.9,'1,000'),null);
});
test('an outcome not yet marked good or bad is not called desirable; a capped risk is said',()=>{
  const b={outcome:'Death',effectType:'RR',effect:'0.8',ciLo:'0.7',ciHi:'0.9',baseline:'100'};
  assert.doesNotMatch(E.outcomeLine(b),/desirable/); assert.match(E.outcomeLine(b),/good or bad/);
  assert.match(E.outcomeLine({...b,effect:'2',ciLo:'1.5',ciHi:'3',baseline:'600',kind:'harm'}),/above 1,000 per 1,000/);
});
test('suggest: low acceptability weakens a recommendation for, not one against',()=>{
  assert.equal(E.suggest(st({balance:'fc',certainty:'high',accept:'no'})).rec,'strong_against');
  assert.equal(E.suggest(st({balance:'fi',certainty:'high',accept:'no'})).rec,'cond_for');
});
test('fromHta: dominance is said from the increments, not from a negative ICER',()=>{
  assert.match(E.fromHta({icer_per_qaly:-5000,incremental_cost:-500,incremental_qaly:0.1}).evidence,/dominates/);
  assert.match(E.fromHta({icer_per_qaly:-5000,incremental_cost:500,incremental_qaly:-0.1}).evidence,/is dominated/);
  assert.match(E.fromHta({icer_per_qaly:5000,incremental_cost:-500,incremental_qaly:-0.1}).evidence,/saved per QALY lost/);
  assert.match(E.fromHta({icer_per_qaly:-5000}).evidence,/negative/);
});
test('member names that clash with inherited properties are refused and nothing is polluted',()=>{
  ['__proto__','constructor','toString','hasOwnProperty',''].forEach(n=>{assert.equal(E.badName(n),true); const r=E.merge({},n,{balance:'fi'}); assert.equal(r.taken,0);});
  assert.equal(E.badName('Ann'),false); assert.equal(({}).balance,undefined);
});
test('an interval that ends at no effect is worded as touching it, not as a harm and a benefit',()=>{
  const l=E.outcomeLine({outcome:'X',effectType:'RR',effect:0.8,ciLo:0.5,ciHi:1,baseline:100,kind:'harm'});
  assert.match(l,/ends at no effect/); assert.doesNotMatch(l,/both a benefit and a harm/);
});
test('vote disagreement is reported even before a recommendation is chosen',()=>{
  const s=E.blank(); s.votes={a:{balance:'fi'},b:{balance:'fc'}}; s.threshold=0.8;
  assert.ok(E.check(s).some(c=>/below the agreement level/.test(c.text)));
});
test('markdown export neutralises raw HTML and table pipes without changing the text',()=>{
  const s=E.blank(); s.title='<img src=x onerror=1>'; s.criteria.problem.evidence='a|b'; const m=E.toMarkdown(s);
  assert.doesNotMatch(m,/<img/); assert.match(m,/&lt;img/); assert.match(m,/a\\\|b/);
});
test('recommending against is not weakened by low acceptability or feasibility',()=>{
  assert.equal(E.suggest(st({balance:'fc',certainty:'high',accept:'no',feasible:'no'})).rec,'strong_against');
});
test('an outcome whose ratio type is not chosen is not worked out as a risk ratio',()=>{
  const x={outcome:'X',effect:'0.8',ciLo:'0.7',ciHi:'0.9',baseline:'100',kind:'harm'};
  assert.match(E.outcomeLine({...x,effectType:''}),/not computed/); assert.match(E.outcomeLine(x),/not computed/);
});
test('NICE check: discount rate 3.5 passes, 1.5 and others are flagged, fraction accepted, missing is not recorded',()=>{
  const ok=E.niceCheck({discount_rate:3.5,horizon_years:40,model_type:'markov',prob_ce_25k:.6,nmb_at_25k:1},'NHS and PSS'); assert.deepEqual(ok,[]);
  assert.equal(E.niceCheck({discount_rate:0.035,horizon_years:40,model_type:'m',prob_ce_25k:.6,nmb_at_25k:1}).length,0);
  assert.ok(E.niceCheck({discount_rate:1.5}).some(c=>/1.5% discounting is allowed only/.test(c.text)));
  assert.ok(E.niceCheck({discount_rate:5}).some(c=>c.level==='warn'&&/not 3.5%/.test(c.text)));
  assert.ok(E.niceCheck({icer_per_qaly:1}).some(c=>/discount rate is not recorded/.test(c.text)));
  assert.deepEqual(E.niceCheck({}),[]); assert.deepEqual(E.niceCheck(null),[]);
  assert.ok(E.niceCheck({discount_rate:3.5},'societal').some(c=>/NHS and personal social services/.test(c.text)));
});
test('GRADE prompts: resources certainty, missing cost numbers, thresholds',()=>{
  let s=st({costeff:'pfi'}); assert.ok(E.gradePrompts(s).some(c=>/certainty of the evidence on resources is not judged/.test(c.text)));
  assert.ok(E.gradePrompts(s).some(c=>/no numbers are recorded/.test(c.text)));
  s=st({desirable:'moderate'}); assert.ok(E.gradePrompts(s).some(c=>/Guidance 42/.test(c.text)));
  s.thresholds='Calculated from utilities'; assert.ok(!E.gradePrompts(s).some(c=>/Guidance 42/.test(c.text)));
  assert.deepEqual(E.gradePrompts(E.blank()),[]);
});
test('check() carries the NICE and GRADE prompts even before a recommendation is chosen; appraisal prompt and export',()=>{
  const s=st({costeff:'fi'}); s.hta={icer_per_qaly:1000};
  const ck=E.check(s); assert.ok(ck.some(c=>/No recommendation chosen/.test(c.text))); assert.ok(ck.some(c=>/NICE reference case/.test(c.text)));
  s.appraisal={scope:'yes',stake:'partly',indep:'no'}; assert.ok(E.check(s).some(c=>/Guideline self-check, to improve: .*Stakeholder involvement \(partly\).*Editorial independence \(no\)/.test(c.text)));
  s.thresholds='<b>x</b>'; assert.doesNotMatch(E.toHtml(s),/<b>x/); assert.match(E.toMarkdown(s),/no score/); assert.match(E.toMarkdown(s),/&lt;b&gt;x/);
});
test('panel check: voters without a declaration, declared interests without a management note',()=>{
  const s=E.blank(); s.votes={Ann:{balance:'fi'},Bob:{balance:'fi'}}; s.coi=[{member:'Ann',status:'none'}];
  assert.ok(E.panelCheck(s).some(c=>/No competing-interest declaration recorded for: Bob/.test(c.text)));
  s.coi.push({member:'Bob',status:'has',detail:'Consulting for sponsor',managed:''});
  assert.ok(E.panelCheck(s).some(c=>c.level==='warn'&&/Bob/.test(c.text))); s.coi[1].managed='Abstained on balance and cost-effectiveness';
  assert.deepEqual(E.panelCheck(s),[]); assert.deepEqual(E.panelCheck(E.blank()),[]);
});
test('panel record is exported and escaped',()=>{
  const s=E.blank(); s.coi=[{member:'<b>A</b>',status:'has',detail:'<i>x</i>|y',managed:'z'}]; s.comments=[{who:'W',about:'Equity',text:'<script>1</script>',date:'2026-12-31'}];
  const h=E.toHtml(s); assert.doesNotMatch(h,/<b>A|<i>x|<script/); const m=E.toMarkdown(s); assert.doesNotMatch(m,/<b>|<script/); assert.match(m,/Comment log/); assert.match(m,/Competing interests/);
});
test('evidence watch: reads an EvidenceOS report, rejects other JSON, warns on new items, stays quiet-but-honest on none',()=>{
  const rep={schema:'evidenceos.report.v0.1',generated_at:'2026-05-14',topic:'finerenone',summary:{new_publications_since_anchor:1,new_trial_updates_since_anchor:69,verdict:'Update watch triggered'}};
  const l=E.fromEvidenceOs(rep); assert.equal(l.newPublications,1); assert.equal(l.newTrialUpdates,69); assert.equal(l.generated,'2026-05-14');
  assert.equal(E.fromEvidenceOs({}),null); assert.equal(E.fromEvidenceOs(null),null); assert.equal(E.fromEvidenceOs({schema:'other',summary:{}}),null);
  const s=E.blank(); s.living=l; const c=E.check(s).find(x=>/Evidence watch/.test(x.text)); assert.equal(c.level,'warn'); assert.match(c.text,/anchor date may differ/);
  s.living=E.fromEvidenceOs({...rep,summary:{new_publications_since_anchor:0,new_trial_updates_since_anchor:0}}); const z=E.check(s).find(x=>/Evidence watch/.test(x.text)); assert.equal(z.level,'note'); assert.match(z.text,/does not show the search was complete/);
  s.living=E.fromEvidenceOs({...rep,summary:{new_publications_since_anchor:'x'}}); assert.match(E.check(s).find(x=>/Evidence watch|usable counts/.test(x.text)).text,/usable counts/);
  assert.doesNotMatch(E.toHtml(Object.assign(E.blank(),{living:E.fromEvidenceOs({...rep,topic:'<b>t</b>'})})),/<b>t/);
});
test('NICE 2026 thresholds: 25k/35k results count as recorded; fromHta prints them; old 20k/30k still read',()=>{
  const full={discount_rate:3.5,horizon_years:40,model_type:'m'};
  assert.deepEqual(E.niceCheck({...full,prob_ce_25k:.5,nmb_at_35k:10}),[]);
  assert.match(E.niceCheck({...full,prob_ce_20k:.5,nmb_at_30k:10}).map(c=>c.text).join(' '),/^The results are recorded at 20,000 or 30,000 per QALY only/);
  const t=E.niceCheck(full).map(c=>c.text).join(' '); assert.match(t,/25,000 to 35,000 per QALY from 2026/);
  const r=E.fromHta({prob_ce_25k:0.5,prob_ce_35k:0.7,nmb_at_25k:100,nmb_at_35k:300});
  assert.match(r.evidence,/net monetary benefit 100 at 25,000 per QALY/); assert.match(r.evidence,/probability cost-effective 70% at 35,000/);
});
test('evidence watch: a missing or invalid count is never read as zero; only two explicit zeros give the quiet note',()=>{
  const mk=(sum)=>E.fromEvidenceOs({schema:'evidenceos.report.v1',summary:sum});
  const s=E.blank(); const txt=()=>E.check(s).filter(c=>/Evidence watch|usable counts/.test(c.text)).map(c=>c.text).join(' ');
  s.living=mk({new_publications_since_anchor:0}); assert.match(txt(),/one count is missing, so no all-clear/); assert.doesNotMatch(txt(),/no new publications or trial updates/);
  s.living=mk({new_publications_since_anchor:-3,new_trial_updates_since_anchor:'x'}); assert.match(txt(),/no usable counts/);
  s.living=mk({new_publications_since_anchor:2}); assert.match(txt(),/2 new publication.*unknown number of new trial record/);
  s.living=mk({new_publications_since_anchor:0,new_trial_updates_since_anchor:0}); assert.match(txt(),/no new publications or trial updates/);
  assert.equal(E.fromEvidenceOs({schema:['evidenceos.report.v0.1'],summary:{}}),null); assert.equal(E.fromEvidenceOs({schema:'evidenceos.report.v1',summary:[]}),null);
});
test('discount rate unit: 0.035 and 3.5 are the same; 0.5 is flagged as ambiguous, not read as 50%',()=>{
  const base={horizon_years:40,model_type:'m',prob_ce_25k:.5,nmb_at_25k:1};
  assert.deepEqual(E.niceCheck({...base,discount_rate:0.035}),[]); assert.deepEqual(E.niceCheck({...base,discount_rate:3.5}),[]);
  const t=E.niceCheck({...base,discount_rate:0.5}); assert.equal(t.length,1); assert.match(t[0].text,/fraction or a percent/);
  assert.ok(E.niceCheck({...base,discount_rate:1}).some(c=>c.level==='warn'&&/1%/.test(c.text)));
});
test('the thresholds prompt follows magnitude judgements only, not "Don\'t know"',()=>{
  assert.deepEqual(E.gradePrompts(st({desirable:'dk'})),[]); assert.deepEqual(E.gradePrompts(st({undesirable:'varies'})),[]);
  assert.ok(E.gradePrompts(st({undesirable:'small'})).some(c=>/Guidance 42/.test(c.text)));
});
test('str never throws on odd input',()=>{
  const bad={toString:null}; const o=E.fromSof({outcomes:[{outcome:bad,effect:bad,certainty:bad}]},0); assert.equal(o.certainty,null);
  const s=E.blank(); s.title=bad; assert.doesNotThrow(()=>E.toMarkdown(s)); assert.doesNotThrow(()=>E.toHtml(s));
});
test('HTA findings travel with the result: example inputs and a different QALY discount rate are said; only NHS and PSS count as the reference perspective',()=>{
  const full={discount_rate:0.035,horizon_years:40,model_type:'m',prob_ce_25k:.5,nmb_at_35k:10};
  const k=E.keepHta({...full,incremental_cost:null,extra:{a:1},junk:3,nice_reference_case_flags:['placeholder_inputs_unchanged','reference_case_discount_departs',5]});
  assert.deepEqual(k,{...full,nice_reference_case_flags:['placeholder_inputs_unchanged','reference_case_discount_departs']});
  const t=E.niceCheck(k); assert.equal(t.length,2); assert.ok(t.every(c=>c.level==='warn')); assert.match(t[0].text,/example inputs, unchanged/); assert.match(t[1].text,/not both discounted at 3.5%/);
  assert.deepEqual(E.keepHta(null),{}); assert.deepEqual(E.keepHta([1]),{});
  for(const p of ['NHS','NHS and PSS','UK National Health Service','personal social services']) assert.deepEqual(E.niceCheck(full,p),[],p);
  for(const p of ['US private payer','health system','societal']) assert.equal(E.niceCheck(full,p).length,1,p);
});
test('pooled results: ratios become rows, other scales and an unnamed ratio become text, loading again updates and keeps the panel entries',()=>{
  const P=(o)=>({pointEstimate:0.7834567,ciLo:0.6512345,ciHi:0.9423456,scale:'ratio',measure:'RR',k:7,label:'Death',...o});
  const a=E.fromPooled([P(),P({measure:undefined,label:'X'}),P({scale:'linear',measure:'MD',pointEstimate:-1.23456,ciLo:-2,ciHi:-0.5,label:'Pain',k:1}),P({pointEstimate:null})],[]);
  assert.deepEqual(a.outcomes,[{outcome:'Death',kind:'',effectType:'RR',effect:'0.7835',ciLo:'0.6512',ciHi:'0.9423',baseline:''}]);
  assert.equal(a.left,1); assert.match(a.texts[0],/^X: ratio, type not stated, 0\.7835/); assert.match(a.texts[1],/^Pain: MD -1\.235 \(CI -2 to -0\.5; level not passed on\), 1 study\./);
  a.outcomes[0].kind='harm'; a.outcomes[0].baseline='100';
  const b=E.fromPooled([P({pointEstimate:0.8}),P({measure:'OR'})],a.outcomes);
  assert.equal(b.updated,1); assert.equal(b.added,1); assert.equal(b.outcomes.length,2); assert.equal(b.outcomes[0].effect,'0.8'); assert.equal(b.outcomes[0].kind,'harm'); assert.equal(b.outcomes[0].baseline,'100');
  const many=E.fromPooled(Array.from({length:52},(_,i)=>P({label:'o'+i})),[]); assert.equal(many.outcomes.length,50); assert.equal(many.left,2);
});
// Synthetic fixture shaped like a published MAGICapp guideline (field names seen in one real public file); no real guideline text.
const MAGIC={name:'x',sections:[{sectionId:1,picos:[],recommendations:[],subSections:[{sectionId:2,subSections:[],recommendations:[],picos:[{picoId:9,population:'Adults A',intervention:'Drug D',comparator:'Placebo',setting:'',outcomes:{
  dichotomousOutcomes:[
   {outcome:'Death',importanceLevel:'LEVEL_9',qualityOfEvidenceLevel:'LOW',relativeEffectType:'RR',relativeEffect:0.8,relativeEffectConfidenceLow:0.7,relativeEffectConfidenceHigh:0.9,comparatorEffect:82,comparatorEffectType:'TEN_THOUSAND'},
   {outcome:'Rash',importanceLevel:'LEVEL_4',qualityOfEvidenceLevel:'HIGH',relativeEffectType:'HR',relativeEffect:1,relativeEffectConfidenceLow:1,relativeEffectConfidenceHigh:1,comparatorEffect:5,comparatorEffectType:'HUNDRED'},
   {outcome:'Odd',importanceLevel:'LEVEL_7',qualityOfEvidenceLevel:'VERY_LOW',relativeEffectType:'RR',relativeEffect:3,relativeEffectConfidenceLow:1,relativeEffectConfidenceHigh:2}],
  continuousOutcomes:[{outcome:'BP',importanceLevel:'LEVEL_8',qualityOfEvidenceLevel:'MODERATE'}],nonPoolableOutcomes:[]}}]}]}]};
test('MAGICapp import: PICO text, ratio rows with per-1,000 baseline, other outcomes as text, lowest critical certainty',()=>{
  const r=E.fromMagicapp(MAGIC); assert.equal(r.picos.length,1); const p=r.picos[0];
  assert.equal(p.population,'Adults A'); assert.equal(p.intervention,'Drug D');
  assert.equal(p.rows.length,1); assert.deepEqual(p.rows[0],{outcome:'Death',kind:'',effectType:'RR',effect:'0.8',ciLo:'0.7',ciHi:'0.9',baseline:'8.2',importance:'9',note:p.rows[0].note});
  assert.ok(p.texts.some(t=>/Rash.*no usable ratio/.test(t)),'an interval without width is not an interval'); assert.match(p.rows[0].note,/importance 9\/9, critical.*certainty low/);
  assert.equal(p.texts.length,3); assert.ok(p.texts.some(t=>/Odd.*no usable ratio/.test(t))); assert.ok(p.texts.some(t=>/BP.*continuous/.test(t)));
  assert.equal(p.lowestCritical,'very low');
});
test('MAGICapp import: refuses other JSON, ignores bad rows, never imports recommendations',()=>{
  assert.equal(E.fromMagicapp({}),null); assert.equal(E.fromMagicapp(null),null); assert.equal(E.fromMagicapp({sections:{}}),null);
  assert.deepEqual(E.fromMagicapp({sections:[null,[],{picos:[null,5,{outcomes:{dichotomousOutcomes:[null,7,{outcome:{toString:null}}]}}]}]}).picos.length,1);
  assert.doesNotMatch(JSON.stringify(E.fromMagicapp({sections:[{picos:[{population:'p'}],recommendations:[{text:'SECRET REC'}]}]})),/SECRET/);
});
const one=(o,extra={})=>E.fromMagicapp({sections:[{picos:[{population:'<p>Adults &lt;65 years</p>',intervention:'D',comparator:'P',outcomes:{dichotomousOutcomes:o,...extra}}]}]}).picos[0];
const D=(o)=>({outcome:'Death',importanceLevel:'LEVEL_9',qualityOfEvidenceLevel:'HIGH',relativeEffectType:'RR',relativeEffect:0.8,relativeEffectConfidenceLow:0.7,relativeEffectConfidenceHigh:0.9,comparatorEffect:10,comparatorEffectType:'HUNDRED',...o});
test('MAGICapp import: outcomes not pooled count for the lowest certainty, missing ratings are counted, tags go, impossible rates are left out',()=>{
  const p=one([D(),D({outcome:'Stroke',qualityOfEvidenceLevel:null}),D({outcome:'R',comparatorEffect:120})],{nonPoolableOutcomes:[{outcome:'Pain',importanceLevel:'LEVEL_7',qualityOfEvidenceLevel:'VERY_LOW'}]});
  assert.equal(p.lowestCritical,'very low'); assert.equal(p.criticalUnrated,1); assert.ok(p.texts.some(t=>/^Pain.*very low; not pooled/.test(t))); assert.equal(p.population,'Adults <65 years');
  assert.deepEqual(p.rows.map(r=>r.baseline),['100','100','']);
});
test('MAGICapp merge: one outcome name listed twice stays two rows, and a second import updates each with its own numbers',()=>{
  const p=one([D(),D({relativeEffect:0.85})]); let m=E.mergeMagic([],p.rows); assert.deepEqual(m.outcomes.map(x=>x.effect),['0.8','0.85']);
  m.outcomes[1].kind='harm'; m=E.mergeMagic(m.outcomes,p.rows); assert.equal(m.updated,2); assert.deepEqual(m.outcomes.map(x=>[x.effect,x.kind]),[['0.8',''],['0.85','harm']]);
  const s=E.blank(); assert.deepEqual(E.otherQuestion(s,p),[]); s.population='adults  <65 Years'; s.intervention='Other'; assert.deepEqual(E.otherQuestion(s,p),['intervention']);
});
test('MAGICapp merge: same outcome and type updates numbers, keeps good/bad and baseline',()=>{
  const rows=E.fromMagicapp(MAGIC).picos[0].rows;
  let m=E.mergeMagic([],rows); assert.equal(m.added,1); assert.equal(m.updated,0);
  const own=m.outcomes.map(x=>({...x})); own[0].kind='harm'; own[0].baseline='9'; own[0].effect='0.5';
  m=E.mergeMagic(own,rows); assert.equal(m.added,0); assert.equal(m.updated,1); assert.equal(m.outcomes[0].kind,'harm'); assert.equal(m.outcomes[0].baseline,'9'); assert.equal(m.outcomes[0].effect,'0.8');
  const noBase=[{...own[0],baseline:''}]; assert.equal(E.mergeMagic(noBase,rows).outcomes[0].baseline,'8.2');
});

test('HTA hand-off: a null discount rate over a one-year frame is "not applicable", over a longer frame it is missing, and 0 stays 0', () => {
  const t=(o)=>E.niceCheck(E.keepHta(o),'NHS').map(c=>c.text).join('|');
  assert.match(t({source:'hta',discount_rate:null,horizon_years:1}),/no discounting was applied because the time frame is one year or less/); assert.doesNotMatch(t({source:'hta',discount_rate:null,horizon_years:1}),/not recorded \(3\.5/);
  assert.match(t({source:'hta',discount_rate:null,horizon_years:5}),/discount rate is not recorded/); assert.match(t({source:'hta',discount_rate:0,horizon_years:5}),/is 0%/);
  assert.equal(E.keepHta({discount_rate:null}).discount_na,undefined);
  const saved=E.keepHta(JSON.parse(JSON.stringify(E.keepHta({discount_rate:null,horizon_years:1})))); assert.equal(saved.discount_na,true,'the note stays the same after a reload'); assert.equal(E.keepHta({discount_rate:0.05,horizon_years:1,discount_na:true}).discount_na,undefined);
  assert.equal(E.keepHta({discount_rate:null,horizon_years:1,nice_reference_case_flags:['reference_case_discount_not_checked']}).discount_na,undefined,'the HTA page could not tell: not called expected');
});

// ---- importance, plain words, references, adolopment record ----
const withOut=(o)=>{const s=E.blank(); s.intervention='drug A'; s.comparator='placebo'; s.outcomes=o; return s;};
test('importance: unrated outcomes are named; critical outcomes point to the lowest certainty', () => {
  const s=withOut([{outcome:'Death',importance:'9'},{outcome:'Rash',importance:''},{outcome:'Pain',importance:'3'}]);
  const t=E.importanceCheck(s).map(c=>c.text).join(' | ');
  assert.match(t,/1 of 3 outcomes have no importance rating.*Rash/); assert.match(t,/Critical outcomes: Death/); assert.match(t,/lowest certainty/);
  assert.equal(E.impClass('7'),'critical'); assert.equal(E.impClass('6'),'important'); assert.equal(E.impClass('3'),'limited'); assert.equal(E.impClass('10'),''); assert.equal(E.impClass('7.5'),'');
  assert.deepEqual(E.importanceCheck(E.blank()),[]);
  const none=withOut([{outcome:'A',importance:'5'}]); assert.match(E.importanceCheck(none)[0].text,/No outcome is rated critical/);
});
test('plain words: counts out of 1,000, honest about intervals that include no effect, nothing when not computable', () => {
  const s=withOut([{outcome:'stroke',kind:'harm',effectType:'RR',effect:'0.8',ciLo:'0.7',ciHi:'0.9',baseline:'100'},{outcome:'rash',effectType:'RR',effect:'1.1',ciLo:'0.8',ciHi:'1.5',baseline:'50'},{outcome:'bad',effectType:'RR',effect:'x',ciLo:'',ciHi:'',baseline:''}]);
  s.criteria.certainty.judgement='low';
  const p=E.plainSummary(s);
  assert.equal(p.length,3); assert.match(p[0],/about 100 would have stroke with placebo\. With drug A, about 80 would \(20 fewer; it could be 70 to 90\)/);
  assert.match(p[1],/about 55 would \(5 more; it could be 40 to 75, which includes no difference\)/); assert.match(p[2],/How sure are we\?/);
  assert.deepEqual(E.plainSummary(E.blank()),[]);
});
test('references: citations must have entries; unused entries are noted; junk entries are ignored', () => {
  const s=E.blank(); s.refs=[{text:'Smith 2020'},{text:'  '},null,{text:'Jones 2021'}]; s.criteria.certainty.evidence='see [R1] and [R5]'; s.rec.rationale='[R2]';
  assert.equal(E.refList(s).length,2);
  const t=E.refCheck(s).map(c=>c.text).join('|'); assert.match(t,/Cited \[R5\] but the reference list has 2/); assert.doesNotMatch(t,/Not cited/);
  s.criteria.certainty.evidence=''; s.rec.rationale=''; assert.match(E.refCheck(s)[0].text,/Not cited.*R1, R2/);
  assert.deepEqual(E.refCheck(E.blank()),[]);
});
test('adolopment record: route needs a source, adopt must have no differences, adapt must say what changed', () => {
  const s=E.blank(); assert.deepEqual(E.adaptCheck(s),[]);
  s.adapt.mode='adopt'; assert.match(E.adaptCheck(s)[0].text,/Name the source/);
  s.adapt.source='Panel X 2024, rec 3'; s.adapt.changed.values=true; assert.match(E.adaptCheck(s)[0].text,/adopted as it stands/);
  s.adapt.mode='adapt'; s.adapt.changed={}; assert.match(E.adaptCheck(s)[0].text,/no difference from the source/);
  s.adapt.changes='lower threshold'; assert.deepEqual(E.adaptCheck(s),[]);
  s.adapt.changed.resources=true; assert.match(E.adaptCheck(s)[0].text,/Say why/);
  s.adapt.mode='denovo'; assert.match(E.adaptCheck(s)[0].text,/new recommendation/);
  const bad=E.blank(); bad.adapt=null; assert.deepEqual(E.adaptCheck(bad),[]);
});
test('exports carry the new sections and escape their text', () => {
  const s=withOut([{outcome:'stroke',kind:'harm',effectType:'RR',effect:'0.8',ciLo:'0.7',ciHi:'0.9',baseline:'100',importance:'8'}]);
  s.refs=[{text:'A <b>x</b> | y'}]; s.adapt.mode='adapt'; s.adapt.source='<i>S</i>';
  const m=E.toMarkdown(s), h=E.toHtml(s);
  assert.match(m,/rated 8 of 9/); assert.match(m,/## In plain words/); assert.match(m,/## References/); assert.match(m,/## Source of the recommendation/);
  assert.doesNotMatch(m,/<b>/); assert.doesNotMatch(h,/<b>x|<i>S/); assert.match(h,/&lt;b&gt;x/);
});
test('plain words: no long decimals, never below 0 or above 1,000, no studies said plainly', () => {
  const s=withOut([{outcome:'x',effectType:'RR',effect:'0.9',ciLo:'0.8',ciHi:'0.95',baseline:'8.2'}]); s.criteria.certainty.judgement='none';
  const p=E.plainSummary(s); assert.doesNotMatch(p[0],/\d\.\d\d/); assert.match(p[0],/about 7\.4 would \(0\.8 fewer/); assert.equal(p[1],'How sure are we? No studies were found.');
});
test('removing a reference keeps the other citations on their own sources', () => {
  const s=E.blank(); s.refs=[{text:'A'},{text:'B'},{text:'C'}]; s.criteria.certainty.evidence='a [R1], b [R2], c [R3], none [R9]'; s.rec.rationale='c [R3]';
  assert.equal(E.removeRef(s,1),1); assert.deepEqual(s.refs.map(r=>r.text),['A','C']);
  assert.equal(s.criteria.certainty.evidence,'a [R1], b [reference removed], c [R2], none [R9]'); assert.equal(s.rec.rationale,'c [R2]'); assert.equal(E.removeRef(s,7),0);
  const a=E.blank(); a.adapt.mode='adopt'; a.adapt.source='X'; a.adapt.changes='dose'; assert.match(E.adaptCheck(a)[0].text,/a change is described/);
});

test('Codex round 3 (import): hostile tag run is fast, inherited names are not ratings, late very-low critical outcome counts, near-null pooled interval keeps its width', () => {
  const t0=Date.now(); const big='<a'.repeat(200000);
  const p=E.fromMagicapp({sections:[{picos:[{population:big,outcomes:{dichotomousOutcomes:[{outcome:big,importanceLevel:'LEVEL_9',qualityOfEvidenceLevel:'constructor'}]}}]}]}).picos[0];
  assert.ok(Date.now()-t0<1500,'slow'); assert.equal(p.criticalUnrated,1); assert.equal(p.lowestCritical,'');
  const many=Array.from({length:250},()=>({outcome:'o',importanceLevel:'LEVEL_9',qualityOfEvidenceLevel:'HIGH'})).concat([{outcome:'late',importanceLevel:'LEVEL_8',qualityOfEvidenceLevel:'VERY_LOW'}]);
  assert.equal(E.fromMagicapp({sections:[{picos:[{outcomes:{dichotomousOutcomes:many}}]}]}).picos[0].lowestCritical,'very low');
  const r=E.fromPooled([{scale:'ratio',measure:'RR',label:'x',pointEstimate:1.00004,ciLo:1.00001,ciHi:1.00007}],[]).outcomes[0]; assert.ok(+r.ciLo<+r.effect&&+r.effect<+r.ciHi&&+r.ciLo>1);
});

test('plain words: a capped risk says so', () => {
  const s=E.blank(); s.outcomes=[{outcome:'x',kind:'harm',effectType:'RR',effect:'2',ciLo:'1.5',ciHi:'3',baseline:'800'}];
  assert.match(E.plainSummary(s)[0],/stop at 1,000; check the baseline/);
});

// A rare event: 5 per 100,000 (0.05 per 1,000) halved. One decimal per 1,000 printed "0 fewer or more (0 to 0)" and "no change".
test('a rare event keeps enough decimals to show its absolute effect',()=>{
  const a=E.absolute('RR','0.5','0.3','0.8','0.05');
  near(a.diff,-0.025); near(a.diffLo,-0.035); near(a.diffHi,-0.01);
  const o={outcome:'Anaphylaxis',kind:'harm',effectType:'RR',effect:'0.5',ciLo:'0.3',ciHi:'0.8',baseline:'0.05'};
  const line=E.outcomeLine(o);
  assert.match(line,/0\.025 fewer per 1,000 \(95% CI 0\.035 fewer to 0\.01 fewer/);
  assert.doesNotMatch(line,/0 fewer or more/);
  const pl=E.plainSummary(Object.assign(E.blank(),{outcomes:[o]}))[0];
  assert.match(pl,/about 0\.025 would \(0\.025 fewer; it could be 0\.015 to 0\.04\)/); assert.doesNotMatch(pl,/no change/);
  // the same rare baseline as a MAGICapp file gives it (5 per 100,000)
  const g={sections:[{picos:[{population:'P',intervention:'I',comparator:'C',outcomes:{dichotomousOutcomes:[{outcome:'Anaphylaxis',importanceLevel:'LEVEL_9',qualityOfEvidenceLevel:'LOW',relativeEffectType:'RR',relativeEffect:0.5,relativeEffectConfidenceLow:0.3,relativeEffectConfidenceHigh:0.8,comparatorEffect:5,comparatorEffectType:'HUNDRED_THOUSAND'}]}}]}]};
  const r=E.fromMagicapp(g).picos[0].rows[0]; assert.equal(r.baseline,'0.05');
  near(E.absolute(r.effectType,r.effect,r.ciLo,r.ciHi,r.baseline).diff,-0.025);
  // 1 per 10,000 at RR 0.4 is 0.06 fewer, not 0.1 fewer with nobody left; an interval that leaves out no effect must not end at 0
  const c=E.absolute('RR','0.4','0.1','0.9','0.1'); near(c.diff,-0.06); near(c.diffLo,-0.09); near(c.diffHi,-0.01);
  assert.match(E.plainSummary(Object.assign(E.blank(),{outcomes:[{outcome:'x',kind:'harm',effectType:'RR',effect:'0.4',ciLo:'0.1',ciHi:'0.9',baseline:'0.1'}]}))[0],/about 0\.04 would \(0\.06 fewer; it could be 0\.01 to 0\.09\)/);
  // no effect at a rare baseline: the risk stays at the baseline and the interval is still shown
  const n={outcome:'x',kind:'harm',effectType:'RR',effect:'1',ciLo:'0.5',ciHi:'2',baseline:'0.05'};
  assert.match(E.outcomeLine(n),/0 fewer or more per 1,000 \(95% CI 0\.025 fewer to 0\.05 more/);
  assert.match(E.plainSummary(Object.assign(E.blank(),{outcomes:[n]}))[0],/about 0\.05 would \(no change; it could be 0\.025 to 0\.1,/);
  // ordinary sizes are unchanged: one decimal
  const b=E.absolute('RR','0.80','0.70','0.90','100'); assert.equal(b.diff,-20); assert.equal(b.diffLo,-30); assert.equal(b.dp,1);
  assert.equal(E.absolute('OR','0.9','0.8','0.99','7.5').diff,-0.7);
});

test('inputs: exponent-form ratios are read, a percent probability is not shown as 5500%, MAGIC follow-up tells two "Death" rows apart', () => {
  const a=E.absolute('RR','1.2e-1','1.0e-1','1.5e-1','100'); assert.ok(a && a.diff<0);
  const b=E.absolute('RR','0.5','3e-1','8e-1','5e-2'); assert.ok(b && b.diff<0 && b.baseline===0.05);
  assert.equal(E.absolute('RR','5e','0.3','0.8','10'),null);
  const txt=E.fromHta({source:'hta',prob_ce_30k:55,prob_ce_25k:0.55,icer_per_qaly:20000}); const all=JSON.stringify(txt); assert.doesNotMatch(all,/5500/); assert.match(all,/55% at 30,000/); assert.match(all,/55% at 25,000/);
  const mk=(fu)=>({outcome:'Death',timeFrame:fu,importanceLevel:'LEVEL_9',qualityOfEvidenceLevel:'LOW',relativeEffectType:'RR',relativeEffect:0.8,relativeEffectConfidenceLow:0.7,relativeEffectConfidenceHigh:0.9,comparatorEffect:10,comparatorEffectType:'HUNDRED'});
  const p=E.fromMagicapp({sections:[{picos:[{outcomes:{dichotomousOutcomes:[mk('30 days'),mk('1 year'),Object.assign(mk('10-years'),{outcome:'Death at 10-years'})]}}]}]}).picos[0];
  assert.deepEqual(p.rows.map(r=>r.outcome),['Death (30 days)','Death (1 year)','Death at 10-years']);
});
