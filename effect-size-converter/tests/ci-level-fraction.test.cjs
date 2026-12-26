// B8: a CI level typed as a fraction (0.95 for 95%) was accepted as 0.95%, so 0.1 to 0.9 around 0.5 gave SE 33.6
// instead of 0.204 (metafor::conv.wald(level = 0.95) reads it as 95%: SE 0.2040854). It must be refused, not used.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.resolve(__dirname,'..');
function load(){
 const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
 const start=html.indexOf('function deriveSE(input)'),end=html.indexOf('// --- render ---',start);
 assert.ok(start>0 && end>start);
 const ctx={document:{getElementById:()=>null}}; ctx.window=ctx; vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(path.join(ROOT,'../shared/effect-size-accuracy.js'),'utf8'),ctx);
 vm.runInContext('const Z95=1.959963984540054;'+html.slice(start,end)+';this.deriveSE=deriveSE;',ctx);
 return level=>ctx.deriveSE({type:'MD',est:0.5,lo:0.1,hi:0.9,scale:'raw',p:NaN,level});
}
for(const level of [0.5,0.9,0.95,0.99]) test('CI level '+level+' is refused as a fraction',()=>{
 assert.throws(()=>load()(level),/percent/i);
});
test('control: 95 and 90 give conv.wald SEs',()=>{
 const se=load();
 assert.ok(Math.abs(se(95)-0.2040854)<1e-7); assert.ok(Math.abs(se(90)-0.2431827)<1e-7);
});
