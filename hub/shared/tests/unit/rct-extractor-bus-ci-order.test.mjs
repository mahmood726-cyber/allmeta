// rct-extractor: the rows it hands to the meta-analysis bus (window.__almRctBus, the same serialisation the
// "Send to workbench" and "Send to forest plot" buttons use). The SE was taken from the confidence limits without
// checking that upper > lower or that the estimate lies between them, and rows were kept whenever te and se were
// finite. Reversed limits gave a NEGATIVE SE, equal limits an SE of 0, and those rows were counted in the "Pushed N"
// message and written to the clipboard lines. Found by the R-package bug bench (lane mf-escalc); same class as a
// fault seen in metafor's conv.wald (audit rows M33/M34).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// The page script is an ES module that imports pdf.js, so the bus block is cut out of it and run on its own.
const html = readFileSync(new URL('../../../../rct-extractor/index.html', import.meta.url), 'utf8');
const a = html.indexOf('const RATIO_TYPES'), b = html.indexOf('function validatePushRows'), c = html.indexOf('function busPayloadFromRows'),
  d = html.indexOf('function readBusStudies'), e = html.indexOf('window.__almRctBus'), f = html.indexOf('document.getElementById("btn-send-workbench")');
assert.ok(a > 0 && b > a && c > b && d > c && e > d && f > e, 'bus block found in the page');
const ctx = vm.createContext({ window: {}, Z975: 1.959963984540054 });
vm.runInContext(html.slice(a, html.lastIndexOf('\n', html.lastIndexOf('//', b))) + '\n' + html.slice(c, d) + '\n' + html.slice(e, f), ctx);
const bus = xs => JSON.parse(JSON.stringify(ctx.window.__almRctBus(xs)));
const E = (effect_type, point_estimate, lower, upper, extra) => Object.assign({ effect_type, point_estimate, ci: { lower, upper } }, extra);
const usable = r => r && Number.isFinite(r.te) && Number.isFinite(r.se) && r.se > 0;

test('a well-formed ratio and difference still give te and SE from the limits', () => {
  const r = bus([E('HR', 0.8, 0.6, 0.8 * 0.8 / 0.6)]);
  assert.ok(Math.abs(r.rows[0].te - Math.log(0.8)) < 1e-15 && Math.abs(r.rows[0].se - Math.log(0.8 / 0.6) / 1.959963984540054) < 1e-12);
  assert.equal(r.payload.studies.length, 1);
  const d = bus([E('MD', -2, -5, 1)]);
  assert.ok(Math.abs(d.rows[0].se - 6 / (2 * 1.959963984540054)) < 1e-12 && d.payload.studies.length === 1);
  const s = bus([E('OR', 3, 9, 1, { standard_error: 0.25 })]);
  assert.equal(s.rows[0].se, 0.25, 'a reported SE is used as given');
});

test('reversed, zero-width or inconsistent limits never produce a row that is sent', () => {
  const cases = {
    'ratio, limits reversed': E('HR', 0.8, 1.07, 0.6), 'difference, limits reversed': E('MD', -2, 1, -5),
    'ratio, zero width': E('OR', 1.5, 1.5, 1.5), 'difference, zero width': E('MD', 2, 2, 2),
    'ratio outside its limits': E('RR', 2.5, 0.6, 1.1), 'difference outside its limits': E('SMD', 5, -1, 2),
    'reported SE of zero': E('MD', 1, 0, 2, { standard_error: 0 }), 'reported SE negative': E('HR', 1.2, 1, 1.5, { standard_error: -0.1 }),
  };
  for (const [name, e] of Object.entries(cases)) {
    const r = bus([e]);
    assert.ok(!usable(r.rows[0]), `${name}: no usable row, got te ${r.rows[0] && r.rows[0].te}, se ${r.rows[0] && r.rows[0].se}`);
    assert.equal(r.payload.studies.length, 0, `${name}: nothing in the payload`);
  }
  const mixed = bus([E('HR', 0.8, 0.6, 1.07), E('HR', 0.8, 1.07, 0.6), E('HR', 0.7, 0.5, 0.98)]);
  assert.equal(mixed.payload.studies.length, 2, 'the good rows either side are still sent');
});
