import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

test('benford: documents parsed-number precision where input rounding changes the leading digit', () => {
  const p = loadPage('benford-screen/index.html', {
    shared: ['shared/benford-v1.js'], pick: s => /AlmBenford\.analyze/.test(s),
  });
  p.el('f-data').value = Array(30).fill('0.00029999999999999999').join('\n');
  p.fire('btn-run');
  const r = p.ctx.__lastBenford;
  assert.equal(r.n, 30);
  assert.deepEqual(Array.from(r.counts), [0, 0, 30, 0, 0, 0, 0, 0, 0]);
  const expectedChi2 = 30 * (1 / Math.log10(1 + 1 / 3) - 1);
  assert.ok(Math.abs(r.chi2 - expectedChi2) < 1e-6);

  // The numeric API cannot recover the original token; the visible contract must say so.
  const footer = text(p.html.match(/<p class="footer-note">([\s\S]*?)<\/p>/)[1]);
  assert.match(footer, /shortest decimal representation of the parsed JavaScript number/i);
  assert.match(footer, /precision.*can change the leading digit/i);
  assert.match(footer, /0\.00029999999999999999.*0\.0003.*digit 3/i);
});
