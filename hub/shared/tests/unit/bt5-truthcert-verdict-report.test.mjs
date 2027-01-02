// Truthcert1 and Pairwise Pro: the verdict in the generated report and in the YAML export.
//  report: "Active Triggers: [object Object], ..." and "0 passed, 0 failed out of 12 checks" for every dataset (it looked for
//          status "pass"/"fail", the ledger says green/amber/red/na); Pairwise Pro also wrote "Overall Certainty: Not assessed"
//          next to a rated GRADE card;
//  YAML:   Truthcert1 wrote `severity:5` and `-trigger:"..."`, which is not a YAML mapping: no reader could load the file.
// The engine scripts of both pages are run whole. TC_ROOT points the test at another checkout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.TC_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const any = () => new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === 'then' ? undefined
    : k === Symbol.iterator ? function* () {} : any(),
  apply: () => any(), construct: () => any(), set: () => true,
});
const exported = {};
function engine(code) {
  const c = vm.createContext({
    console: { log() {}, warn() {}, info() {}, error() {}, debug() {} }, Math, JSON, isFinite, isNaN, parseFloat, parseInt, Number,
    String, Array, Object, Date, Map, Set, Float64Array, Symbol, Promise, Error, RegExp, setTimeout() {}, clearTimeout() {},
    setInterval() {}, requestAnimationFrame() {}, document: new Proxy({}, { get: (t, k) => k === 'createElement' ? () => ({ click() {}, style: {}, set textContent(v) { this.innerHTML = String(v); } }) : any() }), localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: { userAgent: 'node' }, location: { href: '', search: '', hash: '' }, performance: { now: () => 0 }, Plotly: any(),
    Blob: function (parts) { this.text = parts.join(''); }, URL: { createObjectURL: b => { exported.text = b.text; return ''; } },
    alert() {}, confirm: () => true, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {},
  });
  c.window = c; c.self = c; c.globalThis = c;
  for (const f of ['upper-tail.js', 'ma-core.js', 'heterogeneity-ci.js', 'stats-qt.js']) vm.runInContext(read('shared/' + f), c, { filename: f });
  vm.runInContext(code, c);
  return n => vm.runInContext(n, c);
}
const PAGES = {
  Truthcert1: () => engine(read('Truthcert1/app.min.js')),
  'Pairwise Pro': () => engine([...read('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html').matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]).find(s => s.includes('function selectSmallStudyTest('))),
};
const VERDICT = {
  verdict: { verdict: 'UNCERTAIN', tier: 'D', severity: { total: 2, triggers: [{ trigger: 'PI crosses null', points: 1 }, { trigger: 'OIS not met', points: 1 }] } },
  threatLedger: [['Evidence Base', 'green', '6 studies'], ['Heterogeneity', 'red', 'I2=85%'], ['OIS Status', 'amber', '4% of "required"'],
    ['RoB Sensitivity', 'na', 'Not assessed'], ['Breakdown', 'green', '33% to flip']].map(([name, status, detail]) => ({ name, status, detail })),
  grade: { certainty: 'Low', totalDowngrades: 2, domains: {} },
};
for (const [name, load] of Object.entries(PAGES)) {
  const g = load();
  Object.assign(g('AppState'), { verdict: VERDICT.verdict, threatLedger: VERDICT.threatLedger, grade: VERDICT.grade, truthcert: VERDICT });

  test(`${name}: the report counts the ledger rows and names the triggers`, () => {
    const t = g('generateVerdictReportSection')().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.doesNotMatch(t, /\[object Object\]|undefined/);
    assert.match(t, /PI crosses null \(1\), OIS not met \(1\)/);
    assert.match(t, /2 passed, 1 with a warning, 1 failed, 1 not assessed, out of 5 checks/);
    assert.match(t, /Heterogeneity \(failed\): I2=85% OIS Status \(warning\): 4% of/);
    assert.match(t, /Overall Certainty: ?\s*Low/);
  });

  test(`${name}: the YAML export has "key: value" lines`, () => {
    g('exportVerdictYAML')();
    const lines = exported.text.split('\n').filter(l => l.trim() && !l.startsWith('#'));
    for (const l of lines) assert.match(l, /^( *- | *)[a-z_]+:( .+)?$/, l);
    assert.ok(lines.includes('  severity: 2') && lines.includes('  - trigger: "PI crosses null"'));
  });
}
