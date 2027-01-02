// Page RobustTailedNMA vs the independent Student-t IRLS (irls_reference.cjs) on every network in networks.json: tau2,
// each effect and its SE agree to 1e-6 absolute. No R needed; the live-R workflow compares the same networks with R.
'use strict';
const test = require('node:test'), assert = require('node:assert'), { execFileSync } = require('node:child_process'), path = require('node:path');
const { irls } = require('./irls_reference.cjs'); const nets = require('./networks.json');
const page = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, 'page_robust.cjs')], { maxBuffer: 1 << 26 }).toString());
for (const net of nets) test(`robust t-RE NMA ${net.id} matches independent IRLS at 1e-6`, () => {
  const ref = irls(net), got = page[net.id]; assert.ok(!got.error, got.error);
  assert.ok(Math.abs(got.tau2 - ref.tau2) <= 1e-6, `tau2 page ${got.tau2} ref ${ref.tau2}`);
  for (const [t, e] of Object.entries(ref.effects)) {
    assert.ok(Math.abs(got.effects[t].estimate - e.estimate) <= 1e-6, `${t} estimate page ${got.effects[t].estimate} ref ${e.estimate}`);
    assert.ok(Math.abs(got.effects[t].se - e.se) <= 1e-6, `${t} se page ${got.effects[t].se} ref ${e.se}`); }
});
