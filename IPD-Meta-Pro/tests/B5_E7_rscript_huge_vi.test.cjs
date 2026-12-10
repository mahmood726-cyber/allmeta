'use strict';
// node --test IPD-Meta-Pro/tests/B5_E7_rscript_huge_vi.test.cjs
// Review of PR #794 (KNOWN_BUGS E7), Help > R Validation Code. The comparison tolerance was scaled by
// sqrt(mean(vi)) (estimates, SEs, PI limits; mean(vi) for tau2), per-study checks included. One study with an
// enormous variance (a Cox study with no events in one arm: vi ~ 1e16) makes mean(vi) huge, every tolerance becomes
// ~ 1e-6 * 1e8 on the log scale, and a wrong page value still prints MATCH: the check cannot fail. Requirements:
//   1. with such a study in the analysis, the untouched script still MATCHes everywhere (exit 0);
//   2. the page's pooled estimate 1% off is a MISMATCH (exit 1);
//   3. a normal study's page estimate 1% off is a MISMATCH (exit 1): each study is compared at its own SE.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { page } = require('./lane-harness.cjs');

function lcg(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
function survRows(names) {
  const rnd = lcg(11), out = [];
  names.forEach((study, k) => {
    for (let i = 0; i < 36; i++) {
      const treatment = i % 2;
      const t = Math.max(1, Math.round(-Math.log(rnd()) * (treatment ? 14 + 3 * k : 9)));
      out.push({ study, treatment, time: Math.min(t, 30), event: t <= 30 && rnd() > 0.15 ? 1 : 0 });
    }
  });
  return out;
}
function analysed() {
  const p = page();
  p.run('confirm = function () { return true; }');
  // study D: 16 controls (11 events), 4 treated with no event: the page reports a finite log HR with a huge variance
  const rows = survRows(['A', 'B', 'C']);
  for (let i = 0; i < 16; i++) rows.push({ study: 'D', treatment: 0, time: 1 + i * 1.3, event: i < 11 ? 1 : 0 });
  for (let i = 0; i < 4; i++) rows.push({ study: 'D', treatment: 1, time: 20 + i, event: 0 });
  const res = p.analyse(rows, 'survival').results;
  assert.ok(res && res.pooled, 'analysis ran');
  return { s: String(p.run('ipdBuildRValidationScript()')), studies: p.run('APP.results.studies'), pooled: p.run('APP.results.pooled') };
}

const RSCRIPT = process.env.RSCRIPT || 'Rscript';
const probe = spawnSync(RSCRIPT, ['-e', 'cat(requireNamespace("metafor", quietly = TRUE) && requireNamespace("survival", quietly = TRUE))'], { encoding: 'utf8', timeout: 300000 });
const R_SKIP = probe.status === 0 && /TRUE/.test(probe.stdout || '') ? false : 'Rscript with metafor and survival not available';
function runR(s) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'e7hv-')), 'help_r_code.R');
  fs.writeFileSync(f, s);
  const out = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 600000 });
  const txt = (out.stdout || '') + (out.stderr || '');
  return { status: out.status, txt, lines: txt.split(/\r?\n/).filter(l => /\b(MATCH|MISMATCH)\s*$/.test(l)) };
}
function tamper(s, label, f) {
  const re = new RegExp('(cmp\\("' + label.replace(/[()+]/g, '\\$&') + '", )([^,]+)(,)');
  assert.match(s, re, 'script compares ' + label);
  return s.replace(re, (m, a, v, c) => a + f(Number(v)).toPrecision(17) + c);
}
function tamperVec(s, name, i, f) {
  const re = new RegExp('(^|\\n)(' + name + ' <- c\\()([^)]*)(\\))');
  const m = s.match(re);
  assert.ok(m, 'script assigns ' + name);
  const v = m[3].split(', ');
  v[i] = f(Number(v[i])).toPrecision(17);
  return s.replace(re, (a, b, c, d, e) => b + c + v.join(', ') + e);
}

test('E7 huge variance: one study with vi ~ 1e16 does not make the R-script check unable to fail', { skip: R_SKIP }, () => {
  const { s, studies, pooled } = analysed();
  const vD = studies[3].variance;
  assert.ok(vD > 1e12, 'study D has an enormous variance: ' + vD);
  assert.ok(studies.slice(0, 3).every(x => x.variance < 1), 'the other studies are ordinary');
  assert.ok(Math.abs(pooled.pooled) > 1e-3, 'pooled estimate is not ~0: ' + pooled.pooled);

  const good = runR(s);
  assert.deepEqual(good.lines.filter(l => /MISMATCH\s*$/.test(l)), [], 'untouched script: mismatches\n' + good.txt.slice(-3000));
  assert.equal(good.status, 2, 'study D has no finite Cox estimate: INCOMPLETE, not a pass\n' + good.txt.slice(-3000));

  const badPooled = runR(tamper(s, 'Analysis pooled', v => v * 1.01));
  assert.ok(badPooled.lines.some(l => /^Analysis pooled .*MISMATCH\s*$/.test(l)), 'pooled 1% off must be a MISMATCH\n' + badPooled.lines.join('\n'));
  assert.equal(badPooled.status, 1, 'Rscript exits 1 on a wrong pooled estimate');

  const badStudy = runR(tamperVec(s, 'cur_yi', 0, v => v * 1.01));
  assert.ok(badStudy.lines.some(l => /^Study A .*estimate.*MISMATCH\s*$/.test(l)), 'study A estimate 1% off must be a MISMATCH\n' + badStudy.lines.join('\n'));
  assert.equal(badStudy.status, 1, 'Rscript exits 1 on a wrong per-study estimate');
});
