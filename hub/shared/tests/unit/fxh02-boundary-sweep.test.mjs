// Boundary-input sweep. All inputs below are synthetic, no external fixtures.
// Actual page engines are required, or inline functions are evaluated verbatim.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadDtaSroc as dtaHarness } from './helpers/dta-sroc-app.mjs';
const require = createRequire(import.meta.url), root = new URL('../../../../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const S = require('../../../../shared/sequential-ma.js');
const B = require('../../../../shared/bma-tau.js');
const G = require('../../../../gosh/exact-enum.js');
const GE = require('../../../../gosh/estimators.js');
const N = require('../../../../shared/nma-meta-regression.js');
const C = require('../../../../shared/cross-network-synthesis.js');
const D = require('../../../../shared/dta-bivariate.js');
const Core = require('../../../../shared/ma-core.js');
const L = require('../../../../limit-ma/limit-adjust.js');
const E = require('../../../../shared/evalue.js');
const A = require('../../../../assumption-sliders/engine.js');
const BF = require('../../../../bayesian-ma/bayes-full.js');
require('../../../../bayesian-ma/input-checks.js');
const BI = globalThis.BayesInput;
const loadEvalue = require('../../../../evalue/tests/page-harness.cjs');
const near = (a, b, tol = 1e-6) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} vs ${b}`);
function inline(page, names, extra = '') {
  const html = read(`${page}/index.html`), ctx = { window: { AlmMaCore: Core } };
  const chunks = names.map(name => {
    const start = html.indexOf(`    function ${name}(`);
    assert.ok(start >= 0, `${page}: ${name} exists in shipped HTML`);
    const end = html.indexOf('\n    }', start);
    assert.ok(end > start);
    return html.slice(start, end + 6);
  });
  vm.createContext(ctx); vm.runInContext(extra + '\n' + chunks.join('\n'), ctx);
  return ctx;
}
const GP = inline('gosh', ['parse', 'fitNumber', 'pool', 'allSubsets']);
const LP = inline('limit-ma', ['pool', 'dl', '_mean', '_varS', 'radialReg', 'limitMA']);
const BP = inline('bayesian-ma', ['posterior'], 'var Z975 = 1.959963984540054;');
const sequentialHTML = read('sequential-ma/index.html'), SP = vm.createContext({});
vm.runInContext(sequentialHTML.slice(sequentialHTML.indexOf('    var NUMBER_CELL ='), sequentialHTML.indexOf('    function fmt(')), SP);
const BParser = inline('bma-tau-priors', ['parse']);
const crossHTML = read('cross-network/index.html'), CP = vm.createContext({});
vm.runInContext(crossHTML.slice(crossHTML.indexOf('    function strictNum('), crossHTML.indexOf('    function fmt(')), CP);
const rows = (k, c = 1) => Array.from({ length: k }, (_, i) => ({ label: `synthetic-${i}`, te: (i - 1) * .5 * c, se: .2 * c }));
const nrows = (k, c = 1) => rows(k, c).map((r, i) => ({ studyId: r.label, trtA: 'A', trtB: 'B', yi: r.te, sei: r.se, covariate: i }));
const crows = (k, c = 1) => rows(k, c).map(r => ({ contrast: 'A_vs_B', design: 'rct', yi: r.te, vi: r.se * r.se }));
const csv = (k, c = 1) => 'study,yi,sei\n' + rows(k, c).map(r => `${r.label},${r.te},${r.se}`).join('\n');

test('fxH02 sweep engine wiring matches all ten page script tags', () => {
  for (const [page, file] of [
    ['sequential-ma', '../shared/sequential-ma.js'], ['bma-tau-priors', '../shared/bma-tau.js'],
    ['gosh', 'exact-enum.js'], ['nma-meta-reg', '../shared/nma-meta-regression.js'],
    ['cross-network', '../shared/cross-network-synthesis.js'], ['dta-sroc', '../shared/dta-bivariate.js'],
    ['limit-ma', 'limit-adjust.js'], ['evalue', '../shared/evalue.js'],
    ['assumption-sliders', 'engine.js'], ['bayesian-ma', 'bayes-full.js'],
  ]) assert.ok(read(`${page}/index.html`).includes(`src="${file}"`), page);
});

test('fxH02 sequential: k=0..3, input order and duplicate information fractions', () => {
  assert.throws(() => S.computeBoundary([]), /non-empty/);
  for (let k = 1; k <= 3; k++) {
    const looks = Array.from({ length: k }, (_, i) => ({ t: (i + 1) / 3, z: -.5 + i / 2 }));
    const a = S.computeBoundary(looks, { family: 'LINEAR' });
    assert.equal(a.looks.length, k);
    assert.deepEqual(S.computeBoundary(looks.toReversed(), { family: 'LINEAR' }), a);
    near(a.looks.reduce((s, r) => s + r.spend_alpha, 0), .05 * k / 3);
  }
  assert.throws(() => S.computeBoundary([{ t: .5, z: 0 }, { t: .5, z: 1 }]), /strictly increasing/);
});
test('fxH02 sequential: invalid rows are rejected by real parser; unit changes preserve Z', () => {
  for (const text of ['1,0,10', '1,-1,10', 'bad,.2,10', '1,.2,-10']) assert.ok(SP.parse(text).errors.length, text);
  for (const c of [1e-12, 1, 1e12]) {
    const q = S.looksFromRows([{ y_cum: -.2 * c, se_cum: .1 * c, n_cum: 100 }], { ris: 100 });
    near(q[0].z, -2); near(q[0].t, 1);
    assert.equal(S.computeBoundary(q).decision, 'reject-H0');
  }
  assert.throws(() => S.computeBoundary([{ t: -1, z: 0 }]), /fractions/);
});

test('fxH02 BMA: k=0..3, equal effects, heavy-tail SD and study order', () => {
  const models = [{ name: 'HN', prior: B.halfNormal(.5) }];
  assert.equal(B.fit([], [], models).ok, false);
  for (let k = 1; k <= 3; k++) {
    const q = B.fit(Array(k).fill(.2), Array(k).fill(.04), models);
    assert.equal(q.ok, true); near(q.muHat, .2); assert.ok(q.sePost > 0);
    near((q.ci_lo + q.ci_hi) / 2, .2);
  }
  // Infinite second moment for k=2 with an inverse-gamma(.1,.1) tau2 prior is intentional.
  assert.equal(B.fit([.1,.3], [.04,.09], [{ name: 'IG', prior: B.invGamma(.1,.1) }]).sePost, Infinity);
  const y = [-.2,.3,.8], v = [.04,.09,.01];
  const a = B.fit(y,v,models), b = B.fit(y.toReversed(),v.toReversed(),models);
  for (const key of ['muHat','sePost','ci_lo','ci_hi']) near(a[key],b[key]);
});
test('fxH02 BMA: page parser rejects zero/negative/nonnumeric variances without inventing IDs', () => {
  for (const bad of [0,-1,'NaN','bad']) assert.ok(BParser.parse(`same,.2,${bad}\nsame,.4,.04`).errors.length);
  const q=BParser.parse('same,-.2,.04\nsame,.3,.04');
  assert.equal(q.errors.length,0);assert.equal(q.rows.length,2);assert.equal(q.rows[0].label,q.rows[1].label);
});

test('fxH02 GOSH: k=0..3, equal variances and exact subset count', () => {
  assert.throws(() => G.run([], [], 'DL'), /1\.\.30/);
  for (let k = 1; k <= 3; k++) {
    const r = rows(k), q = G.run(r.map(x=>x.te), r.map(x=>x.se), 'DL');
    assert.equal(q.n_subsets, 2 ** k - 1);
    assert.equal(GP.allSubsets(r,'DL').length, 2 ** k - 1);
    assert.ok(Number.isFinite(q.mean_est));
  }
});
test('fxH02 GOSH: bad SEs, large/tiny units, duplicate labels and study order', () => {
  for (const bad of [0,-1,NaN,'bad']) assert.throws(() => G.run([0,.2,.4],[.2,bad,.2],'DL'));
  const base = GP.pool(rows(3),'DL');
  for (const c of [1e-12,1e12]) {
    const r = rows(3,c), q = GP.pool(r,'DL');
    near(q.mu/c,base.mu); near(q.se/c,base.se); near(q.tau2/(c*c),base.tau2);
    const e = GE.enumerate(r.map(x=>x.te),r.map(x=>x.se),'REML'); assert.equal(e.nFit,7);
  }
  const r = rows(3).map(x=>({...x,label:'duplicate'}));
  near(GP.pool(r.toReversed(),'DL').se,base.se);
  const a=G.run(r.map(x=>x.te),r.map(x=>x.se),'DL'), b=G.run(r.toReversed().map(x=>x.te),r.toReversed().map(x=>x.se),'DL');
  near(a.mean_est,b.mean_est); near(a.mean_i2,b.mean_i2);
});

test('fxH02 NMA: k=0..3 and duplicate study IDs', () => {
  for (const k of [0,1]) assert.throws(() => N.fit(nrows(k),['A','B'],{method:'FE'}));
  for (const k of [2,3]) {
    const q = N.fit(nrows(k),['A','B'],{method:'FE'});
    assert.equal(q.n,k); near(q.gamma.B.estimate,.5); assert.equal(q.QEdf,k-2);
  }
  assert.throws(() => N.fit(nrows(3).map(r=>({...r,studyId:'duplicate'})),['A','B']), /wrong number of comparisons/);
});
test('fxH02 NMA: scale, row order, negative effects and explicit invalid-row reporting', () => {
  const a=N.fit(nrows(3),['A','B'],{method:'REML'});
  for (const c of [1e-12,1,1e12]) {
    const q=N.fit(nrows(3,c).toReversed(),['A','B'],{method:'REML'});
    near(q.gamma.B.estimate/c,a.gamma.B.estimate); near(q.gamma.B.se/c,a.gamma.B.se);
  }
  for (const bad of [0,-1,NaN,'bad']) {
    const r=nrows(4);r[0].sei=bad;
    const q=N.fit(r,['A','B'],{method:'FE'});
    assert.equal(q.droppedRows.length,1);assert.equal(q.n,3);
  }
});

test('fxH02 cross-network: k=0..3, equal variances and t(k-1) prediction interval', () => {
  assert.throws(()=>C.fit([]),/no rows/);
  for (let k=1;k<=3;k++) {
    const q=C.fit(crows(k)).contrasts.A_vs_B;
    assert.equal(q.k_rct,k);assert.ok(Number.isFinite(q.se_synthesis));
    if(k===1) assert.equal(q.pi_lo,null);
    if(k===2) near((q.pi_hi-q.mu_anchor)/Math.sqrt(q.tau2_rct+q.se_anchor*q.se_anchor),12.7062047361747);
    if(k===3) near((q.pi_hi-q.mu_anchor)/Math.sqrt(q.tau2_rct+q.se_anchor*q.se_anchor),4.30265272974946);
  }
});
test('fxH02 cross-network: mixed evidence streams scale and reorder consistently', () => {
  const r=[...crows(3),...crows(3).map(x=>({...x,design:'obs',yi:x.yi+.2})),...crows(2).map(x=>({...x,design:'ipd'}))];
  const a=C.fit(r).contrasts.A_vs_B;
  for (const c of [1e-12,1,1e12]) {
    const q=C.fit(r.toReversed().map(x=>({...x,yi:x.yi*c,vi:x.vi*c*c}))).contrasts.A_vs_B;
    for(const key of ['mu_synthesis','se_synthesis','ci_lo','ci_hi'])near(q[key]/c,a[key]);
  }
});
test('fxH02 cross-network: page parser flags invalid variance/effect rows before pooling', () => {
  for(const bad of [0,-1,'NaN','bad'])assert.equal(CP.parse(`A_vs_B,.2,.04,rct\nA_vs_B,.3,${bad},obs`).bad.length,1);
  assert.equal(CP.parse('A_vs_B,.2,.04,rct\nA_vs_B,bad,.04,obs').bad.length,1);
});

test('fxH02 DTA: k=0..3 refused and equal-count fixed model remains finite', () => {
  for(let k=0;k<=3;k++)assert.throws(()=>D.fit(Array.from({length:k},()=>({tp:8,fn:2,fp:3,tn:7}))),/k >= 4/);
  for(const c of [1,1e12]) {
    const r=Array.from({length:4},()=>({tp:8*c,fn:2*c,fp:3*c,tn:7*c}));
    const q=D.fit(r,{method:'fixed'});near(q.sens,.8);near(q.spec,.7);
  }
});
test('fxH02 DTA: zero-cell single correction, negative input, duplicate labels and order', () => {
  const r=[{tp:0,fn:10,fp:3,tn:7},...Array.from({length:3},()=>({tp:8,fn:2,fp:3,tn:7}))];
  const a=D.fit(r,{method:'fixed',correctionControl:'single'}), b=D.fit(r.toReversed(),{method:'fixed',correctionControl:'single'});
  near(a.sens,b.sens);near(a.spec,b.spec);
  // Explicit per-study .5 correction is algebraically the same input to the logit model.
  const corrected=r.map((x,i)=>i?x:Object.fromEntries(Object.entries(x).map(([k,v])=>[k,v+.5])));
  const q=D.fit(corrected,{method:'fixed',correctionControl:'none'});near(a.sens,q.sens);near(a.spec,q.spec);
  for(const bad of [-1,NaN,'bad'])assert.throws(()=>D.fit([{...r[0],tp:bad},...r.slice(1)]));
  const page=dtaHarness({method:'fixed',cc:'single',data:r.map(x=>`duplicate,${x.tp},${x.fp},${x.fn},${x.tn}`).join('\n')});
  assert.ok(page.fit());near(page.fit().sens,a.sens);
});
test('fxH02 DTA: page refuses fractional tiny counts and clears a prior result', () => {
  const good=Array.from({length:4},(_,i)=>`S${i},8,3,2,7`).join('\n');
  const page=dtaHarness({method:'fixed',data:good});assert.ok(page.fit());
  page.run({data:good.replace('S0,8,','S0,1e-12,')});
  assert.equal(page.fit(),null);assert.match(page.notes(),/integer|whole|count|refus/i);
});

test('fxH02 limit-ma: k=0..2, equal and invalid SEs are refused', () => {
  for(let k=0;k<3;k++)assert.throws(()=>L.fit(rows(k)),/three/);
  assert.throws(()=>L.fit(rows(3)),/variation/);
  assert.throws(()=>LP.limitMA(rows(3)),/rank|precision|variation/);
  for(const bad of [0,-1,NaN,'bad'])assert.throws(()=>L.fit(rows(3).map((r,i)=>({...r,se:i===1?bad:.1+i*.1}))));
});
test('fxH02 limit-ma: real inline and adjustment engines agree across scales and order', () => {
  const r=rows(3).map((r,i)=>({...r,se:.1+i*.1,label:'duplicate'})), a=L.fit(r);
  for(const c of [1e-12,1,1e12]) {
    const scaled=r.toReversed().map(r=>({...r,te:r.te*c,se:r.se*c}));
    const q=L.fit(scaled), main=LP.limitMA(scaled);
    near(q.adjust.beta0.est/c,a.adjust.beta0.est);near(q.adjust.beta0.se/c,a.adjust.beta0.se);
    near(main.limit/c,a.adjust.beta0.est);
  }
});

test('fxH02 evalue: null, protective, extreme RR and missing/invalid bounds', () => {
  assert.equal(E.eValues('RR',1,null,null).point,1);
  for(const x of [1e-12,2,1e12])near(E.eValues('RR',x,null,null).point,E.eValues('RR',1/x,null,null).point);
  assert.equal(E.eValues('RR',2,.5,3).ci,1);
  assert.throws(()=>E.eValues('RR',2,3,4),/contain/);
  assert.throws(()=>E.eValues('RR',2,-1,3),/positive/);
});
test('fxH02 evalue: actually execute suspected SMD overflow and zero-cell page refusals', () => {
  const page=loadEvalue();
  assert.ok(page.run({measure:'RR',point:2,lo:'',hi:'',se:'',truev:''}));
  for(const point of [-1e12,1e12]) {
    assert.equal(page.run({measure:'SMD',point,lo:'',hi:'',se:'',truev:''}),null);
    // The minimal DOM harness stores textContent separately from innerHTML.
    assert.match(page.els.get('refusal-status').textContent,/non-finite|cannot|refus|error/i);
  }
  assert.equal(page.run({measure:'RD',n11:10,n10:10,n01:0,n00:20,truev:''}),null);
});

test('fxH02 assumption-sliders: k=0..3, bad SE and duplicate display labels', () => {
  for(const k of [0,1])assert.throws(()=>A.parse(csv(k)));
  for(const k of [2,3])assert.ok(Number.isFinite(A.model(A.parse(csv(k))).evaluate('method',0).mu));
  for(const bad of [0,-1,'bad'])assert.throws(()=>A.parse(`study,yi,sei\nA,0,${bad}\nB,.2,.2`));
  const a=A.model(A.parse(csv(3))).evaluate('method',0);
  const b=A.model(A.parse(csv(3).replace(/synthetic-\d/g,'duplicate'))).evaluate('method',0);near(a.mu,b.mu);near(a.lo,b.lo);
});
test('fxH02 assumption-sliders: scales/order and floored HKSJ never narrower than Wald', () => {
  const a=A.model(A.parse(csv(3))).evaluate('method',0);
  for(const c of [1e-12,1e12]) {
    const q=A.model(A.parse(csv(3,c))).evaluate('method',0);near(q.mu/c,a.mu);near(q.lo/c,a.lo);near(q.hi/c,a.hi);
  }
  const m=A.model(A.parse('study,yi,sei\nA,.2,.2\nB,.2,.2\nC,.2,.2'));
  const w=m.evaluate('hk',0), h=m.evaluate('hk',2);assert.ok(h.hi-h.lo>=w.hi-w.lo);
  // k=3, Q=0: floor=1, df=2, so the half-width is t(.975,2)*SE.
  near(h.hi-h.mu,4.30265272974946*.2/Math.sqrt(3));
});
test('fxH02 assumption-sliders: zero-cell correction is applied only to affected studies on log OR scale', () => {
  const data=A.parse('study,e1,n1,e0,n0\nA,0,10,2,10\nB,3,10,4,10\nC,4,10,2,10');
  const a=A.model(data).evaluate('correction',.5);
  const cells=[[.5,10.5,2.5,8.5],[3,7,4,6],[4,6,2,8]];
  const y=cells.map(([a,b,c,d])=>Math.log(a*d/(b*c))),v=cells.map(r=>r.reduce((s,x)=>s+1/x,0));
  const q=Core.pool(y,v,{method:'REML'});near(a.mu,q.mu);near(a.lo,q.ciLo);
});
test('fxH02 assumption-sliders: Fisher z uses 1/(n-3) and handles boundary inputs explicitly', () => {
  const d=A.parse('study,r,n\nA,.5,10\nB,-.5,20\nC,.2,30');
  near(d.studies[0].yi,.5*Math.log(3));near(d.studies[0].vi,1/7);
  near(d.studies[1].vi,1/17);
  assert.throws(()=>A.parse('study,r,n\nA,.5,3\nB,.2,10'));
  // This entry adapter explicitly refuses exact +/-1; it does not silently
  // claim a finite z. Inside the boundary, finite transformed effects are required.
  for(const r of [-1,1])assert.throws(()=>A.parse(`study,r,n\nA,${r},10\nB,.2,10`));
  for(const r of [-1+1e-12,1-1e-12])assert.ok(Number.isFinite(A.parse(`study,r,n\nA,${r},10\nB,.2,10`).studies[0].yi));
});

test('fxH02 bayesian-ma: k=0..3 main posterior, parser refusals and duplicate labels', () => {
  assert.equal(BP.posterior([],0,1,0),null);
  assert.throws(()=>BF.fit([]),/one study/);
  for(let k=1;k<=3;k++) {
    const r=Array.from({length:k},()=>({est:.2,v:.04})),q=BP.posterior(r,0,1,0);
    near(q.mu,(k*.2/.04)/(1+k/.04));near(q.sd,Math.sqrt(1/(1+k/.04)));
  }
  for(const bad of [0,-1,'bad'])assert.ok(BI.parseStudies(`A,.2,${bad}\nB,.2,.2`).warnings.length);
  assert.equal(BI.parseStudies('same,.2,.2\nsame,.4,.2').studies.length,2);
});
test('fxH02 bayesian-ma: full posterior scale, order and equal-variance boundaries', () => {
  const fit=c=>BF.fit([-.2,.3,.8].map(est=>({est:est*c,se:.2*c})),{tauPrior:{type:'halfnormal',scale:.5*c}});
  const a=fit(1);
  for(const c of [1e-12,1e12]) {
    const q=fit(c);for(const key of ['mean','sd','lower','upper'])near(q.mu[key]/c,a.mu[key]);
  }
  const q=BF.fit([.8,.3,-.2].map(est=>({est,se:.2})),{tauPrior:{type:'halfnormal',scale:.5}});
  near(q.mu.mean,a.mu.mean);near(q.mu.sd,a.mu.sd);
});
