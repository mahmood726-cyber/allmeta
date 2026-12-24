// transported-nma: covariate columns and target names that were read silently or refused for the wrong reason.
//  (1) covariate header "study, age, age": the later column replaced the earlier one, with nothing said;
//  (2) target "age=60, age=72": the later value replaced the earlier one, with nothing said;
//  (3) a covariate named "age:mean" (or "a=b") could not be targeted: "age:mean=65 is not a plain number";
//  (4) a covariate with the same value in every study, target equal to it (e.g. all trials double-blind = 1, target 1),
//      next to a varying one: refused with "Entropy balancing did not converge", the cause not named. The constraint
//      already holds for any weights, so it is now set aside and reported; a different target is refused by name;
//  (5) treatments that differ only in capitals ("A" and "a") were analysed as two treatments with nothing said.
// Classes (23 Dec 2026 audit register of multinma; the R claims are not re-tested here): duplicate rows/columns
// silently reduced to one (row 92), names with ":" (rows 13, 43-47), constant covariate with an unhelpful message (row 71).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
function engines() {
  const ctx = { console }; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
  for (const f of ['shared/ma-core.js', 'shared/multiplicative-nma.js', 'shared/transported-nma-v1.js'])
    vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
  return ctx.AlmTransportedNMA;
}
const E = engines();
// The page's own parsers, cut from its inline script (from "var NUM =" to "function syncRef").
const html = readFileSync(new URL('transported-nma/index.html', root), 'utf8');
const a = html.indexOf('var NUM = /^[+-]?'), b = html.indexOf('function syncRef(');
assert.ok(a > 0 && b > a, 'page parser block not found');
const P = new Function(html.slice(a, b) + '\nreturn { parseContrasts: parseContrasts, parseCov: parseCov, parseTarget: parseTarget };')();

const CONTRASTS = ['S1, A, B, 0.20, 0.10', 'S2, A, C, 0.55, 0.12', 'S3, B, C, 0.30, 0.11', 'S4, A, C, 0.62, 0.13', 'S5, B, C, 0.18, 0.12', 'S6, A, B, 0.34, 0.10'].join('\n');
const AGE = [52, 55, 58, 71, 74, 76];
const covText = (header, cells) => [header, ...AGE.map((v, i) => `S${i + 1}, ${cells(v, i)}`)].join('\n');
const pc = P.parseContrasts(CONTRASTS);

test('(1) a covariate header that names a column twice is refused, naming it', () => {
  const r = P.parseCov(covText('study, age, age', (v) => `${v}, ${v + 1}`), pc.idx);
  assert.ok(r.errors.some(e => /names 'age' twice/.test(e)), JSON.stringify(r.errors));
  assert.deepEqual(P.parseCov(covText('study, age, female', (v, i) => `${v}, ${i % 2}`), pc.idx).errors, []);
  assert.deepEqual(P.parseCov(covText('study, age, ', (v) => `${v}`), pc.idx).errors, [], 'a trailing comma in the header is not a column');
  assert.ok(P.parseCov(covText('study, , age', (v) => `1, ${v}`), pc.idx).errors.some(e => /has no name/.test(e)));
});

test('(2) a target that names a covariate twice is refused; one value each is read as before', () => {
  let bad = []; P.parseTarget('age=60, age=72', bad);
  assert.deepEqual(bad, ['age (given twice)']);
  bad = []; assert.deepEqual(P.parseTarget('age=72, female=0.55', bad), { age: 72, female: 0.55 }); assert.deepEqual(bad, []);
  bad = []; assert.deepEqual(P.parseTarget('age: 72; female : 0.55', bad), { age: 72, female: 0.55 }); assert.deepEqual(bad, []);
  bad = []; P.parseTarget('female=0,55', bad); assert.deepEqual(bad, ['55']);          // comma inside a number: still refused
  bad = []; P.parseTarget('age=old', bad); assert.deepEqual(bad, ['age']);
});

test('(3) a covariate whose name contains ":" or "=" can be given a target', () => {
  let bad = []; assert.deepEqual(P.parseTarget('age:mean=65', bad), { 'age:mean': 65 }); assert.deepEqual(bad, []);
  bad = []; assert.deepEqual(P.parseTarget('a=b=65, x[1]: 2', bad), { 'a=b': 65, 'x[1]': 2 }); assert.deepEqual(bad, []);
  const cov = P.parseCov(covText('study, age:mean', (v) => v), pc.idx);
  assert.deepEqual(cov.errors, []);
  const r = E.run({ studies: cov.studies, rows: pc.rows, treatments: ['A', 'B', 'C'], target: { 'age:mean': 65 } });
  const plain = E.run({ studies: P.parseCov(covText('study, age', (v) => v), pc.idx).studies, rows: pc.rows, treatments: ['A', 'B', 'C'], target: { age: 65 } });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.transported.effects.C.estimate, plain.transported.effects.C.estimate);
});

const studies = (extra) => AGE.map((age, i) => ({ label: `S${i + 1}`, cov: { age, ...extra(i) } }));
test('(4) a constant covariate at its target is set aside and named; the fit is the fit without it', () => {
  const plain = E.run({ studies: studies(() => ({})), rows: pc.rows, treatments: ['A', 'B', 'C'], target: { age: 65 } });
  const r = E.run({ studies: studies(() => ({ blind: 1 })), rows: pc.rows, treatments: ['A', 'B', 'C'], target: { age: 65, blind: 1 } });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(Array.from(r.transport.constantDropped), ['blind']);
  assert.deepEqual(Array.from(r.transport.covariates), ['age']);
  assert.deepEqual(Array.from(r.transport.weights), Array.from(plain.transport.weights));
  for (const t of ['B', 'C']) assert.equal(r.transported.effects[t].estimate, plain.transported.effects[t].estimate);
  assert.deepEqual(Array.from(plain.transport.constantDropped), []);
});
test('(4) a constant covariate with another target is refused by name, not as "did not converge"', () => {
  const r = E.run({ studies: studies(() => ({ blind: 1 })), rows: pc.rows, treatments: ['A', 'B', 'C'], target: { age: 65, blind: 0.5 } });
  assert.equal(r.ok, false);
  assert.match(r.error, /covariate 'blind' has the same value \(1\) in every study, so the studies cannot be reweighted to a target of 0\.5/);
});
test('(4) only constant covariates, all at target: uniform weights, transported fit equals the source fit', () => {
  const r = E.run({ studies: studies(() => ({ blind: 1 })), rows: pc.rows, treatments: ['A', 'B', 'C'], target: { blind: 1 } });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.transport.ess, 6);
  for (const t of ['B', 'C']) assert.ok(Math.abs(r.transported.effects[t].estimate - r.source.effects[t].estimate) < 1e-12);
});
test('(4) a missing covariate value is still refused first', () => {
  const s = studies(() => ({ blind: 1 })); delete s[2].cov.age;
  assert.match(E.run({ studies: s, rows: pc.rows, treatments: ['A', 'B', 'C'], target: { age: 65, blind: 1 } }).error, /study 3 missing covariate 'age'/);
});

test('(5) page: notes for a set-aside covariate and for treatments that differ only in capitals; R check follows the balanced covariates', () => {
  assert.match(html, /class="hint constant-note"/);
  assert.match(html, /class="hint case-note"/);
  assert.match(html, /differ only in capital letters and are analysed as different treatments/);
  assert.match(html, /window\.__lastTNMAInput\.target = r\.transport\.target/);
});
