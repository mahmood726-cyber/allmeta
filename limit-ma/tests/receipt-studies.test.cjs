const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {load} = require('./input-harness.cjs');

const good = '.1,.2,"Trial A, North"\n.2,.3,"Trial ""B"""\n.3,.4,"Trial\nC"';
const plain = value => JSON.parse(JSON.stringify(value));

function setup() {
  const h = load();
  let receipt, verify;
  const MaStudies = {attachVerifyInRButton: options => { verify = options; }};
  const TruthCertUI = {
    attachSettingsButton() {},
    attachReceiptButton: options => { receipt = options; },
  };
  Object.assign(h.window, {MaStudies, TruthCertUI});
  const wiring = [...h.html.matchAll(/<script>\s*([\s\S]*?)<\/script>/g)]
    .map(match => match[1]).find(code => code.includes('TruthCertUI.attachReceiptButton'));
  assert.ok(wiring);
  vm.runInNewContext(wiring, {
    window: h.window, document: {readyState: 'complete'}, MaStudies, TruthCertUI,
  });
  assert.equal(receipt.btn, '#btn-truthcert');
  assert.equal(receipt.basename, 'limit-ma');
  assert.equal(receipt.textarea, undefined);
  return {...h, receipt: () => plain(receipt.getStudies()), verify: () => plain(verify.getStudies())};
}

test('receipt uses the same validated studies and full labels as Verify in R without changing results', () => {
  const h = setup();
  h.run(good);
  const before = JSON.stringify(h.window.__almLimitValidationSnapshot());
  assert.deepEqual(h.receipt(), [
    {label: 'Trial A, North', est: .1, se: .2},
    {label: 'Trial "B"', est: .2, se: .3},
    {label: 'Trial C', est: .3, se: .4},
  ]);
  assert.deepEqual(h.receipt(), h.verify());
  assert.equal(JSON.stringify(h.window.__almLimitValidationSnapshot()), before);
});

for (const [name, input] of [
  ['empty input', ''],
  ['two studies', '.1,.2,A\n.2,.3,B'],
  ['identical SEs', '.1,.2,A\n.2,.2,B\n.3,.2,C'],
  ['malformed row', good + '\n.4oops,.5,D'],
  ['nonfinite fit', '1e308,.2,A\n-1e308,.3,B\n1e308,.4,C'],
]) {
  test(`receipt refuses ${name} after a successful run and recovers`, () => {
    const h = setup();
    assert.ok(h.run(good));
    assert.equal(h.run(input), null);
    assert.deepEqual(h.receipt(), []);
    assert.deepEqual(h.receipt(), h.verify());
    assert.ok(h.run(good));
    assert.equal(h.receipt().length, 3);
  });
}

test('receipt validates current edits at click time, as documented in the draft follow-up', () => {
  const h = setup();
  h.run(good);
  const previous = JSON.stringify(h.window._almLastLimit());
  h.nodes.src.value = '1.1,.2,New A\n1.2,.3,New B\n1.3,.4,New C';
  assert.deepEqual(h.receipt(), h.verify());
  assert.equal(h.receipt()[0].label, 'New A');
  h.nodes.src.value = '.1,.2,A\n.2,.3,B';
  assert.deepEqual(h.receipt(), []);
  assert.equal(JSON.stringify(h.window._almLastLimit()), previous);
});

test('receipt fails closed if its validation hook is missing or throws', () => {
  const h = setup();
  delete h.window.__almValidatorStudies;
  assert.deepEqual(h.receipt(), []);
  h.window.__almValidatorStudies = () => { throw Error('unavailable'); };
  assert.deepEqual(h.receipt(), []);
});
