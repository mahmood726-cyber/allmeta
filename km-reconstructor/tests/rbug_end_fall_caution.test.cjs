'use strict';
// node --test km-reconstructor/tests/rbug_end_fall_caution.test.cjs
// Round four (2027-01-01). On 3 of 200 simulated arms digitised exactly, the reconstructed curve ended 0.12 to 0.18 above
// the true curve: the last patient has an event (true survival falls to 0), but the Guyot/IPDfromKM guess of the number
// censored after the last at-risk time had already used up everyone at risk, so the final fall got no event. The last
// point is KEPT by the clean-up, so cautions M1 and M2 do not fire, and K1-K3 do not apply: nothing was said. The numbers
// are IPDfromKM's (parity is tested elsewhere) and stay; the page now says so next to the result.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const PAGE = path.join(__dirname, '..', 'index.html');
function load() {
  const html = fs.readFileSync(PAGE, 'utf8');
  const ids = new Set([...html.matchAll(/\bid\s*=\s*"([^"]+)"/g)].map(m => m[1]));
  const els = new Map();
  const el = (id) => ({ id, value: '', innerHTML: '', textContent: '', style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, closest() { return null; }, nextElementSibling: null, querySelector() { return null; }, querySelectorAll() { return []; } });
  const document = { readyState: 'complete', body: el('body'), addEventListener() {}, createElement: el,
    querySelector() { return null; }, querySelectorAll() { return []; },
    getElementById(id) { if (!ids.has(id)) return null; if (!els.has(id)) els.set(id, el(id)); return els.get(id); } };
  const sb = { document, console, Math, JSON, Number, String, Array, Object, Set, Map, isFinite, parseFloat, parseInt,
    setTimeout() { return 0; }, navigator: {}, localStorage: { getItem() { return null; }, setItem() {} } };
  sb.window = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) {
    const src = (m[1].match(/\bsrc\s*=\s*"([^"]+)"/i) || [])[1];
    if (src && src.startsWith('../hub/')) continue;
    vm.runInContext(src ? fs.readFileSync(path.resolve(path.dirname(PAGE), src), 'utf8') : m[2], ctx);
  }
  return { ctx, document };
}
function runWith(curve, risk) {
  const { ctx, document } = load();
  document.getElementById('curve').value = curve;
  document.getElementById('risk').value = risk;
  document.getElementById('tot-events').value = '';
  document.getElementById('surv-scale').value = '1';
  vm.runInContext('run()', ctx);
  const ipd = vm.runInContext('IPD', ctx), box = document.getElementById('km-cautions');
  return { ipd, text: String(box.textContent), shown: box.style.display !== 'none', err: String(document.getElementById('km-error').textContent) };
}
// the same simulation as round three's check (hard-checks/round4-ipd-2027-01-01/guyot.cjs); arm 28 is one of the three
function arms(upto) {
  let s = 1234; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const out = [];
  for (let it = 0; it <= upto; it++) {
    const N = 40 + Math.floor(rnd() * 360), h = 0.03 + rnd() * 0.15, cr = rnd() * 0.05, adm = 12 + rnd() * 48;
    const ipd = Array.from({ length: N }, () => { const t = -Math.log(1 - rnd()) / h, c = Math.min(-Math.log(1 - rnd()) / (cr + 1e-6), adm * (0.5 + 0.5 * rnd())); return { time: Math.min(t, c), event: t <= c ? 1 : 0 }; });
    const ts = [...new Set(ipd.filter(r => r.event === 1).map(r => r.time))].sort((a, b) => a - b);
    let S = 1; const k = [];
    for (const t of ts) { const Y = ipd.filter(r => r.time >= t).length, d = ipd.filter(r => r.time === t && r.event === 1).length; S *= 1 - d / Y; k.push({ t, s: S }); }
    const tmax = Math.max(...ipd.map(r => r.time));
    const nint = 4 + Math.floor(rnd() * 5), risk = [];
    for (let j = 0; j < nint; j++) { const t = tmax * j / nint; risk.push({ t, n: ipd.filter(r => r.time >= t).length }); }
    out.push({ N, k, tmax, risk: risk.filter(x => x.n > 0), lastIsEvent: ipd.some(r => r.time === tmax && r.event === 1) });
  }
  return out;
}
const A = arms(28);
const text = (a) => ({ curve: ['0, 1'].concat(a.k.map(p => p.t + ', ' + p.s)).join('\n'), risk: a.risk.map(r => r.t + ', ' + r.n).join('\n') });
const kmEnd = (ipd) => { const ts = [...new Set(ipd.filter(r => r.event === 1).map(r => r.time))].sort((a, b) => a - b); let S = 1;
  for (const t of ts) { S *= 1 - ipd.filter(r => r.time === t && r.event === 1).length / ipd.filter(r => r.time >= t).length; } return S; };

test('a final fall that gets no event is stated (arm 28: true curve ends at 0, reconstruction at 0.177)', () => {
  const a = A[28]; assert.strictEqual(a.N, 64); assert.ok(a.lastIsEvent); assert.strictEqual(a.k[a.k.length - 1].s, 0);
  const t = text(a), r = runWith(t.curve, t.risk);
  assert.strictEqual(r.err, '');
  assert.strictEqual(r.ipd.length, 64);
  assert.ok(Math.abs(kmEnd(r.ipd) - 0.1766) < 5e-4, String(kmEnd(r.ipd)));   // IPDfromKM's numbers, unchanged
  assert.ok(r.shown && /Your curve ends at time [\d.]+ with survival 0\.000, but the reconstructed curve ends at survival 0\.177/.test(r.text), r.text);
});

test('no such caution where the reconstructed curve ends within 0.02 of the entered one; it needs a gap above 0.05', () => {
  let agree = 0, fired = 0;
  for (let i = 0; i < 28; i++) {
    const a = A[i]; if (a.k.length < 5) continue;
    const t = text(a), r = runWith(t.curve, t.risk), said = /reconstructed curve ends at survival/.test(r.text);
    const gap = kmEnd(r.ipd) - a.k[a.k.length - 1].s;
    if (Math.abs(gap) < 0.02) { agree++; assert.ok(!said, i + ': ' + r.text); }
    if (said) { fired++; assert.ok(gap > 0.05, i + ': caution on a gap of ' + gap); }
  }
  assert.ok(agree >= 10, 'arms that agree: ' + agree);
  assert.ok(fired <= 6, 'caution on ' + fired + ' of 28 arms');
});
