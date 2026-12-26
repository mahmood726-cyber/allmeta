import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { page } from './p17-review-harness.mjs';

const original = 'A,.1,50\nB,.2,60\nC,.3,70\nD,.4,80';
const uploaded = 'study,r,n\nUploaded A,.7,100\nUploaded B,.8,200';
const root = new URL('../../../../', import.meta.url);
const fixture = JSON.parse(readFileSync(new URL('correlation-ma/validate/corpus/corpus.json', root)))[0];
const labels = result => Array.from(result.studies, s => s.label);

function setup() {
  const p = page(['correlation-ma/hs-core.js', 'correlation-ma/hs-ui.js']);
  for (const id of ['headline', 'res-body', 'forest-host']) {
    p.node(id).childNodes = [];
    p.node(id).replaceChildren = function (...nodes) { this.childNodes = nodes; };
  }
  p.input('f-data', original);
  p.readers = [];
  p.window.FileReader = class { readAsText() { p.readers.push(this); } };
  return p;
}

function startMain(p) {
  const saved = (p.window.__almCorrValidationBegin || p.window.__almCorrValidationSnapshot)();
  p.node('f-data').disabled = p.node('f-method').disabled = true;
  p.node('f-data').value = fixture.text;
  p.node('f-method').value = fixture.method;
  p.window.__almCorrValidationRun();
  return () => {
    p.window.__almCorrValidationRestore(saved);
    p.node('f-data').disabled = p.node('f-method').disabled = false;
    p.flush();
  };
}

function chooseFile(p) {
  const target = p.node('alm-conv-file');
  target.files = [{ name: 'new.csv' }];
  target.dispatchEvent({ type: 'change', target });
}

function assertOriginal(p) {
  assert.equal(p.node('f-data').value, original);
  assert.deepEqual(labels(p.window._almLastCorrMA()), ['A', 'B', 'C', 'D']);
  assert.deepEqual(labels(p.exports.get('correlation-ma-hunter-schmidt').getResults()), ['A', 'B', 'C', 'D']);
}

test('main replay reliability edit never publishes fixture HS results and refreshes on restore', () => {
  const p = setup(), before = p.window._almCorrHS(), restore = startMain(p);
  p.input('alm-hs-rel', 'A,.8,.9\nB,.8,.9\nC,.8,.9\nD,.8,.9');
  const during = p.window._almCorrHS();
  restore();
  assertOriginal(p);
  assert.equal(during, before);
  assert.ok(p.window._almCorrHS().result.corrected);
  assert.equal(p.window._almCorrHS().studies[0].rxx, .8);
});

for (const button of ['alm-hs-fill', 'alm-hs-same']) {
  test(`main replay ${button} cannot replace reliabilities with fixture labels`, () => {
    const p = setup();
    p.input('alm-hs-rel', 'A,.8,.9');
    p.node('alm-hs-rxx').value = '.7'; p.node('alm-hs-ryy').value = '.8';
    const rel = p.node('alm-hs-rel').value, restore = startMain(p);
    p.node(button).dispatchEvent({ type: 'click' });
    restore();
    assert.equal(p.node('alm-hs-rel').value, rel);
    assertOriginal(p);
  });
}

// Run the real extras adapter through its first awaited fixture update. This DOM harness
// deliberately lacks the CI radio: the ensuing error exercises the real finally path.
function startExtras(p) {
  p.window.AlmCorrPlusPins = { files: [], checks: 0 };
  p.window.AlmCorrPlusUI = { snapshot: () => ({}), restore() {} };
  p.window.document.readyState = 'loading';
  vm.runInContext(readFileSync(new URL('correlation-ma/validate/plus-adapter.js', root), 'utf8'), p.window);
  const done = p.window.AlmCorrPlusAdapter.corpus.run({
    'validate/plus-corpus/reference-plus.json': { inputs: [{ id: 'replay-lock-fixture', studies: [
      { label: 'Fixture A', r: .5, n: 40 }, { label: 'Fixture B', r: .6, n: 50 }
    ] }] },
    'validate/plus-corpus/rscript-results.json': []
  });
  const checked = assert.rejects(done, /Missing control alm-plus-test=z/);
  return async () => {
    // Advance the adapter's finite timer/microtask sequence, including its finally.
    for (let i = 0; i < 12; i++) { p.flush(); await Promise.resolve(); }
    await checked;
  };
}

for (const mode of ['direct upload', 'file selection', 'pending file read', 'converted rows']) {
  test(`extras replay refuses ${mode}, restores on failure, and allows retry`, async () => {
    const p = setup();
    p.input('alm-conv-stats', 'Converted, t, 2.5, 48');
    if (mode === 'pending file read') chooseFile(p);
    const finish = startExtras(p), fixtureText = p.node('f-data').value;
    if (mode === 'direct upload') p.window.AlmCorrConvUI.loadFile('new.csv', uploaded);
    if (mode === 'file selection') chooseFile(p);
    if (mode === 'pending file read') { p.readers[0].result = uploaded; p.readers[0].onload(); }
    if (mode === 'converted rows') p.node('alm-conv-add').dispatchEvent({ type: 'click' });
    const during = p.node('f-data').value, readers = p.readers.length;
    await finish();
    assert.equal(during, fixtureText);
    if (mode === 'file selection') assert.equal(readers, 0);
    assertOriginal(p);
    const message = mode === 'converted rows' ? p.node('alm-conv-msg').textContent : p.node('alm-conv-filemsg').innerHTML;
    assert.match(message, /not (?:loaded|added).*validation.*try again/is);
    p.window.AlmCorrConvUI.loadFile('new.csv', uploaded); p.flush();
    assert.deepEqual(labels(p.window._almCorrHS()), ['Uploaded A', 'Uploaded B']);
    assert.match(p.node('alm-conv-filemsg').innerHTML, /Loaded 2 rows/);
  });
}
