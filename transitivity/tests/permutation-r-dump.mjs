// Generate temporary CSVs for the independent base-R check, from simulated data only.
// node transitivity/tests/permutation-r-dump.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';
import T from '../transitivity-test.js';
const dir = new URL('./.r-check/', import.meta.url);
mkdirSync(dir, { recursive:true });
const datasets = [], results = [], pairs = [], draws = [];
const p = loadPage('transitivity/index.html', {
  shared:['shared/transitivity-v1.js', 'transitivity/transitivity-test.js']
});
function add(name, trials, modifiers, result, options = {}) {
  const r = result || T.assessTransitivityTest({ trials, modifiers, ...options });
  for (let mi = 0; mi < modifiers.length; mi++) {
    const m = modifiers[mi], row = r.modifiers[mi];
    const studies = trials.filter(t => Number.isFinite(t.mods[m.id]));
    const names = [...new Set(studies.map(t => t.node))].sort();
    studies.sort((a,b) => names.indexOf(a.node) - names.indexOf(b.node));
    studies.forEach((t,i) => datasets.push([name,m.id,i,names.indexOf(t.node),t.mods[m.id],t.n ?? '']));
    results.push([name,m.id,row.p,row.pHolm,row.stat,row.nPerm,row.minP,row.maxAbsSmd,row.pooledSd,row.weighted,row.flag,row.method]);
    row.smds.forEach(q => pairs.push([name,m.id,names.indexOf(q.a),names.indexOf(q.b),q.diff,q.smd,q.smdLo,q.smdHi]));
    if (row.method === 'monte-carlo') {
      // R evaluates the sampled labels independently; reuse only the documented RNG/shuffle.
      const rng = T.mulberry32((options.seed ?? 1) + mi);
      const labels = studies.map(t => names.indexOf(t.node));
      for (let b = 0; b < row.nPerm; b++) {
        for (let i = labels.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i+1)); [labels[i],labels[j]] = [labels[j],labels[i]];
        }
        draws.push([name,m.id,b,labels.join(';')]);
      }
    }
  }
}
p.fire('btn-example');
const example = p.el('f-transit').value.split('\n').filter(l => l && l[0] !== '#').map(l => l.split(',').map(s => s.trim()));
const modifiers = example[0].slice(2).map((name,i)=>({id:'m'+i,name}));
add('page-example', example.slice(1).map(c=>({node:c[1],mods:Object.fromEntries(modifiers.map((m,i)=>[m.id,Number(c[i+2])]))})), modifiers, p.ctx.__lastPerm);
const mods = [{id:'x',name:'X'},{id:'y',name:'Y'}];
const trials = [1,2,3,10,11].map((x,i)=>({node:i<3?'A':'B',n:[10,20,70,50,100][i],mods:{x,y:i%3}}));
add('weighted', trials, mods);
add('missing-n', trials.map((t,i)=>({...t,n:i===1?undefined:t.n})), mods);
add('constant', trials.map(t=>({...t,mods:{x:2,y:2}})), mods);
add('singletons', [1,2,3].map((x,i)=>({node:String(i),mods:{x,y:x}})), mods);
add('small-units', trials.map(t=>({...t,mods:{x:t.mods.x*1e-8,y:t.mods.y*1e-8}})), mods);
const large = Array.from({length:15},(_,i)=>({node:['A','B','C'][Math.floor(i/5)],n:10+i,mods:{x:i%5+(i>=10?4:0),y:(i*7)%11}}));
p.el('f-transit').value = 'trial,node,n,x,y\n' + large.map((t,i)=>[i,t.node,t.n,t.mods.x,t.mods.y].join(',')).join('\n');
p.fire('btn-run');
// The page assigns modifier ids by CSV column position, excluding the n column.
add('page-monte-carlo', large.map(t=>({...t,mods:{m1:t.mods.x,m2:t.mods.y}})), [{id:'m1',name:'x'},{id:'m2',name:'y'}], p.ctx.__lastPerm);
function csv(file, header, rows) {
  const cell = v => '"' + String(v ?? '').replaceAll('"','""') + '"';
  writeFileSync(new URL(file,dir), [header,...rows].map(r=>r.map(cell).join(',')).join('\n')+'\n');
}
csv('data.csv',['case','modifier','study','group','value','n'],datasets);
csv('results.csv',['case','modifier','p','holm','stat','nPerm','minP','maxSmd','sd','weighted','flag','method'],results);
csv('pairs.csv',['case','modifier','a','b','diff','smd','lo','hi'],pairs);
csv('draws.csv',['case','modifier','iteration','labels'],draws);
console.log('Wrote simulated page and engine results to transitivity/tests/.r-check for base R.');
