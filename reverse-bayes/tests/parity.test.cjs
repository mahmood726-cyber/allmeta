const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {page} = require('./page-harness.cjs');
test('default example: every displayed result and input remains byte-for-byte unchanged', () => {
  const {nodes} = page();
  const expected = JSON.parse(fs.readFileSync(__dirname + '/default-display.json', 'utf8'));
  for (const [id, fields] of Object.entries(expected)) for (const [key, value] of Object.entries(fields)) assert.equal(nodes[id][key], value, id + '.' + key);
});
test('strict manual validation names the field and clears previous results', () => {
  const {nodes, context} = page();
  nodes.est.value = '1.6oops'; nodes.run.click();
  assert.match(nodes.verdict.innerHTML, /Estimate.*finite number/);
  assert.equal(context._almLastRevBayes, null);
  assert.equal(nodes.tbl.hidden, true);
});
test('CSV accepts a single record, quotes and CRLF; refuses decimal comma, missing fields and extra records', () => {
  const api = page().context.RevBayesIO;
  assert.equal(api.parseCSV('scale,est,lo,hi,alpha\r\n"ratio",1.6,1.15,2.23,0.05').est, 1.6);
  assert.throws(() => api.parseCSV('scale;est;lo;hi;alpha\nratio;1,6;1,15;2,23;0,05'), /Line 2.*est.*decimal comma/i);
  assert.throws(() => api.parseCSV('scale,est,lo,hi,alpha\nratio,,1.15,2.23,0.05'), /Line 2.*est/);
  assert.throws(() => api.parseCSV('scale,est,lo,hi,alpha\nratio,1,0.5,2,0.05\nratio,1,0.5,2,0.05'), /Line 3.*single/i);
});
test('CSV paste drives the existing analysis and invalid import removes stale results', () => {
  const {nodes, context} = page();
  nodes['csv-input'].value = 'scale,est,lo,hi,alpha\ndiff,0.35,0.12,0.58,0.05';
  nodes['import-csv'].click(); assert.equal(context._almLastRevBayes.est, 0.35);
  nodes['csv-input'].value = 'scale,est,lo,hi,alpha\nratio,0,1,2,0.05';
  nodes['import-csv'].click(); assert.equal(context._almLastRevBayes, null);
  assert.match(nodes['io-status'].textContent, /Line 2.*est.*positive/);
});
test('exports carry all inputs, settings, raw results, display, versions and deterministic SHA-256', async () => {
  const {context} = page(), api = context.RevBayesIO;
  const a = await api.receipt(context._almLastRevBayes);
  const b = await api.receipt(context._almLastRevBayes);
  assert.deepEqual(a, b);
  assert.equal(a.payload.analysis.est, 1.6);
  assert.equal(a.payload.settings.ciLevel, 0.95);
  assert.match(a.payload.build.version, /^v\d+\.\d+\.\d+$/);
  assert.equal(a.payload.analysis.r.intrinsic.scepticalP, context._almLastRevBayes.r.intrinsic.scepticalP);
  assert.match(a.checksum.value, /^[0-9a-f]{64}$/);
  const hash = require('node:crypto').createHash('sha256').update(JSON.stringify(a.payload)).digest('hex');
  assert.equal(a.checksum.value, hash);
  const csv = api.toCSV(a);
  assert.match(csv, /analysis.r.intrinsic.scepticalP/);
  assert.match(csv, /checksum.value/);
  await assert.rejects(() => api.receipt(null), /Analyse/);
});
test('accessible import, file upload and download controls are wired', async () => {
  const {nodes, html, context} = page();
  assert.match(html, /id="verdict"[^>]*role="status"/);
  assert.match(html, /id="csv-file"[^>]*type="file"/);
  nodes['csv-file'].files = [{size: 80, text: async () => 'scale,est,lo,hi,alpha\ndiff,0.35,0.12,0.58,0.05'}];
  await nodes['csv-file'].handlers.change();
  assert.equal(context._almLastRevBayes.scale, 'diff');
  assert.equal(typeof nodes['export-json'].handlers.click, 'function');
  assert.equal(typeof nodes['export-csv'].handlers.click, 'function');
});
test('an input edited after Analyse blocks the receipt download until Analyse is pressed again', async () => {
  const {nodes} = page();
  nodes.est.value = '1.80';
  await nodes['export-json'].handlers.click();
  assert.match(nodes['io-status'].textContent, /changed since the last Analyse/);
  nodes.run.click();
  await nodes['export-json'].handlers.click();
  assert.match(nodes['io-status'].textContent, /^Exported/);
});
