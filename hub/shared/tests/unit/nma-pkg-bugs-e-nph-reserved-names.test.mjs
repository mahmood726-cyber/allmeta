// nma-survival-nph: study, treatment and interval labels are data, whatever they spell.
// Class: names that the software reads as something else (23 Dec 2026 audit of multinma, rows 13, 14, 43-47: labels with
// ":" "[" "]" merged or dropped). The JavaScript counterpart is a label that is also a property of every plain object:
// "constructor", "toString", "valueOf", "hasOwnProperty", "__proto__".
// On main before this change: a treatment called "constructor" was fitted in every interval but was missing from the
// pooled table with no message; a study or interval with such a label threw a TypeError; a study called "__proto__"
// wrote its rows onto Object.prototype, so every later fit on the page saw duplicated comparisons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const N = require('../../../../shared/nma-survival-nph.js');

const BASE = [['s1', 'A', '1', 40, 1000], ['s1', 'B', '1', 30, 1000], ['s2', 'A', '1', 45, 900], ['s2', 'C', '1', 20, 900], ['s3', 'B', '1', 28, 850], ['s3', 'C', '1', 22, 800],
  ['s1', 'A', '2', 20, 800], ['s1', 'B', '2', 35, 800], ['s2', 'A', '2', 25, 700], ['s2', 'C', '2', 30, 700], ['s3', 'B', '2', 33, 650], ['s3', 'C', '2', 24, 600]];
const rows = (tm = {}, sm = {}, im = {}) => BASE.map(r => ({ study: sm[r[0]] || r[0], treatment: tm[r[1]] || r[1], interval: im[r[2]] || r[2], events: r[3], ptime: r[4] }));
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const ref = N.fit(rows(), {});
const close = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-12, `${msg}: ${a} vs ${b}`);
const sameAsRef = (fit, tB, label) => {
  for (const [t, r] of [[tB, 'B'], ['C', 'C']]) {
    const p = own(fit.pooled, t);
    assert.ok(p, `${label}: treatment ${t} is in the pooled table`);
    close(p.logHR, ref.pooled[r].logHR, `${label} pooled log-HR ${t}`);
    close(p.se, ref.pooled[r].se, `${label} pooled SE ${t}`);
  }
  assert.deepEqual(fit.warnings.filter(w => !/differs between intervals/.test(w)), [], `${label}: no warning`);   // the interval-HR caution is new and data-dependent
  assert.equal(fit.intervalIds.length, 2, `${label}: two intervals`);
};
const NAMES = ['constructor', 'toString', 'valueOf', 'hasOwnProperty'];

for (const name of NAMES) {
  test(`a treatment called "${name}" is pooled like any other`, () => {
    const fit = N.fit(rows({ B: name }), {});
    sameAsRef(fit, name, name);
    for (const iv of ['1', '2']) close(own(fit.intervals[iv].effects, name).logHR, ref.intervals[iv].effects.B.logHR, `interval ${iv}`);
  });
  test(`a study called "${name}" is fitted like any other`, () => sameAsRef(N.fit(rows({}, { s1: name }), {}), 'B', name));
  test(`an interval called "${name}" is fitted like any other`, () => {
    const fit = N.fit(rows({}, {}, { 2: name }), {});
    sameAsRef(fit, 'B', name);
    close(own(fit.intervals, name).effects.B.logHR, ref.intervals['2'].effects.B.logHR, 'interval effect');
  });
}

test('a study or interval called "__proto__" is fitted like any other and leaves Object.prototype alone', () => {
  const before = Object.getOwnPropertyNames(Object.prototype).sort();
  sameAsRef(N.fit(rows({}, { s1: '__proto__' }), {}), 'B', 'study __proto__');
  sameAsRef(N.fit(rows({}, {}, { 2: '__proto__' }), {}), 'B', 'interval __proto__');
  assert.deepEqual(Object.getOwnPropertyNames(Object.prototype).sort(), before, 'Object.prototype has no new property');
  assert.equal(({})['1'], undefined);
  sameAsRef(N.fit(rows(), {}), 'B', 'a later ordinary fit');
});

test('a treatment called "__proto__" is fitted, or refused with a message: never dropped in silence', () => {
  const fit = N.fit(rows({ B: '__proto__' }), {});
  const p = own(fit.pooled, '__proto__');
  if (p) close(p.logHR, ref.pooled.B.logHR, 'pooled log-HR');
  else assert.ok(fit.warnings.length > 0, 'a warning names the problem');
});
