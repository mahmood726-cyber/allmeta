// Synthetic studies only. Exercise the shipped parser, button handlers, bus and receipt code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

const key = 'synthetic-receipt-regression-key-32bytes';
function setup(input, format = 'te-se') {
  const downloads = [];
  const page = loadPage('pubbias-tests/index.html', {
    shared: ['shared/ma-core.js', 'shared/ma-studies-v1.js', 'shared/truthcert-ui.js'],
    pick: s => s.includes('__almPubBiasEngine') || s.includes('TruthCertUI.attachReceiptButton'),
    globals: { crypto: webcrypto, TextEncoder, Blob,
      URL: { createObjectURL(blob) { downloads.push(blob); return 'blob:test'; }, revokeObjectURL() {} } },
  });
  page.el('format').value = format;
  page.el('src').value = input;
  page.ctx.TruthCertUI.setKey(key);
  let pending;
  const sign = page.ctx.MaStudies.toTruthCert;
  page.ctx.MaStudies.toTruthCert = (...args) => (pending = sign(...args));
  return {
    ...page,
    save() { page.fire('btn-bus-save'); return JSON.parse(JSON.stringify(page.ctx.MaStudies.read())); },
    async receipt() {
      downloads.length = 0; pending = null;
      page.fire('qs:#btn-truthcert');
      if (pending) await pending;
      await new Promise(resolve => setImmediate(resolve));
      if (!downloads.length) return null;
      const receipt = JSON.parse(await downloads[0].text());
      assert.equal((await page.ctx.MaStudies.verifyTruthCert(receipt, { key })).valid, true);
      return receipt.studies;
    },
  };
}
const values = rows => rows.map(s => [s.label, s.est, s.se]);

for (const separator of [', ', '; ', '\t', ' ']) {
  test(`receipt and Save use the page parser for delimiter ${JSON.stringify(separator)}`, async () => {
    const want = [['Alpha', .22, .11], ['Beta', -.31, .14], ['Gamma', .04, .19], ['Delta', .1, .2], ['Epsilon', -.05, .12]];
    const p = setup(want.map(r => r.join(separator)).join('\n'));
    assert.deepEqual(values(p.save()), want);
    assert.deepEqual(values(await p.receipt()), want);
  });
}

test('leading and trailing labels, years, blank lines and unnamed rows stay aligned', async () => {
  const p = setup('Trial A 2020, .22, .11\n\n-.31, .14, Trial B 2021\n.04, .19');
  const want = [['Trial A 2020', .22, .11], ['Trial B 2021', -.31, .14], ['Study 3', .04, .19]];
  assert.deepEqual(values(p.save()), want);
  assert.deepEqual(values(await p.receipt()), want);
});

for (let k = 1; k < 5; k++) {
  test(`${k} valid studies can be saved and signed despite the analysis minimum`, async () => {
    const want = Array.from({ length: k }, (_, i) => ['Trial ' + (i + 1), .1 + i / 10, .1]);
    const p = setup(want.map(r => r.join(', ')).join('\n'));
    assert.equal(p.ctx.__almValidatorStudies().length, 0);
    assert.deepEqual(values(p.save()), want);
    assert.deepEqual(values(await p.receipt()), want);
  });
}

test('binary sharing converts counts, corrects zero cells and preserves names after exclusions', async () => {
  const p = setup('No events, 0, 20, 0, 30\nControl A, 4, 20, 7, 30\nAll events, 20, 20, 30, 30\n0, 20, 3, 30, Control B\n2, 20, 5, 30', 'binary');
  const saved = p.save(), signed = await p.receipt();
  assert.deepEqual(values(signed), values(saved));
  assert.deepEqual(saved.map(s => s.label), ['Control A', 'Control B', 'Study 5']);
  assert.ok(saved.every(s => s.measure === 'OR'));
  const cells = [[4, 16, 7, 23], [.5, 20.5, 3.5, 27.5], [2, 18, 5, 25]];
  saved.forEach((s, i) => {
    const [a, b, c, d] = cells[i];
    assert.ok(Math.abs(s.est - Math.log(a * d / (b * c))) < 1e-12);
    assert.ok(Math.abs(s.se - Math.sqrt(1/a + 1/b + 1/c + 1/d)) < 1e-12);
  });
});

for (const input of ['', 'Alpha, .2, .1\nBroken, .3, bad', '.2, .1, 123']) {
  test(`refused input is not partly signed or saved: ${JSON.stringify(input)}`, async () => {
    const p = setup(input);
    p.ctx.MaStudies.write([{ label: 'Existing', est: .8, se: .2 }]);
    assert.deepEqual(values(p.save()), [['Existing', .8, .2]]);
    assert.equal(await p.receipt(), null);
  });
}

test('Save and receipt continue to read current edits, not a previous input', async () => {
  const p = setup('Original, .2, .1');
  p.save();
  p.el('src').value = 'Edited, .3, .2';
  assert.deepEqual(values(await p.receipt()), [['Edited', .3, .2]]);
  assert.deepEqual(values(p.save()), [['Edited', .3, .2]]);
});

for (const format of ['te-se', 'binary']) {
  test(`Load from bus still switches ${format} to effect/SE and preserves loaded studies`, async () => {
    const p = setup('', format);
    p.ctx.MaStudies.write([
      { label: 'Trial, 2020', est: .2, se: .1 },
      { label: '123', est: -.3, se: .2 },
      { label: 'Trial B', est: .4, se: .3 },
    ]);
    p.fire('btn-bus-load');
    assert.equal(p.el('format').value, 'te-se');
    const want = [['Trial 2020', .2, .1], ['Study 123', -.3, .2], ['Trial B', .4, .3]];
    assert.deepEqual(values(p.save()), want);
    assert.deepEqual(values(await p.receipt()), want);
  });
}
