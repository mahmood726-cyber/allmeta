// cross-design and cross-network pages must not present a number that was not estimated or used:
//  1. all studies observational: the "Design-bias RE" row is the naive pool (engine warning), and the page said nothing;
//  2. an alpha outside 0-1 (50 typed for 50%) was labelled "alpha=50.00" over numbers computed at alpha = 0.5;
//  3. a bias offset with no studies to estimate it from was shown as 0.000 (read as "no bias").
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

function cd(src, alpha = '0.5') {
  const p = loadPage('cross-design/index.html', { shared: ['shared/cross-design.js'], pick: s => /AlmCrossDesign\.fitAll/.test(s) });
  p.el('src').value = src; p.el('f-alpha').value = alpha; p.fire('btn-run');
  const html = p.el('qs:#results tbody').innerHTML;
  return { p, out: text(html), rows: html.split('</tr>').map(text), last: p.ctx.__almLastCrossDesign && p.ctx.__almLastCrossDesign() };
}
const OBS = 'A, -0.5, 0.02, obs\nB, -0.6, 0.03, obs\nC, -0.2, 0.02, obs';
const RCT = OBS.replace(/obs/g, 'rct');
const MIX = 'A, -0.5, 0.02, rct\nC, -0.2, 0.02, obs\nD, -0.1, 0.02, obs';

test('no RCTs: the design-bias row says it is the naive pool', () => {
  const r = cd(OBS);
  assert.match(r.rows[2], /Design-bias RE.*No RCTs.*naive pool/);
  assert.doesNotMatch(r.rows[0], /No RCTs/);
});

for (const a of ['50', '-1', '1.2']) test(`alpha ${a} is refused and leaves no result`, () => {
  const r = cd(MIX, a);
  assert.match(r.out, /must lie from 0 to 1/);
  assert.doesNotMatch(r.out, /Power prior/);
  assert.equal(r.p.el('forest-host').innerHTML, '');
  assert.equal(r.last, null);
});

test('alpha 0, 0.5, 1 and the empty field (0.5) still compute, labelled with the alpha used', () => {
  for (const [a, shown] of [['0', '0.00'], ['0.5', '0.50'], ['1', '1.00'], ['', '0.50'], ['0.025', '0.025']]) {
    const r = cd(MIX, a);
    assert.ok(r.out.includes('Power prior (α=' + shown + ')'), a + ': ' + r.out);
    assert.equal(r.last.fits.powerPrior.alpha, Number(shown));
  }
});

test('cross-design: no observational studies means no bias estimate, not 0.000', () => {
  assert.match(cd(RCT).rows[2], /0\.0207 — 3 rct 0 obs/);
  assert.match(cd(MIX).rows[2], /0\.350 1 rct 2 obs/);
});

test('cross-network: a bias offset is shown only for a stream that has studies', () => {
  const p = loadPage('cross-network/index.html', { shared: ['shared/cross-network-synthesis.js'], pick: s => /AlmCrossNetwork\.fit/.test(s) });
  const go = src => { p.el('src').value = src; p.fire('btn-run'); return text(p.el('qs:#results tbody').innerHTML); };
  assert.match(go('X, 0.1, 0.01, rct\nX, 0.2, 0.02, rct'), /— — 2 \/ 0 \/ 0/);
  assert.match(go('X, 0.1, 0.01, rct\nX, 0.2, 0.02, obs'), /0\.100 — 1 \/ 0 \/ 1/);
  assert.match(go('X, 0.1, 0.01, rct\nX, 0.3, 0.02, ipd'), /— 0\.200 1 \/ 1 \/ 0/);
  assert.match(go('X, 0.3, 0.02, ipd\nX, 0.4, 0.02, obs'), /— — 0 \/ 1 \/ 1/);
});
