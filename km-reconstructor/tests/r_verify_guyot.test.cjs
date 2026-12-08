'use strict';
// node --test km-reconstructor/tests/r_verify_guyot.test.cjs
// The "Check this reconstruction in R" script must check the method the page actually used.
// Before this test, the script always re-implemented the earlier midpoint heuristic, so with the default
// Guyot method it either certified the heuristic (old pages) or disagreed with the page for the wrong reason.
// Requirements tested here:
//   1. With the Guyot method, the generated script reconstructs with R IPDfromKM::preprocess + getIPD
//      (the reference the page is validated against), not with a base-R copy of the heuristic.
//   2. Run in R, that script prints MATCH for the page's built-in example (R comparison; skipped, with the
//      reason printed, only when Rscript or IPDfromKM is not installed).
//   3. The check can fail: a planted change to the page's IPD makes the same script print MISMATCH.
//   4. The heuristic method still produces the heuristic script, and R still agrees with it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const PAGE = path.join(__dirname, '..', 'index.html');
const HTML = fs.readFileSync(PAGE, 'utf8');
const textareaDefault = (id) => {
  const m = HTML.match(new RegExp('<textarea id="' + id + '"[^>]*>([\\s\\S]*?)</textarea>'));
  return m ? m[1] : '';
};

function load() {
  const ids = new Set([...HTML.matchAll(/\bid\s*=\s*"([^"]+)"/g)].map(m => m[1]));
  const els = new Map();
  const el = (id) => ({ id, value: '', innerHTML: '', textContent: '', style: {}, dataset: {}, nextElementSibling: null,
    classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, closest() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; } });
  const document = { readyState: 'complete', body: el('body'), addEventListener() {}, createElement: el,
    querySelector() { return null; }, querySelectorAll() { return []; },
    getElementById(id) { if (!ids.has(id)) return null; if (!els.has(id)) els.set(id, el(id)); return els.get(id); } };
  const sb = { document, console, Math, JSON, Number, String, Array, Object, Set, Map, isFinite, parseFloat, parseInt,
    setTimeout() { return 0; }, navigator: {}, location: { href: 'http://127.0.0.1/km-reconstructor/index.html' },
    localStorage: { getItem() { return null; }, setItem() {} } };
  sb.window = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(HTML))) {
    const src = (m[1].match(/\bsrc\s*=\s*"([^"]+)"/i) || [])[1];
    if (src && src.startsWith('../hub/')) continue;          // UI-only helpers
    vm.runInContext(src ? fs.readFileSync(path.resolve(path.dirname(PAGE), src), 'utf8') : m[2], ctx);
  }
  return { ctx, document };
}

function builtInExample(method) {
  const { ctx, document } = load();
  document.getElementById('curve').value = textareaDefault('curve');
  document.getElementById('anchors').value = textareaDefault('anchors');
  document.getElementById('risk').value = textareaDefault('risk');
  document.getElementById('tot-events').value = '';
  if (method) document.getElementById('km-method').value = method;
  vm.runInContext('run()', ctx);
  const last = vm.runInContext('_lastKM', ctx);
  assert.ok(last && !last.refused, 'built-in example refused: ' + (last && last.error));
  return ctx;
}

const RSCRIPT = process.env.RSCRIPT || 'Rscript';
const rProbe = spawnSync(RSCRIPT, ['-e', 'cat(requireNamespace("IPDfromKM", quietly = TRUE) && requireNamespace("survival", quietly = TRUE))'],
  { encoding: 'utf8', timeout: 300000 });
const R_OK = rProbe.status === 0 && /TRUE/.test(rProbe.stdout || '');
const R_SKIP = R_OK ? false : 'Rscript with IPDfromKM and survival not available: ' + (rProbe.error ? rProbe.error.message : (rProbe.stderr || rProbe.stdout || '').trim());

function runR(script) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'km-rv-')), 'check.R');
  fs.writeFileSync(f, script, 'utf8');
  const r = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 600000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const lines = (r.stdout || '').trim().split(/\r?\n/);
  return { last: lines[lines.length - 1] || '', out, status: r.status };
}

test('Guyot (default) method: the R script reconstructs with IPDfromKM, not the heuristic', () => {
  const ctx = builtInExample();
  const script = vm.runInContext('AlmKmRVerify.buildScript()', ctx);
  assert.match(script, /IPDfromKM::getIPD\(/, 'script must call IPDfromKM::getIPD');
  assert.match(script, /IPDfromKM::preprocess\(/, 'script must call IPDfromKM::preprocess');
  assert.doesNotMatch(script, /the page's reconstruction heuristic, in base R/, 'Guyot script must not re-run the heuristic');
});

test('R comparison: the built-in example MATCHes R IPDfromKM 0.1.10 + survfit', { skip: R_SKIP }, () => {
  const ctx = builtInExample();
  const r = runR(vm.runInContext('AlmKmRVerify.buildScript()', ctx));
  assert.match(r.last, /^MATCH \d+\/\d+$/, 'R verdict: ' + r.out);
});

test('the R check can fail: a planted change to the page IPD gives MISMATCH', { skip: R_SKIP }, () => {
  const ctx = builtInExample();
  vm.runInContext('(function(){ var s = window.__almKmLast; var i = s.ipd.findIndex(function(r){return r.event === 1;});' +
    ' s.ipd[i] = { time: s.ipd[i].time, event: 0 }; s.events -= 1; })()', ctx);
  const r = runR(vm.runInContext('AlmKmRVerify.buildScript()', ctx));
  assert.match(r.last, /^MISMATCH /, 'planted defect not caught: ' + r.out);
});

test('heuristic method: the script still checks the heuristic, and R agrees', { skip: R_SKIP }, () => {
  const ctx = builtInExample('heuristic');
  const script = vm.runInContext('AlmKmRVerify.buildScript()', ctx);
  assert.match(script, /the page's reconstruction heuristic, in base R/);
  const r = runR(script);
  assert.match(r.last, /^MATCH \d+\/\d+$/, 'R verdict: ' + r.out);
});
