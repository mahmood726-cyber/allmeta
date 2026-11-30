const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./page-harness.cjs');
test('F22 advantage: portable result includes exact results, entered inputs and interpretation', () => {
  const p = load();
  assert.equal(typeof p.ctx.AlmEValueExport, 'object');
  const result = p.ctx.__almLastEValue();
  const payload = p.ctx.AlmEValueExport.resultJSON({measure:'RR',point:'2.0'}, result, 'Confounding interpretation', 'test build');
  const data = JSON.parse(payload);
  assert.equal(data.inputs.point, '2.0');
  assert.equal(data.result.point, result.point);
  assert.equal(data.interpretation, 'Confounding interpretation');
  assert.equal(data.build, 'test build');
  assert.throws(() => p.ctx.AlmEValueExport.resultJSON({}, null, '', ''), /valid result/);
  assert.throws(() => p.ctx.AlmEValueExport.resultJSON({}, {point:Infinity}, '', ''), /finite/);
  assert.ok(p.els.get('btn-download-json').listeners.click.length);
  assert.ok(p.els.get('btn-download-svg').listeners.click.length);
});
test('F22: exported SVG resolves page palette without changing plot geometry', () => {
  const p = load();
  const svg = '<svg viewBox="0 0 600 150"><circle cx="4" fill="var(--accent)"/></svg>';
  const exported = p.ctx.AlmEValueExport.plotSVG(svg, {'--accent':'#123456'});
  assert.match(exported, /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.match(exported, /cx="4" fill="#123456"/);
  assert.doesNotMatch(exported, /var\(/);
  assert.throws(() => p.ctx.AlmEValueExport.plotSVG(svg, {}), /palette/);
});

test('F22: connected JSON download uses current values and refuses invalid results', () => {
  const p=load(), blobs=[], downloads=[];
  p.ctx.Blob=class { constructor(parts, options) { this.parts=parts; this.options=options; blobs.push(this); } };
  p.ctx.URL={createObjectURL(){return 'blob:test';},revokeObjectURL(){}};
  p.ctx.setTimeout=fn=>fn();
  p.ctx.document.body={appendChild(){},removeChild(){}};
  const create=p.ctx.document.createElement;
  p.ctx.document.createElement=id=>{const e=create(id); e.click=()=>downloads.push(e.download);return e;};
  p.run({point:3,lo:2,hi:4});
  // Minimal DOM harness has no HTML-to-text rendering; supply the rendered text explicitly.
  p.els.get('interp').textContent='Current interpretation';
  p.els.get('btn-download-json').listeners.click[0]();
  const out=JSON.parse(blobs[0].parts[0]);
  assert.equal(out.inputs.point,'3');
  assert.equal(out.result.point,p.ctx.__almLastEValue().point);
  assert.equal(out.interpretation,'Current interpretation');
  assert.deepEqual(downloads,['evalue-result.json']);
  p.run({point:-1});
  p.els.get('btn-download-json').listeners.click[0]();
  assert.equal(blobs.length,1);
  assert.match(p.els.get('export-status').textContent,/valid result/);
});
test('Advantage comparison: recorded native EValue result is a numeric matrix', () => {
  const fixture=require('../../effect-size-converter/tests/fixtures/p20-r7-evalue-reference.json');
  assert.equal(fixture.provenance.EValue,'4.1.4');
  const native=fixture.cases.find(c=>c.id==='valid').native;
  assert.ok(Array.isArray(native) && native.length===2);
  assert.deepEqual(native[0],[2,1.5,2.7000000000000002]);
  assert.equal(native.inputs,undefined);
  assert.equal(native.interpretation,undefined);
});
