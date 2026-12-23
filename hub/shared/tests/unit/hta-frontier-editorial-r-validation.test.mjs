// HTA frontierMeta.js EditorialStandards: tau2 estimators and the Knapp-Hartung interval against metafor.
// Reference: hta-frontier-editorial-r-validation.R. The fixture's "bcg_for_the_record" block holds
// metafor / metasens results for the other methods of the class; those are not asserted (see the R file).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-frontier-editorial-r-validation.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);

test('tau2Estimators: DL, PM, REML, ML, EB, SJ and HS agree with metafor on 41 meta-analyses', () => {
  const W = {};
  for (const c of fx.cases) {
    const t = new F.EditorialStandards().tau2Estimators(c.y, c.v);
    const typical = c.v.reduce((a, b) => a + b, 0) / c.v.length;
    for (const m of ['DL', 'PM', 'REML', 'ML', 'EB', 'SJ', 'HS']) {
      if (c.tau2[m] === null) continue;
      W[m] = Math.max(W[m] ?? 0, Math.abs(t[m].estimate - c.tau2[m]) / (c.tau2[m] + typical));
    }
  }
  for (const [m, v] of Object.entries(W)) assert.ok(v < 1e-5, `${m}: ${JSON.stringify(W)}`);
});

test('knappHartung with the REML tau2 agrees with metafor test = "knha"', () => {
  let worst = 0;
  for (const c of fx.cases) {
    const es = new F.EditorialStandards();
    const r = es.knappHartung(c.y, c.v, es.tau2Estimators(c.y, c.v).REML.estimate);
    worst = Math.max(worst, Math.abs(r.estimate - c.kh.est) / c.kh.se, rel(r.se, c.kh.se), ...r.ci95.map((v, j) => Math.abs(v - c.kh.ci[j]) / c.kh.se));
  }
  assert.ok(worst < 1e-4, `largest difference ${worst}`);
});
