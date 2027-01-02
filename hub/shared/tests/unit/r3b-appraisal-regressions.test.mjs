import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';
const run = (p,s) => vm.runInContext(s,p.ctx);
function formRows(p) {
 run(p, `outcomesWrap.querySelectorAll = selector => selector === '.outcome-row' ? state.outcomes.map(o => ({querySelectorAll: () => Object.entries(o).filter(([k]) => !['grade','illustrative','prevCertainty'].includes(k)).map(([field,value]) => ({dataset:{field},value}))})) : [];`);
}
function exported(p) {
 run(p,'window.Blob=function(parts){this.parts=parts}; downloadBlob=b=>window.downloaded=b.parts.join(""); onDownloadJson();');
 return JSON.parse(p.ctx.downloaded);
}
function page(name) {
 const p=loadPage(name+'/index.html',{pick:s=>s.includes(name==='grade-sof'?'function emptyOutcome': 'const DOMAINS') || (name==='cerqual' && s.includes('const LEVELS'))});
 if(name==='grade-sof') {const s=[...p.html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(s=>s.includes('function emptyOutcome')); run(p,s.replace('(function () {','').replace(/\}\)\(\);\s*$/,''));}
 return p;
}
for(const name of ['robins-i','robins-e']) test(name+': all NI domains and documented overall precedence',()=>{
 const p=page(name);
 assert.equal(run(p,'DOMAINS.map(d=>d.judge(Object.fromEntries(d.questions.map(q=>[q.id,"NI"])))).join(",")'),'ni,ni,ni,ni,ni,ni,ni');
 assert.equal(run(p,'overall({D1:"ni",D2:"mod"})'),'ni');
 assert.equal(run(p,'overall({D1:"ni",D2:"ser"})'),'ser');
});
test('ROBINS exports and hand-off identify adapted tools',()=>{
 const p=loadPage('robins-i/index.html',{shared:['hub/shared/appraisal-handoff.js'],pick:s=>s.includes('const DOMAINS')});
 for(const tool of ['robins-i','robins-e']) {
 const api=p.ctx.AppraisalHandoff;
 assert.equal(api.exportAssessment(tool,'test',{}, {D1:'low'}, {low:'Low'}).adapted,true);
 assert.equal(api.send(tool,'test',[{id:'D1',name:'D1'}],{D1:'low',overall:'low'},{low:'Low'}).entry.adapted,true);
 }
});
test('GRADE pooled reload recomputes risk and requests re-rating',()=>{
 const p=page('grade-sof');
 run(p,`state.outcomes=[Object.assign(emptyOutcome(),{outcome:'Test',assumed:'100 per 1,000',corresponding:'80 per 1,000',certainty:'high'})]; readOutcomesFromForm=()=>state.outcomes; window.MaPooled={read:()=>[{label:'Test',pointEstimate:0.5,ciLo:0.4,ciHi:0.6,measure:'RR',scale:'ratio',k:2}],clear(){}}; onLoadPooled();`);
 assert.equal(run(p,'state.outcomes[0].corresponding'),'50 per 1,000 (40 to 60)');
 assert.equal(run(p,'state.outcomes[0].certainty'),'rerate');
 assert.match(p.el('sof-host').innerHTML,/Re-rate certainty/i);
 run(p,'window.Blob=function(parts){this.parts=parts}; downloadBlob=b=>window.downloaded=b.parts.join(""); onDownloadJson();');
 assert.equal(JSON.parse(p.ctx.downloaded).outcomes[0].certainty,'rerate');
 run(p,'state.outcomes[0].assumed=""; onLoadPooled();');
 assert.equal(run(p,'state.outcomes[0].corresponding'),'');
});

for (const check of ['participants', 'prior certainty', 'rerate style']) test('GRADE pooled merge preserves '+check,()=>{
 const p=page('grade-sof');
 run(p,`state.outcomes=[Object.assign(emptyOutcome(),{outcome:'Test',participants:'321',certainty:'high'})]; window.MaPooled={read:()=>[{label:'Test',pointEstimate:0.5,ciLo:0.4,ciHi:0.6,measure:'RR',scale:'ratio',k:2}],clear(){}};`);
 formRows(p);
 run(p,'onLoadPooled();');
 if(check==='participants') {
  assert.equal(run(p,'state.outcomes[0].participants'),'321');
  run(p,'MaPooled.read=()=>[{label:"Test",pointEstimate:0.6,ciLo:0.4,ciHi:0.8,measure:"RR",nTotal:456}]; onLoadPooled();');
  assert.equal(run(p,'state.outcomes[0].participants'),'456');
 } else if(check==='prior certainty') {
  assert.equal(run(p,'state.outcomes[0].prevCertainty'),'high');
  assert.match(p.el('sof-host').innerHTML,/Previous certainty:.*High/);
  run(p,'state.outcomes=readOutcomesFromForm(); onLoadPooled();');
  assert.equal(exported(p).outcomes[0].prevCertainty,'high');
  run(p,'state.outcomes[0].certainty="low"; onLoadPooled();');
  assert.equal(exported(p).outcomes[0].prevCertainty,'low');
 } else {
  assert.ok(run(p,'CERT_CLASS.rerate'));
  assert.notEqual(run(p,'CERT_CLASS.rerate'),'grade-notassessed');
  assert.match(p.el('sof-host').innerHTML,new RegExp('grade-pill '+run(p,'CERT_CLASS.rerate')));
 }
});

for(const field of ['outcome and effect']) test('GRADE editing example '+field+' clears illustrative state and exports',()=>{
 const p=page('grade-sof');
 run(p,'state.outcomes=[Object.assign(emptyOutcome(),EXAMPLE_STATE.outcomes[0],{illustrative:true})];');
 formRows(p);
 run(p,'state.outcomes=readOutcomesFromForm();');
 assert.equal(exported(p).illustrative,true);
 run(p,`state.outcomes[0].outcome='user outcome'; state.outcomes[0].effect='9.99'; state.outcomes=readOutcomesFromForm(); renderPreview(); persist();`);
 assert.equal(run(p,'isIllustrative()'),false);
 assert.equal(p.el('example-note').hidden,true);
 assert.doesNotMatch(p.el('sof-host').innerHTML,/ILLUSTRATIVE/);
 p.el('sof-host').querySelector=()=>({});
 assert.doesNotMatch(run(p,'currentHtml()'),/ILLUSTRATIVE/);
 assert.equal(exported(p).illustrative,false);
 assert.notEqual(exported(p).outcomes[0].illustrative,true);
 assert.equal(JSON.parse(p.ctx.localStorage.getItem('grade-sof-v1')).illustrative,false);
});
test('GRADE wizard leaves certainty untouched until Apply and blocks unassessed domains',()=>{
 const p=page('grade-sof');
 assert.equal(run(p,'gradeCompute(emptyOutcome().grade).level'),'notassessed');
 run(p,`state.outcomes=[Object.assign(emptyOutcome(),{certainty:'low'})]; window.radio={dataset:{idx:'0',grade:'rob'},type:'radio',value:'0',addEventListener(t,f){this.change=f;}}; outcomesWrap.querySelectorAll=s=>s==='[data-grade]'?[radio]:[]; renderForm(); radio.change();`);
 assert.equal(run(p,'state.outcomes[0].certainty'),'low');
 assert.equal(run(p,'gradeCompute(state.outcomes[0].grade).level'),'notassessed');
 run(p, `window.apply={dataset:{idx:'0'},addEventListener(t,f){this.click=f;}}; outcomesWrap.querySelectorAll=s=>s==="[data-action='wizard-apply']"?[apply]:[]; renderForm(); apply.click();`);
 assert.equal(run(p,'state.outcomes[0].certainty'),'low');
 run(p,'Object.assign(state.outcomes[0].grade,{rob:0,inc:0,ind:0,imp:0,pub:0}); apply.click();');
 assert.equal(run(p,'state.outcomes[0].certainty'),'high');
 assert.equal(run(p,'gradeCompute({design:"rct",rob:0,inc:0,ind:0,imp:0,pub:0}).level'),'high');
});
test('GRADE example has an illustrative marker in table and JSON',()=>{
 const p=page('grade-sof');
 assert.match(p.el('sof-host').innerHTML,/ILLUSTRATIVE/);
 p.el('sof-host').querySelector=()=>({});
 assert.match(run(p,'currentHtml()'),/ILLUSTRATIVE/);
 run(p,'window.Blob=function(parts){this.parts=parts}; downloadBlob=b=>window.downloaded=b.parts.join(""); onDownloadJson();');
 assert.equal(JSON.parse(p.ctx.downloaded).illustrative,true);
 run(p,'state.outcomes=[emptyOutcome()]; renderPreview(); onDownloadJson();');
 assert.equal(JSON.parse(p.ctx.downloaded).illustrative,false);
 assert.doesNotMatch(run(p,'currentHtml()'),/ILLUSTRATIVE/);
});
test('CERQual new findings are unrated and demo export is marked',()=>{
 const p=page('cerqual'); p.fire('btn-add');
 assert.equal(run(p,'conf(ROWS.at(-1))[1]'),'Not yet rated');
 assert.equal(run(p,'conf({method:"none",coherence:"none",adequacy:"none"})[1]'),'Not yet rated');
 assert.equal(run(p,'buildExport().findings[0].illustrative'),true);
 assert.equal(run(p,'parseImport(JSON.stringify(buildExport())).rows[0].illustrative'),true);
 assert.equal(run(p,'buildExport().findings.at(-1).illustrative'),false);
});
test('QUADAS override needs reason and exposes suggestion; threshold allows NA',()=>{
 const p=page('quadas-2');
 const sel=s=>p.ctx.document.querySelector(s);
 run(p, 'DOMAINS.forEach(d=>d.questions.forEach(q=>document.querySelector(`input[name="${d.id}-${q.id}"]:checked`).value="Y"))');
 for(const q of ['1.1','1.2','1.3']) sel(`input[name="D1-${q}"]:checked`).value='N';
 sel('select[data-domain="D1"][data-judge="rob"]').value='low';
 run(p,'evaluate()');
 assert.equal(run(p,'buildExport().domains.D1.final_rob'),'high');
 assert.match(sel('#summary-tbl tbody').innerHTML,/suggested: high/i);
 sel('textarea[data-domain="D1"][data-reason]').value='Selection justified by eligibility criteria';
 run(p,'evaluate()');
 assert.equal(run(p,'buildExport().domains.D1.final_rob'),'low');
 assert.match(p.el('traffic').innerHTML,/suggested: high/i);
 assert.equal(run(p,'DOMAINS[1].suggestRoB({"2.1":"Y","2.2":"NA"})'),'low');
 sel('input[name="D2-2.2"]:checked').value='NA';
 assert.equal(run(p,'parseImport(JSON.stringify(buildExport())).ok'),true);
 assert.match(run(p,'buildExport().domains.D1.override_reason'),/Selection justified/);
});
