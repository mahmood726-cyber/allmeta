const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const run=require('./r-run.cjs');
test('absent optional packages produce PARTIAL MATCH, with unchanged counts',()=>{
 const out=run('requireNamespace <- function(...) FALSE\n'+page().ctx.__almM2MRScript(),'L17-no-package');
 // B8: the conv.fivenum skewness/log-normal block adds one NOT CHECKED line when metafor is absent.
 assert.match(out,/^PARTIAL MATCH 8\/8.*3 more NOT CHECKED/m);
});
test('installed package version is emitted by the script',()=>{
 assert.match(page().ctx.__almM2MRScript(),/packageVersion\("metaBLUE"\)/);
});

test('WebR output parser preserves PARTIAL MATCH without a full-match badge',async()=>{
 const p=page();
 p.ctx.location={href:'http://127.0.0.1:8000/median-to-mean/'};
 p.ctx.fetch=async()=>({ok:true,json:async()=>({packages:[]})});
 p.ctx.AlmWebR={runR:async()=>({ok:true,stdout:'PARTIAL MATCH 8/8 (2 more NOT CHECKED: see above)\n',versions:{R:'test'}})};
 p.document.getElementById('btn-verify-r').listeners.click();
 await new Promise(setImmediate); // verify() is an event handler; drain its resolved promise chain.
 const badge=p.document.getElementById('rcheck-verdict');
 assert.match(badge.textContent,/^PARTIAL MATCH/);
 assert.doesNotMatch(badge.className,/\bok\b/);
});
