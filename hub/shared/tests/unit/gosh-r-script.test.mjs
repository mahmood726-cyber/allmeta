// GOSH: "R script" builds a metafor::gosh() script from the analysis on screen.
// Fail-first: on main the page has no __almGoshRScript, no r-script.js and no #btn-rscript.
// The script itself was run in webR (R 4.5.1, metafor 4.8): see the pull request.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const html = read('gosh/index.html');
const pageScript = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
  .map(m => m[1]).find(s => s.includes('function parse(text)') && s.includes('window._almLastGosh'));
const NINE = '0.22, 0.08, Study A\n0.30, 0.14, Study B\n0.27, 0.09, Study C\n0.15, 0.07, Study D\n0.45, 0.18, Study E\n0.10, 0.06, Study F\n0.35, 0.16, Study G\n0.22, 0.10, Study H\n0.40, 0.20, Study "I"';
const SIXTEEN = Array.from({ length: 16 }, (_, i) => `${(i - 8) / 10}, ${0.2 + i / 100}, S${i + 1}`).join('\n');

function harness() {
  const els = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], {
    id: m[1], value: '', hidden: false, style: {}, innerHTML: '', textContent: '', listeners: {},
    setAttribute() {}, addEventListener(t, f) { this.listeners[t] = f; }, matches(sel) { return sel.split(',').some(s => s.trim() === '#' + m[1]); },
  }]));
  const el = id => els.get(id);
  const document = { getElementById: el, createElement: () => ({ style: {} }), querySelectorAll: sel => [...els.values()].filter(e => e.matches(sel)), addEventListener() {} };
  const urlState = Object.assign(() => {}, { read: () => null, isSuspended: () => true });
  const window = { alm: { csvUpload() {}, plotExport() {}, axisControls() {}, resultsExport() {}, urlState, resetUndo() {}, tooltips() {} } };
  const ctx = vm.createContext({ window, document, setTimeout, clearTimeout });
  vm.runInContext(read('hub/shared/analysis-lifecycle.js'), ctx);
  vm.runInContext(pageScript, ctx);
  vm.runInContext(read('gosh/r-script.js'), ctx);
  return { el, window, run(src, model, draws) { el('src').value = src; el('model').value = model; if (draws) el('n-sample').value = draws; el('btn-run').listeners.click(); } };
}

test('the page offers the download: button, script tag and builder', () => {
  assert.match(html, /<button[^>]*id="btn-rscript"[^>]*>R script \(\.R\)<\/button>/);
  assert.match(html, /<script src="r-script\.js"><\/script>/);
  assert.equal(typeof harness().window.__almGoshRScript, 'function');
});

test('exact enumeration (k <= 15): the script refits the model, runs gosh() and embeds the page summary', () => {
  const h = harness();
  for (const model of ['FE', 'DL']) {
    h.run(NINE, model);
    const r = h.window._almLastGosh(), R = h.window.__almGoshRScript();
    assert.equal(r.n_subsets, 511);
    assert.match(R, /^library\(metafor\)$/m);
    assert.match(R, new RegExp(`^model <- "${model}"`, 'm'));
    assert.match(R, /rma\(yi, sei = sei, data = dat, method = model\)/);
    assert.match(R, /gosh\(res, subsets = nsub, progbar = FALSE\)/);
    assert.ok(R.includes('yi = c(0.22, 0.3, 0.27, 0.15, 0.45, 0.1, 0.35, 0.22, 0.4)'));
    assert.ok(R.includes('sei = c(0.08, 0.14, 0.09, 0.07, 0.18, 0.06, 0.16, 0.1, 0.2)'));
    assert.ok(R.includes('"Study \\"I\\""'));
    assert.ok(R.includes(`median_est = ${r.median_est}, median_i2 = ${r.median_i2}, min_est = ${r.min_est},`));
    assert.ok(R.includes(`n = ${r.n_subsets}, `));
    assert.match(R, /ALL %d\/%d app values reproduced/); assert.match(R, /FAIL %d\/%d app values differ/);
  }
});

test('sampled preview (k > 15): R cannot repeat the draws, the script says so and does not call the difference a failure', () => {
  const h = harness();
  h.run(SIXTEEN, 'FE', '50');
  const r = h.window._almLastGosh();
  assert.equal(r.sampled, true); assert.equal(r.n_subsets, 50);
  const R = h.window.__almGoshRScript();
  assert.match(R, /n = 50, /);
  assert.match(R, /random preview \(50 draws\)/);
  assert.doesNotMatch(R, /FAIL %d/);
});

test('no analysis, no script; and the script describes the last run, not text edited since', () => {
  const h = harness();
  assert.throws(() => h.window.__almGoshRScript(), /Run the analysis first/);
  h.run('1, 1, A\n2, 1, B', 'FE');   // fewer than 3 studies: refused
  assert.throws(() => h.window.__almGoshRScript(), /Run the analysis first/);
  h.run(NINE, 'DL');
  h.el('src').value = '5, 1, X\n6, 1, Y\n7, 1, Z'; h.el('model').value = 'FE';
  const R = h.window.__almGoshRScript();
  assert.match(R, /model <- "DL"/); assert.match(R, /Study A/); assert.doesNotMatch(R, /"X"/);
});
