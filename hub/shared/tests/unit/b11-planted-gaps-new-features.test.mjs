// B11 planted-change run, merged code (26 Dec 2026): checks for two outputs added by approved drafts (the `unrated` list of the snapshot page and the
// `warning` of fit() on the joint model page). They skip on code without those outputs, so they pass before and after those drafts land.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/living-rob-pool.js'), E = require('../../../../shared/everything-model.js');
const mk = (pub, hist) => ({ yi: -0.3, vi: 0.05, published_date: pub, rob_history: hist });
const rows = [mk('2018-01-01', [{ date: '2019-01-01', rob: 'low' }]), mk('2018-01-01', []), mk('2018-01-01', [{ date: '2022-01-01', rob: 'high' }]), mk('2018-01-01', [{ date: '2019-06-01', rob: 'some' }]), mk('2025-01-01', [])]
  .map((r, i) => ({ ...r, yi: -0.2 - 0.05 * i }));
const has = 'unrated' in M.poolOverTime(rows, ['2020-06-01'])[0];
test('snapshot page: unrated lists the 1-based input rows with no rating in force, only for studies published by the snapshot', { skip: !has && 'code without the unrated list' }, () => {
  const s = M.poolOverTime(rows, ['2020-06-01'])[0];
  assert.deepEqual(s.unrated, [2, 3]); assert.equal(s.k, 4);
  assert.deepEqual(M.poolOverTime(rows, ['2019-03-01'])[0].unrated, [2, 3, 4]);
  assert.deepEqual(M.poolOverTime(rows, ['2026-01-01'])[0].unrated, [2, 5]);
  // exclusion path reports them too
  const ex = M.poolOverTime([rows[0], rows[1], rows[3]].map(r => ({ ...r })), ['2020-06-01'], { biasMap: { low: 1, some: 1 } })[0];
  assert.match(ex.warning, /no studies remain/); assert.deepEqual(ex.unrated, [2]);
});
const row = (s, o, t, y, v) => ({ study: s, outcome: o, time: t, yi: y, vi: v });
const hasW = E.fit([row('a', 'o', 't', 0.1, 0.1), row('b', 'o', 't', 0.3, 0.2), row('c', 'o', 't', 0.2, 0.1)]).warning !== undefined;
test('joint model: warning for one study, as many effects as rows, study effects absorbed by outcome or time; none for ordinary data', { skip: !hasW && 'code without the warning' }, () => {
  assert.match(E.fit([row('a', 'o', 't1', 0.1, 0.1), row('a', 'o', 't2', 0.3, 0.2)]).warning, /^One study/);
  assert.match(E.fit([row('a', 'o1', 't', 0.1, 0.1), row('b', 'o2', 't', 0.3, 0.2)]).warning, /as many outcome and time effects \(2\) as rows \(2\)/);
  assert.match(E.fit([row('a', 'o1', 't1', 0.1, 0.1), row('a', 'o1', 't2', 0.2, 0.1), row('b', 'o2', 't1', 0.3, 0.2), row('b', 'o2', 't2', 0.5, 0.2), row('c', 'o3', 't1', 0.1, 0.2), row('c', 'o3', 't2', 0.4, 0.2)]).warning, /reproduce every study's own level/);
  assert.equal(E.fit([row('a', 'o', 't', 0.1, 0.1), row('b', 'o', 't', 0.3, 0.2), row('c', 'o', 't', 0.2, 0.1)]).warning, null);
  // two studies sharing an outcome: not absorbed
  assert.equal(E.fit([row('a', 'o', 't1', 0.1, 0.1), row('a', 'o', 't2', 0.2, 0.1), row('b', 'o', 't1', 0.4, 0.2), row('b', 'o', 't2', 0.5, 0.2), row('c', 'o', 't1', 0.2, 0.2)]).warning, null);
});

function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; }
function makeRows({ seed, S, outcomes, times, het }) { const r = rng(seed), out = []; for (let s = 0; s < S; s++) { const d = (r() - 0.5) * 2 * het; for (const o of outcomes) { const od = (r() - 0.5) * 2 * het; for (const t of times) { if (r() < 0.2 && times.length > 1 && !(t === times[0])) continue; out.push({ study: 's' + s, time: t, outcome: o, yi: (o === 'A' ? -0.3 : 0.4) + (t === 't2' ? 0.1 : 0) + od + (r() - 0.5) * 0.3, vi: 0.01 + r() * 0.06 }); } } } return out; }
test('joint model: no warning for 5 studies reporting 2 outcomes at 2 times (19 rows); study effects are not absorbed', { skip: !hasW && 'code without the warning' }, () => {
  for (const seed of [3, 5, 8, 11, 14]) assert.equal(E.fit(makeRows({ seed, S: 5, outcomes: ['A', 'B'], times: ['t1', 't2'], het: 0.25 })).warning, null, `seed ${seed}`);
});
