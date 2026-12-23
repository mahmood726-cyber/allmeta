'use strict';
// The downloaded mvmeta script must report intervals at the level the page used. Before the fix the UI passed only the
// method and the script called summary(fit), so a 90% fit on the page came out as 95% intervals in R.
// mvmeta's summary.mvmeta(object, ci.level = 0.95, ...) takes the level as a proportion.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const M = require('../metareg.js');
const B = { y: [[0.47, -0.32], [0.2, -0.6], [0.4, -0.12], [0.26, -0.31], [0.56, -0.39]],
  S: [[0.0075, 0.0030, 0.0077], [0.0057, 0.0009, 0.0008], [0.0021, 0.0007, 0.0014], [0.0029, 0.0009, 0.0015], [0.0148, 0.0072, 0.0304]],
  X: [[1983], [1982], [1979], [1987], [1988]], names: ['pubyear'] };

test('rScript passes the confidence level to summary()', () => {
  assert.match(M.rScript(B, { method: 'FIXED', level: 90 }, ['PD', 'AL']), /summary\(fit, ci\.level = 0\.9\)/);
  assert.match(M.rScript(B, { method: 'REML', level: 99 }, ['PD', 'AL']), /summary\(fit, ci\.level = 0\.99\)/);
  assert.match(M.rScript(B, { method: 'REML' }, ['PD', 'AL']), /summary\(fit, ci\.level = 0\.95\)/);
});

test('the page download carries the level the fit used', async () => {
  const { w, d } = require('./page-harness.cjs').page();
  d.querySelectorAll = () => [];
  const ctx = vm.createContext({ window: w, document: d, Blob, console });
  for (const f of ['metareg.js', 'metareg-ui.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx);
  d.getElementById('mr-method').value = 'FIXED';
  d.getElementById('mr-level').value = '90';
  d.getElementById('mr-ex-berkey').click();
  let blob = null; w.AlmMvPage.download = (name, b) => { blob = b; };
  d.getElementById('mr-dl-r').click();
  assert.ok(blob, 'a script was downloaded');
  assert.match(await blob.text(), /summary\(fit, ci\.level = 0\.9\)/);
});
