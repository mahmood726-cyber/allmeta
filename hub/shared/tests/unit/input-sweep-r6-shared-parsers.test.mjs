// Input sweep r6, shared parsers (each table was run before the fix; every "fault" returned numbers with no warning on main).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
function lib(path, globalName, extra = {}) {
  const ctx = vm.createContext({ console, document: undefined, ...extra }); ctx.window = ctx;
  vm.runInContext(readFileSync(resolve(ROOT, path), 'utf8'), ctx, { filename: path });
  return globalName ? ctx[globalName] : ctx;
}
test('ma-studies-v1 parseCSV: swapped, variance and SD headings are refused; rows that are not numbers are listed', () => {
  const M = lib('shared/ma-studies-v1.js', 'MaStudies');
  for (const t of ['study,se,est\nA,0.1,0.5\nB,0.2,0.6', 'study,est,variance\nA,0.5,0.01\nB,0.6,0.04', 'study,est,SD\nA,0.5,0.1\nB,0.6,0.2']) {
    const r = M.parseCSV(t); assert.equal(r.length, 0, t); assert.ok(r.refused, t);
  }
  const ok = M.parseCSV('study,est,se\nA,0.5,0.1\nB,0.6,0.2\nC,NA,0.3'); assert.equal(ok.length, 2); assert.equal(ok.skipped.length, 1); assert.equal(ok.skipped[0].line, 4);
});
test('ma-studies-v1 studiesFromTextarea: a percent, a range or a CI string is not read by its prefix', () => {
  const M = lib('shared/ma-studies-v1.js', 'MaStudies');
  for (const t of ['A, 12%, 0.1\nB, 0.5, 0.2', 'A, 0.2-0.8, 0.1\nB, 0.5, 0.2', 'A, 0.5 (0.2, 0.8), 0.1\nB, 0.5, 0.2']) {
    const r = M.studiesFromTextarea(t, 'label-est-se'); assert.equal(r.length, 1, t); assert.equal(r[0].label, 'B'); assert.equal(r.skipped.length, 1, t);
  }
  assert.equal(M.studiesFromTextarea('A, 0.5, 0.1\nB, 0.6, 0.2', 'label-est-se').length, 2);
});
test('beta-binomial-ma parseText: headings that name the control first, or a total before the events, are refused', () => {
  const B = lib('shared/beta-binomial-ma.js', 'AlmBetaBinomialMA');
  for (const t of ['study,events_C,n_C,events_T,n_T\nA,5,50,8,52\nB,4,40,9,41', 'study,n_T,events_T,n_C,events_C\nA,50,5,52,8\nB,40,4,41,9']) {
    assert.ok(B.parseText(t).errors.length > 0, t);
  }
  const ok = B.parseText('study,events_T,n_T,events_C,n_C\nA,8,52,5,50\nB,9,41,4,40'); assert.equal(ok.errors.length, 0); assert.equal(ok.rows.length, 2);
  assert.equal(B.parseText('study,events,total,events,total\nA,8,52,5,50\nB,9,41,4,40').errors.length, 0, 'unlabelled-by-arm headings are not guessed at');
});
test('km-fusion parsePoints: a decimal comma, a range or NA is listed, not read by its prefix', () => {
  const K = lib('shared/km-fusion-v1.js', 'AlmKmFusion');
  for (const t of ['0,1\n1,0,25\n2,0.5', '0,1\n1,0.2-0.8\n2,0.5', '0,1\nNA,NA\n2,0.5']) {
    const r = K.parsePoints(t); assert.equal(r.skipped.length, 1, t); assert.equal(r.length, 2, t);
  }
  const ok = K.parsePoints('time, survival\n0,1\n12,0.8\n24,0.6'); assert.equal(ok.length, 3); assert.equal(ok.skipped.length, 0);
});
test('panel-kit numList: a decimal-comma or thousands list is refused instead of becoming twice the numbers', () => {
  const K = lib('shared/panel-kit.js', 'AlmPanelKit', { document: { createElement() { return {}; } } });
  const f = K.numList || lib('shared/panel-kit.js', 'AlmPanelKit').numList; assert.ok(f, 'numList exported');
  for (const t of ['0,25; 0,50', '1,234 2,345']) assert.throws(() => f(t, 'Doses'), /decimal comma/i, t);
  assert.deepEqual([...f('0.25, 0.5, 1', 'x')], [0.25, 0.5, 1]); assert.deepEqual([...f('1 2 3', 'x')], [1, 2, 3]); assert.deepEqual([...f('1,2', 'x')], [1, 2]);
});
