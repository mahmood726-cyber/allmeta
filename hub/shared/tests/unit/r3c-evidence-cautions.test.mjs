import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
// Execute the shipped function, preserving its body; dependencies are supplied by each test.
function fn(path, name, globals = {}) {
  const src = read(path), start = src.search(new RegExp('^    function ' + name + '\\(', 'm'));
  assert.ok(start >= 0, name + ' exists');
  const end = src.indexOf('\n    }', start) + 6;
  return vm.runInNewContext('(' + src.slice(start, end) + ')', globals);
}

test('F1: threshold screen reports n and p, separately from fitted HSROC correlation', () => {
  for (const page of ['dta-sroc', 'hsroc']) {
    const html = read(page + '/index.html');
    assert.doesNotMatch(html, /threshold effect likely|advanced-stats\.md recommends/);
    assert.match(html, /AlmThresholdScreen/);
  }
  const T = require('../../../../shared/threshold-screen.js');
  const r = T.compute([1,2,3,4,5], [1,2,3,5,4]);
  assert.ok(Math.abs(r.rho - .9) < 1e-12);
  assert.ok(Math.abs(r.p - 1/12) < 1e-12);
  assert.equal(r.n, 5);
  assert.match(T.describe(r), /exact permutation/);
  assert.doesNotMatch(T.describe(r), /consistent with a threshold effect/);
  assert.match(T.describe(r), /a low-powered screen, not a test of the threshold/);
  assert.match(T.describe(T.compute([1,2,3,4,5], [1,2,3,4,5])), /consistent with a threshold effect/);
  assert.doesNotMatch(read('workflow/diagnostic-test-accuracy/index.html'), /r > 0.6 is a threshold effect|advanced-stats\.md/);
});

test('F2: NMA neutral league cells include zero; common-effect heterogeneity banner and ranking direction', () => {
  const html = read('nma/index.html');
  const line = html.match(/const cls = ([^;]+); \/\/ green/)[1];
  const color = (e, smaller = true) => vm.runInNewContext(line, {e, smaller});
  assert.equal(color({est: -.2, lo: -.5, hi: .1}), '');
  assert.equal(color({est: -.2, lo: -.5, hi: 0}), '');
  assert.equal(color({est: -.2, lo: -.5, hi: -.1}), 'pos');
  assert.equal(color({est: -.2, lo: -.5, hi: -.1}, false), 'neg');
  assert.match(html, /recommend random effects/i);
  assert.match(html, /Ranking direction:/);
});

test('F3: TSA Crossed card discloses fixed-effect heterogeneity and boundary limitations', () => {
  const html = read('tsa/index.html');
  assert.match(html, /crossing a boundary is not proof/);
  assert.match(html, /no futility boundary is computed/);
  assert.match(html, /RIS and Z are not heterogeneity-adjusted/);
  const caution = fn('tsa/index.html', 'crossingCaution', {window: {AlmTail: require('../../../../shared/upper-tail.js')}});
  assert.match(caution([{est:0,se:.1},{est:1,se:.1}], 'FE'), /not heterogeneity-adjusted/);
  assert.doesNotMatch(caution([{est:0,se:.1},{est:0,se:.1}], 'FE'), /not heterogeneity-adjusted/);
  assert.doesNotMatch(caution([{est:0,se:.1},{est:1,se:.1}], 'DL'), /not heterogeneity-adjusted/);
});

test('F4: sequential power reaches engine and exported R, patient information is labelled', () => {
  const p = loadPage('sequential-ma/index.html', {shared:['shared/sequential-ma.js'], pick:s=>s.includes('function run()')});
  p.el('src').value = '0.25,1\n0.5,2\n1,2.5'; p.el('f-alpha').value = '.05';
  p.el('f-family').value = 'OBF'; p.el('f-futility').value = '1'; p.el('f-power').value = '90';
  let opts;
  const original = p.ctx.AlmSequentialMA.computeBoundary;
  p.ctx.AlmSequentialMA.computeBoundary = (looks, o) => {opts=o; return original(looks,o);};
  p.fire('f-alpha', 'input');
  assert.ok(opts, p.el('overall').textContent);
  assert.ok(Math.abs(opts.beta - .1) < 1e-12);
  assert.match(p.html, /sum 1\/SE/);
  assert.match(read('sequential-ma/rcheck.js'), /state.beta/);
});

test('F5: publication-bias extra tables reuse small-k and binary cautions', () => {
  const html = read('pubbias-tests/index.html'), plus = read('pubbias-tests/plus-ui.js');
  assert.match(plus, /\.smallK\(/);
  assert.match(plus, /\.binaryCaveat/);
  assert.match(html, /no evidence of small-study effects detected \(this does not show there is no bias\)/);
});

test('F6: Peto safeguard reacts to arm imbalance and >10% OR discrepancy', () => {
  assert.doesNotMatch(read('mh-peto/index.html'), /No continuity correction needed/);
  const caution = fn('mh-peto/index.html', 'petoCaution');
  assert.match(caution([{n1:151,n2:100}], {est:1}, {est:1}), /arm-size ratio/);
  assert.match(caution([{n1:100,n2:100}], {est:1}, {est:1.11}), /10%/);
  assert.equal(caution([{n1:150,n2:100}], {est:1}, {est:1.09}), '');
});

test('F7: RMST mixed horizons refuse pooling, KH uses t and small-k note is visible', () => {
  const p = loadPage('rmst-ma/index.html', {shared:['shared/ma-core.js','rmst-ma/qnorm-as241.js'], pick:s=>s.includes('function run()')});
  p.el('f-method').value = 'REML'; p.el('f-ci').value = 'knha';
  p.el('f-data').value = 'A,0,1\nB,2,1'; p.fire('f-method', 'change');
  let r = p.ctx._almLastRMST(); assert.ok(r);
  assert.equal(r.test, 'knha');
  assert.ok((r.ciHi-r.mu)/r.se > 12.7);
  assert.match(p.el('headline').innerHTML, /k&lt;5: CI likely too narrow/);
  assert.match(p.el('horizon-note').textContent, /assum.*tau\* is common/i);
  p.el('f-data').value = 'label,RMST difference,SE,horizon\nA,0,1,12\nB,2,1,24';
  p.fire('f-method','change');
  assert.equal(p.ctx._almLastRMST(), null);
  assert.match(p.el('headline').textContent, /Cannot pool.*horizons differ/i);
});

test('F8: quantile pooling uses PM with HKSJ and warns at small k', () => {
  require('../../../../shared/ma-core.js');
  const Q = require('../../../../shared/quantile-ma-v1.js');
  const y=[.1,.9,.2,.15], se=[.05,.3,.4,.1];
  const r = Q.analyze({quantiles:[.25,.75],studies:y.map((v,i)=>({est:[v,v+.1],se:[se[i],se[i]]}))});
  // Independent SciPy brentq root of Q(tau2)=3 on the supplied synthetic inputs.
  assert.ok(Math.abs(r.profile[0].tau2 - .07353742246460258) < 1e-6, 'tau2=' + r.profile[0].tau2);
  assert.ok(Math.abs((r.profile[0].ciHi-r.profile[0].est)/r.profile[0].se - 3.182446305) < 1e-6);
  assert.match(r.warnings.join(' '), /k<10/);
});

test('F9: subgroup Q=600 upper tail survives numerical calculation and export', () => {
  const p=loadPage('cumulative-subgroup/index.html',{shared:['shared/ma-core.js','shared/upper-tail.js'],globals:{MutationObserver:class{observe(){}disconnect(){}}},pick:s=>s.includes('const LS_KEY = "cumulative-subgroup-v1"')});
  const r=p.ctx.__almSubgroup([{group:'A',est:0,v:1},{group:'B',est:Math.sqrt(1200),v:1}]);
  assert.ok(Math.abs(r.Q_bw-600)<1e-10);
  assert.ok(Math.abs(r.pQ / 1.674167984691e-132 - 1) < 1e-10, 'pQ='+r.pQ);
  const run = effect=>p.ctx.__almCumSubValidationRun(`A,0,1,2020,A\nB,${effect},1,2020,B`,'subgroup','Synthetic regression');
  assert.equal(JSON.parse(JSON.stringify(run(Math.sqrt(1200)).summary)).pQ, r.pQ);
  assert.equal(run(100).summary.pQ,'<1e-300');
  const h=read('cumulative-subgroup/index.html'); assert.match(h, /pQ: sub.pQ/); assert.match(h, /upper-tail.js/);
});

test('F10: funnel LFK verdict suppressed below five, trim-and-fill small-k caveat', () => {
  const statsWrap={innerHTML:''};
  const render=fn('funnel-plot/index.html','renderStats', {statsWrap,window:{},fmt:String,fmtP:String,statCard:(k,v)=>k+': '+v+'; '});
  render([{}, {}, {}], null, null, {k0:0,side:'left',mu:0,ciLo:-1,ciHi:1}, {lfk:0,interpretation:'no asymmetry'});
  assert.doesNotMatch(statsWrap.innerHTML, /no asymmetry/);
  assert.match(statsWrap.innerHTML, /k&lt;5|k<5/);
  assert.match(statsWrap.innerHTML, /[Tt]rim-and-fill.*fewer than 10/);
});

test('F1 integration: both DTA pages render the exact five-study screen', () => {
  const data = [10,20,30,40,50].map((tp,i) => `S${i+1},${tp},${[10,20,30,50,40][i]},${100-tp},${100-[10,20,30,50,40][i]}`).join('\n');
  for (const page of ['dta-sroc','hsroc']) {
    const p = loadPage(page+'/index.html', {shared:['shared/dta-bivariate.js','shared/upper-tail.js','shared/threshold-screen.js'], pick:s=>s.includes('function readState()')});
    if (page==='dta-sroc') {
      const old=p.ctx.alm;
      p.ctx.alm=new Proxy({}, {get:(t,k)=>k==='analysisLifecycle' ? f=>f : old[k]});
      vm.runInContext([...p.html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(s=>s.includes('function readState()')),p.ctx);
    }
    p.ctx.__almRestore({data, method:'reml', cc:'none', cov:'', title:''});
    const out = p.el('warn-banner').textContent + p.el('warn-banner').innerHTML + p.el('summary-wrap').innerHTML;
    assert.match(out, /n = 5, p = 0.0833/);
    assert.doesNotMatch(out, /consistent with a threshold effect/);
    if (page==='hsroc') assert.match(out, /not Spearman rho/);
    else assert.equal(p.ctx.__almResults().spearman_screen.p, 1/12);
  }
});

test('F1 edge cases: ties, undefined ranks and larger-sample labelled approximation', () => {
  require('../../../../shared/upper-tail.js');
  const T=require('../../../../shared/threshold-screen.js');
  assert.equal(T.compute([1,1,2],[1,1,2]).p, 1/3);
  assert.equal(T.compute([1,1,1],[1,2,3]).p, null);
  const x=Array.from({length:10},(_,i)=>i), y=[0,1,2,3,4,5,6,7,9,8];
  const r=T.compute(x,y); assert.ok(r.p>0 && r.p<.05); assert.match(T.describe(r), /t approximation.*df=8/);
});

test('F2 integration: NMA banner follows fitted heterogeneity without changing model', () => {
  const p=loadPage('nma/index.html',{shared:['shared/nma-multiarm-v1.js'],pick:s=>s.includes('const fields =')});
  // The generic harness absorbs lifecycle wrappers; use the real render callback here.
  p.ctx.alm={analysisLifecycle:f=>f,plotExport(){}};
  vm.runInContext([...p.html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(s=>s.includes('const fields =')),p.ctx);
  p.el('f-data').value='S1,A,B,0,0.1\nS2,A,B,1,0.1\nS3,A,B,0,0.1';
  p.el('f-model').value='fe';p.el('f-tau').value='DL';p.el('f-ref').value='A';p.el('f-dir').value='desirable';p.fire('btn-run');
  assert.match(p.el('warn-banner').innerHTML,/recommend random effects/);
  assert.equal(p.el('f-model').value,'fe');
  assert.match(p.el('sucra-host').innerHTML,/Ranking direction: smaller is better/);
  p.el('f-model').value='re';p.el('f-dir').value='undesirable';p.fire('btn-run');
  assert.doesNotMatch(p.el('warn-banner').innerHTML,/recommend random effects/);
  assert.match(p.el('sucra-host').innerHTML,/Ranking direction: larger is better/);
  p.el('f-model').value='fe';p.el('f-data').value='S1,A,B,0,0.1\nS2,A,B,0.01,0.1';p.fire('btn-run');
  assert.doesNotMatch(p.el('warn-banner').innerHTML,/recommend random effects/);
  assert.doesNotMatch(p.el('league-host').innerHTML,/class="(?:pos|neg)"/);
});

test('F5 integration: rendered PET-PEESE and trim-fill LOO tables both carry caveats', () => {
  const p=loadPage('pubbias-tests/index.html',{shared:['shared/ma-core.js','shared/selmodel.js'],pick:s=>s.includes('window.__almPubBiasEngine = {'),globals:{performance}});
  function node(){ return {children:[],textContent:'',dataset:{},style:{},classList:{add(){}},setAttribute(){},append(...xs){this.children.push(...xs);},replaceChildren(){this.children=[];}}; }
  p.ctx.document.createElement=node;
  for(const id of ['plus-pp-body','plus-loo-head','plus-loo-body','plus-loo-summary']) {
    const el=p.el(id);el.children=[];el.append=function(...xs){this.children.push(...xs);};el.replaceChildren=function(){this.children=[];};
  }
  for(const f of ['pubbias-tests/plus-engine.js','pubbias-tests/plus-ui.js']) vm.runInContext(read(f),p.ctx);
  p.el('format').value='binary';p.el('src').value='4,123,11,139\n6,306,29,303\n3,231,11,220\n62,13598,248,12867\n33,5069,47,5808';
  const r=p.ctx.AlmPubbiasPlusUI.run();assert.ok(r,p.el('plus-status').textContent);
  const text=n=>typeof n==='string'?n:n.textContent+' '+n.children.map(text).join(' ');
  for(const id of ['plus-pp-body','plus-loo-body']) {
    const out=text(p.el(id));assert.match(out,/fewer than 10/);assert.match(out,/Binary outcomes/);assert.match(out,/trim-and-fill/);
  }
});

test('F7 and F4 exports: selected interval test and beta enter generated R', () => {
  const p=loadPage('rmst-ma/index.html',{shared:['shared/ma-core.js','rmst-ma/qnorm-as241.js'],pick:s=>s.includes('function run()')});
  p.el('f-method').value='REML';p.el('f-ci').value='knha';p.el('f-data').value='A,0,1\nB,2,1';p.fire('f-ci','change');
  assert.equal(p.ctx.__almRmstRState().test,'knha');
  p.el('f-ci').value='z';p.fire('f-ci','change');
  assert.equal(p.ctx.__almRmstRState().test,'z');
  assert.ok(Math.abs((p.ctx._almLastRMST().ciHi-p.ctx._almLastRMST().mu)/p.ctx._almLastRMST().se - 1.959963984540054)<1e-12);
  const rmst=require('../../../../rmst-ma/r-check.js');
  p.el('f-ci').value='knha';p.fire('f-ci','change');
  assert.match(rmst.buildScript(p.ctx.__almRmstRState()),/test = "knha"/);
  const seq=require('../../../../shared/sequential-ma.js'), rc=require('../../../../sequential-ma/rcheck.js');
  const rows=[{kind:'tz',t:.5,z:1},{kind:'tz',t:1,z:2}];
  const state={rows,alpha:.05,beta:.1,family:'OBF',futility:true,result:seq.computeBoundary(rows,{alpha:.05,beta:.1,family:'OBF',futility:true})};
  assert.match(rc.buildRScript(state),/beta <- 0.1\n/);
});
