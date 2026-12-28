// PR #549 fixtures, adapted to current main's page and result lifecycle. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

const page = () => loadPage('gosh-metareg/index.html', { pick: s => /function wls/.test(s) });
const rows = [['-0.22', '0.11', '1.5', 'A'], ['-0.31', '0.14', '2.5', 'B'], ['0.04', '0.19', '3.5', 'C'], ['-0.18', '0.09', '4.5', 'D']];
const csv = rows.map(r => r.join(',')).join('\n');
const numbers = r => JSON.parse(JSON.stringify(r.map(x => [x.te, x.se, x.mod])));

test('draft formats preserve every number, including quoted labels, decimal commas and boundary tabs', () => {
  const p = page(), want = numbers(p.ctx.parse(csv));
  for (const d of [',', ';', '\t']) {
    const data = rows.map(r => r.map((v, i) => i === 3 ? '"Smith, J ""Jr"""' : d === ',' ? v : v.replace('.', ',')).join(d)).join('\r\n');
    assert.deepEqual(numbers(p.ctx.parse('\uFEFF# synthetic\r\n' + ['te', 'se', 'mod', 'label'].join(d) + '\r\n' + data)), want);
  }
  assert.deepEqual(numbers(p.ctx.parse(csv.replace('-0.22', '-2.2e-1'))), want);
  assert.equal(p.ctx.parse('0.1,0.2,1,"a; b\tc"')[0].label, 'a; b\tc');
  assert.equal(p.ctx.parse('0.1,0.2,1,Smith, 2001')[0].label, 'Smith, 2001');
});

test('draft adjudication: bad first rows, missing cells and shifted columns identify their physical line', () => {
  const p = page();
  for (const bad of ['0.2junk,0.1junk,1,A', 'N/A,N/A,1,A', 'NA,0.1,1,A', '\t0.1\t1\tA', '0.2,0,1,A', '0,5,0.14,1,A', '0.2,0.1,1,"open', '0.2,0.1,1,"A"oops', '0.2,0.1,1,0.5']) {
    assert.throws(() => p.ctx.parse('\n# synthetic\n' + bad + '\n' + csv), /Input refused, nothing was computed\. Line 3:/, bad);
  }
});

test('refusal clears the previous summary, plot, receipt and validator data; a corrected run recovers', async () => {
  const p = page();
  p.el('src').value = csv; p.el('min-k').value = '3';
  await p.ctx.run();
  assert.ok(p.ctx.__almLastMetaregGosh());
  p.el('src').value = csv + '\n0.2oops,0.1,5,E';
  await p.ctx.run();
  assert.match(p.el('m-n').textContent, /Line 5:/);
  assert.equal(p.ctx.__almLastMetaregGosh(), null);
  assert.equal(p.ctx.__almValidatorStudies().length, 0);
  assert.equal(p.ctx.__almReceiptStudies().length, 0);
  assert.equal(p.el('plot').innerHTML, '');
  assert.equal(p.el('m-b').textContent, '\u2014');
  p.el('src').value = csv; await p.ctx.run();
  assert.equal(p.ctx.__almLastMetaregGosh().k, 4);
});

test('new delimiter inputs and displayed summaries agree with native R 4.6.0', async () => {
  const ref = JSON.parse(readFileSync(new URL('./fixtures/pr549-synthetic.json', import.meta.url), 'utf8'));
  for (const d of [',', ';', '\t']) {
    const p = page();
    p.el('src').value = rows.map(r => r.map((v, i) => d !== ',' && i < 3 ? v.replace('.', ',') : v).join(d)).join('\n');
    p.el('min-k').value = '3';
    const fit = p.ctx.wls(p.ctx.parse(p.el('src').value));
    for (const k of ['b0', 'b1', 'seB1', 'tau2']) assert.ok(Math.abs(fit[k] - ref[k]) < 1e-12, k);
    await p.ctx.run();
    const result = p.ctx.__almLastMetaregGosh();
    for (const k of ['slope_median', 'slope_mean', 'slope_sd', 'prop_positive', 'n_subsets_fitted']) assert.ok(Math.abs(result[k] - ref[k]) < 1e-12, k);
    assert.equal(p.el('m-b').textContent, ref.slope_median.toFixed(3));
    assert.equal(p.el('m-sd').textContent, ref.slope_sd.toFixed(3));
    assert.equal(p.el('m-n').textContent, '5');
    assert.equal(p.el('m-sign').textContent, 'yes');
  }
});
