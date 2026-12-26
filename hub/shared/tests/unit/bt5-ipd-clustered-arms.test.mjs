// IPD-Meta-Pro Clustered IPD: arms written as words give the same answer as arms coded 0/1, and agree with R.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
const call = (code, data) => { p.sandbox.__d = data; return JSON.parse(p.run(`JSON.stringify(${code})`)); };

const rows = words => [0, 1, 2, 3, 4].flatMap(s => Array.from({ length: 30 }, (_, i) => {
  const t = i % 2;
  return { study: 'T' + s, arm: words ? (t ? 'Treatment' : 'Control') : t, y: Number((10 + s - 1.5 * t + 0.4 * s * t + 2 * Math.sin(i * (s + 1.3))).toFixed(3)) };
}));
const run = (data, method) => {
  const made = { ipdOutcomeVar: { value: 'y' }, ipdTreatmentVar: { value: 'arm' }, ipdClusterVar: { value: 'study' }, ipdMethod: { value: method }, outcomeType: { value: 'continuous' } };
  const get = p.document.getElementById;
  p.document.getElementById = id => made[id] ||= { value: '', innerHTML: '', textContent: '', style: {}, getContext: () => null };
  try { call('(APP.data = APP.currentData = __d, 1)', data); try { p.run('runClusteredIPDAnalysis()'); } catch (e) { /* plots need a real canvas */ } } finally { p.document.getElementById = get; }
  const text = String(made.clusteredIPDResults?.innerHTML).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  const m = text.match(/Treatment Effect (\S+).*?SE: (\S+)/);
  return m ? [Number(m[1]), Number(m[2])] : text;
};

// R: metafor::rma REML on the mean differences; lm with cluster-robust variance times G/(G-1) * (n-1)/(n-2)
const R = { 'two-stage-REML': [-0.9021, 0.3127], gee: [-0.8957, 0.3111], sandwich: [-0.8957, 0.3111] };
for (const [method, [b, se]] of Object.entries(R)) test(`${method}: words and 0/1 agree with R`, () => {
  for (const words of [false, true]) {
    const got = run(rows(words), method);
    assert.ok(Array.isArray(got), String(got).slice(0, 200));
    assert.ok(Math.abs(got[0] - b) < 1e-3 && Math.abs(got[1] - se) < 2e-3, `${words ? 'words' : '0/1'}: ${got}, R gives ${b}, ${se}`);
  }
});

test('labels that do not tell the arms apart give a message, not NaN', () => {
  const got = run(rows(true).map(r => ({ ...r, arm: r.arm === 'Control' ? 'Red' : 'Blue' })), 'gee');
  assert.match(String(got), /ambiguous/);
});

test('arms that are true and false, as Excel files give them, count as 1 and 0', () => {
  for (const method of ['two-stage-REML', 'gee']) assert.deepEqual(run(rows(false).map(r => ({ ...r, arm: r.arm === 1 })), method), run(rows(false), method), method);
});
