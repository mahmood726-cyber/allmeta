const {test}=require('node:test'),assert=require('node:assert/strict');
const page=require('./page-harness.cjs');
test('F18 exports complete analysed snapshot and clears a stale R receipt',()=>{
 const {sb,els,html}=page(); els['btn-example'].handlers.click();
 assert.match(html,/id="btn-json"/);
 const E=require('../page-export.js');
 sb.__lastRVerify={line:'MATCH',stdout:'receipt'};
 let r=E.record(sb); assert.equal(r.result.k,8); assert.equal(r.input.studies.length,8);
 assert.equal(r.rVerification.stdout,'receipt');
 r.input.studies[0].est=999; assert.notEqual(sb.__lastTransportInput.studies[0].est,999);
 els['f-target'].value='32'; sb.__almTransport.run();
 assert.equal(E.record(sb).rVerification,null);
 els['f-target'].value='bad'; sb.__almTransport.run(); assert.equal(E.record(sb),null);
});

test('F18 download handler writes the current JSON record',()=>{
 const {sb,els}=page();els['btn-example'].handlers.click();
 let saved,clicked=false;
 sb.Blob=class{constructor(parts,options){saved={parts,options};}};
 sb.URL={createObjectURL(){return 'blob:test';},revokeObjectURL(){}};sb.setTimeout=()=>{};
 sb.document.createElement=()=>({click(){clicked=true;},remove(){}});
 els['btn-json'].handlers.click();
 assert.equal(clicked,true);assert.equal(saved.options.type,'application/json');
 assert.equal(JSON.parse(saved.parts[0]).result.k,8);
});
