import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { performance } from 'node:perf_hooks';
import { fixtures as reviewFixtures, verify as independentReview } from '../../../../validation/nma-hammock/review-oracle.mjs';

const require = createRequire(import.meta.url);
const H = require('../../../../shared/nma-hammock.js');
const source = readFileSync(new URL('../../../../shared/nma-hammock.js', import.meta.url), 'utf8');
const oracle = JSON.parse(readFileSync(new URL('../../../../validation/nma-hammock/reference.json', import.meta.url), 'utf8'));
const close = (a, b, tol = 1e-12, context = '') => assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= tol, `${context}: ${a} != ${b}`);
const sum = xs => { let total=0, correction=0; for(const x of xs) { const y=x-correction, next=total+y; correction=(next-total)-y; total=next; } return total; };
const options = f => ({treatments:f.treatments,lowerIsBetter:f.lowerIsBetter});
function compare(actual, expected, path = '', report = { comparisons: 0, maxError: 0 }) {
  if (typeof expected === 'number') {
    close(actual, expected, 1e-12, path); report.comparisons++; report.maxError = Math.max(report.maxError, Math.abs(actual-expected));
  } else if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), path); assert.equal(actual.length, expected.length, path);
    expected.forEach((v,i) => compare(actual[i], v, `${path}[${i}]`, report));
  } else if (expected && typeof expected === 'object') {
    Object.keys(expected).forEach(k => compare(actual[k], expected[k], `${path}.${k}`, report));
  } else if (typeof expected === 'function') assert.equal(typeof actual,'function',path);
  else assert.equal(actual, expected, path);
  return report;
}
const names = ['A','B','C'];
const small = [[0,1,2],[0,2,1],[0,-1,2],[0,-10,-1]];
const make = opts => H.analyse(small, { treatments: names, ...opts });

test('hand calculation: all marginals, joints, hierarchies, and disagreeing metrics', () => {
  // Four equiprobable permutations: ABC, ACB, BAC, BCA.
  // Rank rows [A,B,C]: (1,2,3), (1,3,2), (2,1,3), (3,1,2).
  // Counts A=B=(2,1,1); C=(0,2,2). Means=(7,7,10)/4.
  // SUCRA=(3-mean)/2=(5/8,5/8,1/4); PBV=(1/2,1/2,0).
  // Medians=(1.5,1.5,2.5). Effects=(0,-8/4,4/4)=(0,-2,1).
  // Thus Median/SUCRA/Mean/PBV imply ABC; EV implies BAC. Each has p=1/4.
  // Rank edges 1->2: AB,AC,BA,BC; 2->3: BC,CB,AC,CA, all count one.
  // Treatment edges A->B: (1,2),(1,3),(2,1),(3,1).
  // Treatment edges B->C: (2,3),(3,2),(1,3),(1,2).
  const a = make({returnMatrices: true});
  assert.deepEqual(a.treatments, names);
  assert.deepEqual(a.rankMatrix, [[1,2,3],[1,3,2],[2,1,3],[3,1,2]]);
  assert.deepEqual(a.treatmentMatrix, [['A','B','C'],['A','C','B'],['B','A','C'],['B','C','A']]);
  assert.deepEqual(a.marginals, [[.5,.25,.25],[.5,.25,.25],[0,.5,.5]]);
  assert.deepEqual(a.sucra, [.625,.625,.25]); assert.deepEqual(a.pbv, [.5,.5,0]);
  assert.deepEqual(a.ev, [0,-2,1]); assert.deepEqual(a.meanRank,[1.75,1.75,2.5]); assert.deepEqual(a.medianRank,[1.5,1.5,2.5]);
  assert.deepEqual(a.jointRank, [ [[0,.25,.25],[.25,0,.25],[0,0,0]], [[0,0,.25],[0,0,.25],[.25,.25,0]] ]);
  assert.deepEqual(a.jointTreat, [ [[0,.25,.25],[.25,0,0],[.25,0,0]], [[0,.25,.25],[0,0,.25],[0,.25,0]] ]);
  assert.equal(a.distinctHierarchies,4);
  assert.deepEqual(a.hierarchyFreq.map(h=>[h.hierarchy.join(''),h.count,h.probability]), [['ABC',1,.25],['ACB',1,.25],['BAC',1,.25],['BCA',1,.25]]);
  assert.deepEqual(a.metricHierarchies.map(g=>[g.label,g.hierarchy,g.count,g.probability]), [
    ['Median/SUCRA/Mean/PBV',names,1,.25],['EV',['B','A','C'],1,.25],['Others',null,2,.5]
  ]);
});

test('identities on six independent fixtures, both edge directions and hierarchy level counts', () => {
  for (const f of oracle.fixtures) {
    const a=H.analyse(f.samples, options(f)), t=a.treatments.length;
    a.marginals.forEach(row=>close(sum(row),1));
    for(let r=0;r<t;r++) close(sum(a.marginals.map(row=>row[r])),1);
    close(sum(a.sucra)/t,.5); close(sum(a.hierarchyFreq.map(h=>h.probability)),1);
    close(sum(a.hierarchyLevels.map(h=>h.probability)),1);
    for(let ax=0;ax<t-1;ax++) for(let c=0;c<t;c++) {
      close(sum(a.jointRank[ax][c]),a.marginals[c][ax]);
      close(sum(a.jointRank[ax].map(row=>row[c])),a.marginals[c][ax+1]);
      close(sum(a.jointTreat[ax][c]),a.marginals[ax][c]);
      close(sum(a.jointTreat[ax].map(row=>row[c])),a.marginals[ax+1][c]);
    }
    for(let k=1;k<t;k++) close(sum(a.topK({k}).hierarchyFreq.map(h=>h.probability)),1);
    for(const metric of a.metrics) {
      const group=a.metricHierarchies.find(g=>g.names.includes(metric));
      assert.ok(group); assert.equal(group.count,a.hierarchyFreq.find(h=>JSON.stringify(h.hierarchy)===JSON.stringify(group.hierarchy))?.count || 0);
    }
  }
});

for (const f of oracle.fixtures) test(`independent base-R oracle: ${f.name}`, t => {
  const a=H.analyse(f.samples, {...options(f), reference:0});
  const report=compare(a,f.expected,f.name);
  compare(a.topK(f.topK), f.topK.expected, `${f.name}.topK`, report);
  compare(a.subset(f.subset), f.subset.expected, `${f.name}.subset`, report);
  t.diagnostic(`${report.comparisons} numerical comparisons; maximum absolute error ${report.maxError}`);
});

test('matrix inverse and opt-in allocation; deterministic defaults and data not mutated', () => {
  const input=small.map(row=>Object.freeze(row.slice())); Object.freeze(input);
  const a=H.analyse(input,{treatments:Object.freeze(names.slice()),returnMatrices:true});
  a.rankMatrix.forEach((row,n)=>row.forEach((r,t)=>assert.equal(a.treatmentMatrix[n][r-1],a.treatments[t])));
  const b=make(); assert.ok(!('rankMatrix' in b)); assert.ok(!('treatmentMatrix' in b));
  assert.deepEqual(H.analyse(small).treatments,['t1','t2','t3']);
  assert.equal(JSON.stringify(make()),JSON.stringify(b));
  assert.deepEqual(input,small);
});

test('column permutation invariance without exact effect/metric ties', () => {
  const f=oracle.fixtures[4], a=H.analyse(f.samples,options(f)), order=[3,1,5,0,4,2];
  const b=H.analyse(f.samples.map(row=>order.map(i=>row[i])),{...options(f),treatments:order.map(i=>f.treatments[i])});
  for(const key of ['treatments','marginals','sucra','pbv','ev','meanRank','medianRank','jointRank','jointTreat']) compare(b[key],a[key],key);
  const distribution=x=>Object.fromEntries(x.hierarchyFreq.map(h=>[h.hierarchy.join('|'),h.count]));
  assert.deepEqual(distribution(a),distribution(b));
  const metrics=x=>Object.fromEntries(x.metricHierarchies.flatMap(g=>g.names.map(name=>[name,g.hierarchy])));
  assert.deepEqual(metrics(a),metrics(b));
});

test('reference metadata and re-referencing preserve ranking; EV shifts by common mean', () => {
  const f=oracle.fixtures[3], a=H.analyse(f.samples,options(f));
  const metadata=H.analyse(f.samples,{...options(f),reference:f.treatments[2]});
  compare(metadata,{...f.expected});
  const b=H.analyse(f.samples.map(row=>row.map(v=>v-row[2])),{...options(f),reference:2});
  for(const key of ['treatments','marginals','sucra','pbv','meanRank','medianRank','jointRank','jointTreat','hierarchyFreq','metricHierarchies']) compare(b[key],a[key],key);
  const shift=a.ev[a.treatments.indexOf(f.treatments[2])]; b.ev.forEach((v,i)=>close(v,a.ev[i]-shift));
});

test('arbitrary relabelling, dangerous names, Others collision and escaped labels', () => {
  const f=oracle.fixtures[4], labels=['<script>alert(1)</script>','&','"quote\'','__proto__','constructor','Others'];
  const a=H.analyse(f.samples,options(f)), b=H.analyse(f.samples,{...options(f),treatments:labels});
  for(const key of ['marginals','sucra','pbv','ev','meanRank','medianRank','jointRank','jointTreat']) compare(b[key],a[key]);
  assert.deepEqual(b.treatments,a.treatments.map(s=>labels[f.treatments.indexOf(s)]));
  const reduced=H.analyse([[0,1,2],[0,2,1]],{treatments:['Others','__proto__','&']}).topK({k:1});
  assert.deepEqual(reduced.treatments,['Others','Others']); assert.deepEqual(reduced.hierarchyFreq[0].categoryIds,[0,1,1]); assert.equal(reduced.hierarchyFreq[0].count,2);
  for(const text of [H.render(b,{highlight:'frequency'}),H.render(b,{variant:'treatment',highlight:'metrics'}),H.tableHTML(b)]) {
    parseXML(text); assert.ok(!text.includes('<script>')); assert.ok(text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(text.includes('&amp;')); assert.ok(text.includes('&quot;quote&apos;')); assert.ok(text.includes('__proto__'));
  }
  assert.match(H.render(reduced),/Others \(group\)/); assert.match(H.tableHTML(reduced),/Others \(group\)/);
});

test('top-k merging and subset relative order have exact hand frequencies', () => {
  const a=make({k:1,subset:['B','C']});
  const top=a.topK({k:1}), sub=a.subset({treatments:['B','C']});
  assert.deepEqual(top.hierarchyFreq.map(h=>[h.categoryIds,h.count]),[[[0,1,1],2],[[1,0,1],1],[[1,1,0],1]]);
  assert.deepEqual(sub.hierarchyFreq.map(h=>[h.hierarchy,h.count]),[[['B','C'],3],[['C','B'],1]]);
  assert.deepEqual(sub.marginals,[[.75,.25],[.25,.75]]);
  assert.deepEqual(sub.ev,[-2,1]);
  compare(a.topKReduction,top); compare(a.subsetReduction,sub);
  assert.deepEqual(a.topK({k:1,metric:'EV'}).treatments,['B','Others']);
  assert.deepEqual(a.topK({k:2,metric:'EV'}).treatments,['A','B','Others']);
});

test('exact ties use input order and warn once per sample, not once per pair', () => {
  const a=H.analyse([[0,0,0],[0,1,1],[0,-1,2]],{treatments:names,returnMatrices:true});
  assert.equal(a.tiedSamples,2); assert.equal(a.warnings.length,1); assert.match(a.warnings[0],/^2 of 3/);
  assert.deepEqual(a.treatmentMatrix,[names,names,['B','A','C']]);
  const b=H.analyse([[0,0,0]],{treatments:['C','B','A'],returnMatrices:true}); assert.deepEqual(b.treatmentMatrix,[['C','B','A']]);
});

test('PBV uses next-rank probabilities and median ties use mean rank', () => {
  const a=H.analyse([[0,1,2],[0,1,2],[0,-2,-1],[0,-2,-1]],{treatments:names});
  // A and B both win half the samples; B is second twice, A never second.
  assert.deepEqual(a.metricHierarchies.find(g=>g.names.includes('PBV')).hierarchy,['B','A','C']);
  const perms=['ACBD','BACD','DABC','CBDA','BDCA'], treatments=['A','B','C','D'];
  const b=H.analyse(perms.map(h=>treatments.map(s=>h.indexOf(s))),{treatments});
  // A ranks 1,2,2,4,4; B ranks 3,1,3,2,1. Both medians=2; mean B=2 < A=2.6.
  const g=b.metricHierarchies.find(g=>g.names.includes('Median'));
  assert.ok(g.hierarchy.indexOf('B')<g.hierarchy.indexOf('A'));
});

test('direction reversal, zero-probability categories, absent metric hierarchies', () => {
  const a=make(),b=make({lowerIsBetter:false});
  names.forEach(s=>assert.deepEqual(a.marginals[a.treatments.indexOf(s)],b.marginals[b.treatments.indexOf(s)].slice().reverse()));
  const fixed=H.analyse([[0,1,2]],{treatments:names});
  for(const variant of ['rank','treatment']) assert.equal(parseXML(H.render(fixed,{variant})).filter(n=>n.attrs.class==='bar').length,3);
  // Condorcet-style cycle: mean ranks all 2 -> ABC by input order, but ABC never observed.
  const absent=H.analyse([[0,2,1],[1,0,2],[2,1,0]],{treatments:names});
  const group=absent.metricHierarchies.find(g=>g.names.includes('SUCRA'));
  assert.equal(group.count,0); parseXML(H.render(absent,{highlight:'metrics'}));
});

test('invalid inputs fail closed with RangeError and plain messages', () => {
  const bad=[()=>H.analyse([]),()=>H.analyse([[0]]),()=>H.analyse([[0,1],[0]]),()=>H.analyse([[0,Infinity]]),()=>H.analyse([[NaN,0]]),()=>H.analyse([[0,'1']]),
    ()=>make({treatments:['A','A','C']}),()=>make({treatments:['A','B']}),()=>make({treatments:['A',2,'C']}),()=>make({lowerIsBetter:'false'}),
    ...[0,-1,3,1.5,NaN,Infinity,'2'].map(k=>()=>make({k})),
    ...[[],['A'],['A','missing'],['A','A']].map(subset=>()=>make({subset})),
    ()=>make({reference:'missing'}),()=>make({reference:3}),()=>make({metrics:['unknown']}),()=>make({metrics:['EV','EV']}),()=>make({topHierarchies:-1}),
    ()=>H.analyse([[0,1],,[0,2]]),()=>H.analyse([[0,,1]]),()=>make({treatments:['A',,'C']}),()=>make({subset:['A',,'C']}),()=>make({metrics:Array(2)}),
    ()=>H.render(make(),{height:0}),()=>H.render(make(),{gap:-1}),()=>H.render(make(),{axisSpacing:10}),()=>H.render(make(),{variant:'bad'}),()=>H.render(make(),{highlight:'bad'}),
    ()=>H.render(make().topK({k:1}),{variant:'treatment'}),()=>H.render(make().topK({k:1}),{highlight:'metrics'})];
  for(const f of bad) assert.throws(f,e=>e instanceof RangeError && !/[<>\n]/.test(e.message));
});

// Small strict parser for this generated XML subset. Checks nesting, complete attribute
// consumption, duplicate attributes, escaping/entities and legal XML characters.
// It deliberately accepts a document fragment for the multiple HTML fallback tables.
function parseXML(xml) {
  const stack=[], nodes=[]; let cursor=0;
  function text(s) {
    assert.ok(!/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(s),`invalid text ${s}`);
    assert.ok(!/&(?!(?:amp|lt|gt|quot|apos);)/.test(s),'invalid entity');
  }
  for(const match of xml.matchAll(/<[^>]*>/g)) {
    text(xml.slice(cursor,match.index)); cursor=match.index+match[0].length;
    const tag=match[0];
    if(tag.startsWith('</')) { assert.match(tag,/^<\/[A-Za-z][\w:-]*>$/); assert.equal(stack.pop()?.tag,tag.slice(2,-1)); continue; }
    const parsed=/^<([A-Za-z][\w:-]*)([\s\S]*?)(\/?)>$/.exec(tag); assert.ok(parsed,tag);
    const attrs={}; let tail=parsed[2];
    while(tail.trim()) {
      const attr=/^\s+([A-Za-z_:][\w:.-]*)="([^"]*)"/.exec(tail); assert.ok(attr,tail);
      assert.ok(!Object.hasOwn(attrs,attr[1]),'duplicate attribute'); text(attr[2]); attrs[attr[1]]=attr[2]; tail=tail.slice(attr[0].length);
    }
    const node={tag:parsed[1],attrs,parent:stack.at(-1)}; nodes.push(node); if(!parsed[3]) stack.push(node);
  }
  text(xml.slice(cursor)); assert.equal(stack.length,0,'unclosed elements'); return nodes;
}
function widthFromPoints(points) {
  const [a,b,,d]=points.split(' ').map(p=>p.split(',').map(Number));
  return Math.abs((b[0]-a[0])*(d[1]-a[1])-(b[1]-a[1])*(d[0]-a[0]))/Math.hypot(b[0]-a[0],b[1]-a[1]);
}
test('the XML checker rejects malformed syntax, nesting and entities',()=>{
  for(const xml of ['<svg><a></svg>','<svg a="x" a="y"/>','<svg a=x/>','<svg>&bogus;</svg>','<svg a="<"/>']) assert.throws(()=>parseXML(xml));
});

for(const variant of ['rank','treatment']) for(const highlight of ['none','frequency','metrics']) test(`SVG geometry and accessible labels: ${variant}/${highlight}`,()=>{
  const a=make(), height=287, xml=H.render(a,{variant,highlight,height}), nodes=parseXML(xml);
  assert.equal(nodes[0].tag,'svg'); assert.ok(nodes.some(n=>n.tag==='title')); assert.ok(nodes.some(n=>n.tag==='desc'));
  assert.equal(nodes.filter(n=>n.attrs.class==='axis').length,3);
  for(const n of nodes) for(const [key,value] of Object.entries(n.attrs)) if(!['data-label','aria-label','font-family','class','xmlns'].includes(key)) assert.ok(!/NaN|undefined|None|null|Infinity/.test(value),`${key}=${value}`);
  const polygons=nodes.filter(n=>n.tag==='polygon'), bars=nodes.filter(n=>n.attrs.class==='bar'), ports=nodes.filter(n=>n.attrs.class==='port');
  for(const node of polygons) {
    const p=Number(node.attrs['data-probability']); close(widthFromPoints(node.attrs.points),p*height,1e-9,'perpendicular width');
    assert.ok(Number(node.attrs['data-axis'])<2);
  }
  for(const bar of bars) {
    close(Number(bar.attrs.height),Number(bar.attrs['data-probability'])*height,1e-9,'bar height');
    const ax=Number(bar.parent.attrs['data-axis']), category=Number(bar.attrs['data-category']);
    close(Number(bar.attrs['data-probability']),variant==='rank'?a.marginals[category][ax]:a.marginals[ax][category]);
    for(const side of ['in','out']) {
      if(side==='in'&&ax===0 || side==='out'&&ax===2) continue;
      const these=ports.filter(p=>Number(p.attrs['data-axis'])===ax&&Number(p.attrs['data-category'])===category&&p.attrs['data-side']===side).sort((x,y)=>Number(x.attrs.y)-Number(y.attrs.y));
      close(sum(these.map(n=>Number(n.attrs.height))),Number(bar.attrs.height),1e-9,'partition');
      let y=Number(bar.attrs.y); for(const p of these) {close(Number(p.attrs.y),y,1e-9,'contiguous ports'); y+=Number(p.attrs.height);}
    }
  }
  assert.equal(nodes.filter(n=>n.attrs.class==='bar-label').length,bars.length);
  const highlighted=polygons.filter(n=>n.attrs.class.includes('highlighted'));
  if(highlight==='none') assert.equal(highlighted.length,0);
  else {
    assert.equal(nodes.filter(n=>n.attrs.class==='path-label').length,highlighted.length);
    const groups=highlight==='frequency'?a.hierarchyFreq.slice(0,3).map((h,i)=>({label:`H${i+1}`,...h})):a.metricHierarchies.filter(g=>g.hierarchy&&g.count);
    for(const h of groups) {
      const pieces=highlighted.filter(n=>n.attrs['data-label']===h.label); assert.equal(pieces.length,2);
      for(const piece of pieces) { close(Number(piece.attrs['data-probability']),h.probability); close(widthFromPoints(piece.attrs.points),h.probability*height,1e-9); }
    }
  }
  // Rendering does not destroy the numerical table fallback.
  parseXML(H.tableHTML(a));
});

test('both plot variants give identical complete hierarchy probabilities',()=>{
  const f=oracle.fixtures[5], a=H.analyse(f.samples,options(f));
  for(const highlight of ['frequency','metrics']) {
    const probabilities=variant=>parseXML(H.render(a,{variant,highlight})).filter(n=>n.attrs.class?.includes('highlighted')).map(n=>[n.attrs['data-label'],n.attrs['data-probability']]);
    assert.deepEqual(probabilities('rank'),probabilities('treatment'));
  }
});

test('ES5 host fallback, browser global, CommonJS and AMD return the same results',()=>{
  // Node ships Acorn internally; no package install or network is needed.
  const acornSource=process.binding('natives')['internal/deps/acorn/acorn/dist/acorn'];
  assert.equal(typeof acornSource,'string');
  const ctx={exports:{}};ctx.module={exports:ctx.exports};vm.runInNewContext(acornSource,ctx);
  ctx.module.exports.parse(source,{ecmaVersion:5});
  const browser={Map:undefined}; vm.runInNewContext(source,browser);
  assert.ok(browser.AlmNmaHammock); assert.equal(JSON.stringify(browser.AlmNmaHammock.analyse(small,{treatments:names})),JSON.stringify(make()));
  let exported; const define=(_deps,factory)=>{exported=factory();}; define.amd={};
  vm.runInNewContext(source,{define}); assert.equal(JSON.stringify(exported.analyse(small,{treatments:names})),JSON.stringify(make()));
});

test('XML-invalid label code units are replaced; Unicode pairs are preserved',()=>{
  const a=H.analyse(small,{treatments:['A\u0000','B\ud800','C\ud83d\ude00']});
  for(const output of [H.render(a),H.tableHTML(a)]) {
    assert.ok(!output.includes('\u0000'));assert.ok(!output.includes('\ud800'));assert.ok(output.includes('C\ud83d\ude00'));parseXML(output);
  }
});

test('top-k SVG preserves repeated Others positions and all adjacent probabilities',()=>{
  const a=make().topK({k:1}),height=300;
  for(const highlight of ['none','frequency']) {
    const nodes=parseXML(H.render(a,{highlight,height}));assert.equal(nodes.filter(n=>n.attrs.class==='axis').length,3);
    const edges=Array.from({length:2},()=>Array.from({length:2},()=>[0,0]));
    for(const p of nodes.filter(n=>n.tag==='polygon')) {
      close(widthFromPoints(p.attrs.points),Number(p.attrs['data-probability'])*height,1e-9);
      edges[Number(p.attrs['data-axis'])][Number(p.attrs['data-from'])][Number(p.attrs['data-to'])]+=Number(p.attrs['data-probability']);
    }
    compare(edges,a.jointRank);
  }
});

test('finite extreme effects do not overflow posterior means',()=>{
  const big=Number.MAX_VALUE, a=H.analyse([[0,big,-big],[0,big,-big],[0,big,-big]],{treatments:names});
  assert.ok(a.ev.every(Number.isFinite)); assert.equal(a.ev[a.treatments.indexOf('B')],big);
});

test('20,000 x 8 and 40,000 x 12 performance with no posterior matrices',t=>{
  let state=123456789;
  const rng=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  for(const [n,treatments,limit] of [[20000,8,2500],[40000,12,8000]]) {
    const samples=Array.from({length:n},()=>Array.from({length:treatments},(_,j)=>j===0?0:rng()*2-1));
    const start=performance.now(), a=H.analyse(samples), elapsed=performance.now()-start;
    assert.ok(elapsed<limit,`${n}x${treatments}: ${elapsed} ms >= ${limit} ms`);
    assert.ok(!('rankMatrix'in a));assert.ok(!('treatmentMatrix'in a));close(sum(a.hierarchyFreq.map(h=>h.probability)),1);
    t.diagnostic(`${n} x ${treatments}: ${elapsed.toFixed(1)} ms; ${a.distinctHierarchies} distinct hierarchies`);
  }
});

test('all 8! distinct hierarchies are counted without a hierarchy truncation',t=>{
  const samples=[];
  function permutations(prefix,rest) {
    if(!rest.length) {const row=Array(8); prefix.forEach((id,r)=>row[id]=r);const ref=row[0];samples.push(row.map(v=>v-ref));return;}
    rest.forEach((id,i)=>permutations([...prefix,id],rest.filter((_,j)=>j!==i)));
  }
  permutations([],Array.from({length:8},(_,i)=>i));
  const start=performance.now(),a=H.analyse(samples);assert.equal(a.distinctHierarchies,40320);
  assert.ok(a.hierarchyFreq.every(h=>h.count===1)); close(sum(a.hierarchyLevels.map(h=>h.probability)),1);
  t.diagnostic(`all 40,320 permutations: ${(performance.now()-start).toFixed(1)} ms`);
});

for (const f of reviewFixtures) test(`adversarial independent oracle: ${f.id}`, t => {
  const report = independentReview(H, f);
  t.diagnostic(`${report.numbers} independently derived numerical comparisons`);
});

test('EV cancellation is row-order invariant, including subnormal residuals', () => {
  for (const residual of [1, -1, 1e-200, -1e-200, Number.MIN_VALUE * 3]) {
    const values = [Number.MAX_VALUE, residual, -Number.MAX_VALUE];
    for (const ids of [[0,1,2], [0,2,1], [1,0,2], [1,2,0], [2,0,1], [2,1,0]]) {
      const a = H.analyse(ids.map(i => [0, values[i]]), {treatments: ['Ref', 'Active']});
      const actual = a.ev[a.treatments.indexOf('Active')];
      assert.ok(Math.abs(actual - residual / 3) <= Math.max(Number.MIN_VALUE, Math.abs(residual / 3) * 1e-15));
    }
  }
});

test('finite dimension inputs fail closed when derived SVG geometry overflows', () => {
  for (const opts of [{height: 1e308}, {axisSpacing: 1e308}, {gap: 1e308}]) {
    assert.throws(() => H.render(make(), opts), {name: 'RangeError', message: /finite SVG geometry/});
  }
});

test('long names expand axis spacing and canvas instead of fixed-width clipping', () => {
  const f = reviewFixtures.find(f => f.id === 'twelve-lower');
  for (const variant of ['rank', 'treatment']) {
    const a = H.analyse(f.samples, {treatments: f.names});
    const nodes = parseXML(H.render(a, {variant, highlight: 'frequency'}));
    const axes = nodes.filter(n => n.attrs.class === 'axis');
    const headers = axes.map(axis => nodes.find(n => n.parent === axis && n.tag === 'text'));
    assert.ok(Number(headers[1].attrs.x) - Number(headers[0].attrs.x) > 500);
    const width = Number(nodes[0].attrs.viewBox.split(' ')[2]);
    assert.ok(width - Number(headers.at(-1).attrs.x) > 500);
    // Actual font bounds/collision checks are in review-browser.py.
    assert.ok(nodes.some(n => n.attrs.class === 'geometry-note'));
  }
});

test('SVG describes detached ribbons and visibly warns against vertical-width reading', () => {
  const svg = H.render(make(), {highlight: 'frequency'});
  assert.match(svg, /<desc>[^<]*right angles[^<]*detached[^<]*not stacked bar partitions/);
  assert.match(svg, /class="geometry-note"[^>]*>[^<]*perpendicular[^<]*not bar partitions/);
});
