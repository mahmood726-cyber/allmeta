// Proportion MA: "Download R script" builds a metafor script from the analysis on screen.
// Fail-first: on main the page has no __almPropRScript, no r-script.js and no #btn-rscript.
// The script itself was run in webR (R 4.5.1, metafor 4.8): see the pull request for the 30 configurations.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { harness, read } from './p09-proportion-harness.mjs';

const SRC = '12, 150, Study A\n8, 90, Study B\n20, 220, Study C\n5, 60, Study D\n15, 180, Study E\n3, 40, Study F\n25, 300, Study G';
const EDGE = '0,10,"A, ""q"""\n10,10,B\n4,20,C\n7,90,D';

function page() {
  const h = harness();
  vm.runInContext(read('proportion-ma/r-script.js'), h.context, { filename: 'proportion-ma/r-script.js' });
  return h;
}

test('the page offers the download: button, script tag and builder', () => {
  const html = read('proportion-ma/index.html');
  assert.match(html, /<button[^>]*id="btn-rscript"[^>]*>Download R script \(\.R\)<\/button>/);
  assert.match(html, /<script src="r-script\.js"><\/script>/);
  assert.equal(typeof page().context.__almPropRScript, 'function');
});

test('no analysis, no script: refuses until the page has a result', () => {
  const h = page();
  assert.throws(() => h.context.__almPropRScript(), /Run the analysis first/);
  h.run('1, 2, A', 'logit', 'PM');   // one study: the page refuses, nothing is exportable
  assert.throws(() => h.context.__almPropRScript(), /Run the analysis first/);
});

test('every transformation and estimator maps to the matching escalc measure and rma method', () => {
  const h = page();
  const measure = { logit: 'PLO', ft: 'PFT', raw: 'PR' };
  for (const trans of Object.keys(measure)) for (const m of ['PM', 'DL', 'REML', 'ML', 'FE']) {
    h.run(SRC, trans, m);
    const R = h.context.__almPropRScript();
    assert.match(R, /^library\(metafor\)$/m, `${trans} ${m}`);
    assert.match(R, new RegExp(`^measure <- "${measure[trans]}"`, 'm'), `${trans} ${m}`);
    assert.match(R, new RegExp(`^method <- "${m}"`, 'm'), `${trans} ${m}`);
    assert.match(R, /xi = c\(12, 8, 20, 5, 15, 3, 25\)/);
    assert.match(R, /ni = c\(150, 90, 220, 60, 180, 40, 300\)/);
    if (m === 'PM') assert.match(R, /rma\(yi, vi, data = dat, tau2 = pm_tau2\(/); else assert.match(R, new RegExp('rma\\(yi, vi, data = dat, method = method, test = "z"'));
  }
});

test('the embedded app values are the numbers the page computed, at full precision', () => {
  const h = page();
  const r = h.run(SRC, 'logit', 'REML');
  const R = h.context.__almPropRScript();
  for (const [name, key] of [['pooled (transformed scale)', 'mu_re'], ['SE (transformed scale)', 'seRE'], ['tau2', 'tau2'], ['Q', 'Q'],
    ['I2 (Q-based, %)', 'i2'], ['pooled proportion', 'poolP'], ['pooled lower', 'poolLo'], ['pooled upper', 'poolHi'],
    ['prediction lower', 'poolPiLo'], ['prediction upper', 'poolPiHi']]) {
    const m = R.match(new RegExp(`add\\("${name.replace(/[()]/g, '\\$&')}", ([^,]+),`));
    assert.ok(m, name);
    assert.equal(Number(m[1]), r[key], name);
  }
  assert.match(R, /add\("k", 7, k, 0\)/);
  const studies = h.details().studies;
  assert.equal(studies.length, 7);
  assert.ok(R.includes('app_lo <- c(' + studies.map(s => s.lo).join(', ') + ')'));
  assert.ok(R.includes('app_rel <- c(' + studies.map(s => s.rel).join(', ') + ')'));
});

test('boundary studies and labels with commas and quotes are written safely; Freeman-Tukey takes no correction', () => {
  const h = page();
  h.run(EDGE, 'logit', 'PM');
  let R = h.context.__almPropRScript();
  assert.ok(R.includes('study = c("A, \\"q\\"", "B", "C", "D")'), R.split('\n').find(l => /study = /.test(l)));
  assert.match(R, /add = 1\/2, to = "only0"/);
  h.run(EDGE, 'ft', 'DL');
  R = h.context.__almPropRScript();
  assert.match(R, /add = 0\)/); assert.doesNotMatch(R, /only0/);
  assert.match(R, /transf\.ipft\.hm\(y, targs = list\(ni = nH\)\)/);
});

test('fewer than three studies: no prediction interval is embedded', () => {
  const h = page();
  h.run('3, 20, A\n5, 40, B', 'logit', 'DL');
  const R = h.context.__almPropRScript();
  assert.doesNotMatch(R, /prediction lower/);
  assert.match(R, /add\("k", 2, k, 0\)/);
});

test('the script describes the last run, not text edited since', () => {
  const h = page();
  h.run(SRC, 'logit', 'PM');
  h.get('src').value = '1, 10, X\n2, 10, Y';
  h.get('trans').value = 'raw';
  const R = h.context.__almPropRScript();
  assert.match(R, /measure <- "PLO"/); assert.match(R, /Study G/); assert.doesNotMatch(R, /"X"/);
});
