// V22_SCALE_NOTE.md: runs each Pairwise Pro build's LIVE formatEffect on the log-scale values of
// tests/v22_scale_r.json (R 4.6.0 / metafor) and prints the formatted strings as JSON.
// "Live" = the LAST top-level declaration of formatEffect in the file: in a classic script, a later function
// declaration of the same name replaces the earlier one for every caller (hoisting), so the last one is what the page
// runs. When a build has more than one declaration, the count is reported under `n_decls`.
//
// PLANT=S1|S2|S3 applies a pre-registered mutation to the extracted source of the build named in PLANT_BUILD:
//   S1 remove the back-transform of the ratio branch (Math.exp(v).toFixed(3) -> v.toFixed(3));
//   S2 re-append the shadowing helper that v2_2 shipped before this fix (the original defect, verbatim);
//   S3 sign-flip the back-transform (Math.exp(v) -> Math.exp(-v)).
// The output then carries `plant_applied`, so a test can refuse a no-op mutation.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');
const BUILDS = ['app.js', 'app.min.js', 'TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html',
  'TruthCert-PairwisePro-v1.0-min.html', 'TruthCert-PairwisePro-v1.0-optimized.html', 'pairwise-pro-v2_2_evalue (5).html'];
const R = JSON.parse(fs.readFileSync(path.join(__dirname, 'v22_scale_r.json'), 'utf8'));

// The helper v2_2 carried at the end of its report-writer section before this fix (verbatim).
const SHADOW = `function formatEffect(value, measure) {
      if (measure === 'RD') {
        return (value * 100).toFixed(1) + '%';
      }
      return value.toFixed(2);
    }`;

function endOf(t, i) {
  const j = t.indexOf('{', t.indexOf(')', i));
  let d = 0, q = null;
  for (let k = j; k < t.length; k++) {
    const c = t[k];
    if (q) { if (c === '\\') { k++; continue; } if (c === q) q = null; continue; }
    if (c === '/' && t[k + 1] === '/') { k = t.indexOf('\n', k); if (k < 0) return -1; continue; }
    if (c === '/' && t[k + 1] === '*') { k = t.indexOf('*/', k + 2) + 1; if (k <= 0) return -1; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) return k + 1; }
  }
  return -1;
}

function decls(t, name) {
  const re = new RegExp('(?<![\\w$.])function ' + name + '\\s*\\(', 'g');
  const out = [];
  for (const m of t.matchAll(re)) {
    const e = endOf(t, m.index);
    if (e < 0) continue;
    const s = t.slice(m.index, e);
    try { new vm.Script(s); out.push(s); } catch (_) { /* embedded in a string; not a declaration */ }
  }
  return out;
}

const PLANTS = {
  S1: (all) => { const l = all[all.length - 1]; const m = l.replace(/Math\.exp\((\w+)\)\.toFixed\(3\)/, '$1.toFixed(3)');
    return m === l ? null : [...all.slice(0, -1), m]; },
  S2: (all) => [...all, SHADOW],
  S3: (all) => { const l = all[all.length - 1]; const m = l.replace(/Math\.exp\((\w+)\)\.toFixed\(3\)/, 'Math.exp(-$1).toFixed(3)');
    return m === l ? null : [...all.slice(0, -1), m]; }
};

function run(build) {
  const text = fs.readFileSync(path.join(root, build), 'utf8');
  let all = decls(text, 'formatEffect');
  if (!all.length) throw new Error('formatEffect not found');
  const res = { n_decls: all.length };
  if (process.env.PLANT && process.env.PLANT_BUILD === build) {
    const m = PLANTS[process.env.PLANT](all);
    res.plant_applied = m !== null;
    if (m) all = m;
  }
  const ctx = vm.createContext({ Math, Number, isFinite, isNaN });
  // Declarations evaluated in file order in one script: the last one wins, as on the page.
  vm.runInContext(all.join('\n') + '\nthis.__fe = formatEffect;', ctx, { filename: build });
  const fe = ctx.__fe;
  res.fits = R.fits.map(f => {
    const log = (x) => Math.log(x);
    const show = (m) => ({
      measure: m,
      est: fe(f.log.theta, m),
      ci: [fe(log(f.ci_lb), m), fe(log(f.ci_ub), m)],
      pi: [fe(log(f.pi_lb), m), fe(log(f.pi_ub), m)],
      study_est: f.study_est.map(x => fe(log(x), m)),
      study_ci_lb: f.study_ci_lb.map(x => fe(log(x), m)),
      study_ci_ub: f.study_ci_ub.map(x => fe(log(x), m))
    });
    // the dataset's own measure, plus HR (same back-transform branch, displayed for time-to-event input)
    return { dataset: f.dataset, method: f.method, shown: [show(f.measure), show('HR')] };
  });
  return res;
}

const out = {};
for (const b of (process.env.ONLY ? [process.env.ONLY] : BUILDS)) {
  try { out[b] = run(b); } catch (e) { out[b] = { error: String(e && e.message || e) }; }
}
process.stdout.write(JSON.stringify(out));
