'use strict';
// node --test IPD-Meta-Pro/tests/B5_E7_rscript_stale_on_error.test.cjs
// B5 follow-up to allmeta#794 (KNOWN_BUGS E7, Help > "R Validation Code"). ipdRefreshRValidationCode() rebuilds the
// script when the tab is opened or the code is copied; when the build threw, its catch kept whatever the <pre> held.
// After one successful build that is the PREVIOUS analysis's script, so "Copy R Code" handed out a script that does
// not match the current analysis, with nothing on the page to say so.
// Requirements:
//   1. When the build throws, the shown script is replaced by an error notice (no embedded numbers, no comparisons);
//      if it is run in R anyway it stops with that notice rather than print MATCH lines.
//   2. Copy R Code copies nothing after a failed build (says why) and the button is disabled until a build succeeds.
//   3. When a later build succeeds, the fresh script is shown, the button is enabled and copy hands out that script;
//      in R every comparison of that script still MATCHes (skipped, with the reason, without R).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { page } = require('./lane-harness.cjs');

// Heterogeneous binary IPD (same set as B5_E7_help_r_script.test.cjs): tau2 > 0 under REML.
function hetRows() {
  const spec = { A: [0.15, 0.45], B: [0.30, 0.30], C: [0.10, 0.50], D: [0.40, 0.25], E: [0.20, 0.40] };
  const out = [];
  for (const [study, [p1, p0]] of Object.entries(spec)) {
    for (let i = 0; i < 40; i++) {
      const treatment = i % 2, j = Math.floor(i / 2), prob = treatment ? p1 : p0;
      out.push({ study, treatment, event: j < Math.round(prob * 20) ? 1 : 0, time: 1 + i, cov: i / 10 });
    }
  }
  return out;
}

// a page with a recording clipboard; the copy button is looked up by the id the page gives it
function setup() {
  const p = page();
  const copied = [];
  p.sandbox.navigator.clipboard = { writeText: (t) => { copied.push(String(t)); return Promise.resolve(); } };
  p.analyse(hetRows());
  return { p, copied };
}
const shown = (p) => String(p.document.getElementById('rValidationCode').textContent);
const button = (p) => p.document.getElementById('copyRValidationCodeBtn');
// the page's engine fails inside the build (any throw from ipdBuildRValidationScript takes the same catch)
const breakEngine = (p) => p.run('window.__realSJ = MetaAnalysis.randomEffectsSJ; MetaAnalysis.randomEffectsSJ = function () { throw new Error("engine failure (test)"); }');
const mendEngine = (p) => p.run('MetaAnalysis.randomEffectsSJ = window.__realSJ');
const flush = () => new Promise((r) => setImmediate(r));

test('E7 stale: a build that throws after a successful one does not leave the previous script on display', () => {
  const { p } = setup();
  p.run('ipdRefreshRValidationCode()');
  const before = shown(p);
  assert.match(before, /cur_yi <- c\(/, 'first build embeds the analysis');
  breakEngine(p);
  p.run('ipdRefreshRValidationCode()');
  const after = shown(p);
  assert.notEqual(after, before, 'the previous script is still shown after the build failed');
  assert.doesNotMatch(after, /cur_yi <-|bcg_yi <-|cmp\(|MATCH/, 'the notice must hold no script and no comparisons');
  assert.match(after, /not generated/i, 'the notice must say the script was not generated');
  assert.match(after, /engine failure \(test\)/, 'the notice must give the error');
  assert.match(after, /^\s*stop\(/m, 'run in R anyway, the notice must stop rather than look like a check');
});

test('E7 stale: Copy R Code after a failed build copies nothing, says why, and the button is disabled', async () => {
  const { p, copied } = setup();
  p.run('copyValidationCode()'); await flush();
  assert.equal(copied.length, 1, 'a successful build is copied');
  assert.equal(button(p).disabled, false, 'button enabled after a successful build');
  breakEngine(p);
  p.run('__notes = []; copyValidationCode()'); await flush();
  assert.equal(copied.length, 1, 'nothing may be copied after a failed build, got: ' + String(copied[1]).slice(0, 120));
  assert.equal(button(p).disabled, true, 'button must be disabled after a failed build');
  const notes = p.run('__notes');
  assert.ok(notes.some(([m, t]) => t === 'error' && /not generated|not copied/i.test(m)), 'an error notification: ' + JSON.stringify(notes));
  assert.ok(!notes.some(([, t]) => t === 'success'), 'no success notification: ' + JSON.stringify(notes));
});

test('E7 stale: once a build succeeds again the fresh script is shown, the button is enabled and copied', async () => {
  const { p, copied } = setup();
  p.run('ipdRefreshRValidationCode()');
  breakEngine(p);
  p.run('ipdRefreshRValidationCode()');
  mendEngine(p);
  p.run('copyValidationCode()'); await flush();
  assert.match(shown(p), /cur_yi <- c\(/, 'the rebuilt script is shown');
  assert.equal(button(p).disabled, false, 'button enabled again');
  assert.equal(copied.length, 1);
  assert.equal(copied[0], shown(p), 'copy hands out the script that is shown');
});

// Codex review round 1: the clipboard fallback (document.execCommand('copy') after writeText rejects) read the <pre>
// when the promise settled, so a build that failed in between got its notice copied with "copied to clipboard!".
test('E7 stale: a clipboard fallback that runs after the build has failed copies nothing and claims no copy', async () => {
  const { p } = setup();
  let reject;
  p.sandbox.navigator.clipboard = { writeText: () => new Promise((res, rej) => { reject = rej; }) };
  const viaFallback = [];
  const made = [];
  p.document.createElement = () => { const o = { value: '', style: {}, select() {} }; made.push(o); return o; };
  p.document.execCommand = (cmd) => { if (cmd === 'copy') viaFallback.push(made.length ? made[made.length - 1].value : ''); return true; };
  p.run('__notes = []; copyValidationCode()');
  assert.ok(reject, 'writeText was called for the good script');
  breakEngine(p);
  p.run('ipdRefreshRValidationCode()');
  assert.match(shown(p), /not generated/i, 'precondition: the build has failed');
  reject(new Error('clipboard denied (test)'));
  await flush(); await flush();
  assert.deepEqual(viaFallback, [], 'the fallback copied after the build failed: ' + String(viaFallback[0]).slice(0, 120));
  const notes = p.run('__notes');
  assert.ok(!notes.some(([, t]) => t === 'success'), 'claimed a copy: ' + JSON.stringify(notes));
});

test('E7 stale: after recovery the shown script is built from the analysis run since (not a cached one)', () => {
  const { p } = setup();
  p.run('ipdRefreshRValidationCode()');
  assert.match(shown(p), /method REML/);
  breakEngine(p);
  p.run('ipdRefreshRValidationCode()');
  mendEngine(p);
  p.document.getElementById('reMethod').value = 'DL'; p.run('runAnalysis()');
  p.run('ipdRefreshRValidationCode()');
  assert.match(shown(p), /method DL/, 'the rebuilt script is for the DL analysis');
  assert.doesNotMatch(shown(p), /method REML/);
});

const RSCRIPT = process.env.RSCRIPT || 'Rscript';
const probe = spawnSync(RSCRIPT, ['-e', 'cat(requireNamespace("metafor", quietly = TRUE))'], { encoding: 'utf8', timeout: 300000 });
const R_SKIP = probe.status === 0 && /TRUE/.test(probe.stdout || '') ? false : 'Rscript with metafor not available';

test('E7 stale R: the error notice stops in R; the rebuilt script runs and every comparison MATCHes', { skip: R_SKIP }, () => {
  const { p } = setup();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e7stale-'));
  breakEngine(p);
  p.run('ipdRefreshRValidationCode()');
  const f1 = path.join(dir, 'notice.R'); fs.writeFileSync(f1, shown(p));
  const o1 = spawnSync(RSCRIPT, ['--vanilla', f1], { encoding: 'utf8', timeout: 600000 });
  const t1 = (o1.stdout || '') + (o1.stderr || '');
  assert.notEqual(o1.status, 0, 'the notice must not exit 0 in R:\n' + t1);
  assert.doesNotMatch(t1, /\bMATCH\s*$/m);
  mendEngine(p);
  p.run('ipdRefreshRValidationCode()');
  const f2 = path.join(dir, 'fresh.R'); fs.writeFileSync(f2, shown(p));
  const o2 = spawnSync(RSCRIPT, ['--vanilla', f2], { encoding: 'utf8', timeout: 600000 });
  const t2 = (o2.stdout || '') + (o2.stderr || '');
  assert.equal(o2.status, 0, 'Rscript exit ' + o2.status + '\n' + t2.slice(-3000));
  const lines = t2.split(/\r?\n/).filter(l => /\b(MATCH|MISMATCH)\s*$/.test(l));
  assert.ok(lines.length >= 10, 'comparisons printed: ' + lines.length);
  assert.deepEqual(lines.filter(l => /MISMATCH\s*$/.test(l)), [], 'mismatches');
});
