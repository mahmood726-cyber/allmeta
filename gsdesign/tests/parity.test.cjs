const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, snapshot } = require('./page-harness.cjs');
const io = () => require('../workflow.js');

test('default example: every existing input, output text and plotted coordinate is unchanged', async () => {
  const p = open(); await p.els.simrun.click();
  assert.deepEqual(snapshot(p), JSON.parse(fs.readFileSync(path.join(__dirname, 'default-before.json'), 'utf8')));
});
test('strict list validation names the field, line and empty/bad value', () => {
  assert.throws(() => io().list('0, 1\n2, oops', 'Mean differences'), /Mean differences.*line 2.*value 2/);
  // origin/main's numList split on [,;\s]+ and dropped empty cells; every list it accepted must parse to the same numbers
  assert.deepEqual(io().list('0,,2', 'Mean differences'), [0,2]);
  assert.deepEqual(io().list('0;1,5', 'Mean differences'), [0,1,5]);
  assert.deepEqual(io().list('0.25,0.5;0.75;1', 'Information fractions'), [0.25,0.5,0.75,1]);
  assert.deepEqual(io().list(' 0 1	2, ', 'Mean differences'), [0,1,2]);
  assert.deepEqual(io().list('0, 1\n2, 3', 'Mean differences'), [0,1,2,3]);
});
test('settings CSV accepts quoted lists and refuses unknown, duplicate or malformed fields with line', () => {
  assert.deepEqual(io().parseSettings('field,value\nK,4\ntiming,"0.25, 0.5, 0.75, 1"'), { K:'4', timing:'0.25, 0.5, 0.75, 1' });
  for (const s of ['field,value\nK,4\nK,3','field,value\nunknown,3','field,value\nalpha,"0,025"','field,value\nK,4junk','field,value\nsided,5','field,value\nK,4,5'])
    assert.throws(() => io().parseSettings(s), /line [23]/i);
});
test('CSV import is atomic and withdraws previous results; errors are announced', async () => {
  const p = open();
  assert.ok(p.els['settings-paste'], 'missing paste UI');
  p.els['settings-paste'].value = 'field,value\nK,3\nunknown,1';
  await p.els['settings-apply'].click(); assert.equal(p.els.K.value, '4');
  assert.match(p.els['workflow-status'].textContent, /line 3/i);
  p.els['settings-paste'].value = 'field,value\nK,3\ntiming,"0.3, 0.6, 1"';
  await p.els['settings-apply'].click(); assert.equal(p.els.K.value, '3');
  assert.equal(p.context._almLastGSD, null); assert.equal(p.els.tb.children.length, 0);
  assert.equal(p.els['workflow-status'].getAttribute('aria-live'), 'polite');
  await p.els.run.click(); assert.equal(p.els.tb.children.length, 3);
});
test('page refuses ambiguous decimal commas and reports timing order by position', async () => {
  const p = open(); await p.set('timing', '0,25;0,5;0,75;1'); await p.els.run.click();
  assert.equal(p.els.tb.children.length, 0); assert.match(p.els.summary.textContent, /decimal.comma/i);
  await p.set('timing', '0.25, 0.5, 0.4, 1'); await p.els.run.click();
  assert.match(p.els.summary.textContent, /Information fractions.*value 3/);
});
test('complete exports carry saved inputs, results, versions and verified SHA-256; stale simulation is cleared', async () => {
  const p = open(); await p.els.simrun.click();
  assert.ok(p.context.GSDWorkflow, 'missing result export');
  const bundle = await p.context.GSDWorkflow.bundle(p.context._almGSDExport);
  assert.equal(bundle.payload.inputs.alpha, '0.025');
  assert.equal(bundle.payload.results.boundaries.length, 4);
  assert.equal(bundle.payload.results.simulation.rows.length, 5);
  assert.ok(bundle.payload.versions.workflow);
  const expected = require('node:crypto').createHash('sha256').update(JSON.stringify(bundle.payload)).digest('hex');
  assert.equal(bundle.checksum.value, expected);
  const csv = p.context.GSDWorkflow.csv(bundle);
  for (const word of ['checksum','inputs.alpha','results.boundaries.0','results.simulation.rows.0','versions.workflow']) assert.ok(csv.includes(word), word);
  await p.set('sd', '4'); assert.equal(p.context._almGSDExport.results.simulation, null);
  await p.set('alpha', '0.01'); assert.equal(p.context._almGSDExport, null);
});
test('file import uses the same parser and stale exports cannot be downloaded', async () => {
  const p = open(); assert.ok(p.els['settings-file']);
  p.els['settings-file'].files = [{ size: 30, text: async () => 'field,value\nK,2' }];
  await p.els['settings-file'].fire('change'); assert.equal(p.els.K.value, '2');
  await p.els['export-json'].click(); assert.match(p.els['workflow-status'].textContent, /Compute/);
});

test('invalid simulation values are field-specific and cannot leave an old export', async () => {
  const p = open(); await p.els.simrun.click();
  await p.set('alts', '0, oops'); await p.els.simrun.click();
  assert.match(p.els.simtb.textContent, /Mean differences.*line 1.*value 2/);
  assert.equal(p.context._almGSDExport.results.simulation, null);
  await p.set('spend', 'hsd'); await p.set('param', '2junk'); await p.els.run.click();
  assert.match(p.els.summary.textContent, /Efficacy spending parameter/);
  assert.equal(p.context._almGSDExport, null);
});

test('a file finishing after an edit cannot overwrite newer inputs', async () => {
  const p = open(); let finish;
  p.els['settings-file'].files = [{size:30,text:()=>new Promise(r=>{finish=r;})}];
  const pending = p.els['settings-file'].fire('change');
  await p.set('K','3'); finish('field,value\nK,2'); await pending;
  assert.equal(p.els.K.value,'3'); assert.match(p.els['workflow-status'].textContent,/discarded/);
});

test('R script remains bound to the imported and computed design, never stale inputs', async () => {
  const p = open();
  p.els['settings-paste'].value = 'field,value\nK,3\nspend,pocock\ntiming,"0.3, 0.6, 1"';
  await p.els['settings-apply'].click();
  assert.throws(()=>p.context.GSDesignRCheck.buildScript(p.context._almLastGSD),/Compute/);
  await p.els.run.click();
  const script=p.context.GSDesignRCheck.buildScript(p.context._almLastGSD);
  assert.match(script,/k <- 3; test.type <- 1/); assert.match(script,/sfu <- "sfLDPocock"/);
  assert.match(script,/timing <- c\(0.3, 0.6, 1\)/); assert.match(script,/NOT CHECKED/);
});

test('nonfinite engine values are explicit and checksums change when evidence changes', async () => {
  const p = open();
  const a = await p.context.GSDWorkflow.bundle(p.context._almGSDExport);
  assert.equal(a.payload.results.boundaries[0].z_fut,'-Infinity');
  const changed=JSON.parse(JSON.stringify(p.context._almGSDExport)); changed.inputs.alpha='0.01';
  const b=await p.context.GSDWorkflow.bundle(changed); assert.notEqual(a.checksum.value,b.checksum.value);
  assert.deepEqual(JSON.parse(JSON.stringify(a.payload.results.design)),JSON.parse(JSON.stringify(p.context.GSDWorkflow.clone(p.context._almLastGSD.rows.design))));
});

test('settings templates validate inputs and reject spreadsheet formulas before download', async () => {
  const p=open(); await p.els['settings-save'].click();
  assert.match(p.els['workflow-status'].textContent,/downloaded/);
  await p.set('th1','=1+1'); await p.els['settings-save'].click();
  assert.match(p.els['workflow-status'].textContent,/th1/);
  assert.doesNotMatch(p.els['workflow-status'].textContent,/downloaded/);
});

test('warnings explain single-look and binding designs; simulation errors are announced', async () => {
  const p=open(); await p.set('K','1'); await p.els.run.click();
  assert.match(p.els['design-warning'].textContent,/no interim/);
  await p.set('K','3'); await p.set('fut','hsd'); await p.set('fparam','-2'); await p.set('bind','1'); await p.els.run.click();
  assert.match(p.els['design-warning'].textContent,/Ignoring.*error control/);
  await p.set('alts','0, oops'); await p.els.simrun.click();
  assert.match(p.els.simnote.textContent,/Mean differences.*value 2/);
  assert.equal(p.els.simnote.getAttribute('aria-live'),'polite');
});

test('CSV numeric syntax is normalized before assignment to native number inputs', () => {
  assert.deepEqual(io().parseSettings('field,value\nK,+4\nalpha,.025\npower,0.90\nsd,5.'),
    {K:'4',alpha:'0.025',power:'0.9',sd:'5'});
});
test('mixed separators that origin/main accepted give the same boundaries as comma-separated fractions', async () => {
  const p = open(); await p.set('timing', '0.25, 0.5, 0.75, 1'); await p.els.run.click();
  const want = p.els.tb.textContent;
  assert.ok(want.length > 0);
  await p.set('timing', '0.25,0.5;0.75;1'); await p.els.run.click();
  assert.equal(p.els.tb.textContent, want);
  await p.set('alts', '0,,2'); await p.els.simrun.click();
  assert.equal(p.context._almGSDExport.results.simulation.rows.length, 2);
});
