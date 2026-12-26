// B2 / B15: a zero-case non-reference category in studies with several doses, Hamling covariance,
// against dosresmeta 2.2.0 (dose-response-b2-zero-cases-multidose-reference.R). The existing
// p02-zero-cases fixture has one non-reference dose per study, where the reconstructed
// covariance is 1x1 and cannot show that the off-diagonal terms match.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const fx = JSON.parse(readFileSync(new URL('dose-response-b2-zero-cases-multidose-reference.json', import.meta.url), 'utf8'));
const ctx = createContext({});
runInContext(readFileSync(new URL('shared/dose-response.js', root), 'utf8'), ctx);
const DR = ctx.AlmDoseResponse;
const groups = rows => {
  const m = new Map();
  for (const r of rows) { if (!m.has(r.id)) m.set(r.id, { id: String(r.id), rows: [] }); m.get(r.id).rows.push(r); }
  return [...m.values()];
};
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-12);

test('fixture has multi-dose studies with zero-case non-reference categories', () => {
  for (const rows of Object.values(fx.sets)) {
    const zero = groups(rows).filter(s => s.rows.some(r => r.cases === 0 && r.se != null));
    assert.ok(zero.length >= 1 && zero.every(s => s.rows.length >= 4));
  }
});

for (const f of fx.fits) {
  test(`zero-case category, Hamling, R parity: ${f.set} ${f.model} ${f.proc} ${f.method}`, () => {
    assert.ok(f.ok, f.error);
    const r = DR.fitDR(groups(fx.sets[f.set]), { model: f.model === 'rcs3' ? 'rcs' : f.model, knots: f.knots || undefined, covariance: 'h', proc: f.proc, method: f.method });
    assert.ok(r.ok, r.error);
    assert.equal(r.excluded.length, 0);
    assert.match(r.warnings.join(' '), /zero-case category retained/);
    const V = Array.isArray(f.vcov[0]) ? f.vcov : [[].concat(f.vcov)[0]];
    [].concat(f.coef).forEach((c, i) => assert.ok(rel(r.coef[i], c) <= 1e-6, `coef ${i}: ${r.coef[i]} vs R ${c}`));
    V.forEach((row, i) => [].concat(row).forEach((v, j) => assert.ok(rel(r.vcov[i][j], v) <= 1e-6, `vcov ${i},${j}: ${r.vcov[i][j]} vs R ${v}`)));
  });
  test(`zero-case category, GL, refused as dosresmeta errors: ${f.set} ${f.model} ${f.proc} ${f.method}`, () => {
    const r = DR.fitDR(groups(fx.sets[f.set]), { model: f.model === 'rcs3' ? 'rcs' : f.model, knots: f.knots || undefined, covariance: 'gl', proc: f.proc, method: f.method });
    assert.equal(r.ok, false);
    assert.match(r.error, /zero cases prevent Greenland-Longnecker/);
  });
}
