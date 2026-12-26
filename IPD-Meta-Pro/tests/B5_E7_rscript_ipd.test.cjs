'use strict';
// node --test IPD-Meta-Pro/tests/B5_E7_rscript_ipd.test.cjs
// Owner decision on PR #794 (Help > R Validation Code). The script started from the page's per-study estimates
// (yi, vi) and rechecked only the pooling, so a wrong per-study estimate (Cox log HR, log OR, mean difference) was
// never caught. Requirements:
//   1. The R Code panel has a visible checkbox "Include patient data so R can recheck each study's estimate",
//      checked by default. Unchecked, the script holds no patient-level data (the pooling-only script).
//   2. Checked, the script starts with a comment saying it contains patient-level data and should be shared only
//      where that data may be shared, embeds the patient rows the page analysed, and recomputes each study's
//      estimate and SE in R (survival::coxph with Efron ties; the page's log OR with 0.5 added to all four cells
//      only when one is zero; mean difference with SE sqrt(sd1^2/n1 + sd0^2/n0)), compared with the page's per-study
//      yi and SE at the script's scale-aware tolerance.
//   3. R: survival, continuous and binary example data all MATCH (exit 0), also with study labels that hold quotes,
//      backslashes, a newline and non-ASCII characters; a corrupted page per-study value is a MISMATCH (exit 1).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { page } = require('./lane-harness.cjs');

const PAGE = process.env.IPD_TEST_PAGE || path.join(__dirname, '..', 'ipd-meta-pro.html');

const LABEL = "Include patient data so R can recheck each study's estimate";

function lcg(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
function survRows(names) {
  const rnd = lcg(11), out = [];
  names.forEach((study, k) => {
    for (let i = 0; i < 36; i++) {
      const treatment = i % 2;
      // integer times: many tied event times, so Efron vs Breslow matters
      const t = Math.max(1, Math.round(-Math.log(rnd()) * (treatment ? 14 + 3 * k : 9) ));
      out.push({ study, treatment, time: Math.min(t, 30), event: t <= 30 && rnd() > 0.15 ? 1 : 0 });
    }
  });
  return out;
}
function contRows(names) {
  const rnd = lcg(7), out = [];
  names.forEach((study, k) => {
    for (let i = 0; i < 30; i++) {
      const t = i % 2;
      out.push({ study, treatment: t, event: Math.round((10 + (k + 1) * t + 3 * (rnd() + rnd() + rnd() - 1.5)) * 100) / 100, time: 1 });
    }
  });
  return out;
}
function binRows(names) {
  // the last study has no event in the treatment arm: the page adds 0.5 to all four cells there
  const spec = [[0.15, 0.45], [0.30, 0.30], [0.10, 0.50], [0, 0.35]];
  const out = [];
  names.forEach((study, k) => {
    const [p1, p0] = spec[k % spec.length];
    for (let i = 0; i < 40; i++) {
      const treatment = i % 2, j = Math.floor(i / 2), prob = treatment ? p1 : p0;
      out.push({ study, treatment, event: j < Math.round(prob * 20) ? 1 : 0, time: 1 + i });
    }
  });
  return out;
}
const PLAIN = ['A', 'B', 'C', 'D'];
const AWKWARD = ['O"Brien \\ trial', 'Zürich\nsite 2', "50% 'quoted' β", 'D'];
const DATA = { survival: survRows, continuous: contRows, binary: binRows };

function analysed(type, names, include) {
  const p = page();
  p.run('confirm = function () { return true; }');
  const r = p.analyse(DATA[type](names), type);
  assert.ok(r.results && r.results.pooled, type + ' analysis ran: ' + JSON.stringify(r.notes));
  const box = p.document.getElementById('rValidationIncludeIPD');
  if (box && include !== undefined) box.checked = include;
  return { p, s: String(p.run('ipdBuildRValidationScript()')), studies: p.run('APP.results.studies') };
}

test('E7 IPD: the R Code panel has the checkbox, visible and checked by default', () => {
  // static HTML (the test loader's DOM is a stub): the checkbox sits in #helpTab-rcode before the script, with its label
  const html = fs.readFileSync(PAGE, 'utf8');
  const a = html.indexOf('id="helpTab-rcode"'), b = html.indexOf('id="rValidationCode"');
  assert.ok(a > 0 && b > a, 'R Code panel and its script block present');
  const panel = html.slice(a, b);
  const input = panel.match(/<input\b[^>]*\bid="rValidationIncludeIPD"[^>]*>/);
  assert.ok(input, '#rValidationIncludeIPD in the R Code panel, above the script');
  assert.match(input[0], /type="checkbox"/);
  assert.match(input[0], /\schecked(\s|>|=)/, 'checked by default');
  const label = panel.match(/<label\b[^>]*for="rValidationIncludeIPD"[^>]*>([\s\S]*?)<\/label>/);
  assert.ok(label, 'the checkbox has a label');
  assert.equal(label[1].replace(/<[^>]*>/g, '').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ').trim(), LABEL);
  assert.doesNotMatch(input[0] + label[0], /display:\s*none|visibility:\s*hidden|\shidden(\s|>|=)/, 'not hidden');
  // the page reads it: unchecked gives the pooling-only script
  const p = page();
  assert.equal(p.document.getElementById('rValidationIncludeIPD').checked, true, 'the page sees it checked');
});

for (const type of ['survival', 'continuous', 'binary']) {
  test(`E7 IPD (${type}): checked, the script says at the top it holds patient-level data and embeds it`, () => {
    const { s, studies } = analysed(type, PLAIN, true);
    const head = s.split('\n').slice(0, 8).join('\n');
    assert.match(head, /patient-level data/i, 'warning comment at the top');
    assert.match(head, /^#.*shar/im, 'says where it may be shared');
    assert.match(s, /ipd\s*<-\s*data\.frame\(/, 'patient rows embedded');
    assert.equal(studies.length, 4);
    if (type === 'survival') {
      assert.match(s, /coxph\(Surv\(/);
      assert.doesNotMatch(s, /Cox fit failed/, 'no study used the log-rank fallback, and the script must not say so');
    }
  });
  test(`E7 IPD (${type}): unchecked, the script holds no patient-level data`, () => {
    const { s } = analysed(type, PLAIN, false);
    assert.doesNotMatch(s, /patient-level data/i);
    assert.doesNotMatch(s, /ipd\s*<-|coxph|library\(survival\)/);
    assert.match(s, /cmp\("Analysis pooled"/, 'the pooling check is still there');
  });
}

const RSCRIPT = process.env.RSCRIPT || 'Rscript';
const probe = spawnSync(RSCRIPT, ['-e', 'cat(requireNamespace("metafor", quietly = TRUE) && requireNamespace("survival", quietly = TRUE))'], { encoding: 'utf8', timeout: 300000 });
const R_SKIP = probe.status === 0 && /TRUE/.test(probe.stdout || '') ? false : 'Rscript with metafor and survival not available';
function runR(s) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'e7ipd-')), 'help_r_code.R');
  fs.writeFileSync(f, s);
  const out = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 600000 });
  const txt = (out.stdout || '') + (out.stderr || '');
  return { status: out.status, txt, lines: txt.split(/\r?\n/).filter(l => /\b(MATCH|MISMATCH)\s*$/.test(l)) };
}
// replace element i (0-based) of the numeric vector assigned to `name` on its own line
function tamperVec(s, name, i, f) {
  const re = new RegExp('(^|\\n)(' + name + ' <- c\\()([^)]*)(\\))');
  const m = s.match(re);
  assert.ok(m, 'script assigns ' + name);
  const v = m[3].split(', ');
  v[i] = f(Number(v[i])).toPrecision(17);
  return s.replace(re, (a, b, c, d, e) => b + c + v.join(', ') + e);
}

for (const type of ['survival', 'continuous', 'binary'])
  for (const names of [PLAIN, AWKWARD]) {
    const tag = names === PLAIN ? 'plain labels' : 'labels with quotes, backslash, newline, non-ASCII';
    test(`E7 IPD (${type}, ${tag}): R recomputes every study's estimate and SE; all MATCH, exit 0`, { skip: R_SKIP }, () => {
      const { s, studies } = analysed(type, names, true);
      const r = runR(s);
      assert.deepEqual(r.lines.filter(l => /MISMATCH\s*$/.test(l)), [], 'mismatches\n' + r.txt.slice(-3000));
      assert.equal(r.status, 0, r.txt.slice(-3000));
      const per = r.lines.filter(l => /^Study /.test(l));
      assert.equal(per.length, 2 * studies.length, 'an estimate and an SE line per study\n' + r.lines.join('\n'));
      // the labels reach R unchanged (byte for byte, UTF-8)
      const def = s.match(/^ipd_study <- c\(.*\)$/m);
      assert.ok(def, 'ipd_study defined on one line');
      const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'e7lab-')), 'labels.R');
      fs.writeFileSync(f, def[0] + '\ncat(paste(sapply(ipd_study, function(x) paste(as.integer(charToRaw(enc2utf8(x))), collapse = ".")), collapse = "|"))\n');
      const lab = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 300000 });
      assert.equal(lab.stdout, names.map(n => [...Buffer.from(n, 'utf8')].join('.')).join('|'), lab.stderr);
    });
  }

for (const type of ['survival', 'continuous', 'binary'])
  test(`E7 IPD (${type}): a corrupted page per-study estimate or SE is a MISMATCH, exit 1`, { skip: R_SKIP }, () => {
    const { s } = analysed(type, PLAIN, true);
    const badY = runR(tamperVec(s, 'cur_yi', 1, v => v + 0.01));
    assert.ok(badY.lines.some(l => /^Study B .*estimate.*MISMATCH\s*$/.test(l)), 'study B estimate MISMATCH\n' + badY.lines.join('\n'));
    assert.equal(badY.status, 1);
    const badSE = runR(tamperVec(s, 'cur_sei', 2, v => v * 1.001));
    assert.ok(badSE.lines.some(l => /^Study C .*SE.*MISMATCH\s*$/.test(l)), 'study C SE MISMATCH\n' + badSE.lines.join('\n'));
    assert.ok(!badSE.lines.some(l => /^Analysis/.test(l) && /MISMATCH\s*$/.test(l)), 'the pooling still MATCHes');
    assert.equal(badSE.status, 1);
  });

test('E7 IPD (survival): a study with no events in one arm has no finite Cox estimate; R says so, and the check is INCOMPLETE (exit 2), not a pass', { skip: R_SKIP }, () => {
  const p = page();
  p.run('confirm = function () { return true; }');
  // study D: 16 controls (11 events), 4 treated, none with an event (the page reports a finite number with a huge SE)
  const rows = survRows(['A', 'B', 'C']);
  for (let i = 0; i < 16; i++) rows.push({ study: 'D', treatment: 0, time: 1 + i * 1.3, event: i < 11 ? 1 : 0 });
  for (let i = 0; i < 4; i++) rows.push({ study: 'D', treatment: 1, time: 20 + i, event: 0 });
  const res = p.analyse(rows, 'survival').results;
  assert.ok(res && res.pooled, 'analysis ran');
  const s = String(p.run('ipdBuildRValidationScript()'));
  const r = runR(s);
  assert.equal(r.status, 2, r.txt.slice(-3000));
  assert.match(r.txt, /^INCOMPLETE: 1 study/m);
  assert.match(r.txt, /^Study D log HR .*no finite Cox estimate/m);
  const per = r.lines.filter(l => /^Study /.test(l));
  assert.equal(per.length, 2 * 3, 'estimate and SE compared for the 3 other studies\n' + r.lines.join('\n'));
  assert.ok(!per.some(l => /^Study D /.test(l)), 'study D not compared');
});
