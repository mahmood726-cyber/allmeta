// Carried from #906 and limited to the page the hub links to (the bundle). Left out: the older copies, and the cases where
// this branch already has its own fix (Python export, meta-regression, CR2 card, power card).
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
const BUILDS = [`${P}bundle.html`];

// Same named-function extraction as b12-pairwiseai-review.test.mjs.
function fn(source, name) {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) return '';
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`Unclosed function ${name}`);
}

function page(build) {
  const source = fs.readFileSync(path.join(ROOT, build), 'utf8');
  const ctx = vm.createContext({ Math, isFinite, AppState: { settings: { dataType: 'binary' } },
    sum: xs => xs.reduce((a, b) => a + b, 0) });
  vm.runInContext(fs.readFileSync(path.join(REPO, 'shared/upper-tail.js'), 'utf8'), ctx);
  vm.runInContext(['lgamma', 'betainc', 'regularizedBeta', 'pt', 'petersTest', 'pwPeters',
    'generateRCodeForestOptions', 'rExportBackTransform', 'isRatioBasedMeasure'].map(n => fn(source, n)).join('\n'), ctx);
  return ctx;
}

// Synthetic reproducer from the review: equal arm risks, varying N, exactly zero log ORs.
const NULL_OR = [100, 200, 300].map(n => ({ events_t: n / 2, n_t: n, events_c: n / 2, n_c: n,
  yi: 0, vi: 8 / n, sei: Math.sqrt(8 / n) }));

for (const build of BUILDS) test(`undefined Peters regression refuses: ${build}`, () => {
  const c = page(build);
  const raw = c.petersTest(NULL_OR);
  const shown = c.pwPeters ? c.pwPeters(NULL_OR) : raw;
  assert.equal(shown.p_value ?? raw.p, undefined, 'An unavailable test must not expose a p-value');
  assert.notEqual(raw.ok, true, 'The engine must refuse, not mark nonfinite inference successful');
  assert.match(shown.interpretation ?? raw.reason, /Not computed:.*(variance|nonfinite)/i);
  assert.doesNotMatch(shown.interpretation ?? raw.reason, /No significant/);
  // Also refuse arithmetic overflow, rather than mistaking NaN for a negative finding.
  const overflow = c.petersTest(NULL_OR.map((s, i) => ({ ...s, yi: i * 1e308 })));
  assert.equal(overflow.p_value ?? overflow.p, undefined);
  assert.notEqual(overflow.ok, true);
});

