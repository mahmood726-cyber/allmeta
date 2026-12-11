const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./page-harness.cjs');
const E = require('../../shared/evalue.js');
const counts = {measure:'RD', n11:80,n10:20,n01:20,n00:80,grid:0.01};
test('F09: chosen RD grid reaches calculation and exported R', () => {
  const p = load();
  assert.match(p.html, /id="grid"/);
  const r = p.run(counts);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), E.eValuesRD(80,20,20,80,{grid:0.01}));
  assert.match(p.ctx.__almEValueRScript(), /grid = 0.01/);
  assert.match(p.ctx.__almEValueRScript(), /true = tv, grid = grid/);
  assert.ok(p.els.get('grid').listeners.input.length);
});
test('F09: blank keeps default; invalid grid refused; hidden grid ignored', () => {
  const p = load();
  assert.deepEqual(JSON.parse(JSON.stringify(p.run({...counts,grid:''}))), E.eValuesRD(80,20,20,80));
  for (const grid of ['0','-1','Infinity','bad']) assert.equal(p.run({...counts,grid}), null);
  assert.ok(p.run({measure:'RR',grid:'-1'}));
});
