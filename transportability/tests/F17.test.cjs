const {test}=require('node:test'),assert=require('node:assert/strict');
const page=require('./page-harness.cjs');
test('F17 plot has a labelled analysis-scale data alternative',()=>{
 const {sb,els}=page(); els['btn-example'].handlers.click();
 assert.match(els.plot.innerHTML,/<caption>Plot data/);
 assert.match(els.plot.innerHTML,/STEP-1 semaglutide/);
 assert.match(els.plot.innerHTML,/scope="col"/);
 assert.match(els.plot.innerHTML,/analysis scale/);
 assert.match(els.plot.innerHTML,/vertical dashed line/);
 const P=require('../page-plot.js');
 assert.match(P.table([{label:'<bad>',est:1,se:2,x:3}],true,'<x>'),/&lt;bad&gt;/);
 assert.match(P.table([],true,'x'),/log ratios/);
});
