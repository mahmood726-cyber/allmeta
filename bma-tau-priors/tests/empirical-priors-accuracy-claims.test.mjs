import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../empirical-priors.js');

test('app README states the empirical posterior accuracy and R export scope', () => {
  const doc = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(doc, /both stop at `log\(τ\) = 340`/);
  assert.match(doc, /not an unqualified 12-digit accuracy guarantee/);
  const code = E.rCode([{ yi: 0.1, vi: 0.01 }, { yi: 0.15, vi: 0.02 },
    { yi: 1.6, vi: 0.015 }], E.rhodes());
  const tolerance = code.match(/^fit <- .*rel\.tol\.integrate = (\S+)\)/m)[1];
  assert.ok(doc.includes(`Rhodes R exports use \`rel.tol.integrate = ${tolerance}\``));
  assert.match(doc, /52 stored Rhodes comparisons use `1e-6`/);
  assert.match(doc, /do not validate the exported tolerance/);
  assert.match(doc, /validate\/README-empirical-priors\.md/);
});

test('posterior accuracy claims disclose the shared cutoff and omitted moment tail', () => {
  // Constructed numerical regression, not a research finding. Independent base-R
  // integration to u=40 plus the analytic log-t survival tail gives this SD.
  // For k=3, L(exp(u))*exp(2*u) tends to 1/(2*pi*sqrt(3)); hence the
  // remaining unnormalised second moment is that constant times P(log(tau)>u).
  const prior = E.rhodes({ outcome: 'obstetric outcome', comparator1: 'pharmacological',
    comparator2: 'pharmacological', area: 'respiratory' });
  const r = E.posterior([0.1, 0.15, 1.6], [0.01, 0.02, 0.015], prior);
  const fullTailSd = 0.7122165942461289;
  const relativeError = Math.abs(r.tau.sd - fullTailSd) / fullTailSd;
  assert.ok(relativeError > 2e-13 && relativeError < 2.44e-10, String(relativeError));
  assert.equal(r.tau.sd.toFixed(4), fullTailSd.toFixed(4));

  const doc = readFileSync(new URL('../validate/README-empirical-priors.md', import.meta.url), 'utf8');
  assert.match(doc, /both stop at `log\(τ\) = 340`/);
  assert.match(doc, /agreement[^.]*not[^.]*accuracy[^.]*untruncated posterior/i);
  assert.match(doc, /2\.43e-10/);
  assert.doesNotMatch(doc, /exact quadrature|agrees[^.]*to 12\s+digits/);
});
