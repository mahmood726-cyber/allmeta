import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const ROOT = path.join(REPO, 'Pairwiseai');
const P = 'TruthCert-PairwisePro-v1.0-', E = 'e156-submission/assets/';
const BUILDS = ['app.js', 'app.min.js', `${P}bundle.html`, `${P}dist.html`, `${P}min.html`,
  `${E}Main screen.html`, `${E}${P}bundle.html`, `${E}${P}dist.html`, `${E}${P}min.html`,
  'pairwise-pro-v2_2_evalue (5).html', `${P}optimized.html`,
  `${E}pairwise-pro-v2_2_evalue (5).html`, `${E}${P}optimized.html`];

function group(source, start) {
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error('Unclosed group');
}
function fn(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `Missing ${name}`);
  const open = source.indexOf('{', start);
  return source.slice(start, open) + group(source, open);
}
const canonical = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
// Read the shipped six-row demo, rather than substituting the different 13-row dat.bcg.
const demoStart = canonical.indexOf('BCG:', canonical.indexOf('const DEMO_DATASETS'));
assert.ok(demoStart >= 0);
const studies = vm.runInNewContext(`(${group(canonical, canonical.indexOf('{', demoStart))})`).studies;
const demo = {
  yi: studies.map(s => Math.log(s.events_t * (s.n_c - s.events_c) / ((s.n_t - s.events_t) * s.events_c))),
  vi: studies.map(s => 1 / s.events_t + 1 / (s.n_t - s.events_t) + 1 / s.events_c + 1 / (s.n_c - s.events_c)),
  x: studies.map(s => s.n_t + s.n_c),
};
// Synthetic regression fixture checks positive R2 and the zero residual-tau2 boundary.
const explained = { yi: [-1, -.6, -.1, .4, .8, 1.2], vi: [.02, .1, .03, .2, .04, .07], x: [1, 2, 3, 4, 5, 6] };
const cases = { demo, explained };
// Synthetic CSV from review #906: both arms have N=100 in every study.
const constantStudies = [[10, 20], [15, 25], [30, 35], [40, 20], [50, 40], [60, 30]]
  .map(([events_t, events_c]) => ({ events_t, events_c, n_t: 100, n_c: 100 }));
const constant = {
  yi: constantStudies.map(s => Math.log(s.events_t * (s.n_c - s.events_c) / ((s.n_t - s.events_t) * s.events_c))),
  vi: constantStudies.map(s => 1 / s.events_t + 1 / (s.n_t - s.events_t) + 1 / s.events_c + 1 / (s.n_c - s.events_c)),
  x: constantStudies.map(s => s.n_t + s.n_c),
};
const scratch = path.join(REPO, '.codex-scratch');
fs.mkdirSync(scratch, { recursive: true });
const rVector = values => `c(${values.join(',')})`;
const rScript = path.join(scratch, '906-full-metareg-reference.R');
fs.writeFileSync(rScript, `suppressPackageStartupMessages(library(metafor))
options(digits=17)
${Object.entries(cases).map(([name, data]) => `local({
  yi <- ${rVector(data.yi)}; vi <- ${rVector(data.vi)}; x <- ${rVector(data.x)}
  fit <- rma(yi, vi, mods=~x, method="DL", test="adhoc")
  cat("${name}", fit$tau2, fit$R2, coef(fit)[1], coef(fit)[2], fit$se[2],
      fit$pval[2], fit$ci.lb[2], fit$ci.ub[2], fit$QE, fit$QEp, fit$I2, "\\n")
})`).join('\n')}`);
const out = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', rScript], { encoding: 'utf8', timeout: 60000 });
assert.equal(out.status, 0, out.stderr || String(out.error));
const keys = ['tau2_residual', 'R2', 'intercept', 'slope', 'se_slope', 'p_value', 'ci_lower', 'ci_upper', 'Q_E', 'p_residual', 'I2_residual'];
const reference = Object.fromEntries(out.stdout.trim().split(/\r?\n/).map(line => {
  const [name, ...values] = line.trim().split(/\s+/);
  return [name, Object.fromEntries(keys.map((key, i) => [key, Number(values[i])]))];
}));
function page(build) {
  const source = fs.readFileSync(path.join(ROOT, build), 'utf8');
  const c = vm.createContext({ Math, isFinite, sum: xs => xs.reduce((a, b) => a + b, 0),
    event: null, setTimeout: callback => callback(), AppState: { settings: { tau2Method: 'DL' } },
    console, alert: message => assert.fail(message), showToast() {},
    calculateTau2_CI_QProfile() {}, leaveOneOut() {}, baujatPlotData() {}, calculateCV_I2() {},
    veveaHedgesSelection() {}, petPeese() {}, trimAndFill() {}, subgroupAnalysis() {},
    renderAnalysisPanel() {}, renderHeterogeneityPanel() {}, renderBiasPanel() {}, safeRender() {},
  });
  c.window = c;
  for (const name of ['upper-tail.js', 'stats-qt.js'])
    vm.runInContext(fs.readFileSync(path.join(REPO, 'shared', name), 'utf8'), c);
  const names = ['estimateTau2_DL', 'metaRegression'];
  if (source.includes('function runFullAnalysis(')) names.push('runFullAnalysis');
  vm.runInContext(names.map(name => fn(source, name)).join('\n'), c);
  c.estimateTau2 = (yi, vi) => c.estimateTau2_DL(yi, vi);
  c.qt = (p, df) => c.AlmStats.qt(p, df);
  return c;
}
function matches(actual, expected) {
  assert.equal(actual.available, true);
  for (const key of keys) {
    const tolerance = 1e-8 * Math.max(1e-4, Math.abs(expected[key]));
    assert.ok(Math.abs(actual[key] - expected[key]) <= tolerance,
      `${key}: ${actual[key]} != metafor ${expected[key]}`);
  }
}
for (const build of BUILDS) {
  test(`Full Analysis refuses constant sample sizes: ${build}`, () => {
    const c = page(build);
    c.AppState.results = { ...constant, studies: constantStudies, tau2: c.estimateTau2_DL(constant.yi, constant.vi).tau2 };
    let result;
    if (c.runFullAnalysis) {
      c.runFullAnalysis();
      assert.equal(c.AppState.results.fullAnalysisComplete, true);
      result = c.AppState.results.metareg;
    } else {
      result = c.metaRegression(constant.yi, constant.vi, constant.x, 'Sample Size', 'DL');
    }
    assert.equal(result.available, false, JSON.stringify(result));
    assert.match(result.warning, /Covariate must vary between studies/);
    assert.equal(result.covariate, 'Sample Size');
    for (const key of keys) assert.equal(result[key], undefined, `${key} must not be reported`);
  });
  test(`Full Analysis refuses constant moderators after filtering: ${build}`, () => {
    const c = page(build);
    const result = c.metaRegression([0, ...constant.yi], [1, ...constant.vi],
      [NaN, ...constant.x], 'Filtered moderator', 'DL');
    assert.equal(result.available, false, JSON.stringify(result));
    assert.match(result.warning, /Covariate must vary between studies/);
    assert.equal(result.covariate, 'Filtered moderator');
    for (const key of keys) assert.equal(result[key], undefined, `${key} must not be reported`);
  });
  test(`Full Analysis BCG sample-size regression vs metafor: ${build}`, () => {
    const c = page(build);
    c.AppState.results = { ...demo, studies, tau2: c.estimateTau2_DL(demo.yi, demo.vi).tau2 };
    if (c.runFullAnalysis) {
      c.runFullAnalysis();
      assert.equal(c.AppState.results.fullAnalysisComplete, true);
      matches(c.AppState.results.metareg, reference.demo);
    } else {
      // Older pages call this engine directly from their main analysis handler.
      matches(c.metaRegression(demo.yi, demo.vi, demo.x, 'Sample Size', 'DL'), reference.demo);
    }
  });
  test(`Full Analysis explained heterogeneity vs metafor: ${build}`, () => {
    const c = page(build);
    matches(c.metaRegression(explained.yi, explained.vi, explained.x, 'Synthetic moderator', 'DL'), reference.explained);
  });
}
