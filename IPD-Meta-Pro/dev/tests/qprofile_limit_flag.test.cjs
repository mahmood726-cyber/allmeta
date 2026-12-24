'use strict';
// When a Q-profile limit for tau^2 is not a root but the end of the search range [0, max(100, 10 tau^2)],
// the page must say so. metafor does: confint(rma(yi, vi)) prints the upper limit as ">100.0000".
// Without a flag the reader takes the end of the search range for a 95% limit that is really much larger.
//   node dev/tests/qprofile_limit_flag.test.cjs [path/to/ipd-meta-pro.html]
// The numbers themselves are not changed by this requirement (qprofile_all.test.cjs keeps pinning them).
// Cases:
//   two studies  yi = 0.1, 0.9  vi = 0.04, 0.09  tau^2 0.255: the upper limit is the search limit 100
//     (the root of Q(tau^2) = qchisq(0.025, 1) is 325.78)
//   three studies in units 1000 times larger, tau^2 = 72052.5: the upper limit is 10 tau^2 = 720525.5
//     (the root is 6.546e6)
//   BCG vaccine trials (13 studies): both limits are roots, nothing may be flagged
const path = require('node:path');
const { loadPage } = require('./p60_page_loader.cjs');
const pageFile = process.argv[2] || path.join(__dirname, '..', '..', 'ipd-meta-pro.html');
const { run, document } = loadPage(pageFile);
let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  [' + detail + ']' : '')); };
const J = JSON.stringify;
const val = e => { try { return JSON.parse(run('JSON.stringify(' + e + ')')); } catch (err) { return { THROW: err.message }; } };

const BCG_Y = [-0.8893113339202054, -1.5853886572014306, -1.3480731482996933, -1.4415511900213054, -0.21754732221129558, -0.786115585818864, -1.6208982235983918, 0.011952333523840508, -0.4694176487381494, -1.3713448034727844, -0.3393588283383906, 0.44591340057137874, -0.017313948216879815];
const BCG_V = [0.32558476500396133, 0.19458112139814385, 0.4153679653679654, 0.020010031902247573, 0.05121017216963086, 0.0069056184559087574, 0.22301724757231517, 0.0039615792978177295, 0.056434210463248966, 0.07302479361302891, 0.01241221397155972, 0.5325058452001528, 0.0714046596839863];
const CASES = [
  { name: 'two studies', yi: [0.1, 0.9], vi: [0.04, 0.09], tau2: 0.255, upper: 100, capped: true },
  { name: 'three studies, large units', yi: [100, 900, 350], vi: [40000, 90000, 20000], tau2: 72052.54628072197, upper: 720525.4628072197, capped: true },
  { name: 'BCG', yi: BCG_Y, vi: BCG_V, tau2: 0.3132432581364877, capped: false }
];
for (const c of CASES) {
  const a = val('I2ConfidenceIntervals.qProfile(NaN,' + (c.yi.length - 1) + ',' + c.tau2 + ',' + J(c.vi) + ',0.05,' + J(c.yi) + ')') || {};
  if (c.capped) check(c.name + ': upper limit is still the search limit', Math.abs(a.tau2_upper - c.upper) <= 1e-9 * c.upper, 'page ' + a.tau2_upper + ' search limit ' + c.upper);
  check(c.name + ': I2ConfidenceIntervals.qProfile flags the upper limit ' + (c.capped ? '' : 'only when capped'), a.tau2_upper_at_limit === c.capped, 'tau2_upper_at_limit = ' + a.tau2_upper_at_limit);
  check(c.name + ': lower limit not flagged', a.tau2_lower_at_limit === false, 'tau2_lower_at_limit = ' + a.tau2_lower_at_limit);

  const b = val('qProfilePanelValues(' + J(c.yi) + ',' + J(c.vi) + ',' + c.tau2 + ',0.05)') || {};
  check(c.name + ': qProfilePanelValues carries the flag', b.tau2UpperAtLimit === c.capped, 'tau2UpperAtLimit = ' + b.tau2UpperAtLimit);

  run('APP.results = { studies: ' + J(c.yi.map((y, i) => ({ effect: y, variance: c.vi[i] }))) + ', pooled: { tau2: ' + c.tau2 + ' } }; APP.config.confLevel = 0.95; computeQProfile();');
  const html = String(document.getElementById('qProfileContent').innerHTML || '');
  const cells = (html.match(/\[[^\]]*\]/g) || []).slice(0, 3).join(' ');
  if (c.capped) {
    check(c.name + ': the panel marks the upper limit with ">"', html.includes(', &gt;' + a.tau2_upper.toFixed(4) + ']') || html.includes(', >' + a.tau2_upper.toFixed(4) + ']'), 'panel has ' + cells);
    check(c.name + ': the panel explains the mark', /search (range|limit)/i.test(html), 'no explanation found');
  } else {
    check(c.name + ': the panel has no ">" mark', !/, (&gt;|>)\d/.test(html) && !/search (range|limit)/i.test(html), 'panel has ' + cells);
  }

  const d = val('BeyondR40._qProfileTau2CI(' + J(c.yi.map((y, i) => ({ yi: y, vi: c.vi[i] }))) + ',' + c.tau2 + ',0.05)') || {};
  check(c.name + ': BeyondR40._qProfileTau2CI carries the flag', d.upperAtLimit === c.capped, 'upperAtLimit = ' + d.upperAtLimit);
}
console.log(passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
