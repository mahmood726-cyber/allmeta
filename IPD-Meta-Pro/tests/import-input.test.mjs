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
