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
const src = readFileSync(new URL('../../../../dose-response-ma/fracpol.js', import.meta.url), 'utf8');

test('generated R comment: no "slightly"; says dosresmeta stops before the maximum and the page value is better', () => {
  assert.ok(!/differ slightly/.test(src));
  assert.ok(/stops its one-stage search after 100 evaluations, often before the maximum/.test(src));
  assert.ok(/the page value is the better one/.test(src));
});

test('alcohol_esoph powers -1, 3 one-stage ML and REML: page fit (fracpol default, polish) equals the exact maximum; dosresmeta stopped 1.6e-4 SE away', () => {
  const d = REF.datasets.find((x) => x.dataset === 'alcohol_esoph');
  const by = new Map(); for (const r of d.rows) { if (!by.has(r.id)) by.set(r.id, { id: r.id, rows: [] }); by.get(r.id).rows.push(r); }
  const st = [...by.values()];
  for (const method of ['ml', 'reml']) {
    const f = d.fits.find((x) => x.p.join() === '-1,3' && x.proc === '1stage' && x.method === method);
    const se = [Math.sqrt(f.exact.vcov[0]), Math.sqrt(f.exact.vcov[2])];
    const page = DR.fitDR(st, { model: 'fp', powers: [-1, 3], proc: '1stage', method, covariance: 'gl', shift: d.shift, scale: d.scale, polish: true });
    for (let j = 0; j < 2; j++) assert.ok(Math.abs(page.coef[j] - f.exact.coef[j]) / se[j] < 1e-5, `${method} coef ${j}`);
    assert.ok(Math.abs(page.logLik - f.exact.logLik) < 1e-8, `${method} logLik`);
    // dosresmeta itself stopped short of the maximum here
    assert.ok(Math.abs(f.coef[0] - f.exact.coef[0]) / se[0] > 5e-5, `${method} dosresmeta distance from the maximum`);
  }
});
