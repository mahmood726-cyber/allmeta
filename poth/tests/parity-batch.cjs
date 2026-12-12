const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
function page() {
  const elements = {};
  const document = {getElementById(id) { return elements[id] ||= {value:'', innerHTML:'', disabled:false, addEventListener(){}, setAttribute(){}, removeAttribute(){}}; }};
  const context = vm.createContext({document, console, window:{}, TextEncoder, crypto:require('node:crypto').webcrypto});
  vm.runInContext(fs.readFileSync(path.join(root, '../shared/poth.js'), 'utf8'), context);
  if (fs.existsSync(path.join(root, 'transfer.js'))) vm.runInContext(fs.readFileSync(path.join(root, 'transfer.js'), 'utf8'), context);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(script[1], context);
  return {context, elements, html};
}
test('default rendered result stays byte-for-byte unchanged', () => {
  const {elements} = page();
  assert.equal(elements.out.innerHTML, fs.readFileSync(path.join(__dirname, 'default-result.html'), 'utf8'));
});
test('CSV import accepts header and quoted treatment names', () => {
  const {context} = page();
  assert.equal(context.window.PothTransfer.importCSV('score,treatment\r\n0.8,"Drug A, oral"\r\n0.2,B'), '0.8\tDrug A, oral\n0.2\tB');
});
test('CSV import refuses bad fields and decimal commas with line numbers', () => {
  const {context} = page();
  const load = context.window.PothTransfer.importCSV;
  assert.throws(() => load('score,treatment\n0.8,A,extra'), /line 2.*fields/i);
  assert.throws(() => load('score;treatment\n0,8;A'), /line 2.*decimal comma/i);
  assert.throws(() => load('score,treatment\n"0.8,A'), /line 2.*quote/i);
  assert.throws(() => load('0,92\n0,74'), /line 1.*decimal comma/i);
  assert.throws(() => load('score,treatment\nwat,A\n0.2,B'), /line 2.*score/i);
  assert.throws(() => load('score,treatment\n1e-400,A\n0.2,B'), /line 2.*score/i);
});
test('export includes all engine results, source input, settings, versions and verifiable checksum', async () => {
  const {context} = page();
  const transfer = context.window.PothTransfer;
  const result = await transfer.bundle(context.EXAMPLE, context.parse(context.EXAMPLE), context.window.AlmPOTH.poth([.92,.74,.55,.41,.23,.15]));
  assert.equal(result.payload.rawInput, context.EXAMPLE);
  assert.deepEqual(Object.keys(result.payload.results).sort(), Object.keys(context.window.AlmPOTH.poth([.92,.74,.55,.41,.23,.15])).sort());
  assert.equal(result.payload.inputs.length, 6);
  assert.ok(result.payload.appVersion);
  assert.equal(result.payload.packageTarget, '0.3-0');
  assert.equal(result.checksum, require('node:crypto').createHash('sha256').update(JSON.stringify(result.payload)).digest('hex'));
  assert.match(transfer.csv(result), /rawInput/);
  assert.match(transfer.csv(result), /checksum/);
  assert.match(transfer.rScript(result), /poth::poth\(x = scores\)/);
  assert.match(transfer.rScript(result), /uncentred/);
});
test('import/export controls are labelled and invalid data clears export state', () => {
  const {context, elements, html} = page();
  assert.match(html, /for="csv-file"/);
  assert.match(html, /id="transfer-status"[^>]*role="status"/);
  assert.ok(context.exportState);
  elements.data.value = 'bad\n0.2,B'; context.run();
  assert.equal(context.exportState, null);
});

test('quoted numeric punctuation in names is not a decimal comma', () => {
  const {context} = page();
  assert.equal(context.window.PothTransfer.importCSV('score,treatment\n0.8,"Drug 1,2; oral"\n0.2,B'), '0.8\tDrug 1,2; oral\n0.2\tB');
});