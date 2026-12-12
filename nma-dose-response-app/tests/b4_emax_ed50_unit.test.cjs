'use strict';
// [B4] Emax fit: ED50 must not depend on the dose unit. fitEmax() returned
// ed50: Math.max(0.0001, result.x[2]), an ABSOLUTE floor in dose units, next to the Emax and SSE of the
// unfloored optimum. With doses written in units x1e-6 (5e-6 .. 4e-5) the reported ED50 became 1e-4
// (100 in the original unit; R: 30.19) and the curve's weighted SSE rose from 17.75 to 59.20.
// Reference: tests/fixtures/b4-dose-response-emax-ed50-reference.{R,json} (R 4.6.0 nls port + profile).
// Run: node --test nma-dose-response-app/tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadPage } = require('./p61_page.cjs');
const PAGE = path.resolve(__dirname, '..');
const REF = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '..', 'tests', 'fixtures', 'b4-dose-response-emax-ed50-reference.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
let pagePromise = null;
const page = () => (pagePromise ||= loadPage(PAGE));

for (const cs of REF.cases) {
  test(`Emax (no baseline) with doses in units x${cs.s}: Emax, ED50 and SSE match R`, async () => {
    const api = (await page()).ctx.__p61;
    api.state.freeBaseline = false;
    const pts = REF.dose.map((d, i) => ({ dose: d * cs.s, value: REF.effect[i], weight: REF.weight[i] }));
    const f = api.fitModel(pts, 'emax');
    assert.ok(f, 'fit must exist');
    assert.ok(rel(f.ed50, cs.ed50) <= 1e-6, `ED50 ${f.ed50} vs R ${cs.ed50} (ED50 / unit: ${f.ed50 / cs.s} vs ${cs.ed50 / cs.s})`);
    assert.ok(rel(f.emax, cs.emax) <= 1e-6, `Emax ${f.emax} vs R ${cs.emax}`);
    assert.ok(f.sse <= cs.sse * (1 + 1e-9), `SSE ${f.sse} above the R minimum ${cs.sse}`);
    for (const d of REF.dose) {
      const want = cs.emax * d * cs.s / (cs.ed50 + d * cs.s);
      assert.ok(Math.abs(api.predictModel(f, d * cs.s) - want) <= 1e-6 * Math.abs(want), `curve at dose ${d * cs.s}`);
    }
  });
}
