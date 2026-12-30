// Gaps found by mutation-testing shared/ma-studies-v1.js (the cross-app study bus): each test fails
// on at least one mutant of the module that the existing tests (tests/test_ma_studies_v1.py and the
// app tests that load it) let through. Expected values are worked by hand: fromCI uses
// se = (hi - lo) / (2 * 1.959963984540054) on the linear scale and on the log scale for ratios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/ma-studies-v1.js');

function fakeStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m };
}
function withGlobals(g, fn) {
  const saved = {};
  for (const k of Object.keys(g)) { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: g[k], configurable: true, writable: true }); }
  try { return fn(); } finally { for (const k of Object.keys(g)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; } }
}

test('validate: each bad field is named with its row number; a good envelope has no errors', () => {
  const ok = { _schema: 'ma-studies-v1', _savedAt: '2026-01-01T00:00:00Z', studies: [{ label: 'A', est: -0.2, se: 0.1 }] };
  assert.deepEqual(M.validate(ok), { ok: true, errors: [] });
  assert.deepEqual(M.validate({ ...ok, studies: [null, { label: '', est: 'x', se: 0 }, { label: 'B', est: 1, se: Infinity }] }).errors, [
    'row 0: not an object',
    'row 1: label must be a non-empty string', 'row 1: est must be a finite number', 'row 1: se must be a finite positive number',
    'row 2: se must be a finite positive number',
  ]);
  assert.deepEqual(M.validate({ ...ok, _savedAt: 5 }).errors, ['_savedAt must be an ISO 8601 string']);
  assert.deepEqual(M.validate({ _schema: 'x', _savedAt: 'y', studies: 3 }), { ok: false, errors: ['_schema must equal "ma-studies-v1"', 'studies must be an array'] });
  assert.deepEqual(M.validate(null), { ok: false, errors: ['payload is not an object'] });
  assert.equal(M.validate({ ...ok, studies: [{ label: 'A', est: 0, se: -0.1 }] }).ok, false);
});

test('normalizeStudy: defaults, optional fields and the per-row label', () => {
  assert.deepEqual(M.normalizeStudy({ est: 0.1, se: 0.2 }, 4),
    { label: 'Study 5', est: 0.1, se: 0.2, moderator: null, group: null, year: null, measure: null });
  assert.deepEqual(M.normalizeStudy({ label: 'K', est: 1, se: 0.5, moderator: 2.5, group: 'g', year: 2001, measure: 'OR' }, 0),
    { label: 'K', est: 1, se: 0.5, moderator: 2.5, group: 'g', year: 2001, measure: 'OR' });
  assert.deepEqual(M.normalizeStudy({ label: '', est: NaN, se: 0, moderator: 'x', group: '', year: Infinity, measure: '' }, 0),
    { label: 'Study 1', est: null, se: null, moderator: null, group: null, year: null, measure: null });
  assert.equal(M.normalizeStudy(null, 2).label, 'Study 3');
});

test('dropPoisoned / buildEnvelope keep only finite est with se > 0', () => {
  const rows = [{ label: 'a', est: 0.1, se: 0.1 }, { label: 'b', est: 0.1, se: 0 }, { label: 'c', est: NaN, se: 0.1 }, null, { label: 'd', est: -1, se: 2 }];
  assert.deepEqual(M.dropPoisoned(rows).map(r => r.label), ['a', 'd']);
  const env = M.buildEnvelope(rows);
  assert.equal(env._schema, 'ma-studies-v1');
  assert.match(env._savedAt, /^\d{4}-\d\d-\d\dT/);
  assert.deepEqual(env.studies.map(r => r.label), ['a', 'd']);
  assert.deepEqual(M.buildEnvelope(undefined).studies, []);
});

test('read / write / merge / clear round-trip through localStorage', () => {
  const ls = fakeStorage();
  withGlobals({ localStorage: ls }, () => {
    assert.deepEqual(M.read(), []);
    assert.equal(M.write([{ label: 'A', est: 0.1, se: 0.2 }, { label: 'X', est: 0.1, se: -1 }]), true);
    assert.deepEqual(M.read().map(s => s.label), ['A']);
    assert.equal(M.merge([{ label: 'B', est: 0.3, se: 0.1 }]), 2);
    assert.deepEqual(M.read().map(s => [s.label, s.est]), [['A', 0.1], ['B', 0.3]]);
    ls.setItem('ma-studies-v1', '{"_schema":"other","studies":[{"label":"Z"}]}');
    assert.deepEqual(M.read(), []);
    ls.setItem('ma-studies-v1', 'not json');
    assert.deepEqual(M.read(), []);
    M.write([{ label: 'C', est: 1, se: 1 }]);
    M.clear();
    assert.equal(ls.getItem('ma-studies-v1'), null);
    assert.deepEqual(M.read(), []);
  });
  withGlobals({ localStorage: { getItem() { return null; }, setItem() { throw new Error('quota'); }, removeItem() {} } }, () => {
    assert.equal(M.write([{ label: 'A', est: 0.1, se: 0.2 }]), false);
  });
});

test('fromCI: linear and ratio scales, and the refusals', () => {
  const z = 1.959963984540054;
  let r = M.fromCI(0.5, 0.2, 0.9, 'linear');
  assert.equal(r.est, 0.5);
  assert.ok(Math.abs(r.se - 0.7 / (2 * z)) < 1e-15);   // 0.178574...
  r = M.fromCI(1.5, 1.1, 2.2, 'ratio');
  assert.ok(Math.abs(r.est - Math.log(1.5)) < 1e-15);
  assert.ok(Math.abs(r.se - Math.log(2) / (2 * z)) < 1e-15); // ln(2.2/1.1) = ln 2
  assert.equal(M.fromCI(1, 1, 1, 'linear'), null);   // hi <= lo
  assert.equal(M.fromCI(1, 2, 1, 'linear'), null);
  assert.equal(M.fromCI(1, 0, 2, 'ratio'), null);    // lo <= 0 on the ratio scale
  assert.equal(M.fromCI(0, 0.5, 2, 'ratio'), null);  // point <= 0
  assert.deepEqual(M.fromCI(0.2, -0.1, 0.5), { est: 0.2, se: 0.6 / (2 * z) }); // default linear
  assert.equal(M.fromCI(2, 1, Infinity, 'ratio'), null);
  assert.equal(M.fromCI(NaN, 1, 2, 'linear'), null);
  assert.equal(M.fromCI(1.5, NaN, 2, 'linear'), null);
  assert.equal(M.toRatio(Math.log(2)), 2);
  assert.equal(M.toRatio('a'), null);
});

test('measureConsistency: ok unless two different measures are tagged', () => {
  assert.deepEqual(M.measureConsistency([{ measure: 'OR' }, { measure: 'OR' }, {}]), { ok: true, measures: ['OR'], mixed: false, untagged: 1, n: 3 });
  assert.deepEqual(M.measureConsistency([{ measure: 'RR' }, { measure: 'OR' }, null, { measure: '' }]), { ok: false, measures: ['OR', 'RR'], mixed: true, untagged: 2, n: 4 });
  assert.deepEqual(M.measureConsistency([]), { ok: true, measures: [], mixed: false, untagged: 0, n: 0 });
});

test('parseCSV: optional year, group, moderator; bad rows skipped; default labels count kept rows', () => {
  const rows = M.parseCSV('# c\n\nA, 0.1, 0.2\nB,-0.3,0.15,2001,g1,3.5\nC,x,0.1\nD,0.2,0\nE,0.2,0.1,,g2\n,0.5,0.3\nshort,1');
  assert.deepEqual(rows, [
    { label: 'A', est: 0.1, se: 0.2, year: null, group: null, moderator: null },
    { label: 'B', est: -0.3, se: 0.15, year: 2001, group: 'g1', moderator: 3.5 },
    { label: 'E', est: 0.2, se: 0.1, year: null, group: 'g2', moderator: null },
    { label: 'Study 4', est: 0.5, se: 0.3, year: null, group: null, moderator: null },
  ]);
  assert.deepEqual(M.parseCSV(42), []);
});

test('toCSV: header, quoting of commas, quotes and newlines, blanks for missing values', () => {
  assert.equal(M.toCSV([{ label: 'A', est: 0.1, se: 0.2, year: 2001, group: 'g', moderator: 1 },
                        { label: 'B,1', est: -0.2, se: 0.1, moderator: 2 },
                        { label: 'C"q', est: 0.3, se: 0.3, group: 'h\ni' }]),
    'label,est,se,year,group,moderator\nA,0.1,0.2,2001,g,1\n"B,1",-0.2,0.1,,,2\n"C""q",0.3,0.3,,"h\ni",\n');
  assert.equal(M.toCSV(), 'label,est,se,year,group,moderator\n');
});

test('studiesFromTextarea: the three formats', () => {
  assert.deepEqual(M.studiesFromTextarea('Smith, 0.1, 0.2, 2000, g, 1.5\nLee, 0.2, 0.3, , , 2\nKim,0.3,0.1,1999\n,0.4,0.1\nBad,0.1,0'), [
    { label: 'Smith', est: 0.1, se: 0.2, moderator: 1.5, group: 'g', year: 2000 },
    { label: 'Lee', est: 0.2, se: 0.3, moderator: 2, group: null, year: null },
    { label: 'Kim', est: 0.3, se: 0.1, moderator: null, group: null, year: 1999 },
    { label: 'Study 4', est: 0.4, se: 0.1, moderator: null, group: null, year: null },
  ]);
  assert.deepEqual(M.studiesFromTextarea('0.1, 0.2, Smith, 4\n0.3,0.1\n-0.2,0.05,Lee,x\n0.4, -1, Bad', 'est-se-label-mod'), [
    { label: 'Smith', est: 0.1, se: 0.2, moderator: 4, group: null, year: null },
    { label: 'Study 2', est: 0.3, se: 0.1, moderator: null, group: null, year: null },
    { label: 'Lee', est: -0.2, se: 0.05, moderator: null, group: null, year: null },
  ]);
  // plain est-se-label ignores a fourth column
  assert.equal(M.studiesFromTextarea('0.1, 0.2, Smith, 4', 'est-se-label')[0].moderator, null);
  assert.deepEqual(M.studiesFromTextarea(5), []);
});

test('textareaFromStudies: inverse of each format, with empty placeholders for skipped columns', () => {
  const s = [{ label: 'A', est: 0.1, se: 0.2, year: 2001, group: 'g', moderator: 1 },
             { label: 'B', est: -0.2, se: 0.1, moderator: 2 },
             { label: 'C', est: 0.3, se: 0.3, group: 'h' },
             { label: 'D', est: 0.4, se: 0.4 }];
  assert.equal(M.textareaFromStudies(s), 'A, 0.1, 0.2, 2001, g, 1\nB, -0.2, 0.1, , , 2\nC, 0.3, 0.3, , h\nD, 0.4, 0.4');
  assert.equal(M.textareaFromStudies(s, 'est-se-label'), '0.1, 0.2, A\n-0.2, 0.1, B\n0.3, 0.3, C\n0.4, 0.4, D');
  assert.equal(M.textareaFromStudies(s, 'est-se-label-mod'), '0.1, 0.2, A, 1\n-0.2, 0.1, B, 2\n0.3, 0.3, C\n0.4, 0.4, D');
  for (const f of ['label-est-se', 'est-se-label-mod']) {
    const back = M.studiesFromTextarea(M.textareaFromStudies(s, f), f);
    assert.deepEqual(back.map(r => [r.label, r.est, r.se, r.moderator]), s.map(r => [r.label, r.est, r.se, r.moderator ?? null]));
  }
});

test('openInWebR: writes the studies, then opens the validator with from / method / test', () => {
  const ls = fakeStorage(); const opened = [];
  withGlobals({ localStorage: ls, open: (u, t, f) => { opened.push([u, t, f]); return {}; }, alert: () => { throw new Error('unexpected alert'); },
                location: { pathname: '/allmeta/forest-plot/index.html' } }, () => {
    assert.equal(M.openInWebR([{ label: 'A', est: 0.1, se: 0.2 }], { method: 'REML', test: 'knha' }), true);
    assert.deepEqual(M.read().map(s => s.label), ['A']);
    assert.deepEqual(opened[0], ['../webr-validator/?fromBus=1&from=forest-plot&method=REML&test=knha', '_blank', 'noopener,noreferrer']);
    // a custom path without a query gets "?"; explicit from wins over the page path; existing params are kept
    assert.equal(M.openInWebR({ webrPath: '/v/', from: 'x y' }), true);
    assert.equal(opened[1][0], '/v/?from=x%20y');
    assert.equal(M.openInWebR({ webrPath: '/v/?from=z&method=DL', method: 'PM', test: 't' }), true);
    assert.equal(opened[2][0], '/v/?from=z&method=DL&test=t');
  });
  const alerts = [];
  withGlobals({ localStorage: fakeStorage(), open: () => ({}), alert: m => alerts.push(m), location: { pathname: '/' } }, () => {
    assert.equal(M.openInWebR([]), false);
    assert.equal(M.openInWebR({}), false); // nothing on the bus
    assert.equal(alerts.length, 2);
  });
  withGlobals({ localStorage: fakeStorage(), open: () => null, location: { pathname: '/app/' } }, () => {
    assert.equal(M.openInWebR([{ label: 'A', est: 0.1, se: 0.2 }]), false); // pop-up blocked
  });
});

// TruthCert receipts. The expected MAC is recomputed independently with node:crypto:
// HMAC-SHA-256(key, JSON of the payload with keys sorted at every level), keyHint = first 8 hex of SHA-256(key).
import { createHmac, createHash } from 'node:crypto';
const sortDeep = o => (o === null || typeof o !== 'object') ? o : Array.isArray(o) ? o.map(sortDeep)
  : Object.fromEntries(Object.keys(o).sort().map(k => [k, sortDeep(o[k])]));
const macOf = (key, payload) => createHmac('sha256', key).update(JSON.stringify(sortDeep(payload))).digest('hex');

test('toTruthCert: signs the canonical payload (studies, producedBy, extra) with the given key', async () => {
  const studies = [{ label: 'A', est: 0.1, se: 0.2 }, { label: 'B', est: -0.3, se: 0 }];
  const r = await withGlobals({ AlmBuildInfo: { app: 'forest-plot', version: '1.2', sha: 'abc', builtAt: '2026-01-01' } },
    () => M.toTruthCert(studies, { key: 'k1', extra: { concordance: 1e-9 } }));
  assert.equal(r.ok, true);
  const c = r.receipt;
  assert.equal(c.alg, 'HMAC-SHA-256'); assert.equal(c._schema, 'ma-studies-v1');
  assert.deepEqual(c.studies.map(s => s.label), ['A']);                      // the poisoned row is dropped
  assert.deepEqual(c.producedBy, { app: 'forest-plot', version: '1.2', sha: 'abc', builtAt: '2026-01-01' });
  assert.deepEqual(c.extra, { concordance: 1e-9 });
  assert.equal(c.keyHint, createHash('sha256').update('k1').digest('hex').slice(0, 8));
  assert.equal(c.signature, macOf('k1', { _schema: c._schema, _signedAt: c._signedAt, producedBy: c.producedBy, studies: c.studies, extra: c.extra }));
  // without build info: allmeta/unknown; without extra: no extra key at all
  const d = (await M.toTruthCert(studies, { key: 'k1' })).receipt;
  assert.deepEqual(d.producedBy, { app: 'allmeta', version: 'unknown', sha: 'unknown', builtAt: '' });
  assert.equal('extra' in d, false);
  assert.equal(d.signature, macOf('k1', { _schema: d._schema, _signedAt: d._signedAt, producedBy: d.producedBy, studies: d.studies }));
});

test('toTruthCert / verifyTruthCert: key sources, refusals and tamper detection', async () => {
  const studies = [{ label: 'A', est: 0.1, se: 0.2 }, { label: 'B', est: 0.4, se: 0.3 }];
  // no key anywhere: fail closed
  assert.match((await withGlobals({ localStorage: fakeStorage() }, () => M.toTruthCert(studies))).error, /^no HMAC key/);
  assert.match((await M.toTruthCert(studies, { key: '' })).error, /^no HMAC key/);
  // key from localStorage; the study list from the bus when none is passed
  const ls = fakeStorage(); ls.setItem('truthcert-hmac-key', 'stored');
  const fromLs = await withGlobals({ localStorage: ls }, async () => { M.write(studies); return M.toTruthCert(); });
  assert.equal(fromLs.receipt.keyHint, createHash('sha256').update('stored').digest('hex').slice(0, 8));
  assert.deepEqual(fromLs.receipt.studies.map(s => s.label), ['A', 'B']);
  assert.deepEqual(await withGlobals({ localStorage: ls }, () => M.verifyTruthCert(fromLs.receipt)), { ok: true, valid: true, reason: undefined });
  // opts-only form: toTruthCert({ key }) signs the bus
  const optsOnly = await withGlobals({ localStorage: ls }, () => M.toTruthCert({ key: 'k2' }));
  assert.equal(optsOnly.receipt.studies.length, 2);
  assert.equal(optsOnly.receipt.keyHint, createHash('sha256').update('k2').digest('hex').slice(0, 8)); // opts.key wins over the stored key
  // a one-character stored key is a key
  const ls1 = fakeStorage(); ls1.setItem('truthcert-hmac-key', 'x');
  assert.equal((await withGlobals({ localStorage: ls1 }, () => M.toTruthCert(studies))).receipt.keyHint, createHash('sha256').update('x').digest('hex').slice(0, 8));
  // no WebCrypto: both refuse
  assert.deepEqual(await withGlobals({ crypto: undefined }, () => M.toTruthCert(studies, { key: 'k1' })), { ok: false, error: 'WebCrypto SubtleCrypto unavailable' });
  assert.deepEqual(await withGlobals({ crypto: undefined }, () => M.verifyTruthCert({}, { key: 'k1' })), { ok: false, error: 'WebCrypto SubtleCrypto unavailable' });

  const rc = (await M.toTruthCert(studies, { key: 'k1', extra: { x: 1 } })).receipt;
  assert.deepEqual(await M.verifyTruthCert(rc, { key: 'k1' }), { ok: true, valid: true, reason: undefined });
  assert.deepEqual(await M.verifyTruthCert(rc, { key: 'k2' }), { ok: true, valid: false, reason: 'signature mismatch' });
  const tamper = (f) => { const c = JSON.parse(JSON.stringify(rc)); f(c); return M.verifyTruthCert(c, { key: 'k1' }); };
  assert.equal((await tamper(c => { c.studies[0].est = 0.11; })).valid, false);
  assert.equal((await tamper(c => { c.extra.x = 2; })).valid, false);
  assert.equal((await tamper(c => { c.producedBy.sha = 'x'; })).valid, false);
  assert.equal((await tamper(c => { c._signedAt = '2000-01-01T00:00:00.000Z'; })).valid, false);
  // one hex digit changed (same length) vs a shorter signature
  assert.equal((await tamper(c => { c.signature = (c.signature[0] === '0' ? '1' : '0') + c.signature.slice(1); })).reason, 'signature mismatch');
  assert.deepEqual(await tamper(c => { c.signature = c.signature.slice(2); }), { ok: true, valid: false, reason: 'length mismatch' });
  // refusals
  assert.deepEqual(await M.verifyTruthCert(null, { key: 'k1' }), { ok: false, error: 'receipt missing' });
  assert.deepEqual(await tamper(c => { c._schema = 'x'; }), { ok: false, error: 'wrong schema' });
  assert.deepEqual(await tamper(c => { c.alg = 'MD5'; }), { ok: false, error: 'unsupported alg: MD5' });
  assert.deepEqual(await tamper(c => { c.signature = ''; }), { ok: false, error: 'no signature' });
  assert.deepEqual(await withGlobals({ localStorage: fakeStorage() }, () => M.verifyTruthCert(rc)), { ok: false, error: 'no key for verification' });
  // field order inside a study does not matter (canonical form)
  assert.equal((await tamper(c => { c.studies = c.studies.map(s => Object.fromEntries(Object.entries(s).reverse())); })).valid, true);
});

test('attachButtons: load fills the textarea in the chosen format, save writes the bus; toasts for empty cases', () => {
  const listeners = {}, mk = id => ({ id, value: '', events: [], addEventListener: (t, f) => { listeners[id + ':' + t] = f; }, dispatchEvent(e) { this.events.push(e.type); } });
  const els = { '#load': mk('load'), '#save': mk('save'), '#ta': mk('ta') }, toasts = [], loaded = [];
  const doc = { querySelector: s => els[s] || null };
  const ls = fakeStorage();
  withGlobals({ document: doc, localStorage: ls, Event: class { constructor(t) { this.type = t; } } }, () => {
    assert.equal(M.attachButtons({ btnLoad: '#load', btnSave: '#save', textarea: '#ta', format: 'est-se-label', toast: { show: (m, k) => toasts.push([m, k]) }, onAfterLoad: s => loaded.push(s.length) }), true);
    listeners['load:click']();
    assert.deepEqual(toasts.pop(), ['No shared studies yet.', 'warn']);
    els['#ta'].value = '';
    listeners['save:click']();
    assert.deepEqual(toasts.pop(), ['Nothing to save.', 'warn']);
    els['#ta'].value = '0.1, 0.2, A\n0.3, 0.1, B';
    listeners['save:click']();
    assert.deepEqual(toasts.pop(), ['Saved 2 studies to shared bus.', 'warn']);
    assert.deepEqual(M.read().map(s => s.label), ['A', 'B']);
    els['#ta'].value = '';
    listeners['load:click']();
    assert.equal(els['#ta'].value, '0.1, 0.2, A\n0.3, 0.1, B');
    assert.deepEqual(els['#ta'].events, ['input']); assert.deepEqual(loaded, [2]);
    // no textarea: refused
    assert.equal(M.attachButtons({ btnLoad: '#load', textarea: '#none' }), false);
  });
  withGlobals({ document: doc, localStorage: { getItem() { return null; }, setItem() { throw new Error('quota'); }, removeItem() {} }, Event: class {} }, () => {
    M.attachButtons({ btnSave: '#save', textarea: '#ta', toast: { show: (m, k) => toasts.push([m, k]) } });
    els['#ta'].value = 'A, 0.1, 0.2';
    listeners['save:click']();
    assert.deepEqual(toasts.pop(), ['Could not save to bus.', 'error']);
  });
  assert.equal(M.attachButtons({ textarea: '#ta' }), false); // no document
});
