// mixmeta 1.2.2 bug-bench, fault class H (a degenerate fit shown as an ordinary result: register rows 14, 15).
// shared/everything-model.js showed tau2 = 0 with no message when the data cannot bear on the between-study
// variance: one study, or as many fitted means as rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const E = require(path.join(root, 'shared/everything-model.js'));
const html = readFileSync(path.join(root, 'everything-model/index.html'), 'utf8');
const rows = (t) => t.trim().split('\n').slice(1).filter((l) => l.trim()).map((l) => { const c = l.split(','); return { study: c[0], time: c[1], outcome: c[2], yi: +c[3], vi: +c[4], rob: (c[5] || '').trim() }; });

test('one study with four rows: tau2 = 0 is flagged as not estimable', () => {
  const r = E.fit(rows('study,time,outcome,yi,vi,rob\nS1,2020,primary,-0.30,0.010,low\nS1,2020,secondary,-0.20,0.012,low\nS1,2021,primary,-0.35,0.010,low\nS1,2021,secondary,0.10,0.012,low'), {});
  assert.equal(r.ok, true); assert.equal(r.studies.length, 1);
  assert.match(String(r.warning), /One study: the between-study variance cannot be estimated/);
});

test('two studies, two outcomes, two rows (as many means as rows): flagged', () => {
  const r = E.fit(rows('study,time,outcome,yi,vi,rob\nS1,2020,primary,-0.30,0.010,low\nS2,2020,secondary,1.4,0.0225,low'), {});
  assert.equal(r.ok, true);
  assert.match(String(r.warning), /as many outcome and time effects \(2\) as rows \(2\)/);
});

test('three studies on one outcome: no warning, tau2 estimated as before', () => {
  const r = E.fit(rows('study,time,outcome,yi,vi,rob\nS1,2020,primary,-0.30,0.010,low\nS2,2020,primary,1.4,0.0225,low\nS3,2020,primary,0.4,0.02,low'), {});
  assert.equal(r.warning, null);
  assert.ok(Math.abs(r.tau2_delta - 0.47018717985288233) < 1e-9, 'tau2 ' + r.tau2_delta);
});

test('page default example: no warning; the page shows a warning for both model choices', () => {
  const m = html.match(/<textarea id="src"[^>]*>([\s\S]*?)<\/textarea>/);
  assert.ok(m, 'default data not found');
  const r = E.fit(rows(m[1]), {});
  assert.equal(r.ok, true); assert.equal(r.warning, null);
  assert.ok(/if \(r\.warning\) document/.test(html), 'the page shows the warning only for the outcome-specific model');
});

// Second review (review-b): the two rules above are special cases. Whenever the outcome and time effects can reproduce
// every study's own level (each study has its own outcome, or its own time), the maximum-likelihood tau2 is 0 whatever
// the data, also with more rows than means. These inputs gave tau2 = 0 with no warning.
const H = 'study,time,outcome,yi,vi,rob\n';
test('each study has its own time (6 rows, 4 means; study levels -0.2, 1.45, -2.95): tau2 = 0 is flagged', () => {
  const r = E.fit(rows(H + 'S1,2020,primary,-0.30,0.010,low\nS1,2020,secondary,-0.10,0.010,low\nS2,2021,primary,1.5,0.010,low\nS2,2021,secondary,1.4,0.02,low\nS3,2022,primary,-2.9,0.02,low\nS3,2022,secondary,-3.0,0.02,low'), {});
  assert.equal(r.ok, true); assert.equal(r.tau2_delta, 0);
  assert.match(String(r.warning), /reproduce every study's own level exactly/);
  assert.match(String(r.warning), /between-study variance cannot be estimated/);
});

test('each study has its own outcome (6 rows, 4 means): tau2 = 0 is flagged', () => {
  const r = E.fit(rows(H + 'S1,2020,primary,-0.30,0.010,low\nS1,2021,primary,-0.10,0.010,low\nS1,2022,primary,-0.50,0.010,low\nS2,2020,secondary,1.4,0.02,low\nS2,2021,secondary,1.9,0.02,low\nS2,2022,secondary,1.0,0.02,low'), {});
  assert.equal(r.tau2_delta, 0);
  assert.match(String(r.warning), /reproduce every study's own level exactly/);
});

test('studies that share outcomes and times are not flagged, also when one study is alone on an outcome', () => {
  const a = E.fit(rows(H + 'S1,2020,primary,-0.30,0.010,low\nS1,2020,secondary,-0.10,0.010,low\nS2,2020,primary,1.5,0.010,low\nS2,2020,secondary,1.4,0.02,low\nS3,2020,primary,-2.9,0.02,low\nS3,2020,secondary,-3.0,0.02,low'), {});
  assert.equal(a.warning, null); assert.ok(a.tau2_delta > 3);
  const b = E.fit(rows(H + 'S1,2020,primary,-0.30,0.010,low\nS2,2020,primary,1.5,0.010,low\nS3,2020,secondary,-2.9,0.02,low\nS3,2021,secondary,-3.0,0.02,low\nS1,2021,primary,-0.2,0.01,low'), {});
  assert.equal(b.warning, null); assert.ok(b.tau2_delta > 0.5);
});
