// km-reconstructor/index.html parseCurve reads the page's default "digitized curve" box. It kept the
// per-row percent rule (s > 1 -> s/100) that shared/km-fusion-v1.js parsePoints dropped: in a
// percent-scale curve a tail of 1% or less was read as a proportion, so "18, 1" became 100% and
// "24, 0.8" became 80%, and in fusion mode the curve box and the anchors box were read by different
// rules. parseCurve now decides the scale once for the whole list, by the same rule as parsePoints.
// The page's own scripts run in a vm context; nothing of the parser is re-implemented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

function page() {
  const elements = {};
  const el = () => ({ value: '', innerHTML: '', textContent: '', style: {}, disabled: false,
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, appendChild() {}, getContext() { return null; } });
  const document = { getElementById(id) { return elements[id] ||= el(); }, addEventListener() {},
    querySelector() { return el(); }, querySelectorAll() { return []; }, createElement() { return el(); } };
  const window = { addEventListener() {} };
  const context = vm.createContext({ document, window, console });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'shared/km-fusion-v1.js'), 'utf8'), context);
  context.AlmKmFusion = window.AlmKmFusion || context.AlmKmFusion;
  const html = fs.readFileSync(path.join(ROOT, 'km-reconstructor/index.html'), 'utf8');
  for (const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    try { vm.runInContext(script[1], context); } catch (e) { /* start-up DOM work; the parsers are declared before it */ }
  }
  assert.equal(typeof context.parseCurve, 'function', 'page declares parseCurve');
  assert.ok(context.AlmKmFusion && typeof context.AlmKmFusion.parsePoints === 'function', 'shared parser loaded');
  return { elements, context };
}

const P = page();
const round = pts => Array.from(pts, p => [p.t, +p.s.toFixed(6)]);
const curve = text => round(P.context.parseCurve(text));
const anchors = text => round(P.context.AlmKmFusion.parsePoints(text));

const PERCENT_TAIL = '0, 100\n6, 42\n12, 9\n18, 1\n24, 0.8';

test('curve box: a percent list keeps its small late values on the percent scale', () => {
  assert.deepEqual(curve(PERCENT_TAIL), [[0, 1], [6, 0.42], [12, 0.09], [18, 0.01], [24, 0.008]]);
  assert.deepEqual(curve('0,100\n12,45.5\n24,3.1\n36,0.4'), [[0, 1], [12, 0.455], [24, 0.031], [36, 0.004]]);
  assert.deepEqual(curve('0, 100\r\n6, 42\r\n24, 0.8\r\n'), [[0, 1], [6, 0.42], [24, 0.008]]);   // CRLF paste
});

test('curve box and anchors box read the same text the same way', () => {
  for (const text of [
    PERCENT_TAIL,
    '0,1.00\n6,0.88\n12,0.75',
    '0,100\n6,88',
    '6, 0.5\n0, 1',
    '0, 1\n6, 88\n12, 75',            // S(0) = 1 then percent
    '0, 1.0\n6, 88\n12, 0.9',
    '# header\n\n0 100\n6 50\n12 0.5',
  ]) assert.deepEqual(curve(text), anchors(text), JSON.stringify(text));
});

test('curve box: proportion lists, plain percent lists and the page default are unchanged', () => {
  assert.deepEqual(curve('0,1.00\n6,0.88\n12,0.75'), [[0, 1], [6, 0.88], [12, 0.75]]);
  assert.deepEqual(curve('0,100\n6,88'), [[0, 1], [6, 0.88]]);
  assert.deepEqual(curve('0, 1\n6, 88\n12, 75'), [[0, 1], [6, 0.88], [12, 0.75]]);
  const html = fs.readFileSync(path.join(ROOT, 'km-reconstructor/index.html'), 'utf8');
  const def = html.match(/<textarea id="curve"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  const got = curve(def);
  assert.ok(got.length >= 2 && got[0][1] === 1 && got.every(p => p[1] >= 0 && p[1] <= 1), JSON.stringify(got));
  assert.deepEqual(got, anchors(def));
});

test('a row above 100 (a typo such as 101) does not switch a proportion curve to percent', () => {
  const got = curve('0, 1\n6, 0.88\n12, 0.75\n18, 101');
  assert.deepEqual(got.filter(p => p[0] <= 12), [[0, 1], [6, 0.88], [12, 0.75]]);
});

test('the default (digitized) source and fusion mode use the percent reading of the curve box', () => {
  P.elements.curve = { value: PERCENT_TAIL };
  P.elements.anchors = { value: '' };
  P.elements['curve-source'] = { value: 'digitized' };
  assert.deepEqual(round(P.context.effectiveCurve().curve), [[0, 1], [6, 0.42], [12, 0.09], [18, 0.01], [24, 0.008]]);
  P.context.window.AlmKmFusion = P.context.AlmKmFusion;
  P.elements['curve-source'] = { value: 'fusion' };
  P.elements.anchors = { value: '0,100\n12,9' };
  const fz = round(P.context.effectiveCurve().curve);
  assert.deepEqual(fz.find(p => p[0] === 24), [24, 0.008]);
  assert.deepEqual(fz.find(p => p[0] === 18), [18, 0.01]);
});

// A digitized proportion curve may overshoot 1 slightly at its start ("0, 1.004"); that is noise, not a percent
// list, so the curve stays on the 0..1 scale with the overshoot read as 1 (review of the fix above).
test('digitizer overshoot just above 1 does not switch a proportion curve to percent', () => {
  P.elements.curve = { value: '0, 1.004\n6, 0.88\n12, 0.75\n24, 0.5' };
  P.elements.anchors = { value: '' };
  P.elements['curve-source'] = { value: 'digitized' };
  assert.deepEqual(round(P.context.effectiveCurve().curve), [[0, 1], [6, 0.88], [12, 0.75], [24, 0.5]]);
});
