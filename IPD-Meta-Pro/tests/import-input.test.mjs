import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const text = fs.readFileSync(new URL('../ipd-meta-pro.html', import.meta.url), 'utf8');
const c = vm.createContext({});
vm.runInContext(text.slice(text.indexOf('function parseDelimited('), text.indexOf('function escapeHTML(', text.indexOf('function parseDelimited('))), c);
test('study identifiers retain their original spelling', () => {
  const r = c.parseDelimited('study,y,treat\n"3.10",1.5,1\n"3.1",2.5,0');
  assert.deepEqual(Array.from(r.data, r => r.study), ['3.10', '3.1']);
  assert.equal(r.data[0].y, 1.5);
});
test('tab delimiter does not resolve ambiguous thousands-looking cells', () => {
  const r = c.parseDelimited('study\ty\ttreat\nA\t1,000\t1');
  assert.equal(r.data[0].y, '1,000');
  assert.match(r.warnings.join(' '), /ambiguous|thousands/i);
  assert.match(r.warnings.join(' '), /y/);
});
test('a decimal comma with three decimals is a decimal in a semicolon file, and in a tab file when the column shows it', () => {
  assert.deepEqual(Array.from(c.parseDelimited('study;time\nA;12,345\nA;0,125\nA;1,5').data, r => r.time), [12.345, 0.125, 1.5]);
  assert.deepEqual(Array.from(c.parseDelimited('study\ttime\nA\t12,345\nA\t0,125').data, r => r.time), [12.345, 0.125]);
});
test('blanks around a study name do not split the study in two', () => {
  assert.deepEqual(Array.from(c.parseDelimited('study,y\nA ,1\nA,2').data, r => r.study), ['A', 'A']);
});
<<<<<<< HEAD
test('a fraction typed into the percent baseline-risk box gets a scale note; a percent does not', () => {
  const c3 = vm.createContext({});
  const i = text.indexOf('function ipdRiskReadPercent(');
  vm.runInContext(text.slice(i, text.indexOf('function runRiskPrediction(', i)), c3);
  assert.match(c3.ipdRiskScaleNote('0.45'), /read as 0\.45%.*type 45\./);
  assert.equal(c3.ipdRiskScaleNote('45'), '');
  assert.equal(c3.ipdRiskScaleNote('1'), '');
  assert.equal(c3.ipdRiskScaleNote(''), '');
});
test('the CSV exports keep ten significant digits of Effect and SE', () => {
  assert.equal((text.match(/FixedOrBlank\(s\.(effect|se), 'full'\)/gi) || []).length, 4);
  assert.equal((text.match(/digits === 'full' \? String\(Number\(num\.toPrecision\(10\)\)\)/g) || []).length, 2);
  const f = (d, n) => (d === 'full' ? String(Number(n.toPrecision(10))) : n.toFixed(d));
  assert.equal(f('full', 0.00123456789), '0.00123456789');
  assert.equal(f('full', -0.6931471805599453), '-0.6931471806');
=======
test('a censoring-flag column is not read as the event column', () => {
  const c2 = vm.createContext({});
  const i = text.indexOf('function ipdMainInputIssues(');
  vm.runInContext(text.slice(i, text.indexOf('function runAnalysis(', i)) + ';function ipdTimeIsUsable(t){return Number.isFinite(t)&&t>=0}', c2);
  const rows = [{ study: 'S', trt: 'A', time: 6, censored: 1 }, { study: 'S', trt: 'B', time: 12, censored: 0 }];
  const cfg = (ev) => ({ studyVar: 'study', treatmentVar: 'trt', timeVar: 'time', eventVar: ev, outcomeType: 'survival' });
  assert.match(c2.ipdMainInputIssues(rows, cfg('censored')).join(' '), /censoring flag/);
  const r2 = rows.map((r) => ({ study: r.study, trt: r.trt, time: r.time, event: 1 - r.censored }));
  assert.equal(c2.ipdMainInputIssues(r2, cfg('event')).length, 0);
>>>>>>> origin/claude/input-r11-bundles
});
