// dose-response-ma fracpol: the generated R code must not call the difference to dosresmeta "slight" (it can be tens of
// log-likelihood units: dosresmeta stops its one-stage search early), and the page's default (polished) fits must
// match the exact maximum where dosresmeta's own stopped fit is off by about 1.6e-4 SE (alcohol_esoph, powers -1 and 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const REF = JSON.parse(readFileSync(new URL('../../../../dose-response-ma/validate/fracpol-reference.json', import.meta.url), 'utf8'));
const DR = require('../../../../shared/dose-response.js');
const FP = require('../../../../dose-response-ma/fracpol.js');
const src = readFileSync(new URL('../../../../dose-response-ma/fracpol.js', import.meta.url), 'utf8');

test('generated R comment: no "slightly"; says dosresmeta stops before the maximum and the page value is better', () => {
  assert.ok(!/differ slightly/.test(src));
  assert.ok(/stops its one-stage search after 100 evaluations, often before the maximum/.test(src));
  assert.ok(/the page value is the better one/.test(src));
});

test('validation notes disclose the pre-existing alcohol_esoph same-path failure', () => {
  const notes = readFileSync(new URL('../../../../dose-response-ma/validate/README-fracpol.md', import.meta.url), 'utf8');
  assert.match(notes, /102 passed, 1 failed \(103 tests\)/);
  assert.ok(notes.includes('-1,3/1stage/reml: coef 1.56e-4 SE'));
});

test('generated R comment separates the milk_mort log-likelihood gap from the deviance gap', () => {
  const d = REF.datasets.find((x) => x.dataset === 'milk_mort');
  const f = d.fits.find((x) => x.p.join() === '-0.5,3' && x.proc === '1stage' && x.method === 'ml');
  const gap = f.exact.logLik - f.logLik;
  const code = FP.rCode([], { shift: d.shift, scale: d.scale, covariance: 'gl', models: [{ powers: f.p }], degree: '2', rank: 'ml' }, f.p, 'ml', [], 0);
  assert.ok(code.includes(`log-likelihood is lower by ${gap.toFixed(6)}`));
  assert.ok(code.includes(`deviance is higher by ${(2 * gap).toFixed(6)}`));
});

for (const method of ['ml', 'reml']) test(`alcohol_esoph powers -1, 3 ${method}: AlmFracPol.fit polishes by default and respects polish: false`, () => {
  const d = REF.datasets.find((x) => x.dataset === 'alcohol_esoph');
  const by = new Map(); for (const r of d.rows) { if (!by.has(r.id)) by.set(r.id, { id: r.id, rows: [] }); by.get(r.id).rows.push(r); }
  const st = [...by.values()];
  const f = d.fits.find((x) => x.p.join() === '-1,3' && x.proc === '1stage' && x.method === method);
  const se = [Math.sqrt(f.exact.vcov[0]), Math.sqrt(f.exact.vcov[2])];
  const opts = { proc: '1stage', method, covariance: 'gl', shift: d.shift, scale: d.scale };
  const page = FP.fit(st, [-1, 3], opts); // Deliberately omit polish: this is the panel's default.
  const polished = DR.fitDR(st, { ...opts, model: 'fp', powers: [-1, 3], polish: true });
  const unpolished = FP.fit(st, [-1, 3], { ...opts, polish: false });
  const raw = DR.fitDR(st, { ...opts, model: 'fp', powers: [-1, 3], polish: false });
  for (const r of [page, polished, unpolished, raw]) assert.ok(r.ok, r.error);
  assert.deepEqual(page.coef, polished.coef);
  assert.equal(page.logLik, polished.logLik);
  assert.deepEqual(unpolished.coef, raw.coef);
  assert.equal(unpolished.logLik, raw.logLik);
  for (let j = 0; j < 2; j++) assert.ok(Math.abs(page.coef[j] - f.exact.coef[j]) / se[j] < 1e-5, `${method} coef ${j}`);
  assert.ok(Math.abs(page.logLik - f.exact.logLik) < 1e-8, `${method} logLik`);
  assert.ok(Math.max(...unpolished.coef.map((b, j) => Math.abs(b - f.exact.coef[j]) / se[j])) > 5e-5, `${method} unpolished fit remains short of the maximum`);
  assert.ok(page.logLik > unpolished.logLik, `${method} polishing improves the log-likelihood`);
  // dosresmeta itself stopped short of the maximum here
  assert.ok(Math.abs(f.coef[0] - f.exact.coef[0]) / se[0] > 5e-5, `${method} dosresmeta distance from the maximum`);
});
