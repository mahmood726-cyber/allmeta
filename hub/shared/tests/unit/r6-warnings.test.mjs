import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);

test('nma-survival-nph: crossing interval hazard ratios warn that one pooled HR assumes proportional hazards', () => {
  globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
  const { fit } = require('../../../../shared/nma-survival-nph.js');
  const L = ['s1, A, 1, 40, 1000', 's1, B, 1, 30, 1000', 's2, A, 1, 45, 900', 's2, C, 1, 20, 900', 's3, B, 1, 28, 850', 's3, C, 1, 22, 800',
    's1, A, 2, 20, 800', 's1, B, 2, 35, 800', 's2, A, 2, 25, 700', 's2, C, 2, 30, 700', 's3, B, 2, 33, 650', 's3, C, 2, 24, 600'];
  const rows = L.map(l => { const f = l.split(',').map(x => x.trim()); return { study: f[0], treatment: f[1], interval: f[2], events: +f[3], ptime: +f[4] }; });
  const res = fit(rows, { model: 'fe', cc: 0.5, ccTo: 'only0' });
  assert.ok(res.warnings.some(w => /differs between intervals/.test(w)), JSON.stringify(res.warnings));
  // control: the same hazard in both intervals gives no such warning
  const flat = rows.map(r => r.interval === '2' ? { ...r, interval: '2' } : r);
  const same = [];
  for (const r of rows.filter(r => r.interval === '1')) { same.push(r); same.push({ ...r, interval: '2' }); }
  const res2 = fit(same, { model: 'fe', cc: 0.5, ccTo: 'only0' });
  assert.ok(!res2.warnings.some(w => /differs between intervals/.test(w)), JSON.stringify(res2.warnings));
});

test('multiplicative-ma and mcid: the new cautions and refusals are in the pages', () => {
  const mcid = fs.readFileSync(new URL('mcid/index.html', root), 'utf8');
  for (const t of ['SEM cannot exceed the baseline SD', 'is not above', 'historical effect is negative']) assert.ok(mcid.includes(t), t);
  const mult = fs.readFileSync(new URL('multiplicative-ma/index.html', root), 'utf8');
  assert.ok(mult.includes('mult.phi < 0.1') && mult.includes('almost a point'));
});
