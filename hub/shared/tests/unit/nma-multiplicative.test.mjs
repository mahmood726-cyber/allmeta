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
