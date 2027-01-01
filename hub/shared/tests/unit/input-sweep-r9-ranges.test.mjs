// Input sweep r9: correlation (Fisher z heading, r outside -1..1), beta-binomial compact control-first headings, survival unit column.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url), ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
function cut(html, name) { const i = html.indexOf('function ' + name + '('); let d = 0, j = html.indexOf('{', i); for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } }
const cm = readFileSync(resolve(ROOT, 'correlation-ma/index.html'), 'utf8'), cctx = vm.createContext({}); vm.runInContext(cut(cm, 'parse') + ';this.parse=parse;', cctx);
test('correlation-ma: a Fisher z heading is refused, r outside -1..1 and text cells are named in the result, valid rows unchanged', () => {
  const a = cctx.parse('study,Fisher_z,n\nA,0.5,103\nB,0.5,103'); assert.ok(a.bad.length >= 1); assert.match(a.bad[0].reason, /Fisher/);
  const b = cctx.parse('A,0.2,103\nB,0.2,103\nC,80,103'); assert.equal(b.length, 2); assert.equal(b.bad.length, 0); assert.equal(b.dropped.length, 1); assert.match(b.dropped[0].reason, /outside -1 to 1/);
  const c = cctx.parse('A,0.2,103\nB,12%,103'); assert.equal(c.dropped.length, 1);
  const d = cctx.parse('study,r,n\nA,0.2,103\nB,-0.3,50'); assert.equal(d.length, 2); assert.equal(d.bad.length, 0);
});
const BB = require(resolve(ROOT, 'shared/beta-binomial-ma.js'));
test('beta-binomial: compact control-first headings (eventsC, nC, eventsT, nT) are caught, the right order is not', () => {
  const bad = BB.parseText('study,eventsC,nC,eventsT,nT\nS1,10,100,20,100\nS2,10,100,20,100'); assert.ok(bad.errors.length >= 1, JSON.stringify(bad.errors));
  const ok = BB.parseText('study,eventsT,nT,eventsC,nC\nS1,20,100,10,100\nS2,20,100,10,100'); assert.equal(ok.errors.length, 0); assert.equal(ok.rows.length, 2);
});
const sv = readFileSync(resolve(ROOT, 'nma-survival-nph/index.html'), 'utf8');
const svCtx = vm.createContext({});
vm.runInContext(sv.slice(sv.indexOf('var NUM'), sv.indexOf('function parse(')).split('\n').filter((l) => !/^\s*$/.test(l)).join('\n') + '\n' + cut(sv, 'parse') + ';this.parse=parse;', svCtx);
test('nma-survival-nph: a sixth column naming a time unit is refused; an annotation column is not', () => {
  const bad = svCtx.parse('S1,A,I,10,365.25,days\nS1,B,I,10,1,years'); assert.equal(bad.length, 0); assert.equal(bad.errors.length, 2);
  const ok = svCtx.parse('S1,A,I,10,100,note text\nS1,B,I,10,100'); assert.equal(ok.length, 2); assert.equal(ok.errors.length, 0);
});
