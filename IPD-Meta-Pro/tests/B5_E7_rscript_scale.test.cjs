'use strict';
// node --test IPD-Meta-Pro/tests/B5_E7_rscript_scale.test.cjs
// Review of PR #794 (KNOWN_BUGS E7), Help > R Validation Code. The script compared page and R with
// |page - R| <= 1e-6 * max(1, |R|): an ABSOLUTE 1e-6 for any value below 1. On an outcome in small units (a mean
// difference of 1.6e-4, tau2 of 3e-9) that check cannot fail: a page tau2 of 0, or a pooled estimate 0.1% off, still
// printed MATCH. The comparison must be relative to the scale of the data (the typical within-study SE for
// estimates, SEs and PI limits; its square for tau2), and the R fits must converge to that scale too, so that
//   1. a wrong page value on small-unit data is a MISMATCH (Rscript exit 1);
//   2. correct values MATCH whatever the unit (x1e-4, x1, x1e6), for REML, ML, PM, DL and HKSJ.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { page } = require('./lane-harness.cjs');

// continuous IPD, 4 studies with different mean differences (tau2 > 0), outcome multiplied by `scale`
function contRows(scale) {
  const out = []; let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (const [st, d] of [['A', 1], ['B', 3], ['C', 0.2], ['D', 2]])
    for (let i = 0; i < 30; i++) {
      const t = i % 2;
      out.push({ study: st, treatment: t, event: scale * Math.round((10 + d * t + 3 * (rnd() + rnd() + rnd() - 1.5)) * 100) / 100, time: 1 });
    }
  return out;
}
function script(scale, method, hksj) {
  const p = page();
  p.run('confirm = function () { return true; }');
  p.analyse(contRows(scale), 'continuous');
  p.document.getElementById('reMethod').value = method;
  p.document.getElementById('useHKSJ').checked = !!hksj;
  p.run('runAnalysis()');
  assert.equal(p.run('APP.analysisSettings.reMethod'), method);
  return { s: String(p.run('ipdBuildRValidationScript()')), pooled: p.run('APP.results.pooled') };
}

const RSCRIPT = process.env.RSCRIPT || 'Rscript';
const probe = spawnSync(RSCRIPT, ['-e', 'cat(requireNamespace("metafor", quietly = TRUE))'], { encoding: 'utf8', timeout: 300000 });
const R_SKIP = probe.status === 0 && /TRUE/.test(probe.stdout || '') ? false : 'Rscript with metafor not available';
function runR(s) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'e7s-')), 'help_r_code.R');
  fs.writeFileSync(f, s);
  const out = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 600000 });
  const txt = (out.stdout || '') + (out.stderr || '');
  return { status: out.status, txt, lines: txt.split(/\r?\n/).filter(l => /\b(MATCH|MISMATCH)\s*$/.test(l)) };
}
// replace the page value embedded in the first cmp("<label>", <value>, ...) call
function tamper(s, label, f) {
  const re = new RegExp('(cmp\\("' + label.replace(/[()+]/g, '\\$&') + '", )([^,]+)(,)');
  assert.match(s, re, 'script compares ' + label);
  return s.replace(re, (m, a, v, c) => a + f(Number(v)).toPrecision(17) + c);
}

for (const [label, f] of [['Analysis tau2', () => 0], ['Analysis pooled', v => v * 1.001], ['Analysis PI upper (t, k-1)', v => v * 1.001]])
  test(`E7 scale: on an outcome in small units (x1e-4) a wrong page "${label}" is a MISMATCH`, { skip: R_SKIP }, () => {
    const { s, pooled } = script(1e-4, 'PM');
    assert.ok(pooled.tau2 > 0 && pooled.tau2 < 1e-6, 'small-unit tau2 ' + pooled.tau2);
    const good = runR(s);
    assert.equal(good.status, 0, 'the untouched script MATCHes\n' + good.txt.slice(-2500));
    const bad = runR(tamper(s, label, f));
    assert.ok(bad.lines.some(l => l.startsWith(label) && /MISMATCH\s*$/.test(l)), label + ' must be a MISMATCH\n' + bad.lines.join('\n'));
    assert.equal(bad.status, 1, 'Rscript exits 1 on a mismatch');
  });

for (const [scale, method, hksj] of [[1e-4, 'REML'], [1e-4, 'ML'], [1e-4, 'DL', true], [1, 'PM'], [1e6, 'REML', true], [1e6, 'PM']])
  test(`E7 scale: correct page values MATCH in every unit (x${scale}, ${method}${hksj ? ' + HKSJ' : ''})`, { skip: R_SKIP }, () => {
    const { s } = script(scale, method, hksj);
    const r = runR(s);
    assert.deepEqual(r.lines.filter(l => /MISMATCH\s*$/.test(l)), [], 'mismatches\n' + r.txt.slice(-2500));
    assert.equal(r.status, 0, r.txt.slice(-2500));
    assert.ok(r.lines.filter(l => l.startsWith('Analysis')).length >= 4, 'the analysis is compared');
  });
