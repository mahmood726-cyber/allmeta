// IPD-Meta-Pro PRISMA-IPD report: what the loaded file cannot tell is "not known", never a made-up count or a ticked item.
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

const rows = ['A', 'B', 'C'].flatMap(study => Array.from({ length: 10 }, (_, i) => ({ study, treatment: i % 2, event: i % 3 ? 0 : 1, age: i < 2 ? '' : 50 + i })));
const report = call(`PRISMAIPDGenerator.generateReport(__d, { studyVar: 'study', eventVar: 'event' }, null)`, rows);

test('search and request counts are not invented from the number of loaded trials', () => {
  const n = report.flowDiagram.numbers;
  for (const k of ['identified', 'duplicates', 'screened', 'excluded1', 'fullText', 'excluded2', 'ipdRequested']) assert.equal(n[k], 'not known', k);
  assert.equal(n.ipdObtained, 3);
  assert.equal(n.analyzed, 30);
  assert.equal(report.included.percentIPDObtained, 'Not known');
  assert.match(report.flowDiagram.svg, /Records identified \(n=not known\)/);
});

test('no checklist item is marked complete by the page', () => {
  assert.equal(report.checklist.length, 18);
  assert.ok(report.checklist.every(c => !/complete/i.test(c.status)));
  assert.equal(report.checklist[3].status, 'Check by hand'); // protocol registration
});

test('blank cells count as missing', () => {
  const age = report.dataAvailability.variables.find(v => v.variable === 'age');
  assert.deepEqual([age.available, age.missing, age.percentComplete], [24, 6, '80.0']);
});

test('the downloaded flow diagram is a stand-alone SVG file', () => {
  assert.match(report.flowDiagram.svg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
});
