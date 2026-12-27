// nma-survival-nph, random effects: an interval whose network has no residual degrees of freedom
// (every comparison has one study, no loops) carries no information on tau^2. netmeta and
// metafor::rma.mv both give tau^2 = 0 there, i.e. the common-effect estimates. The page must not
// report a REML maximum that is only a flat-likelihood artefact (it gave tau^2 = 68.28, SE x10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
global.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
const S = require('../../../../shared/nma-survival-nph.js');
const { page } = require('../../../../nma-survival-nph/tests/page-harness.cjs');

// Interval 1: A-C (s1), D-B (s2), A-B (s3): a tree, df = 0. Interval 2 adds a second A-B study: df = 1.
const TXT = 's1,A,1,1,110.7\ns1,C,1,4,225\ns2,D,1,2,91.9\ns2,B,1,3,241.6\ns3,A,1,3,182.4\ns3,B,1,2,103.1';
const rows = TXT.split('\n').map(l => { const [study, treatment, interval, events, ptime] = l.split(','); return { study, treatment, interval, events: +events, ptime: +ptime }; });
// metafor 4.x rma.mv(..., struct = "CS", rho = 0.5, method = "REML"/"ML"), and netmeta DL: tau2 0, SE as below.
const R_SE = { B: 0.8280787, C: 0.942809, D: 1.17108 };

test('df = 0 interval: tau^2 is 0 and the SEs are the common-effect SEs for DL, REML and ML (as R)', () => {
  const fe = S.fit(rows, { model: 'fe', cc: 0.5, ccTo: 'all' }).intervals['1'];
  for (const method of ['DL', 'REML', 'ML']) {
    const iv = S.fit(rows, { model: 're', method, cc: 0.5, ccTo: 'all' }).intervals['1'];
    assert.equal(iv.tau2, 0, method + ' tau2');
    for (const t of ['B', 'C', 'D']) {
      assert.ok(Math.abs(iv.effects[t].se - R_SE[t]) < 1e-5, method + ' ' + t + ' SE ' + iv.effects[t].se);
      assert.ok(Math.abs(iv.effects[t].logHR - fe.effects[t].logHR) < 1e-12, method + ' ' + t + ' logHR');
    }
  }
});

test('df = 0 interval: the warning says tau^2 was set to 0; an interval with df > 0 keeps its own estimate', () => {
  const more = rows.concat(rows.map(r => ({ ...r, interval: '2' })), [
    { study: 's4', treatment: 'A', interval: '2', events: 9, ptime: 100 }, { study: 's4', treatment: 'B', interval: '2', events: 2, ptime: 100 }]);
  const f = S.fit(more, { model: 're', method: 'REML', cc: 0.5, ccTo: 'all' });
  assert.deepEqual(f.warnings, ['interval 1: heterogeneity not estimable without residual information; τ² set to 0 (common-effect estimates), as netmeta']);
  assert.ok(f.intervals['2'].tau2 > 0, 'interval 2 tau2 ' + f.intervals['2'].tau2);
});

test('page: the df = 0 interval heading shows tau^2 = 0 and the note says so', () => {
  const p = page(); p.nodes.data.value = TXT; p.nodes.model.value = 're'; p.nodes['tau-method'].value = 'REML'; p.nodes.run.click();
  const headings = p.nodes.out.children.filter(n => n.tag === 'h3').map(n => n.textContent);
  assert.ok(headings.includes('Interval 1 — vs A (REML, τ²=0.0000)'), headings.join('\n'));
  assert.match(p.nodes.note.textContent, /interval 1: .*τ² set to 0/);
});
