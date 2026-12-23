// nma rare-events panel (netmetabin-panel.js): what cannot be read as written is refused, and a refusal says what happened.
// Found by review: "1, A, 0,5, 10" (a decimal comma between comma-separated fields) was analysed as 0 events of 5, and a
// network that was never connected was said to have fallen apart "after arms without events are set aside", with the
// advice to tick the pooled correction, which cannot help.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../../../../nma/netmetabin-panel.js');

test('more than four fields on a line is refused, not read as other numbers', () => {
  const p = P.parse('1, A, 0,5, 10\n1, B, 3, 10\n2, A, 1, 10\n2, B, 4, 10');
  assert.equal(p.errors.length, 1);
  assert.match(p.errors[0], /^Line 1: 5 fields where 4 are expected \(study, treatment, events, total\)/);
  assert.match(p.errors[0], /decimal/);
  assert.equal(P.parse('1, A, 2, 10, x\n1, B, 3, 10').errors.length, 1);
  // the study with the refused line is not also reported as having one arm
  assert.equal(P.parse('1, A, 2, 1,000\n1, B, 3, 10').errors.length, 1);
});

test('trailing empty fields, a header line and tab or semicolon separators are still read', () => {
  for (const t of ['1, A, 2, 10,\n1, B, 3, 10, ,', 'study,treat,event,n\n1, A, 2, 10\n1, B, 3, 10', '1\tA\t2\t10\n1\tB\t3\t10\t', '1; A; 2; 10\n1; B; 3; 10']) {
    const p = P.parse(t);
    assert.deepEqual(p.errors, []);
    assert.deepEqual(p.arms.map((a) => [a.treat, a.event, a.n]), [['A', 2, 10], ['B', 3, 10]]);
  }
});

test('a network that was never connected is refused as such', () => {
  const p = P.parse('1, A, 1, 50\n1, B, 2, 50\n2, A, 1, 80\n2, B, 3, 79\n3, C, 2, 30\n3, D, 1, 30\n4, C, 3, 120\n4, D, 8, 118');
  for (const method of ['MH', 'NCH']) for (const ccPooled of [false, true]) {
    const r = P.fit(p.arms, { method, ccPooled });
    assert.equal(r.ok, false);
    assert.match(r.reason, /^the network is not connected: it falls into 2 separate parts/);
    assert.doesNotMatch(r.reason, /set aside|Ticking/);
  }
  // one that falls apart only because an arm without events is dropped keeps the advice
  const q = P.parse('1, A, 3, 50\n1, B, 6, 50\n2, B, 0, 60\n2, C, 5, 60\n3, C, 4, 55\n3, D, 2, 55');
  const r = P.fit(q.arms, { method: 'MH' });
  assert.match(r.reason, /^after arms without events are set aside the network falls into 2 separate parts/);
  assert.match(r.reason, /Ticking the pooled continuity correction keeps those arms/);
  assert.equal(P.fit(q.arms, { method: 'MH', ccPooled: true }).ok, true);
});

test('a first arm line with two bad numbers is an error, not a header; a real header is skipped', () => {
  const bad = P.parse('1, A, ten, hundred\n1, B, 3, 10\n2, A, 1, 10\n2, B, 4, 10');
  assert.ok(bad.errors.length >= 1, 'the bad first line must be reported, not dropped as a header');
  assert.match(bad.errors[0], /Line 1/);
  const ok = P.parse('study, treatment, events, total\n1, A, 2, 10\n1, B, 3, 10');
  assert.equal(ok.errors.length, 0);
});

test('a heading that contains digits is refused with a message that says it looks like a heading', () => {
  const p = P.parse('study, treat, event1, n1\n1, A, 2, 10\n1, B, 3, 10');
  assert.equal(p.errors.length, 1);
  assert.match(p.errors[0], /^Line 1: events and total must be numbers/);
  assert.match(p.errors[0], /looks like a heading/);
  assert.match(p.errors[0], /remove it|delete it/);
  // a data line with a bad number later on keeps the plain message
  const q = P.parse('1, A, 2, 10\n1, B, x, 10\n2, A, 1, 10\n2, B, 4, 10');
  assert.match(q.errors[0], /^Line 2: events and total must be numbers\.$/);
});
