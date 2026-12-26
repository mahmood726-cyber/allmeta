// nma-dose-response-app, Cumulative MA button: "Trend: ... (significant)" came from a straight-line t test on the running
// estimates. Those are not independent (each one contains all the studies before it), so with no trend at all
// (R: 400 simulated analyses each, studies of one common effect) it said "significant" in 41% of analyses with 5
// studies, 51% with 10 and 63% with 20. Runs the page's own app.js in the app's Node test harness.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const file = rel => fileURLToPath(new URL(`../../../../nma-dose-response-app/${rel}`, import.meta.url));
const { load } = createRequire(import.meta.url)(file('tests/limitations-helper.cjs'));
const page = await load(readFileSync(file('app.js'), 'utf8').replace(/\r\n/g, '\n'));
const api = page.ctx.__p61;
const el = id => page.document.getElementById(id);
let report = '';
page.ctx.Blob = function (parts) { report = parts.join(''); };

// R: rma(yi, sei = se, method = "REML") on all ten studies: -0.5093
const Y = [-0.31, -0.55, -0.22, -0.71, -0.05, -0.95, -0.15, -0.42, -0.88, -1.02];
const S = [0.15, 0.16, 0.14, 0.13, 0.22, 0.25, 0.11, 0.12, 0.18, 0.19];

test('the report says how far the estimate moved and gives no significance', () => {
  api.state.rawData = api.parseCSV('study,treatment,dose,effect,se\n' + Y.map((y, i) => `S${i + 1},A,10,${y},${S[i]}`).join('\n'));
  el('runCumulative').click();
  assert.doesNotMatch(report, /significant|Trend/);
  assert.match(report, /Estimate moved from -0\.1500 \(1 study\) to -0\.5093 \(10 studies\)/);
  assert.equal(el('sensitivityResult').textContent, 'Estimate moved from -0.1500 (1 study) to -0.5093 (10 studies)');
});
