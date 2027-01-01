// Supporting differential evidence, not a proof over arbitrary input domains.
// Runs synchronously; do not run alongside any test or mutation process.
import {readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const root = new URL('../../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('mutants.json', import.meta.url), 'utf8'));
const read = f => readFileSync(new URL(f, root), 'utf8').replace(/\r\n?/g, '\n');
const hash = s => createHash('sha256').update(s).digest('hex');
function load(id, mutation, dependencies = {}) {
  const p = manifest.pages[id], original = read(p.file);
  assert.equal(hash(original),p.sourceSha256);
  const lines = original.split('\n');
  if (mutation) {
    const m = p.mutants.find(m => m.id === mutation);
    assert.equal(lines[m.line-1],m.context);
    lines[m.line-1] = m.context.replace(m.from,m.to);
  }
  const c = {...dependencies};
  vm.runInNewContext(lines.join('\n'),c,{filename:p.file});
  return id === 'grade-sof' ? c.AlmIntegrityPanel : c.AlmCopasCore;
}
let seed = 20261229;
const rnd = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
const deps = {
  AlmMaCore:require('../../shared/ma-core.js'), AlmTrimFill:require('../../shared/trimfill.js'),
  AlmSpecCollapse:require('../../shared/spec-collapse.js')
};
const records = [];
const original = load('grade-sof',null,deps), mutated = load('grade-sof','M02',deps);
const differences = [];
for (let i=0;i<120;i++) {
  const k=4+i%5, center=(rnd()-0.5)*0.6;
  const rows=Array.from({length:k}, () => ({est:center+(rnd()-0.5)*0.5,se:i%2 ? 0.1+rnd()*0.3 : 0.2}));
  const a=original.specCollapseCheck(rows), b=mutated.specCollapseCheck(rows);
  if (JSON.stringify(a)!==JSON.stringify(b)) differences.push({case:i,rows,original:a,mutated:b});
}
records.push({page:'grade-sof',id:'M02',sourceSha256:manifest.pages['grade-sof'].sourceSha256,cases:120,differences});
const cc=load('copas'), cm=load('copas','M20');
const material=[]; let cases=0, maxScaledDifference=0;
function compare(a,b,label) {
  for (const key of new Set([...Object.keys(a),...Object.keys(b)])) {
    if (typeof a[key]==='number' && typeof b[key]==='number') {
      if (Object.is(a[key],b[key])) continue;
      const d=Math.abs(a[key]-b[key])/Math.max(1,Math.abs(a[key]));
      if (!Number.isFinite(d) || d>1e-6) material.push({label,key,original:a[key],mutated:b[key]});
      maxScaledDifference=Math.max(maxScaledDifference,d);
    } else if (a[key]!==b[key]) material.push({label,key,original:a[key],mutated:b[key]});
  }
}
for (let i=0;i<60;i++) {
  const k=1+i%10, y=Array.from({length:k},()=>rnd()-0.5), s=y.map(()=>0.1+rnd()*0.5);
  for (const fn of ['metaforDL','metaforREML']) { compare(cc[fn](y,s),cm[fn](y,s),`${i}/${fn}`); cases++; }
}
records.push({page:'copas',id:'M20',sourceSha256:manifest.pages.copas.sourceSha256,cases,maxScaledDifference,material});
writeFileSync(new URL('results/comparison.json',import.meta.url),JSON.stringify(records,null,2)+'\n');
console.log(JSON.stringify(records.map(r=>({page:r.page,id:r.id,cases:r.cases,differences:(r.differences||r.material).length})),null,2));
