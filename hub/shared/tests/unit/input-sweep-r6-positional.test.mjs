// Input sweep r6: pages that read "label, estimate, SE" by position and skipped the heading row unread.
// Each table was run in the real page before the fix (Codex drafted it from reading the code). The page functions are cut out of the page source
// and run in a vm, so no browser is needed. Every "fault" case below returned studies with no warning on main.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');
function cut(html, name) {
  const m = new RegExp('function\\s+' + name + '\\s*\\(').exec(html); assert.ok(m, name + ' not found');
  let i = html.indexOf('{', m.index), d = 0, j = i;
  for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}') { d--; if (!d) break; } }
  return html.slice(m.index, j + 1);
}
function load(page, name, prelude = []) {
  const html = read(page + '/index.html'), guard = read('shared/input-guard.js');
  const pre = prelude.map((re) => { const m = new RegExp(re).exec(html); assert.ok(m, re); return m[0]; }).join('\n');
  const ctx = vm.createContext({ console }); ctx.window = ctx;
  vm.runInContext(guard, ctx);
  vm.runInContext(pre + '\n' + cut(html, name) + '\nthis.__f=' + name + ';', ctx);
  return ctx.__f;
}
const blocked = (r) => r.studies?.length === 0 && r.warnings?.length > 0;

test('forest-plot: a trailing year or sample size is not read as the SE', () => {
  const parse = load('forest-plot', 'parseStudies');
  for (const t of ['A,0.2,0.1,2020\nB,0.3,0.2,2021', 'A\t0.2\t0.1\t100\nB\t0.3\t0.2\t200', 'study,effect,SD\nA,0.2,0.1\nB,0.3,0.2', 'study,SE,effect\nA,0.1,0.2\nB,0.2,0.3']) {
    assert.ok(blocked(parse(t)), JSON.stringify(t));
  }
  const ok = parse('study,estimate,se\nA,0.2,0.1\nB,0.3,0.2\nC,0.1,0.15');
  assert.equal(ok.studies.length, 3); assert.equal(ok.warnings.length, 0);
  assert.equal(parse('Smith, 2001, 0.2, 0.1\nLee, 2003, 0.3, 0.2').studies.length, 2, 'a year inside the label is still a label');
});
test('cumulative-subgroup: an SD or variance heading, or a spread named as the estimate, is refused', () => {
  const parse = load('cumulative-subgroup', 'parseStudies');
  for (const t of ['study,estimate,standard deviation\nA,0.2,0.1\nB,0.3,0.2', 'study,estimate,Std deviation\nA,0.2,0.1\nB,0.3,0.2', 'study,variance,SE\nA,0.04,0.2\nB,0.09,0.3']) {
    const r = parse(t); assert.equal(r.studies.length, 0, t); assert.match(r.warnings.join(' '), /heading row says/, t);
  }
  const ok = parse('study,estimate,SE\nA,0.2,0.1\nB,0.3,0.2\nC,0.1,0.15'); assert.equal(ok.studies.length, 3);
});
test('rmst-ma: heading words are read, and a first study with missing cells is named, not dropped as a heading', () => {
  const parse = load('rmst-ma', 'parse');
  for (const t of ['study,SE,RMST difference\nA,0.1,1.2\nB,0.2,1.5', 'study,RMST difference,variance\nA,1.2,0.04\nB,1.5,0.09', 'study,RMST difference,SD\nA,1.2,0.4\nB,1.5,0.5']) {
    const rej = [], rows = parse(t, rej); assert.equal(rows.length, 0, t); assert.match(rej[0].reason, /heading row says/, t);
  }
  for (const t of ['A,NA,NA\nB,1.2,0.4\nC,1.5,0.5', 'A,-,-\nB,1.2,0.4\nC,1.5,0.5', 'A,,\nB,1.2,0.4\nC,1.5,0.5']) {
    const rej = [], rows = parse(t, rej); assert.equal(rows.length, 2, t); assert.equal(rej.length, 1, t + ' must be named as unused'); assert.equal(rej[0].line, 1, t);
  }
  const ok = []; assert.equal(parse('label, RMST difference, SE\nA,1.2,0.4\nB,1.5,0.5', ok).length, 2); assert.equal(ok.length, 0);
});
test('multi-outcome-ma: headings that put variances, or SEs before effects, are refused', () => {
  const parse = load('multi-outcome-ma', 'parse', ['var\\s+COLUMN_NAME\\s*=[^\\n]*;']);
  for (const t of ['label,y1,var1,y2,var2\nA,0.2,0.01,0.3,0.04\nB,0.4,0.04,0.5,0.09', 'label,se1,y1,se2,y2\nA,0.1,0.2,0.2,0.3\nB,0.2,0.4,0.3,0.5', 'label,y1,y2,se1,se2\nA,0.2,0.3,0.1,0.2\nB,0.4,0.5,0.2,0.3']) {
    assert.ok(parse(t).errors.length > 0, t);
  }
  assert.equal(parse('label,y1,se1,y2,se2\nA,0.2,0.1,0.3,0.2\nB,0.4,0.2,0.5,0.3').errors.length, 0);
});
