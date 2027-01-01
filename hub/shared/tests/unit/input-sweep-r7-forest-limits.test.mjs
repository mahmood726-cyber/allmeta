// Input sweep r7: forest-plot reads "label, estimate, lower, upper" without a heading as estimate = lower, SE = upper, silently.
// It cannot be told apart by value, so the page now says so; the result of a valid table is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const html = readFileSync(resolve(fileURLToPath(new URL('../../../../forest-plot/', import.meta.url)), 'index.html'), 'utf8');
function cut(name) { const i = html.indexOf('function ' + name + '('); let d = 0, j = html.indexOf('{', i); for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } }
const ctx = vm.createContext({}); vm.runInContext(cut('parseStudies') + ';this.parseStudies=parseStudies;', ctx);
const parse = (t) => ctx.parseStudies(t);
test('an unheaded table whose middle number lies between the last two on every row gets a notice naming the risk', () => {
  const r = parse('A,0.20,0.05,0.35\nB,0.40,0.10,0.70\nC,0.10,-0.20,0.40');
  assert.equal(r.notices.length, 1); assert.match(r.notices[0], /lower limit, upper limit/);
  assert.equal(r.studies.length, 3);   // the result is not changed or blocked
});
test('a heading removes the notice, and ordinary est, SE rows do not trigger it', () => {
  assert.equal(parse('study,estimate,se\nA,0.2,0.1\nB,0.4,0.2\nC,0.1,0.3').notices.length, 0);
  assert.equal(parse('A,0.2,0.1\nB,0.4,0.2\nC,0.1,0.3').notices.length, 0);
  assert.equal(parse('A,12,0.2,0.1\nB,15,0.4,0.2\nC,9,0.1,0.3').notices.length, 0);
});
