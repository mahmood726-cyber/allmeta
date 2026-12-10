const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const enginePath = process.env.GOSH_EXACT_ENGINE || path.join(__dirname, '../exact-enum.js');
const uiPath = process.env.GOSH_EXACT_UI || path.join(__dirname, '../exact-ui.js');
const E = require(enginePath);
const tickLabels = require('./input-harness.cjs')(path.join(__dirname, '../index.html')).window.__almGoshTickLabels;

function page(noWorker=false) {
  const nodes = {}, workers = [];
  function node() { return {style:{}, hidden:false, value:'auto', textContent:'', innerHTML:'', children:[],
    append(...xs) { this.children.push(...xs); }, replaceChildren(...xs) { this.children=xs; },
    setAttribute(k,v) { this[k]=v; }, addEventListener(k,fn) {this[k]=fn;}, querySelector() { return node(); }}; }
  const el = id => nodes[id] ||= node();
  for (const id of ['exact-summary','exact-perstudy']) { el(id).tBodies=[node()]; el(id).tHead=node(); el(id).caption=node(); }
  class Worker { constructor() { if(noWorker)throw Error('worker unavailable'); workers.push(this); } postMessage() {} terminate() { this.stopped=true; } }
  let readyCalls=0;
  const window={AlmGoshExactEngine:E,__almGoshTickLabels:tickLabels,__almGoshExactReady(){readyCalls++;}};
  vm.runInNewContext(fs.readFileSync(uiPath,'utf8'), {window, document:{getElementById:el,createElement:node}, Worker, setTimeout,clearTimeout,console});
  const request = (k=16) => ({rows:Array.from({length:k},(_,i)=>({te:i/10,se:1,label:'S'+i})),model:'FE',apply(){}});
  const complete = () => { const res=E.run([0,.2,.3],[.1,.2,.3],'FE'); res.k=16; workers.at(-1).onmessage({data:{type:'done',id:1,result:res}}); };
  return {el,workers,request,complete,ui:window.AlmGoshExact,readyCalls};
}
test('controller initializes the previously restored page when loaded',()=>assert.equal(page().readyCalls,1));
test('page loads the comparator required by its browser replay',()=>{
  const html=fs.readFileSync(process.env.GOSH_PAGE||path.join(__dirname,'../index.html'),'utf8');
  assert.match(html,/<script src="validate\/exact\/compare.js"><\/script>/);
  assert.match(html,/window\.__almGoshExactReady\s*=/);
});
test('sample switch clears exact tables and cached result restores full status',()=>{
  const p=page(), req=p.request(); p.ui.request(req);p.complete();
  assert.ok(p.el('exact-summary').tBodies[0].children.length);
  p.el('enum-mode').value='sample';p.ui.request(req);
  assert.equal(p.el('exact-summary').tBodies[0].children.length,0);
  assert.equal(p.el('exact-summary').hidden,true);
  p.el('enum-mode').value='exact';p.ui.request(req);
  assert.match(p.el('exact-status').textContent,/^Exact: all/);
});
test('clearing input invalidates pending manual exact request',()=>{
  const p=page();p.ui.request(p.request());p.ui.request(null);
  const before=p.workers.length;p.el('exact-run').onclick();assert.equal(p.workers.length,before);
});
test('sampling mode cannot bypass exact study limit through manual run',()=>{
  const p=page();p.el('enum-mode').value='sample';p.ui.request(p.request(31));
  p.el('exact-run').onclick();assert.equal(p.workers.length,0);assert.equal(p.el('exact-run').hidden,true);
});
test('manual run reuses completed result instead of claiming a sampled preview',()=>{
  const p=page();p.ui.request(p.request());p.complete();const n=p.workers.length;
  p.el('exact-run').onclick();assert.equal(p.workers.length,n);assert.match(p.el('exact-status').textContent,/^Exact: all/);
});
test('editing inputs stops pending worker and prevents stale completion',()=>{
  const p=page();p.ui.request(p.request());const w=p.workers[0];p.el('src').input();
  assert.equal(w.stopped,true);const status=p.el('exact-status').textContent;p.complete();
  assert.equal(p.el('exact-status').textContent,status);assert.match(status,/Inputs changed/);
});
test('exact and sample result labels propagate into export objects and SVG',()=>{
  const p=page();for(const sampled of [false,true]) {
    const result={sampled,k:16,n_subsets:sampled?5000:65535};p.el('plot').innerHTML='<rect/>';
    p.ui.labelResult(result);assert.match(result.enumeration_label,sampled?/random sample of 5,000/:/all 2\^16-1 subsets \(exact\)/);
    assert.ok(p.el('plot').innerHTML.includes(result.enumeration_label));
  }
});
test('fallback completes with the actual engine when workers are unavailable',async()=>{
  const p=page(true),req=p.request(16);
  const res=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('fallback timeout')),10000);req.apply=r=>{clearTimeout(timer);resolve(r);};p.ui.request(req);});
  assert.equal(res.n_subsets,65535);assert.match(p.el('exact-status').textContent,/^Exact: all/);
});
test('nonrepresentable arithmetic and invalid grids refuse before enumeration',()=>{
  for(const [te,se] of [[[1,2],[1e-300,1]],[[1e308,-1e308],[1,1]],[[1,2],[1e300,1]]])
    assert.throws(()=>E.run(te,se,'DL'),/numeric|range|represent|finite/i);
  assert.throws(()=>E.run([1,2],[1,1],'FE',{gridX:-1}),/grid/i);
});
test('quantile collection cap is checked before allocating large buffers',()=>{
  let large=0;const module={exports:{}};
  const Float64=new Proxy(Float64Array,{construct(target,args){if(args[0]>4000000)large++;return new target(...args);}});
  vm.runInNewContext(fs.readFileSync(enginePath,'utf8'),{module,Float64Array:Float64});
  const e=module.exports.createEngine(Array(23).fill(.25),Array(23).fill(1),'FE');
  e.mainPass(0,e.highCount);assert.throws(()=>e.planQuantiles(),/exceed/);assert.equal(large,0);
});
test('A10 review: selected effects that cancel still pool exactly (R: weighted.mean and rma give 1/3)',()=>{
  // Codex/agy, 9 Dec 2026: the local fallback centred on 1e14 and lost the 1, giving 0.328125.
  const e=E.createEngine([1e14,-1e14,1,1e5],[1,1,1,1],'FE');
  assert.equal(e.fit(7)[0],1/3);
  const d=E.createEngine([1e14,-1e14,1,1e5],[1,1,1,1],'DL').fit(7);
  assert.ok(Math.abs(d[0]-1/3)<=1e-15,`DL ${d[0]}`);assert.equal(d[3],1e28);
  // A remote excluded study with unequal weights: compare with an exact rational answer.
  const w=E.createEngine([3e12,-3e12,2,5e9],[1,1,0.5,1],'FE').fit(7);
  assert.ok(Math.abs(w[0]-8/6)<=1e-15,`weighted ${w[0]}`);
});
test('A10 review round 2: cancellation inside swy and in the DL weights',()=>{
  // FE: about c = 0 the sum 1e17 + 4*2 - 1e17 lost the 8 and gave 0; exact answer 8/6.
  // metafor 4.4 rma(c(1e17,2,-1e17), c(1,.25,1), method="FE") gives 2 here.
  const fe=E.createEngine([1e17,2,-1e17],[1,0.5,1],'FE').fit(7);
  assert.ok(Math.abs(fe[0]-4/3)<=4e-16,`FE ${fe[0]}`);
  // DL: studies 7e14 and -7e14 (vi 1 and 9) gave -0.0625. The exact estimate is 2.86e-15,
  // but 1 + tau2 and 9 + tau2 (tau2 = 9.8e29) are the same double, so the pooled value can
  // only be 0 to double precision; metafor 4.4 also gives 0.
  const dl=E.createEngine([7e14,-7e14,7e20],[1,3,1],'DL').fit(3);
  assert.ok(Math.abs(dl[0])<=1e-14,`DL ${dl[0]}`);
});
test('A10 review round 3: compensated two-pass fit about the subset mean',()=>{
  // Q of studies 1e16 and 1e16+2 (vi 1) is 2; the mean 1e16+1 is not a double, so Q was 4.
  const a=E.createEngine([1e16,1e16+2,1e16+1000],[1,1,1],'DL').fit(3);
  assert.equal(a[2],2);assert.equal(a[1],50);assert.equal(a[3],1);
  // DL with tau2 ~5e33: equal weights to double precision, so (1e17 - 1e17 + 1)/3. It gave 5/9.
  const b=E.createEngine([1e17,-1e17,1],[10,1,1],'DL').fit(7);
  assert.ok(Math.abs(b[0]-1/3)<=1e-15,`DL ${b[0]}`);
  // Tiny variances: never NaN. A variance whose square weight overflows is refused up front.
  for(const s of [1e-75,1e-60]){const r=E.createEngine([1e10,1e10,1e10+1],[s,s,1],'DL').fit(3);assert.deepEqual(Array.from(r),[1e10,0,0,0]);}
  assert.throws(()=>E.createEngine([1e10,1e10,1e10+1],[1e-150,1e-150,1],'DL'),/representable/);
  // Earlier rounds still hold.
  assert.equal(E.createEngine([1e14,-1e14,1,1e5],[1,1,1,1],'FE').fit(7)[0],1/3);
  assert.ok(Math.abs(E.createEngine([1e17,2,-1e17],[1,0.5,1],'FE').fit(7)[0]-4/3)<=4e-16);
  assert.ok(Math.abs(E.createEngine([7e14,-7e14,7e20],[1,3,1],'DL').fit(3)[0])<=1e-14);
});
test('A10 review round 4: weights and squares never underflow or overflow inside the exact fit',()=>{
  const near=(x,want,tol,msg)=>assert.ok(Math.abs(x-want)<=tol*Math.abs(want),`${msg}: ${x} vs ${want}`);
  // Weights 1e150 and 1e-200: scaling by the smallest variance underflowed the small ones to 0, so Q was 0.
  // Exact rational answer: estimate 0, Q 2e100.
  const a=E.createEngine([0,1e150,-1e150],[1e-75,1e100,1e100],'FE').fit(7);
  assert.equal(a[0],0);near(a[2],2e100,1e-12,'Q');
  // Residuals of 1e160 with se 1e100: w*r^2 overflowed (Q = Infinity). Exact Q 6.00060002e120.
  const b=E.createEngine([1e160,1.0001e160,-2.0001e160],[1e100,1e100,1e100],'FE').fit(7);
  near(b[2],6.00060002e120,1e-12,'Q');near(b[0],5.202914250526653e143,1e-9,'estimate');
  // DL: sw - sw2/sw cancels (weights 1.5 and 1e-18) and rounded to <= 0, so tau2 became 0.
  // Exact: Q 4, tau2 1.5e18, random-effects estimate 7.5e8.
  const d=E.createEngine([0,2e9,-2e9],[0.8164965809277265,1e9,1e9],'DL').fit(3);
  near(d[2],4,1e-12,'Q');near(d[3],1.5e18,1e-9,'tau2');near(d[0],7.5e8,1e-9,'RE estimate');
  // tau2 past the double range (exact ~5e319): the random-effects weights are equal to double precision,
  // so the estimate is the plain mean 1.6667e159, not the fixed-effect 5e151 that was kept before.
  const t=E.createEngine([0,1e160,-0.5e160],[1e6,1e10,1e10],'DL').fit(7);
  assert.equal(t[3],Infinity);near(t[0],1.6666666666666667e159,1e-12,'RE estimate at tau2 overflow');
});
test('A10 review round 5: overflow of v + tau2, cancellation about the centre, overflowing sums, underflow',()=>{
  const near=(x,want,tol,msg)=>assert.ok(Math.abs(x-want)<=tol*Math.abs(want),`${msg}: ${x} vs ${want}`);
  // Exact rational answers (Python fractions on the double inputs, v = se*se rounded).
  // 1. tau2 1.3e308 is finite but v + tau2 overflowed, so a weight became 0 and a study was dropped.
  const a=E.createEngine([0,2e154,1e160],[1e154,Math.sqrt(4e307),1e154],'DL').fit(3);
  near(a[0],1.15e154,1e-12,'est');near(a[2],2.857142857142857,1e-12,'Q');near(a[3],1.3e308,1e-12,'tau2');
  // 2. The same with three studies.
  const b=E.createEngine([0,1.8e154,1.8e154,-3.6e154,1e160],[1e153,1e154,1e154,1e154,1e150],'DL').fit(7);
  near(b[0],9.258524488530688e153,1e-12,'est');near(b[3],1.1044776119402986e308,1e-12,'tau2');
  // 3. A far excluded study (1e60) puts the centre far away; two refinement passes left est off by 5.8e10.
  for(const far of [[1e60,1e30],[1e150,1e100]]){
    const c=E.createEngine([1e16,1e16+2,1e16+4,far[0]],[1,1.1,1.2,far[1]],'FE').fit(7);
    assert.equal(c[0],1e16+2,'est: exact 1e16+1.7576 rounds to 1e16+2');near(c[2],6.629633002458792,1e-9,'Q');near(c[1],69.83241758241758,1e-9,'I2');
  }
  // 4. Sum of squares past the double range: Q is Infinity and I2 100, not NaN and 0.
  const d=E.createEngine([1.2e154,...Array(11).fill(0),-1.2e154],Array(13).fill(1),'FE').fit(4097);
  assert.equal(d[2],Infinity);assert.equal(d[1],100);assert.equal(d[0],0);
  // 5. Weight 1e-240 times residual 1e-100 underflowed: est 0, exact 1.5e-100.
  near(E.createEngine([1e-100,2e-100,1e10],[1e120,1e120,1e120],'FE').fit(3)[0],1.5e-100,1e-12,'tiny est');
  // 6. sw2 underflowed to 0, so the DL moment guard passed with a wrong moment (tau2 3e180, est 8e80).
  const f=E.createEngine([0,2e100,-2e100],[1e90,1e100,1e100],'DL').fit(3);
  near(f[3],1.5e200,1e-12,'tau2');near(f[0],7.5e99,1e-12,'est');near(f[2],4,1e-12,'Q');
});
test('A10 review round 6: weights near 1e-162 square to subnormals; tau2 comes from the exact fit',()=>{
  const near=(x,want,tol,msg)=>assert.ok(Math.abs(x-want)<=tol*Math.abs(want),`${msg}: ${x} vs ${want}`);
  // agy: sw2 rounded to a subnormal and 1e-280*sw*sw underflowed to 0, so the guard passed and tau2 was
  // 1.1429e163 (exact 3.576996875e162, Python fractions; the same data scaled by 1e-81 agrees).
  const a=E.createEngine([0,3e81,6e81],[7.975e80,1.1e81,7.975e80],'DL').fit(3);
  near(a[3],3.576996875e162,1e-9,'tau2');near(a[0],1.404334375e81,1e-9,'est');near(a[2],4.87538977725563,1e-9,'Q');
  const b=E.createEngine([0,3e81,6e81],[7.975e80,7.975e80,7.975e80],'DL').fit(3);
  near(b[3],3.86399375e162,1e-9,'tau2 equal se');near(b[0],1.5e81,1e-9,'est equal se');
});
test('A10 review round 7: exact summation under cancellation is order-free; DL fast path never overflows v + tau2',()=>{
  const near=(x,want,tol,msg)=>assert.ok(Math.abs(x-want)<=tol*Math.abs(want),`${msg}: ${x} vs ${want}`);
  // Equal weights, (1 + 1e30 - 1e30)/3 = 1/3. Neumaier's single correction term lost the 1 next to the
  // 1e30 product errors: 0.33072916666666646 in one order, 1/3 in the others. Every order must agree.
  const te=[1,1e30,-1e30], perms=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  for(const p of perms){const r=E.createEngine([...p.map(i=>te[i]),0],Array(4).fill(Math.SQRT2),'FE').fit(7);
    near(r[0],1/3,1e-15,`order ${p}`);}
  // Random permutations of a cancelling subset give the same estimate and Q to the last bits.
  const base=[3e20,-3e20,1,2,5e10,-5e10,7],se=[1,2,1.5,1,3,3,1];let ref=null;
  // Seeded Fisher-Yates shuffles (the earlier comparator ignored its arguments; round 8 review).
  let seed=12345;const rnd=()=>((seed=Math.imul(seed,1103515245)+12345>>>0)/4294967296);
  const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
  for(let k=0;k<24;k++){const idx=shuffle(base.map((_,i)=>i));
    const r=E.createEngine(idx.map(i=>base[i]),idx.map(i=>se[i]),'FE').fit(127);
    if(!ref)ref=r;else{near(r[0],ref[0],1e-14,'permuted est');near(r[2],ref[2],1e-14,'permuted Q');}}
  // DL fast path: tau2 1.125e308 plus v = 1e308 overflowed; I2 was Infinity. Exact est 5.930232558139535e153.
  const d=E.createEngine([0,1.5e154,0],[1,1,1e154],'DL').fit(7);
  near(d[0],5.930232558139535e153,1e-12,'est');assert.ok(d[1]>=0&&d[1]<=100,`I2 ${d[1]}`);near(d[3],1.125e308,1e-12,'tau2');
});
test('A10 review round 8: Q past the double range keeps tau2 exact; product errors of factors above 1e290',()=>{
  const near=(x,want,tol,msg)=>assert.ok(Math.abs(x-want)<=tol*Math.abs(want),`${msg}: ${x} vs ${want}`);
  // Studies 0, 12, 13: Q (2e308) overflows but tau2 = Q/C = 2e158 is representable. The fit fell back to
  // equal weights (est 3.3e78, tau2 Infinity). Exact (Python fractions): est 1e-71, tau2 2e158.
  const te=[1e79,...Array(11).fill(0),-1e79,1e79,0,0], se=[1e-75,...Array(11).fill(1e154),1e-75,1e154,1e154,1e154];
  const a=E.createEngine(te,se,'DL').fit(12289);
  near(a[3],2e158,1e-9,'tau2');near(a[0],1e-71,1e-9,'est');assert.equal(a[2],Infinity);assert.equal(a[1],100);
  // Dekker's error term was dropped for |factor| > 1e290: est -7.07e278, exact mean of these doubles 0.25.
  const b=E.createEngine([1e295,2.1e295,-(1e295+2.1e295),1],[1e150,1e150,1e150,1e150],'FE').fit(15);
  near(b[0],0.25,1e-12,'est');
});
test('A10 review round 9: the rounding of 1/v does not survive a cancelled weighted sum',()=>{
  // Codex: (1e16*1 + (-9e16)*(1/9)) / (1 + 1/9) is exactly 0, but fl(1/9)*(-9e16) carries an error of
  // ~5.5 that a float sum kept faithfully: 0.4996. Round 10: the answer must be exactly 0, not 0 to a
  // tolerance scaled by the inputs (that tolerance hid 0.0035 at 2^100).
  const zero=(t,s)=>{const e=E.createEngine(t,s,'FE').fit(3)[0];assert.equal(e,0,`${t}: ${e}`);};
  zero([1e16,-9e16],[1,3]);zero([-9e16,1e16],[3,1]);
  // Same with v = 49 (1/49 inexact): exact 0.
  zero([1e16,-4.9e17],[1,7]);
  const r=E.createEngine([1e15,-1e11],[1,0.01],'FE').fit(3)[0];   // exact 4.791694432942635e-6
  assert.ok(Math.abs(r-4.791694432942635e-6)<=1e-12*4.791694432942635e-6,`${r}`);
});
// Round 10: references are the exact rational answers (Python fractions on the same doubles, v = fl(se^2)),
// rounded once; the tolerance is scaled by the OUTPUT, so an exact 0 must come out as 0.
// A non-finite expectation needs strict equality (Infinity <= tol*Infinity would pass any finite value).
const exactly=(got,want,msg,tol=1e-12)=>assert.ok(got===want||(Number.isFinite(want)&&Math.abs(got-want)<=tol*Math.abs(want)),`${msg}: ${got} vs exact ${want}`);
test('A10 review round 10: cancellation far from the data scale is exactly 0 (2^100, 2^150, 2^500)',()=>{
  for(const p of [100,150,500]){
    const a=E.createEngine([2**p,-9*2**p],[1,3],'FE').fit(3);
    assert.equal(a[0],0,`2^${p}: est ${a[0]}`);assert.equal(a[1],100);
    exactly(a[2],10*2**(2*p),`2^${p}: Q`);              // (2^p)^2 + (9 2^p)^2 / 9
  }
  const d=E.createEngine([2**100,-9*2**100],[1,3],'DL').fit(3);
  exactly(d[0],-5.070602400912918e+30,'DL est');exactly(d[3],8.034690221294951e+61,'DL tau2');
});
test('A10 review round 10: Q just above df keeps tau2 exact (DL error bound on the fast path)',()=>{
  // C = 1e-12 amplifies the rounding error of Q - df = 1e-5: the fast path gave tau2 10000002.4759.
  const e=E.createEngine([6.3e7,61585779.366576,-1.245e8],[1e6,1e6,1e6],'DL');
  const a=e.fit(3);
  exactly(a[3],10000001.088410754,'tau2');exactly(a[2],1.0000100000010883,'Q');
  exactly(a[1],0.0009999901089388977,'I2');exactly(a[0],62292889.683288,'est');
});
test('A10 review round 10: subnormal weights 1/v (v above 2^1022) keep every digit',()=>{
  // 1/(49 2^1018) is subnormal and kept ~50 bits; with the cancellation of 1e16 and -4.9e17 the old fit gave 1.7313.
  const a=E.createEngine([1e16,-4.9e17,1],[2**509,7*2**509,2**509],'FE').fit(7);
  exactly(a[0],0.494949494949495,'est');exactly(a[2],1.780059086805761e-273,'Q');assert.equal(a[1],0);
  // No cancellation: 1/(1.5625 2^1022) is subnormal; est and the subnormal Q are still exact.
  const b=E.createEngine([1,3],[2**511,2**511*1.25],'FE').fit(3);
  exactly(b[0],1.7804878048780488,'est');exactly(b[2],3.4732860230356315e-308,'Q');
});
test('A10 review round 10: every subset matches the exact rational fit (seeded adversarial cases)',()=>{
  // Fixture from gosh/tests/fixtures/exact-rational-cases.json: Python fractions on cancelling, offset,
  // near-df, wide-range and tiny-weight inputs; all four outputs of every subset, FE and DL.
  const cases=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/exact-rational-cases.json'),'utf8'));
  const num=x=>x==='Infinity'?Infinity:x==='-Infinity'?-Infinity:x;
  let n=0;
  for(const c of cases){
    const eng=E.createEngine(c.te,c.se,c.model);
    for(const [m,want] of Object.entries(c.fits)){
      const got=eng.fit(+m);n++;
      ['est','I2','Q','tau2'].forEach((q,i)=>exactly(got[i],num(want[i]),`${JSON.stringify(c.te)} ${JSON.stringify(c.se)} ${c.model} mask ${m} ${q}`,1e-10));
    }
  }
  assert.ok(n>1000,`${n} subsets`);
});

// Codex second opinion on #751 @5560ed91: the exactly fitted subsets give tau2 up to 1e308, and the unchanged running
// sum overflowed before the division (mean tau2 Infinity, JSON null). The seven subsets of y = (0, 2e154, 0),
// se = 1e154: four have tau2 0, two ~1e308, one ~3.333e307 (exact rationals: 1e308 * (1 + 2^-52) is the double of
// the two pairs' 2e308/2, and the triple's DL tau2 is 1e308/3), so the mean is (2e308 + 1e308/3) / 7 = 3.333e307.
test('Codex #751: the DL mean tau2 of subsets near the double maximum is finite (sum split, not overflowed)', () => {
  const E = require('../exact-enum.js');
  const r = E.run([0, 2e154, 0], [1e154, 1e154, 1e154], 'DL');
  assert.ok(Number.isFinite(r.mean_tau2), 'mean tau2 ' + r.mean_tau2);
  assert.ok(Math.abs(r.mean_tau2 - (2 * (r.max_tau2 / 7) + (1e308 / 3) / 7)) <= 1e-12 * r.mean_tau2, 'mean tau2 ' + r.mean_tau2 + ' max ' + r.max_tau2);
  assert.ok(Math.abs(r.mean_tau2 - 3.333333333333334e307) <= 1e-12 * 3.333e307);
  assert.strictEqual(JSON.parse(JSON.stringify(r)).mean_tau2, r.mean_tau2);
  // ordinary inputs are unchanged by the split (no value above 2^900)
  const a = E.run([0.1, 0.3, -0.2, 0.5], [0.1, 0.2, 0.15, 0.3], 'DL');
  assert.ok(Number.isFinite(a.mean_tau2) && a.mean_tau2 >= 0);
});

// Round 2 review of 817f4abf: estimates above 2^900 went to the scaled mean sums only, so per-study
// means of the high block lost them (with_mean 0) and low-block sums could overflow. Equal SEs make each
// subset estimate its plain mean, so the per-study table must scale exactly with the data.
test('R2 review: per-study means keep estimates above 2^900 in both blocks',()=>{
  const base=[1,0.5,2,0,1.5,3,0.25,1,2.5,0.75,1.25,0,2,1.75];
  for(const k of [6,13,14]){
    const t=base.slice(0,k), ref=E.run(t,Array(k).fill(1),'FE',{quantiles:false}).per_study;
    for(const scale of [1e280,1e300]){
      const big=E.run(t.map(x=>x*scale),Array(k).fill(1e150),'FE',{quantiles:false}).per_study;
      for(let s=0;s<k;s++){
        for(const f of ['with_mean','without_mean']) exactly(big[s][f],ref[s][f]*scale,`k=${k} scale ${scale} study ${s+1} ${f}`,1e-9);
        // diff_mean can cancel, so its error is relative to the means it is taken from.
        assert.ok(Math.abs(big[s].diff_mean-ref[s].diff_mean*scale)<=1e-9*Math.abs(ref[s].with_mean*scale),`k=${k} study ${s+1} diff_mean ${big[s].diff_mean}`);
      }
    }
  }
  const r=E.run([...Array(12).fill(1e280),2e280],Array(13).fill(1e150),'FE',{quantiles:false}).per_study[12];
  exactly(r.with_mean,1.1538273737980445e280,'with_mean',1e-12);
  exactly(r.without_mean,1e280,'without_mean',1e-12);
  exactly(r.diff_mean,1.53827373797953e279,'diff_mean',1e-9);
});
test('R2 review: exactly() refuses a finite value against an infinite expectation',()=>{
  assert.throws(()=>exactly(1,Infinity,'x'));assert.doesNotThrow(()=>exactly(Infinity,Infinity,'x'));
});

// Codex second opinion on b3e013b7: the running sums lost cancelling estimates, and one Q past the double maximum made
// a finite mean Q infinite.
test('R3 review: summary means keep their digits when subset estimates cancel',()=>{
  const r=E.run([...Array(14).fill(0),1e30,-1e30],Array(16).fill(1),'FE',{quantiles:false});
  assert.ok(Math.abs(r.mean_est)<=1e-9,'mean_est '+r.mean_est);   // zero by symmetry
  for(let s=0;s<14;s++) for(const f of ['with_mean','without_mean','diff_mean']) assert.ok(Math.abs(r.per_study[s][f])<=1e-9,`study ${s+1} ${f} ${r.per_study[s][f]}`);
  // studies 1 and 13 sit in the low and high blocks, so both table halves are covered
  const q=E.run([1e30,...Array(14).fill(0),-1e30],Array(16).fill(1),'DL',{quantiles:false});
  assert.ok(Math.abs(q.mean_est)<=1e-9&&Math.abs(q.per_study[7].with_mean)<=1e-9&&Math.abs(q.per_study[13].without_mean)<=1e-9);
});
test('R3 review: subset Q values past the double maximum still give a finite mean Q',()=>{
  const k=16,a=1.2e154,r=E.run([a,...Array(14).fill(0),-a],Array(k).fill(1),'FE',{quantiles:false});
  // equal weights: mean Q = 2 a^2 (k 2^(k-1)/(2^k-1) - 1)/(k-1), from exact rationals
  assert.ok(Math.abs(r.mean_q/1.3440234378576335e308-1)<=1e-12,'mean_q '+r.mean_q);
  assert.strictEqual(r.max_q,Infinity);
});
