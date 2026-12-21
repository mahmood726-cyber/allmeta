import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const notes = readFileSync(new URL('dose-response-ma/validate/README-fracpol.md', root), 'utf8');
const REF = JSON.parse(readFileSync(new URL('dose-response-ma/validate/fracpol-reference.json', root), 'utf8'));
const FP = require('../../../../dose-response-ma/fracpol.js');

test('PR-description replacement discloses the failing reference suite', () => {
  assert.match(notes, /> Reference suite: 102 passed, 1 failed \(103 tests\); the pre-existing/);
  assert.match(notes, /> `alcohol_esoph` same-path REML failure remains unresolved\./);
});

test('PR-description accuracy is measured against the committed R reference and states the tested bound', () => {
  const d = REF.datasets.find(d => d.dataset === 'alcohol_esoph');
  const f = d.fits.find(f => f.p.join() === '-1,3' && f.proc === '1stage' && f.method === 'reml');
  const by = new Map();
  for (const r of d.rows) {
    if (!by.has(r.id)) by.set(r.id, { id: r.id, rows: [] });
    by.get(r.id).rows.push(r);
  }
  const page = FP.fit([...by.values()], [-1, 3], {
    proc: '1stage', method: 'reml', covariance: 'gl', shift: d.shift, scale: d.scale
  });
  assert.ok(page.ok, page.error);
  const error = Math.max(...page.coef.map((b, j) => Math.abs(b - f.exact.coef[j]) / Math.sqrt(f.exact.vcov[j === 0 ? 0 : 2])));
  // The last digits of the early-stopped fit differ between platforms (Windows pc2 vs Linux CI): the note must
  // state a value of the same size (both far above rounding noise, below the 1e-5 SE bound), not the same digits.
  const stated = /observed maximum coefficient difference is ([0-9.]+e-[0-9]+) SE/.exec(notes);
  assert.ok(stated, 'the note states the observed difference');
  assert.ok(Number(stated[1]) < 1e-5 && Math.abs(Number(stated[1]) - error) < 5e-6, `note ${stated[1]} vs measured ${error}`);
  assert.match(notes, /focused ML\/REML tests assert < 1e-5 SE, not 5e-7 SE/);
  assert.ok(error < 1e-5, `REML coefficient difference ${error} SE`);
});
