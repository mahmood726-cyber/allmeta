import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url), A = require('../../../../shared/analyse-my-data.js');
const N = require('../../../../shared/analysis-plan-network.js');
const P = require('../../../../shared/analysis-plan.js');
const F = JSON.parse(readFileSync(new URL('../fixtures/analyse-input-shapes.json', import.meta.url)));
const R = JSON.parse(readFileSync(new URL('./analyse-input-shapes.json', import.meta.url)));
const read = (text, columns, rows = []) => { const t = A.parseTable(columns ? A.withReading(text, {columns, rows}) : text); return {t, d:A.detect(t)}; };
const fx = q => A.toEffects(q.t,q.d,{});
test('SMD and group sizes ask which definition before deriving variance', () => {
  const q = read(F.smd); assert.equal(q.d.type,null); assert.match(q.d.reasons.join(' '), /Cohen.*Hedges/);
  for (const definition of ['g','d']) {
    const q = read(F.smd,{kind:'smd-groups',label:'study',est:'SMD',n1:'n1',n0:'n2',definition});
    assert.equal(q.d.type,'effect-se'); assert.equal(fx(q).measure,'SMD'); assert.equal(fx(q).studies.length,4);
  }
  assert.equal(read(F.smd,{kind:'smd-groups',est:'SMD',n1:'n1',n0:'n2'}).d.type,null);
});
test('paired mean difference requires confirmation that SD is the SD of differences', () => {
  const q = read(F.paired); assert.equal(q.d.type,null); assert.match(q.d.reasons.join(' '), /SD of.*differences/);
  const chosen = read(F.paired,{kind:'paired-md',label:'study',est:'mean difference',sd:'sd',n:'n'});
  assert.equal(chosen.d.type,'effect-se'); assert.equal(fx(chosen).measure,'MD'); assert.equal(fx(chosen).studies.length,4);
  const insufficient = read('study,MD,n1,n2\nA,4,20,30\nB,5,25,35');
  assert.equal(insufficient.d.type,null); assert.match(insufficient.d.reasons.join(' '), /cannot.*group sizes|need.*SD/i);
});
test('wide three-arm table asks for an outcome and retains every selected arm', () => {
  assert.equal(read(F.wide).d.type,null); assert.match(read(F.wide).d.reasons.join(' '), /wide.*arm/i);
  const q = read(F.wide,{kind:'network-wide',label:'study',treat:'treatment1',events:'resp1',total:'n1'});
  assert.equal(q.d.type,'network'); assert.equal(q.t.rows.length,9);
  assert.deepEqual(N.read(q.t,q.d,'OR').S.map(s=>s.arms.length),[3,2,2,2]);
});
test('not-equal and multiple-value row choices survive a text round trip', () => {
  const rows = [{column:'Outcome',value:'pain'}, {column:'study',value:'B',op:'!='}];
  const text = A.withReading(F.filter,{columns:{kind:'effect',est:'yi',se:'se'},rows});
  assert.deepEqual(A.readingOf(text).rows, rows);
  const q = read(text); assert.deepEqual(fx(q).studies.map(s=>s.label),['A','C','D']);
  const selected = [{column:'study',value:['A','C','D'],op:'in'}];
  const many = A.withReading(F.filter,{columns:{kind:'effect',est:'yi',se:'se'},rows:selected});
  assert.deepEqual(A.readingOf(many).rows,selected); assert.deepEqual(fx(read(many)).studies.map(s=>s.label),['A','C','D']);
});
test('RevMan Web empty effect columns stay fixed; multiple analyses require selection', () => {
  const q = read(F.revman); assert.equal(q.d.type,null); assert.match(q.d.reasons.join(' '), /analysis.*1.1.*1.2/);
  const selected = read(F.revman,{},[{column:'analysis',value:'1.1'}]);
  assert.equal(selected.d.type,'continuous'); assert.equal(fx(selected).studies.length,3);
});
const cases = {
  smd_g:()=>read(F.smd,{kind:'smd-groups',label:'study',est:'SMD',n1:'n1',n0:'n2',definition:'g'}),
  smd_d:()=>read(F.smd,{kind:'smd-groups',label:'study',est:'SMD',n1:'n1',n0:'n2',definition:'d'}),
  paired:()=>read(F.paired,{kind:'paired-md',label:'study',est:'mean difference',sd:'sd',n:'n'}),
  revman:()=>read(F.revman,{},[{column:'analysis',value:'1.1'}]),
  filter:()=>read(F.filter,{},[{column:'Outcome',value:'pain'},{column:'study',value:'B',op:'!='}])
};
function near(a,b,tol,label) {assert.ok(Number.isFinite(a) && Math.abs(a-b)<=tol,`${label}: ${a} vs R ${b}`);}
for(const [name,make] of Object.entries(cases)) test(`${name}: stored metafor effects 1e-6 and REML/HK fit 1e-4 (absolute)`,()=>{
  const q=make(), e=fx(q), ref=R[name], fit=A.analyse(e,{knhaFloor:false});
  assert.equal(e.studies.length,ref.yi.length);
  e.studies.forEach((s,i)=>{near(s.yi,ref.yi[i],1e-6,`${name} yi ${i}`);near(s.vi,ref.vi[i],1e-6,`${name} vi ${i}`);});
  for(const key of ['mu','se','lo','hi','tau2','I2','Q']) near(fit[key],ref[key],1e-4,`${name} ${key}`);
});
test('wide arms and percentage arms match stored netmeta common effects to 1e-6',()=>{
  for(const q of [read(F.wide,{kind:'network-wide',label:'study',treat:'treatment1',events:'resp1',total:'n1'}),read(F.percent,{kind:'network-arms',label:'study',treat:'treatment',events:'pct',total:'n',counts:'percent'})]) {
    const p=P.propose(P.design(q.t,q.d));P.setOption(p,'main','model','common');
    const main=P.run(p,q.t,q.d).results.find(r=>r.primary);
    for(const e of main.est) {const i=R.network.treatments.indexOf(e.label); near(e.mu,R.network.yi[i],1e-6,e.label); near(e.lo,R.network.yi[i]-1.959963984540054*R.network.se[i],1e-6,e.label+' lower');near(e.hi,R.network.yi[i]+1.959963984540054*R.network.se[i],1e-6,e.label+' upper');}
    assert.equal(main.est.length,2);
  }
});

test('a comment line such as "# rows: 20 studies" stays an ordinary comment; a real but broken reading line is still reported', () => {
  const text = '# rows: 20 studies\n# columns: all of them\nStudy,Events1,N1,Events2,N2\nA,1,10,2,10\nB,2,12,3,12\n';
  assert.equal(A.readingOf(text), null);
  const t = A.parseTable(text);
  assert.ok(!t.problems || t.problems.length === 0);
  assert.equal(t.rows.length, 2);
  const w = A.withReading(text, { columns: {}, rows: [{ column: 'Study', value: 'A' }] });
  assert.ok(/^# rows: "Study"="A"/m.test(w));
  assert.ok(/# rows: 20 studies/.test(w), 'plain comments are kept');
  const bad = A.readingOf('# rows: "Study"=');
  assert.ok(bad && bad.problems && bad.problems.length, 'a quoted column with no value is still reported');
  // a stale broken reading line is removed when the reading is replaced, so it cannot linger
  const w2 = A.withReading('# rows: "Study"=\nStudy,N\nA,1\n', { columns: {}, rows: [] });
  assert.ok(!/# rows:/.test(w2));
});

test('an unquoted column name in a "# rows:" line is still a reading line, not a comment', () => {
  const text = '# rows: outcome="x"\nStudy,outcome,Events1,N1,Events2,N2\nA,x,1,10,2,10\nB,y,2,12,3,12\n';
  const o = A.readingOf(text);
  assert.ok(o, 'read as a reading line (the old reader gave an invalid or incomplete reading, never silence)');
  assert.ok((o.problems && o.problems.length) || o.rows.length, 'not silently pooled over all rows');
  const t = A.parseTable(text);
  assert.ok((t.problems && t.problems.length) || t.rows.length === 1, 'either one row kept or the line is reported');
  assert.ok(A.readingOf('# rows: outcome in ["x","y"]'), 'unquoted name with in [');
  assert.equal(A.readingOf('# rows: 20 studies'), null);
});
