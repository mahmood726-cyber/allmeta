// B8: the "From study data" panel (es-plus.js) lacked escalc's SMD (Hedges' g from means, SDs and n: the most used
// continuous-outcome measure) and the one-group log measures MNLN, CVLN and SDLN.
// R reference: tests/fixtures/esplus-b8-oracle.json, written by tests/fixtures/esplus-b8-oracle.R (Rscript, metafor
// escalc defaults). Inputs escalc stops on or scores as NA/Inf must be refused, never shown.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const oracle=require('./fixtures/esplus-b8-oracle.json');
const ROOT=path.resolve(__dirname,'..');

function load(){
 const ctx={document:{readyState:'loading',addEventListener(){}},console};
 ctx.window=ctx; vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(path.join(ROOT,'../shared/effect-size-accuracy.js'),'utf8'),ctx);
 vm.runInContext(fs.readFileSync(path.join(ROOT,'es-plus.js'),'utf8'),ctx);
 return ctx.AlmEsPlus;
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(b)),a+' vs '+b);
const KEYS=['m1i','sd1i','n1i','m2i','sd2i','n2i','mi','sdi','ni'];

for(const [i,c] of oracle.cases.entries()) test('escalc '+c.measure+' case '+(i+1)+(c.error?' (R: '+c.error+')':''),()=>{
 const E=load();
 assert.ok(E.MEASURES[c.measure],c.measure+' is offered');
 const v={}; for(const k of KEYS) if(c[k]!==undefined) v[k]=c[k];
 // The panel asks for exactly the arguments escalc uses for this measure.
 assert.deepEqual([...E.fieldsOf(c.measure).map(f=>f[0])].sort(),Object.keys(v).sort());
 if(c.error){ assert.throws(()=>E.compute(c.measure,v),e=>e.name==='RangeError' && e.espRefusal===true); return; }
 const r=E.compute(c.measure,v);
 close(r.yi,c.yi); close(r.vi,c.vi); close(r.sei,c.sei); close(r.lb,c['ci.lb']); close(r.ub,c['ci.ub']);
});

test('the measure menu offers SMD, MNLN, CVLN and SDLN',()=>{
 const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
 const menu=html.slice(html.indexOf('id="esp-measure"'),html.indexOf('</select>',html.indexOf('id="esp-measure"')));
 for(const m of ['SMD','MNLN','CVLN','SDLN']) assert.match(menu,new RegExp('<option value="'+m+'">'));
});

test('the log-scale one-group measures are back-transformed with exp, as summary.escalc(transf = exp)',()=>{
 const E=load(), c=oracle.cases.find(x=>x.measure==='MNLN'&&!x.error);
 const r=E.compute('MNLN',{mi:c.mi,sdi:c.sdi,ni:c.ni});
 close(r.bt.yi,Math.exp(c.yi)); close(r.bt.lb,Math.exp(c['ci.lb'])); close(r.bt.ub,Math.exp(c['ci.ub']));
 assert.equal(E.rTransf('MNLN',{}),'exp');
});
