const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const load=require('./input-harness.cjs'), page=path.join(__dirname,'../index.html');
test('L05 handoff refuses unrun rows/model/draw count and accepts current FE/DL',()=>{
 const h=load(page),good='.1,.2,A\n.2,.3,B\n.3,.4,C'; h.run(good);
 assert.equal(h.window.__almValidatorStudies().length,3);
 h.nodes.src.value=good.replace('.1,','.9,');assert.equal(h.window.__almValidatorStudies().length,0);
 h.run(good);h.nodes.model.value='DL';assert.equal(h.window.__almValidatorStudies().length,0);
 h.run(good);assert.equal(h.window.__almValidatorStudies().length,3);
 h.run(Array.from({length:16},()=>'.1,.2').join('\n'));h.nodes['n-sample'].value='100';assert.equal(h.window.__almValidatorStudies().length,0);
});
test('L05 Verify in R forwards selected FE/DL and z to the whole-data validator',()=>{
 const s=fs.readFileSync(page,'utf8').match(/<script>\s*(\(function \(\) \{\s*function ready[\s\S]*?attachVerifyInRButton[\s\S]*?)<\/script>/)[1];
 let opts;const window={MaStudies:{attachVerifyInRButton:o=>opts=o}};
 const document={readyState:'complete',getElementById:()=>({value:'DL'})};
 vm.runInNewContext(s,{window,MaStudies:window.MaStudies,document});
 assert.equal(opts.method(),'DL');assert.equal(opts.test,'z');
});
