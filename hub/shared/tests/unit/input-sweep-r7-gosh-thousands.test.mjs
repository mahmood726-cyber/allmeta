// Input sweep r7: gosh-metareg "0.2, 0.1, 1,234, Smith" is moderator 1 with label "234": valid, so only a notice can say so.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const html = readFileSync(resolve(fileURLToPath(new URL('../../../../gosh-metareg/', import.meta.url)), 'index.html'), 'utf8');
function cut(name) { const i = html.indexOf('function ' + name + '('); let d = 0, j = html.indexOf('{', i); for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } }
const ctx = vm.createContext({}); vm.runInContext(cut('parse') + ';this.parse=parse;', ctx);
test('a moderator that looks like the first part of a thousands number is named, and the rows are unchanged', () => {
  const r = ctx.parse('0.2, 0.1, 1,234, Smith\n0.3, 0.2, 2,500, Jones\n0.1, 0.1, 900, Lee');
  assert.equal(r.length, 3); assert.equal(r[0].mod, 1);
  assert.equal(r.notes.length, 2); assert.match(r.notes[0], /Line 1: moderator 1 and label "234, Smith"/); assert.match(r.notes[0], /write 1234/);
});
test('ordinary moderators and labels give no note', () => {
  assert.equal(ctx.parse('0.2, 0.1, 45, Smith\n0.3, 0.2, 52, 2010 trial\n0.1, 0.1, 61').notes.length, 0);
});
