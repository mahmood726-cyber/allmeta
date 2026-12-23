'use strict';
// node --test km-reconstructor/tests/guyot_random_parity.test.cjs
// The page's Guyot engine (shared/km-guyot-v1.js) against R IPDfromKM 0.1.10 (preprocess + getIPD, run from the CRAN
// source) on 120 random configurations: fixtures/guyot-random-parity.R -> .json. Every reconstructed patient
// (time and event/censor status, in order) must be the same; an input IPDfromKM stops on must be refused here too.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sb = {}; sb.window = sb; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'shared', 'km-guyot-v1.js'), 'utf8'), sb);
const G = sb.AlmKmGuyot;
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'guyot-random-parity.json'), 'utf8'));
let patients = 0, worst = 0;

test('fixture is the full random set', () => { assert.strictEqual(FIX.cases.length, 120); });
for (const c of FIX.cases) {
  test('Guyot engine equals IPDfromKM: ' + c.id, () => {
    const run = () => G.reconstruct(c.t.map((t, i) => ({ t, s: c.s[i] })), c.trisk.map((t, i) => ({ t, n: c.nrisk[i] })),
      c.tot_events == null ? NaN : c.tot_events, c.maxy);
    if (c.refused) { assert.throws(run, 'IPDfromKM stops on this input (' + c.error + '); the engine must refuse it too'); return; }
    const ipd = run().ipd;
    assert.strictEqual(ipd.length, c.n, 'number of reconstructed patients');
    let k = 0;
    c.time.forEach((t, j) => {
      for (let q = 0; q < c.count[j]; q++, k++) {
        const d = Math.abs(ipd[k].time - t); worst = Math.max(worst, d);
        assert.ok(d <= 1e-9 * Math.max(1, Math.abs(t)), `patient ${k + 1}: time ${ipd[k].time} vs R ${t}`);
        assert.strictEqual(ipd[k].event, c.status[j], `patient ${k + 1}: status`);
      }
    });
    patients += k;
  });
}
test('summary', () => { console.log(`${patients} reconstructed patients compared with IPDfromKM; largest time difference ${worst}`); });
