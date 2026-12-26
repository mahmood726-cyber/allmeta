const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const oracle = JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','parity-oracle.json'),'utf8'));
function compare(actual, expected, label) {
  if (expected === 'NA' || expected === 'NaN') return assert.ok(actual == null || Number.isNaN(actual), label);
  if (expected === 'Inf') return assert.equal(actual, Infinity, label);
  if (expected === '-Inf') return assert.equal(actual, -Infinity, label);
  if (typeof expected === 'number') {
    assert.equal(typeof actual,'number',label);
    const diff = Math.abs(actual - expected) / Math.max(Math.abs(expected), Number.MIN_VALUE);
    assert.ok(actual === expected || diff <= 1e-6, `${label}: ${actual} vs ${expected}, relative ${diff}`);
  } else for (const k of Object.keys(expected)) compare(actual[k], expected[k], `${label}.${k}`);
}
test('advantage: portable inputs and explicit nonfinite results', () => {
 const P = require('../parity-b1.js');
 const a = {n11:40,n10:60,n01:0,n00:100,alpha:.05};
 const out = P.bundle('twoXtwoRR',a);
 assert.equal(out.oracleVersion,'EValue 4.1.4');
 assert.deepEqual(out.inputs,a);
 assert.deepEqual(JSON.parse(JSON.stringify(out)).result,['Infinity','Infinity','NaN']);
 a.n11 = 0;
 assert.equal(out.inputs.n11,40);
});
test('optional UI runs only on click and preserves main output', () => {
 const load = require('./page-harness.cjs');
 const page = load();
 const table = page.els.get('tbody').innerHTML, plot = page.els.get('plot').innerHTML;
 assert.equal(page.els.get('parity-output').textContent,'');
 page.els.get('parity-function').value='evalues.RR';
 page.els.get('parity-lo').value='1.5';
 page.els.get('parity-run').listeners.click[0]();
 const out=JSON.parse(page.els.get('parity-output').textContent);
 assert.equal(out.inputs.lo,1.5); assert.ok(out.result.lower>2);
 assert.equal(page.els.get('tbody').innerHTML,table); assert.equal(page.els.get('plot').innerHTML,plot);
 page.els.get('parity-lo').value='<img src=x onerror=alert(1)>';
 page.els.get('parity-run').listeners.click[0]();
 assert.match(page.els.get('parity-output').textContent,/Input error: lo=/);
 assert.equal(page.els.get('parity-output').innerHTML,'');
});
test('default output and original markup stay byte-identical', () => {
 // The page without the optional block (panel + its three scripts) is the original page; every default element state
 // must be identical with and without it. (Built from the current file, not `git show HEAD`, which contains the panel
 // once committed.)
 const load = require('./page-harness.cjs');
 const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
 const start = html.indexOf('<details class="panel" style="margin:1.5rem" id="parity-panel"');
 const endTag = '<script src="parity-b1-ui.js"></script>';
 const end = html.indexOf(endTag) + endTag.length;
 assert.ok(start > 0 && end > start, 'optional block found once, panel before its scripts');
 const original = html.slice(0, start) + html.slice(end).replace(/^\r?\n/, '');
 assert.ok(!original.includes('parity-'), 'nothing of the optional block left in the baseline');
 const page = load(), baseline = load({ html: original });
 for (const [id, el] of baseline.els) for (const key of ['value', 'textContent', 'innerHTML', 'hidden']) assert.equal(page.els.get(id)[key], el[key], id + '.' + key);
});
test('all oracle cases reach the optional UI without touching main output', () => {
 const page=require('./page-harness.cjs')(), P=require('../parity-b1.js');
 const plot=page.els.get('plot').innerHTML, table=page.els.get('tbody').innerHTML;
 for(const c of oracle.cases) {
  for(const name of ['est','lo','hi','true','n11','n10','n01','n00','alpha','grid']) page.els.get('parity-'+name).value='';
  page.els.get('parity-function').value=c.fun;
  page.els.get('parity-rare').checked=!!c.args.rare;
  for(const [k,v] of Object.entries(c.args)) if(k!=='rare') page.els.get('parity-'+k).value=String(v);
  page.els.get('parity-run').listeners.click[0]();
  const output=page.els.get('parity-output').textContent;
  if(c.expected.error) assert.match(output,/Input error:/);
  else assert.deepEqual(JSON.parse(output).result,P.bundle(c.fun,c.args).result,c.group);
  assert.equal(page.els.get('plot').innerHTML,plot); assert.equal(page.els.get('tbody').innerHTML,table);
 }
});
for (const group of ['one-sided','zero-limit','rd-alpha','rd-grid','counts-rr']) {
 test(group + ' R oracle', () => {
  const P = require('../parity-b1.js');
  const rows = oracle.cases.filter(c => c.group === group);
  assert.ok(rows.length > 0); assert.equal(oracle.version,'4.1.4');
  rows.forEach((c,i) => {
   const call = () => P.calculate(c.fun,c.args);
   if (c.expected.error) assert.throws(call, /est|lo|hi|n11|n10|n01|n00|alpha|grid|true/);
   else compare(call(),c.expected,`${group} row ${i+1}`);
  });
 });
}
