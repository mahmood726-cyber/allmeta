const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
test('small nonzero SD and interval bounds survive formatting',()=>{
 const a=page().context.RevBayesPresentation;
 assert.ok(a,'page must load its pure presentation helpers');
 assert.equal(a.fixed(0.00000123,4),'0.00000123');
 assert.equal(a.fixed(-0.00000123,3),'-0.00000123');
 assert.equal(a.fixed(0,4),'0.0000');
 assert.equal(a.probability(0),'below numerical range');
 assert.match(a.ratioInterval([-800,800]),/log scale.*numerical range/);
 assert.doesNotMatch(a.ratioInterval([-800,800]),/—/);
});
test('page uses helpers for small SD, underflowed tails and ratio overflow',()=>{
 const {nodes,context}=page();
 function run(scale,est,lo,hi){Object.assign(nodes.scale,{value:scale});
 for(const [k,v] of Object.entries({est,lo,hi}))nodes[k].value=String(v);
 nodes.run.click();}
 run('diff',4e-6,2e-6,6e-6);
 assert.ok(Number.parseFloat(nodes.rtau.textContent)>0);
 run('diff',100,99,101); assert.equal(nodes.rps.textContent,'below numerical range');
 run('ratio',Math.exp(1.9601),Math.exp(0.000136015459946),Math.exp(3.920063984540054));
 // Pure range branch is exercised independently; here the page remains connected to the helper.
 assert.equal(nodes.rint.textContent,context.RevBayesPresentation.ratioInterval(context._almLastRevBayes.r.sceptical.priorInterval95));
});

test('R comparator tightens the tolerance when small values use significant digits',()=>{
 const {context,nodes}=page();nodes.scale.value='diff';nodes.est.value='4e-6';nodes.lo.value='2e-6';nodes.hi.value='6e-6';nodes.run.click();
 const script=context.RevBayesRCheck.buildScript(context._almLastRevBayes);
 const tol=Number(script.match(/tol  <- c\([\s\S]*?tau_s = ([^,]+)/)[1]);
 assert.ok(tol>0 && tol<1e-8, 'small SD tolerance must reflect shown significant digits');
});
