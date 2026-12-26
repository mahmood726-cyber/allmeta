// nma-dose-response-app, Clinical Interpretation, "NNT/NNH Calculator" (calculateNNT in the page script).
// Before the fix: a negative odds ratio or risk ratio was accepted (OR -2 at a control event rate of 0.5 gave a
// treated risk of 200%, cut to 100%, and "NNH 2"), and a risk ratio or risk difference that puts the treated risk
// outside 0 to 100% was silently cut to the boundary (RR 3 at CER 0.5: TER shown as 100.0%, NNH 2).
// Reference: TER = CER x RR; TER = OR x CER / (1 - CER + OR x CER); TER = CER + RD; ARR = CER - TER; NNT = 1 / |ARR|.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function fnSrc(src, name) {
  const m = new RegExp('function\\s+' + name + '\\s*\\(').exec(src); assert.ok(m, name);
  let i = src.indexOf('{', m.index), j = i, d = 0;
  for (;; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) break; } }
  return src.slice(m.index, j + 1);
}
function calc(entry, cer, effect, type) {
  const html = readFileSync(new URL('../../../../nma-dose-response-app/' + entry, import.meta.url), 'utf8');
  const els = {}, notes = [];
  const el = id => els[id] || (els[id] = { value: '', textContent: '', style: {} });
  el('nntCER').value = String(cer); el('nntEffect').value = String(effect); el('nntEffectType').value = type;
  const c = { Math, parseFloat, isNaN, Number, Infinity, document: { getElementById: el },
    showNotification: (m, k) => notes.push([m, k]), announce: () => {} };
  vm.createContext(c);
  vm.runInContext(fnSrc(html, 'calculateNNT') + '; calculateNNT();', c);
  const txt = id => String(el(id).textContent);
  return { shown: el('nntResults').style.display === 'grid', nnt: txt('nntValue'), nnh: txt('nnhValue'),
    arr: txt('arrValue'), ter: txt('terValue'), text: txt('nntInterpretation'), notes };
}

for (const entry of ['index.html', 'index.prod.html', 'nma-studio-standalone.html']) {
  test(`${entry}: a negative or zero ratio is refused, with a reason`, () => {
    for (const [type, v] of [['or', -2], ['rr', -2], ['or', 0], ['rr', 0]]) {
      const r = calc(entry, 0.5, v, type);
      assert.ok(!r.shown, `${type} ${v}: results shown (${JSON.stringify(r)})`);
      assert.equal(r.nnh, '');
      assert.ok(r.notes.length === 1 && /greater than 0/.test(r.notes[0][0]), JSON.stringify(r.notes));
    }
  });

  test(`${entry}: a treated risk outside 0 to 100% is refused, not cut to the boundary`, () => {
    for (const [type, cer, v] of [['rr', 0.5, 3], ['rr', 0.2, 6], ['rd', 0.2, -0.3], ['rd', 0.9, 0.2]]) {
      const r = calc(entry, cer, v, type);
      assert.ok(!r.shown, `${type} ${v} at ${cer}: results shown (${JSON.stringify(r)})`);
      assert.ok(r.notes.length === 1 && /treated risk/.test(r.notes[0][0]) && /100%/.test(r.notes[0][0]), JSON.stringify(r.notes));
    }
  });

  test(`${entry}: possible inputs give the textbook numbers`, () => {
    let r = calc(entry, 0.2, 0.5, 'rr');           // TER 0.10, ARR 0.10, NNT 10
    assert.deepEqual([r.shown, r.nnt, r.nnh, r.arr, r.ter], [true, '10', '—', '10.0%', '10.0%']);
    r = calc(entry, 0.2, 2, 'or');                  // TER = 0.4 / 1.2 = 1/3, ARR = -2/15, NNH = ceil(7.5) = 8
    assert.deepEqual([r.shown, r.nnt, r.nnh, r.arr, r.ter], [true, '—', '8', '-13.3%', '33.3%']);
    r = calc(entry, 0.3, -0.1, 'rd');               // TER 0.20, NNT 10
    assert.deepEqual([r.shown, r.nnt, r.nnh, r.ter], [true, '10', '—', '20.0%']);
    r = calc(entry, 0.5, 2, 'rr');                  // TER exactly 100%: still possible
    assert.deepEqual([r.shown, r.nnh, r.ter], [true, '2', '100.0%']);
    r = calc(entry, 0.25, 1, 'or');                 // no difference
    assert.equal(r.shown, true); assert.match(r.text, /No clinically meaningful difference|no difference/i);
  });
}
