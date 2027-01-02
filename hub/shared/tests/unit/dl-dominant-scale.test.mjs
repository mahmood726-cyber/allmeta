// Dominant-weight DL regression: execute the scale expressions from production sources,
// plus the public engine entrypoints below. The R fixture records that raw metafor DL
// itself cancels on this input; its PM and REML fits corroborate the two-study closed form.
// The source markers identify individual embedded copies without a parser dependency.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const cases = JSON.parse(readFileSync(new URL('./dl-dominant-scale-cases.json', import.meta.url)));
const ref = JSON.parse(readFileSync(new URL('./dl-dominant-reference.json', import.meta.url)));
const sourcePath = f => process.env.DL_SOURCE_ROOT && existsSync(path.join(process.env.DL_SOURCE_ROOT,f)) ? path.join(process.env.DL_SOURCE_ROOT,f) : fileURLToPath(new URL(f,root));
const read = f => readFileSync(sourcePath(f), 'utf8');
function expression(c) {
  const src = read(c.file), marker = `/* dl-scale:${c.id} */`;
  if (c.generated) {
    const start = src.indexOf(c.generatedAnchor + c.generated);
    if (start >= 0) return '(' + src.slice(start + c.generatedAnchor.length, start + c.generatedAnchor.length + c.generated.length) + ')';
  }
  const at = src.indexOf(marker);
  if (at < 0) {
    const start = src.indexOf(c.anchor + c.old);
    assert.ok(start >= 0, `missing original location ${c.file}:${c.line}`);
    assert.equal(src.slice(start + c.anchor.length, start + c.anchor.length + c.old.length), c.old);
    return c.old;
  }
  const start = at + marker.length;
  // The replacement is a parenthesised IIFE call. Compile success locates its end,
  // without copying the production formula into the test.
  for (let end = src.indexOf(')', start); end >= 0; end = src.indexOf(')', end + 1)) {
    const candidate = src.slice(start, end + 1).trim();
    try { new vm.Script(`(${candidate})`); if (candidate.endsWith(`, ${c.total})`)) return candidate; } catch {}
  }
  throw new Error(`No scale expression for ${c.file}:${c.line}`);
}
function context(c, weights, original = false) {
  const total = weights.reduce((a,b) => a+b, 0), square = weights.reduce((a,b) => a+b*b, 0);
  if (c.generated) {
    const env = {};
    if (original) {
      env[c.oldTotal] = total;
      if (c.oldWeights) env[c.oldWeights] = weights;
      if (c.oldSquare) env[c.oldSquare] = square;
    } else {
      env[c.total] = total;
      if (c.weights.startsWith('e.map(')) env.e = weights.map(w => ({se:Math.sqrt(1/w)}));
      else env[c.weights] = weights;
    }
    return env;
  }
  const env = { sum: a => a.reduce((s,x)=>s+x,0) };
  for (const name of ['w','w0','wi','wiDL','wf','ws','wsNew','weights','vi']) env[name] = weights;
  for (const name of ['sw','sv','swi','sws','swsNew','sumW','sumWw','swI','swO']) env[name] = total;
  for (const name of ['sw2','sv2','swi2','sumW2','sW2','sW2s','sumW2w','sw2I','sw2O']) env[name] = square;
  if (/^[a-zA-Z_$][\w$]*$/.test(c.weights)) env[c.weights] = weights;
  if (/^[a-zA-Z_$][\w$]*$/.test(c.total)) env[c.total] = total;
  const sq = /-\s*\(?([\w$]+)\s*\/[^/]+$/.exec(c.old);
  if (sq) env[sq[1]] = square;
  env.variances = weights.map(w=>1/w);
  env.seTE = weights.map(w=>Math.sqrt(1/w));
  if(c.weights.startsWith('e.map(')) env.e=weights.map(w=>({se:Math.sqrt(1/w)}));
  if(c.weights.startsWith('vi.map(')) env.vi=weights.map(w=>1/w);
  env.studies = weights.map(w=>({se:Math.sqrt(1/w)}));
  env.trimmed = weights.map(w=>({w}));
  env.siteResults = weights.map(w=>({}));
  env.members = weights.map(w=>({se:Math.sqrt(1/w)}));
  env.fixed = {sumWeights:total,sumWeightsSquared:square};
  env.Stats = {sum:a=>a.reduce((s,x)=>s+x,0)};
  env.v = weights.map(w => 1/w);
  env.rows = weights.map((w,i) => ({study:'one',se:Math.sqrt(1/w),yi:i*10,vi:1/w}));
  env.byStudy = {one:env.rows}; env.ipds = env.obs = env.rows; env.tau2Rct = 0;
  return env;
}
for (const c of cases) {
  test(`${c.file}:${c.line} ${c.function}: singleton scale stays zero (including subgroup contributions)`, () => {
    for (const weights of [[1], [1e20]]) {
      const expr = expression(c);
      assert.equal(vm.runInNewContext(expr, context(c, weights, expr === c.old)), 0);
    }
  });
  test(`${c.file}:${c.line} ${c.function}: dominant DL scale agrees with independent reference`, () => {
    for (const weights of [[1e20,1],[1,1e20]]) {
      const expr = expression(c);
      const C = vm.runInNewContext(expr, context(c,weights,expr===c.old));
      assert.ok(Number.isFinite(C) && Math.abs(C-ref.scale)<1e-6, `C=${C}, expected ${ref.scale}`);
      const tau2 = (ref.Q-ref.df)/C;
      assert.ok(Math.abs(tau2-ref.tau2)<1e-6, `tau2=${tau2}, expected ${ref.tau2}`);
    }
  });
  test(`${c.file}:${c.line}: ordinary scale unchanged within 1e-9`, () => {
    const weights = [.2,.25,.18,.3,.22,.28,.35,.15].map(s=>1/(s*s));
    const expr=expression(c), before=vm.runInNewContext(c.old,context(c,weights,true)), after=vm.runInNewContext(expr,context(c,weights,expr===c.old));
    assert.ok(Math.abs(before-after)<1e-9, `${before} -> ${after}`);
  });
}
// Real public engine entrypoints, in addition to the individual source kernels above.
const y=[0,10], v=[1e-20,1], se=[1e-10,1], rows=y.map((yi,i)=>({yi,vi:v[i]}));
const engines = [
 ['shared/pima.js', m=>m.tau2DL(y,se).tau2h],
 ['shared/personalised-te.js',m=>m._tau2_DL(rows)],
 ['shared/rve.js',m=>m.tau2_DL_simple(y,v)],
 ['shared/ma-core.js',m=>m.tau2DL(y,v)],
 ['shared/cross-design.js',m=>m._tau2_DL(y,v)],
 ['shared/cross-network-synthesis.js',m=>m._tau2_DL(rows)],
 ['nma-survival-nph/parity-b3.js',m=>m.generic(y.map((TE,i)=>({TE,seTE:se[i]}))).tau2],
];
for(const [file,run] of engines) test(`${file}: actual engine dominant-weight tau2`,()=>{
  const result=run(require(sourcePath(file)));
  assert.ok(Math.abs(result-ref.tau2)<1e-6,`${result} vs ${ref.tau2}`);
});

for (const method of ['estimateTauDL','estimateTauEB']) test(`HTA ${method}: individual weights retain dominant-study information`,()=>{
 const {MetaAnalysisMethods}=require(sourcePath('HTA/src/engine/metaMethods.js'));
 const result=MetaAnalysisMethods.prototype[method](100,1,1e20,1e40,[1e20,1]);
 assert.ok(Math.abs(result-ref.tau2)<1e-6,`${result} vs ${ref.tau2}`);
});

// Execute complete inline/private engine functions as well as their individual scale terms.
function inlineFunction(file, name, globals = {}) {
  const src=read(file), start=src.indexOf(`function ${name}(`);
  assert.ok(start>=0, `missing ${name} in ${file}`);
  for(let end=src.indexOf('}',start);end>=0;end=src.indexOf('}',end+1)) {
    try { return vm.runInNewContext('('+src.slice(start,end+1)+')',globals); } catch(e) { if(!(e instanceof SyntaxError)&&e.name!=='SyntaxError') throw e; }
  }
  throw new Error(`Incomplete function ${name}`);
}
const inlineEngines = [
 ['limit-ma/index.html','dl',f=>f(y.map((te,i)=>({te,se:se[i]}))).tau2],
 ['shared/experimental-ma.js','dl',f=>f(y,se,1).tau2],
 ['shared/experimental-ma.js','dlBase',f=>f(y,v).tau2],
 ['shared/cross-design.js','_tau2_weighted',f=>f(y,v,[1,.5])],
 ['rare-events-glmm/index.html','ivPoolWithCC',f=>f(y.map((e,i)=>{
   const a=2*(1+Math.exp(e))/v[i],b=2*(1+Math.exp(-e))/v[i],c=4/v[i];
   return {events_T:a,n_T:a+b,events_C:c,n_C:2*c};
 })).tau2],
];
for(const [file,name,run] of inlineEngines) test(`${file} ${name}: complete inline engine agrees with reference`,()=>{
 const value=run(inlineFunction(file,name)); assert.ok(Math.abs(value-ref.tau2)<1e-6,`${value} vs ${ref.tau2}`);
});
for(const stream of ['ipd','obs']) test(`cross-network ${stream} bias DL: actual stream fit agrees with reference`,()=>{
 const engine=require(sourcePath('shared/cross-network-synthesis.js'));
 const data=[{contrast:'A vs B',design:'rct',yi:0,vi:1},...rows.map(r=>({...r,contrast:'A vs B',design:stream}))];
 const result=engine.fit(data).contrasts['A vs B'];
 const value=result['sigma2_'+stream];assert.ok(Math.abs(value-ref.tau2)<1e-6,`${value} vs ${ref.tau2}`);
});

// Blob workers are executable source too; decode and execute each shipped GOSH copy.
for (const file of [...new Set(cases.filter(c=>c.function==='embedded worker DL').map(c=>c.file))]) {
 test(`${file}: complete embedded GOSH worker dominant-weight fit`,()=>{
  const src=read(file); let code;
  for(const match of src.matchAll(/new Blob\(\[("(?:\\.|[^"\\])*")/g)) {
   const candidate=JSON.parse(match[1]);if(candidate.includes('function goshWorker(')){code=candidate;break;}
  }
  assert.ok(code,`missing worker in ${file}`);
  const ctx={self:{postMessage(){} }};vm.createContext(ctx);vm.runInContext(code,ctx);
  const result=ctx.goshWorker(y,v,10);
  assert.equal(result.results.length,1);
  assert.ok(Math.abs(result.results[0].tau2-ref.tau2)<1e-6,`${result.results[0].tau2} vs ${ref.tau2}`);
 });
}

// Complete primary DL functions catch algebraically equivalent minified expressions.
for(const file of [...new Set(cases.filter(c=>c.function==='estimateTau2_DL').map(c=>c.file))]) {
 test(`${file}: primary DL function agrees with the two-study reference`,()=>{
  const sum=inlineFunction(file,'sum');
  const result=inlineFunction(file,'estimateTau2_DL',{sum})(y,v);
  assert.ok(Math.abs(result.tau2-ref.tau2)<1e-6,`${result.tau2} vs ${ref.tau2}`);
 });
}
for(const file of ['IPD-Meta-Pro/dev/modules/02_21_benchmark-datasets.js','IPD-Meta-Pro/ipd-meta-pro.html']) {
 test(`${file}: complete benchmark DL function agrees with reference`,()=>{
  const result=inlineFunction(file,'runRandomEffectsDL')(rows);
  assert.ok(Math.abs(result.tau2-ref.tau2)<1e-6,`${result.tau2} vs ${ref.tau2}`);
 });
}
for(const [file,name] of [['hsroc/index.html','uniPool'],['shared/diagnostic-plots.js','_dl']]) {
 test(`${file}: complete ${name} dominant-weight DL fit`,()=>{
  const result=inlineFunction(file,name)(y,v);
  assert.ok(Math.abs(result.tau2-ref.tau2)<1e-6,`${result.tau2} vs ${ref.tau2}`);
 });
}
test('bayesian-ma: actual optional DL comparison agrees with reference',()=>{
 const result=require(sourcePath('bayesian-ma/parity-b2.js')).DL(y.map((est,i)=>({est,se:se[i]})));
 assert.ok(Math.abs(result-ref.tau2)<1e-6,`${result} vs ${ref.tau2}`);
});

test('gosh/index.html: complete preview pool agrees with reference',()=>{
 const file='gosh/index.html',fitNumber=inlineFunction(file,'fitNumber');
 const result=inlineFunction(file,'pool',{fitNumber})(y.map((te,i)=>({te,se:se[i]})),'DL');
 assert.ok(Math.abs(result.tau2-ref.tau2)<1e-6,`${result.tau2} vs ${ref.tau2}`);
});
test('quantile-ma: complete median-variance CD fit agrees with reference',()=>{
 const result=require(sourcePath('quantile-ma/pool-medians.js')).cd(y.map((med,i)=>({med,medVar:v[i]})),'RE',.95);
 assert.ok(Math.abs(result.tausq-ref.tau2)<1e-6,`${result.tausq} vs ${ref.tau2}`);
});

test('HTA pooled DL analysis passes individual weights through the real caller',()=>{
 const {MetaAnalysisMethods}=require(sourcePath('HTA/src/engine/metaMethods.js'));
 const result=new MetaAnalysisMethods({method:'DL',autoHKSJ:false}).calculatePooledEffect(y.map((effect,i)=>({effect,se:se[i]})));
 assert.ok(Math.abs(result.heterogeneity.tauSquared-ref.tau2)<1e-6,`${result.heterogeneity.tauSquared} vs ${ref.tau2}`);
});
test('HTA legacy aggregate APIs refuse under-resolved inputs and preserve ordinary callers',()=>{
 const {MetaAnalysisMethods}=require(sourcePath('HTA/src/engine/metaMethods.js'));
 for(const method of ['estimateTauDL','estimateTauEB']) {
  assert.throws(()=>MetaAnalysisMethods.prototype[method](100,1,1e20,1e40),/individual weights/i);
  const w=[4,9,16],W=29,W2=4*4+9*9+16*16;
  const old=MetaAnalysisMethods.prototype[method](100,2,W,W2);
  const stable=MetaAnalysisMethods.prototype[method](100,2,W,W2,w);
  assert.ok(Math.abs(old-stable)<1e-9);
 }
});

// IPD-Meta-Pro/dev/modules is rebuilt from the shipped page (dev/tests/modules_match_shipped.test.cjs keeps them equal), so the page cases above
// cover the modules too; the separate per-module cases pinned the old, out-of-date module layout and were removed. What remains to check is that
// every dominant-weight fix marker of the page is also in the modules.
test('IPD-Meta-Pro modules carry every dominant-weight fix marker the page carries', () => {
  const manifestPath = 'IPD-Meta-Pro/dev/modules/manifest.json';
  if (!existsSync(sourcePath(manifestPath))) return;   // sparse checkout without the modules
  const order = JSON.parse(read(manifestPath)).order;
  const modules = order.map((f) => read('IPD-Meta-Pro/dev/modules/' + f)).join('\n');
  const page = read('IPD-Meta-Pro/ipd-meta-pro.html');
  const ids = [...new Set([...page.matchAll(/dl-scale:([0-9a-f]+)/g)].map((m) => m[1]))];
  assert.ok(ids.length >= 24, 'markers in the page: ' + ids.length);
  for (const id of ids) assert.ok(modules.includes('dl-scale:' + id), 'module text lacks the marker ' + id);
});
