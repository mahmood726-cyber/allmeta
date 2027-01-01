// personalised-te reads the 4th column as a variance, sequential-ma the 2nd as a standard error. A heading that says
// otherwise (se, sd, CI width / var, variance, sd, CI width) is refused with the line named, not skipped as "a heading".
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8');
function cut(src, name) {
  const i = src.indexOf('function ' + name + '('); assert.ok(i >= 0, name);
  let d = 0; for (let n = src.indexOf('{', i); n < src.length; n++) { if (src[n] === '{') d++; else if (src[n] === '}' && --d === 0) return src.slice(i, n + 1); }
}
const vars = (src, names) => names.map((n) => { const m = src.match(new RegExp('^\\s*var ' + n + '\\b[^\\n]*', 'm')); assert.ok(m, n); return m[0]; }).join('\n');
function load(page, names, fns) {
  const src = read(page), ctx = {}; vm.createContext(ctx);
  vm.runInContext(vars(src, names) + '\n' + fns.map((f) => cut(src, f)).join('\n') + ';this.parse=parse;', ctx); return ctx;
}
const pte = () => load('personalised-te/index.html', ['NUM', 'MISSING'], ['isName', 'parse']);
const seq = () => load('sequential-ma/index.html', ['NUMBER_CELL'], ['cell', 'parse']);

test('personalised-te: a 4th column headed se / sd / ci_width is refused (the numbers would be read as variances)', () => {
  for (const h of ['se', 'SE', 'seTE', 'Std err', 'sd', 'ci_width', 'half-width']) {
    const r = pte().parse('study,subgroup,yi,' + h + '\nA,all,1,0.2\nB,all,2,0.4');
    assert.ok(r.errors.some((e) => /line 1/.test(e) && /variance/.test(e)), h + ': ' + JSON.stringify(r.errors));
  }
});
test('personalised-te: vi / variance headings and a headerless table still load', () => {
  for (const t of ['study,subgroup,yi,vi\nA,all,1,0.04\nB,all,2,0.16', 'study,subgroup,yi,variance\nA,all,1,0.04\nB,all,2,0.16', 'A,all,1,0.04\nB,all,2,0.16']) {
    const r = pte().parse(t); assert.equal(r.errors.length, 0, JSON.stringify(r.errors)); assert.equal(r.rows.length, 2);
  }
});
test('sequential-ma: a middle column headed var / sd / ci_width is refused (the numbers would be read as standard errors)', () => {
  for (const h of ['var', 'variance', 'sd', 'ci_width', 'ci_half_width']) {
    const rows = seq().parse('y_cum,' + h + ',n_cum\n0.5,0.04,100\n0.4,0.02,200');
    assert.ok(rows.errors.some((e) => /line 1/.test(e) && /standard error/.test(e)), h + ': ' + JSON.stringify(rows.errors));
  }
});
test('sequential-ma: se_cum / se headings, a t,z table and a headerless table still load', () => {
  for (const t of ['y_cum,se_cum,n_cum\n0.5,0.2,100\n0.4,0.14,200', 'y,se,n\n0.5,0.2,100\n0.4,0.14,200', 't,z\n0.5,1.2\n1,2.1', '0.5,0.2,100\n0.4,0.14,200']) {
    const rows = seq().parse(t); assert.equal(rows.errors.length, 0, JSON.stringify(rows.errors)); assert.equal(rows.length, 2);
  }
});
