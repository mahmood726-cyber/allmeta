import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const modulePath = '../../../../shared/nma-multiplicative.js';
const m = require(modulePath);
const core = require('../../../../shared/nma-multiarm-v1.js');
const fixtures = JSON.parse(readFileSync(new URL('../../../../validation/nma-multiplicative/reference.json',import.meta.url),'utf8')).fixtures;
const near = (a,b,tol=1e-8,path='value') => {
  if (Array.isArray(b)) { assert.equal(a.length,b.length,path); b.forEach((v,i)=>near(a[i],v,tol,`${path}[${i}]`)); }
  else assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<=tol,`${path}: ${a} vs ${b} (tol ${tol})`);
};
const checkSummary = (a,b,tol=1e-8) => {
  for (const k of ['d','se','ci','cov']) near(a[k],b[k],tol,k);
  assert.equal(a.contrasts.length,b.contrasts.length);
  b.contrasts.forEach((c,i)=>{
    assert.equal(a.contrasts[i].t1,c.t1); assert.equal(a.contrasts[i].t2,c.t2);
    for (const k of ['est','se','ci']) near(a.contrasts[i][k],c[k],tol,`contrast ${i} ${k}`);
  });
};
for (const f of fixtures) {
  test(`${f.name}: base R GLS/lm, ME, DL RE, all CIs and Gaussian AIC`,()=>{
    const r=m.fit(f.rows,{ref:f.ref});
    assert.deepEqual(r.treatments,f.treatments); assert.equal(r.ref,f.ref);
    for (const k of ['Q','df','phi','phiRaw','I2','tau2','nContrasts','nStudies']) near(r[k],f[k],1e-8,k);
    checkSummary(r,f.me); checkSummary(r.ce,f.ce); checkSummary(r.re,f.re);
    for (const k of ['me','re','ce','delta']) near(r.aic[k],f.aic[k],1e-8,`AIC ${k}`);
    if (f.lm) near(r.phiRaw,f.lm.phiRaw);
  });
  test(`${f.name}: exploratory untruncated dispersion against R`,()=>{
    const r=m.fit(f.rows,{floor:false});
    near(r.phi,f.phiRaw); checkSummary(r,f.untruncated);
    near(r.aic.me,f.aic.untruncated); assert.ok(r.warnings.some(x=>/Exploratory/.test(x)));
  });
  test(`${f.name}: ME algebra and DL boundary equivalence`,()=>{
    const r=m.fit(f.rows);
    assert.deepEqual(r.d,r.ce.d);
    for (let i=0;i<r.cov.length;i++) for (let j=0;j<r.cov.length;j++) near(r.cov[i][j],r.phi*r.ce.cov[i][j]);
    r.se.forEach((s,i)=>near(s,r.ce.se[i]*Math.sqrt(r.phi)));
    assert.equal(r.phi===1,r.tau2===0);
    assert.ok(r.I2>=0 && r.I2<1);
    if (r.phi>1) near(r.phi,1/(1-r.I2),1e-8);
    if (r.phi===1) { assert.equal(r.aic.delta,0); assert.equal(r.aic.me,r.aic.re); near(r.aic.me-r.aic.ce,2); }
  });
  test(`${f.name}: reference, row order, direction and input immutability`,()=>{
    const rows=structuredClone(f.rows), original=structuredClone(rows), r=m.fit(rows);
    const flipped=rows.map((x,i)=>i%2 ? {...x,t1:x.t2,t2:x.t1,est:-x.est} : {...x}).reverse();
    assert.deepEqual(m.fit(flipped),r); assert.deepEqual(rows,original);
    for (const ref of f.treatments) {
      const s=m.fit(flipped,{ref}), idx=r.treatments.indexOf(ref);
      for (const k of ['Q','phi','phiRaw','tau2','I2']) near(s[k],r[k],1e-8,k);
      for (const k of ['me','re','ce','delta']) near(s.aic[k],r.aic[k]);
      for (const model of [null,'ce','re']) {
        const a=model?s[model]:s,b=model?r[model]:r;
        a.d.forEach((d,i)=>near(d,b.d[i]-b.d[idx]));
        a.cov.forEach((row,i)=>row.forEach((v,j)=>near(v,b.cov[i][j]-b.cov[i][idx]-b.cov[idx][j]+b.cov[idx][idx])));
        a.contrasts.forEach((c,i)=>{near(c.est,b.contrasts[i].est);near(c.se,b.contrasts[i].se);near(c.ci,b.contrasts[i].ci);});
      }
    }
  });
  test(`${f.name}: REML delegation and independent base R profile`,()=>{
    const r=m.fit(f.rows,{tauMethod:'REML'});
    const existing=core.fit(f.rows,{ref:r.ref,model:'re',method:'REML',likelihood:'exact'});
    assert.equal(existing.ok,true);
    // Flat profile maxima have greater optimizer sensitivity than fixed-tau GLS.
    near(r.tau2,existing.tau2,1e-6); near(r.tau2,f.reml.tau2,1e-6);
    checkSummary(r.re,f.reml.fit,1e-6); near(r.aic.re,f.reml.aic,1e-6);
    near(r.phi,f.phi); near(r.d,f.me.d);
    for (const ref of f.treatments) {
      const s=m.fit([...f.rows].reverse(),{ref,tauMethod:'REML'});
      near(s.tau2,r.tau2,1e-6); near(s.aic.delta,r.aic.delta,1e-6);
    }
  });
  if (f.name==='three_arm' || f.name==='four_arm') {
    test(`${f.name}: installed netmeta CE and hand-scaled ME SE`,()=>{
      assert.ok(f.netmeta,'Regenerate oracle.R with --netmeta for the required second oracle');
      const r=m.fit(f.rows);
      near(r.ce.d,f.netmeta.d); near(r.ce.se,f.netmeta.se); near(r.se,f.netmeta.seME);
      assert.ok(f.netmeta.maxDifferenceD<=1e-8 && f.netmeta.maxDifferenceSE<=1e-8);
      assert.ok(r.nContrasts<f.rows.length);
    });
  }
}
test('floor binds; raw dispersion deflates variance only when explicitly requested',()=>{
  const f=fixtures.find(x=>x.name==='floor_binds'), r=m.fit(f.rows), raw=m.fit(f.rows,{floor:false});
  assert.equal(r.phi,1); assert.ok(raw.phi>0 && raw.phi<1); assert.equal(raw.I2,0);
  assert.ok(raw.se[1]<r.ce.se[1]);
});
test('AIC preference signs and exact thresholds',()=>{
  for (const delta of [-3,0,3]) assert.deepEqual(m.compareAic(delta),{preferred:'comparable',strength:'comparable'});
  for (const sign of [-1,1]) for (const [value,strength] of [[3+1e-9,'clear'],[9,'clear'],[9+1e-9,'extreme']]) {
    assert.deepEqual(m.compareAic(sign*value),{preferred:sign<0?'ME':'RE',strength});
  }
  for (const f of fixtures) {
    const r=m.fit(f.rows); assert.deepEqual({preferred:r.aic.preferred,strength:r.aic.strength},m.compareAic(r.aic.delta));
  }
});
test('normal quantiles and non-default confidence levels',()=>{
  near(m.normalQuantile(.975),1.959963984540054,1e-12);
  near(m.normalQuantile(.95),1.6448536269514722,1e-12);
  near(m.normalQuantile(.995),2.5758293035489004,1e-11);
  near(m.normalQuantile(.5),0,1e-15);
  const f=fixtures[0], a=m.fit(f.rows,{level:.90}),b=m.fit(f.rows,{level:.99});
  a.ci.forEach((c,i)=>near(c,[a.d[i]-1.6448536269514722*a.se[i],a.d[i]+1.6448536269514722*a.se[i]]));
  assert.ok(b.ci[1][1]-b.ci[1][0]>a.ci[1][1]-a.ci[1][0]);
});
test('invalid numeric inputs fail closed',()=>{
  for (const se of [0,-1,NaN,Infinity,-Infinity,'0.2',null])
    assert.throws(()=>m.fit([{...fixtures[0].rows[0],se},...fixtures[0].rows.slice(1)]),{name:'RangeError',message:/se/});
  for (const est of [NaN,Infinity,-Infinity,'0.2',null])
    assert.throws(()=>m.fit([{...fixtures[0].rows[0],est},...fixtures[0].rows.slice(1)]),{name:'RangeError',message:/est/});
  for (const rows of [[],null,[null]]) assert.throws(()=>m.fit(rows),RangeError);
});
test('unknown reference, disconnected and saturated networks refused',()=>{
  assert.throws(()=>m.fit(fixtures[0].rows,{ref:'unknown'}),{name:'RangeError',message:/reference/});
  const pair=(study,t1,t2)=>({study,t1,t2,est:1,se:1});
  assert.throws(()=>m.fit([pair('a','A','B'),pair('b','C','D')]),{name:'RangeError',message:/Disconnected/});
  for (const rows of [[pair('a','A','B')],[pair('a','A','B'),pair('b','A','C')],fixtures.find(f=>f.name==='three_arm').rows.slice(0,3)])
    assert.throws(()=>m.fit(rows),{name:'RangeError',message:/degrees of freedom/});
});
test('bad labels, duplicate studies, incomplete and incoherent multi-arm data refused',()=>{
  for (const change of [{study:undefined},{t1:''},{t2:'A'},{study:NaN}])
    assert.throws(()=>m.fit([{...fixtures[0].rows[0],...change},...fixtures[0].rows.slice(1)]),RangeError);
  assert.throws(()=>m.fit([...fixtures[0].rows,fixtures[0].rows[0]]),{name:'RangeError',message:/duplicated/});
  const f=fixtures.find(x=>x.name==='three_arm');
  assert.throws(()=>m.fit(f.rows.slice(1)),{name:'RangeError',message:/incomplete/});
  const rounded=structuredClone(f.rows); rounded[2].est+=.0001;
  assert.throws(()=>m.fit(rounded),{name:'RangeError',message:/coherent/});
  const bad=structuredClone(f.rows); bad[0].se=10;
  assert.throws(()=>m.fit(bad),RangeError);
});
test('invalid options and pure-function inputs refused',()=>{
  for (const opts of [{level:0},{level:1},{level:NaN},{floor:'false'},{tauMethod:'ML'},{ref:null}])
    assert.throws(()=>m.fit(fixtures[0].rows,opts),RangeError);
  for (const x of [NaN,Infinity]) assert.throws(()=>m.compareAic(x),RangeError);
  for (const p of [0,1,NaN]) assert.throws(()=>m.normalQuantile(p),RangeError);
  assert.throws(()=>m.dispersion(-1,2),RangeError); assert.throws(()=>m.dispersion(1,0),RangeError);
});
test('zero residuals: floored model is CE; untruncated singular likelihood refused',()=>{
  const rows=[{study:'z1',t1:'A',t2:'B',est:0,se:1},{study:'z2',t1:'A',t2:'B',est:0,se:1}];
  const r=m.fit(rows); assert.equal(r.phiRaw,0);assert.equal(r.phi,1);assert.equal(r.aic.delta,0);
  assert.throws(()=>m.fit(rows,{floor:false}),{name:'RangeError',message:/singular/});
});
test('label keys and two-treatment networks',()=>{
  const rows=[{study:'__proto__',t1:'__proto__',t2:'constructor',est:.2,se:.2},
    {study:'constructor',t1:'__proto__',t2:'constructor',est:.8,se:.3}];
  const r=m.fit(rows); assert.equal(r.df,1); assert.equal(r.contrasts.length,1); assert.ok(Number.isFinite(r.phi));
});
test('browser UMD load order, API parity and module ES5 syntax',()=>{
  const source=readFileSync(new URL(modulePath,import.meta.url),'utf8');
  const sandbox={}; sandbox.self=sandbox; sandbox.window=sandbox; vm.createContext(sandbox);
  vm.runInContext(source,sandbox);
  assert.throws(()=>sandbox.AlmNmaMultiplicative.fit(fixtures[0].rows),/Load nma-multiarm/);
  vm.runInContext(readFileSync(new URL('../../../../shared/nma-multiarm-v1.js',import.meta.url),'utf8'),sandbox);
  vm.runInContext(source,sandbox);
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.AlmNmaMultiplicative.fit(fixtures[0].rows))),m.fit(fixtures[0].rows));
  // No runtime dependencies for parsing: Node's installed acorn, when present,
  // is checked separately by the scratch verification script. This lexical
  // check also stays active in a checkout with only Node installed.
  assert.doesNotMatch(source,/\b(?:let|const|class)\b|=>|`|\.\.\./);
});
test('wrong residual df mutation is detected by the R fixture contract',()=>{
  const f=fixtures.find(x=>x.name==='strong'), r=m.fit(f.rows);
  const broken=Math.max(1,r.Q/r.nContrasts);
  assert.throws(()=>near(broken,f.phi),assert.AssertionError);
});

test('a sparse row array is refused with a RangeError naming the row', () => {
  const rows = fixtures[0].rows.slice();
  delete rows[1];
  assert.throws(() => m.fit(rows), { name: 'RangeError', message: /Row 2/ });
  assert.throws(() => m.fit([, rows[0]]), { name: 'RangeError', message: /Row 1/ });
});

// Round 2: independent base R whitened-QR fits and direct Gaussian densities.
const round2 = JSON.parse(readFileSync(new URL('../../../../validation/nma-multiplicative/reference-round2.json',import.meta.url),'utf8'));
assert.equal(round2.fixtures.length,17,'Regenerate the complete round-2 oracle');
assert.equal(round2.random.length,200,'The seeded sweep must contain 200 networks');
const fixture2 = name => round2.fixtures.find(f=>f.name===name);
const relative = (a,b,path='',zeroTolerance=1e-12) => {
  if(Array.isArray(b)) {assert.equal(a.length,b.length,path);b.forEach((v,i)=>relative(a[i],v,`${path}[${i}]`,zeroTolerance));}
  else assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-8*Math.abs(b)+zeroTolerance,`${path}: ${a} vs ${b}`);
};
function checkRound2(r,f) {
  for(const k of ['Q','phi','tau2','df','nStudies','nContrasts']) relative(r[k],f[k],`${f.name}.${k}`);
  for(const model of ['ce','me','re']) {
    const a=model==='me'?r:r[model],b=f[model];
    for(const k of ['d','ci'])relative(a[k],b[k],`${f.name}.${model}.${k}`);
    // Strict relative tolerance for every nonzero variance and SE, including 1e-12 variances.
    for(const k of ['se','cov'])relative(a[k],b[k],`${f.name}.${model}.${k}`,1e-30);
    assert.equal(a.contrasts.length,r.treatments.length*(r.treatments.length-1)/2);
    a.contrasts.forEach((c,i)=>{relative(c.est,b.contrasts[i].est);relative(c.se,b.contrasts[i].se,'pair SE',1e-30);relative(c.ci,b.contrasts[i].ci);});
  }
  for(const k of ['ce','me','re','delta'])relative(r.aic[k],f.aic[k],`${f.name}.AIC.${k}`);
}
function finiteTree(x) {
  if(typeof x==='number')assert.ok(Number.isFinite(x));
  else if(x && typeof x==='object')Object.values(x).forEach(finiteTree);
}
for(const f of round2.fixtures) test(`round 2 ${f.name}: independent R CE/ME/DL/AIC`,t=>{
  const start=performance.now(),r=m.fit(f.rows),elapsed=performance.now()-start;
  checkRound2(r,f);finiteTree(r);
  if(f.name.startsWith('large')) {
    t.diagnostic(`${r.treatments.length} treatments, ${r.nStudies} studies, ${r.nContrasts} independent contrasts: ${elapsed.toFixed(2)} ms`);
    assert.equal(r.nStudies,220);assert.equal(r.treatments.length,50);
    assert.equal(r.aic.preferred,f.aic.delta<0?'ME':'RE');assert.equal(r.aic.strength,'extreme');
    assert.ok(Math.abs(f.aic.delta)>9);
  }
});
for(const f of round2.random) test(`round 2 ${f.name}: R values and floored DL equivalence`,()=>{
  const r=m.fit(f.rows);checkRound2(r,f);
  assert.equal(r.phi===1,r.tau2===0,`${f.name}: phi=${r.phi}, tau2=${r.tau2}`);
});
for(const f of round2.random.slice(0,20)) test(`round 2 ${f.name}: brute-force R logL within 1e-10`,()=>{
  const r=m.fit(f.rows),p=r.treatments.length-1;
  for(const model of ['ce','me','re'])near((2*(p+(model==='ce'?0:1))-r.aic[model])/2,f.logL[model],1e-10,`${model} logL`);
  near(r.aic.delta,f.aic.delta,1e-10,'direct-density AIC delta');
});
test('round 2 repeated pair: scalar closed forms and one connecting study',()=>{
  const f=fixture2('repeated_pair'),r=m.fit(f.rows),c=f.closedForm;
  near(r.Q,c.Q,1e-10);near(r.phi,c.Q/(f.rows.length-1),1e-10);
  near(r.ce.d[1],c.d,1e-12);near(r.ce.se[1],c.seCE,1e-12);near(r.tau2,c.tau2,1e-12);
  near(r.re.d[1],c.dRE,1e-12);near(r.re.se[1],c.seRE,1e-12);near(r.aic.delta,c.delta,1e-10);
  const linked=m.fit(fixture2('repeats_connector').rows);
  near(linked.Q,r.Q);near(linked.phi,r.phi);near(linked.ce.d[2]-linked.ce.d[1],.7,1e-12);
});
test('round 2 floor: exact boundary, below floor, zero network, REML boundary with phi above one',()=>{
  const at=m.fit(fixture2('floor_exact').rows);assert.equal(at.Q,2);assert.equal(at.df,2);assert.equal(at.phi,1);assert.equal(at.tau2,0);
  const low=m.fit(fixture2('floor_below').rows,{floor:false});assert.equal(low.Q,.5);assert.equal(low.phi,.25);
  const z=m.fit(fixture2('zero_network').rows);assert.equal(z.Q,0);assert.equal(z.phi,1);assert.equal(z.I2,0);assert.equal(z.aic.delta,0);finiteTree(z);
  const f=fixture2('reml_zero'),r=m.fit(f.rows,{tauMethod:'REML'});
  assert.ok(r.phi>1);assert.equal(r.tau2,0);assert.equal(f.reml.tau2,0);near(r.aic.re,f.reml.aic,1e-10);
});
test('round 2 boundary regression: one residual Q drives both phi and DL',()=>{
  // R-derived Q rescales each fixture to its analytical Q=df boundary.
  // A consistent treatment offset leaves Q unchanged mathematically.
  for(const f of round2.random) for(const offset of [0,1,10,100]) {
    const tr=f.treatments,scale=Math.sqrt(f.df/f.Q);
    const rows=f.rows.map(r=>({...r,est:r.est*scale+offset*(tr.indexOf(r.t2)-tr.indexOf(r.t1))}));
    const r=m.fit(rows);near(r.Q,r.df,1e-9);
    assert.equal(r.phi===1,r.tau2===0,`${f.name}, offset ${offset}`);
  }
});
test('round 2 transformations: SE scaling, duplication, row permutation, mixed flips, freezing',()=>{
  const f=fixture2('multi_345'),r=m.fit(f.rows),scaled=m.fit(f.rows.map(x=>({...x,se:3*x.se})));
  near(scaled.Q,r.Q/9,1e-11);assert.equal(scaled.phi,Math.max(1,scaled.Q/scaled.df));checkRound2(scaled,fixture2('scaled_multi'));
  const duplicated=m.fit([...f.rows,...f.rows.map(x=>({...x,study:'copy_'+x.study}))]);
  near(duplicated.Q,2*r.Q,1e-11);assert.equal(duplicated.df,2*r.nContrasts-(r.treatments.length-1));
  near(duplicated.phi,Math.max(1,2*r.Q/duplicated.df),1e-12);checkRound2(duplicated,fixture2('duplicated_multi'));
  const rows=f.rows.map((x,i)=>Object.freeze(i%2?{...x,t1:x.t2,t2:x.t1,est:-x.est}:{...x})).reverse();
  Object.freeze(rows);assert.deepEqual(m.fit(rows),r);
  finiteTree(m.fit(fixture2('shifted_two').rows));
  // A constant added to every multi-arm edge breaks its clique, so refusal is appropriate.
  assert.throws(()=>m.fit(f.rows.map(x=>({...x,est:x.est+.75}))),RangeError);
});
const pair2=(study,t1,t2,est=1,se=1)=>({study,t1,t2,est,se});
const refusal2=(rows,pattern,opts)=>assert.throws(()=>m.fit(rows,opts),e=>e instanceof RangeError&&typeof e.message==='string'&&pattern.test(e.message)&&!/[<>\n]/.test(e.message));
test('round 2 graph errors and a bridge supplied only by a multi-arm study',()=>{
  refusal2([pair2('a','A','B'),pair2('b','A','B'),pair2('c','C','D'),pair2('d','C','D')],/Disconnected/);
  const bridge=fixture2('multi_bridge').rows;checkRound2(m.fit(bridge),fixture2('multi_bridge'));
  refusal2([...bridge,pair2('isolated','F','G')],/Disconnected/);
  refusal2([pair2('isolated','A','B')],/degrees of freedom/);
  refusal2(bridge,/Unknown reference/,{ref:'absent'});
  refusal2([{...bridge[0],se:0},...bridge.slice(1)],/se must/);
});
test('round 2 documented refusals: ill conditioning and rounded negative arm variance',()=>{
  refusal2([pair2('a','A','B',1,1),pair2('b','B','C',1,1e-6),pair2('c','A','C',2,1e6)],/ill-conditioned/);
  for(const ses of [[.02,.02,.03],[.012,.014,.019],[1e-8,1e-8,Math.SQRT2*1e-8]]) {
    const rows=[pair2('multi','A','B',1,ses[0]),pair2('multi','A','C',2,ses[1]),pair2('multi','B','C',1,ses[2]),pair2('p','A','B',.5,1)];
    // v_A = (SE_AB^2 + SE_AC^2 - SE_BC^2)/2; no silent truncation.
    refusal2(rows,/negative variance for arm 'A'/);
  }
});
test('round 2 confidence and output contracts at 90% and 99%',()=>{
  for(const [level,z] of [[.9,1.6448536269514722],[.99,2.5758293035489004]]) {
    const r=m.fit(fixture2('multi_345').rows,{level});finiteTree(r);
    for(const s of [r,r.ce,r.re]) {
      assert.equal(s.contrasts.length,10);
      s.ci.forEach((ci,i)=>near(ci,[s.d[i]-z*s.se[i],s.d[i]+z*s.se[i]],1e-11));
      s.contrasts.forEach(c=>near(c.ci,[c.est-z*c.se,c.est+z*c.se],1e-11));
    }
  }
});
test('round 2 multi-arm effect coherence tolerance is explicit, not silently loosened',()=>{
  const rows=[pair2('multi','A','B',1,.2),pair2('multi','A','C',2,.2),
    pair2('multi','B','C',1,.2),pair2('repeat','A','B',.5,.2)];
  // Largest study effect is 2, so the documented threshold is 2e-10.
  const inside=rows.map(r=>({...r}));inside[2].est+=1e-10;finiteTree(m.fit(inside));
  const outside=rows.map(r=>({...r}));outside[2].est+=3e-10;
  refusal2(outside,/coherent complete clique/);
});
