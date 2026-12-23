import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { page } from './p17-review-harness.mjs';

const original = 'Original A,.1,50\nOriginal B,.2,60';
const uploaded = 'study,r,n\nUploaded A,.7,100\nUploaded B,.8,200';
const fixture = JSON.parse(readFileSync(new URL('../../../../correlation-ma/validate/corpus/corpus.json', import.meta.url)))[0];

function setup() {
  const p = page(['correlation-ma/hs-core.js', 'correlation-ma/hs-ui.js']);
  for (const id of ['headline', 'res-body', 'forest-host']) {
    p.node(id).childNodes = [];
    p.node(id).replaceChildren = function (...nodes) { this.childNodes = nodes; };
  }
  p.input('f-data', original);
  const readers = [];
  p.window.FileReader = class {
    readAsText() { readers.push(this); }
  };
  return { ...p, readers, originalHS: p.node('alm-hs-out').innerHTML };
}
function startReplay(p) {
  const saved = p.window.__almCorrValidationSnapshot();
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
function assertRestored(p) {
  assert.equal(p.node('f-data').value, original);
  assert.deepEqual(Array.from(p.window._almLastCorrMA().studies, s => s.label), ['Original A', 'Original B']);
  const hs = p.exports.get('correlation-ma-hunter-schmidt').getResults();
  assert.deepEqual(Array.from(hs.studies, s => s.label), ['Original A', 'Original B']);
  assert.equal(p.node('alm-hs-out').innerHTML, p.originalHS);
}

test('direct import during replay preserves fixture and restored analysis/HS export', () => {
  const p = setup(), restore = startReplay(p);
  p.window.AlmCorrConvUI.loadFile('new.csv', uploaded); p.flush();
  const during = p.node('f-data').value;
  restore();
  assertRestored(p);
  assert.equal(during, fixture.text);
  assert.match(p.node('alm-conv-filemsg').innerHTML, /not loaded.*validation.*try again/is);
  assert.doesNotMatch(p.node('alm-conv-filemsg').innerHTML, /Loaded 2 rows/);
});

test('FileReader started before replay cannot overwrite data when it finishes during replay', () => {
  const p = setup();
  chooseFile(p);
  assert.equal(p.readers.length, 1);
  const restore = startReplay(p);
  p.readers[0].result = uploaded;
  p.readers[0].onload(); p.flush();
  const during = p.node('f-data').value;
  restore();
  assertRestored(p);
  assert.equal(during, fixture.text);
  assert.match(p.node('alm-conv-filemsg').innerHTML, /not loaded.*validation.*try again/is);
});

test('choosing a file during replay is refused before reading and can be retried afterwards', () => {
  const p = setup(), restore = startReplay(p);
  chooseFile(p);
  assert.equal(p.readers.length, 0);
  assert.match(p.node('alm-conv-filemsg').innerHTML, /not loaded.*validation.*try again/is);
  restore();
  chooseFile(p);
  assert.equal(p.readers.length, 1);
  p.readers[0].result = uploaded; p.readers[0].onload(); p.flush();
  assert.deepEqual(Array.from(p.window._almLastCorrMA().studies, s => s.label), ['Uploaded A', 'Uploaded B']);
  assert.deepEqual(Array.from(p.window._almCorrHS().studies, s => s.label), ['Uploaded A', 'Uploaded B']);
  assert.match(p.node('alm-conv-filemsg').innerHTML, /Loaded 2 rows/);
});

test('adding converted rows respects the same replay lock and works after restore', () => {
  const p = setup();
  p.input('alm-conv-stats', 'Converted, t, 2.5, 48');
  const restore = startReplay(p);
  p.node('alm-conv-add').dispatchEvent({ type: 'click' }); p.flush();
  const during = p.node('f-data').value;
  restore();
  assertRestored(p);
  assert.equal(during, fixture.text);
  assert.match(p.node('alm-conv-msg').textContent, /not added.*validation.*try again/i);
  p.node('alm-conv-add').dispatchEvent({ type: 'click' }); p.flush();
  assert.equal(p.window._almLastCorrMA().studies.length, 3);
  assert.equal(p.window._almCorrHS().studies.length, 3);
  assert.match(p.node('alm-conv-msg').textContent, /Added 1 row/);
});
