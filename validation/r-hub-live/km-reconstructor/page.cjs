// shared/km-guyot-v1.js (the engine km-reconstructor/index.html runs for the default Guyot method) on the cases R wrote.
const fs = require('fs'), path = require('path'), vm = require('vm');
const sb = {}; sb.window = sb; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../../shared/km-guyot-v1.js'), 'utf8'), sb);
const G = sb.AlmKmGuyot;
const cases = JSON.parse(fs.readFileSync(path.join(process.env.FRESH, 'cases.json'), 'utf8'));
const arr = x => (Array.isArray(x) ? x : [x]);
const out = {};
for (const c of cases) {
  const t = arr(c.t), s = arr(c.s), tr = arr(c.trisk), nr = arr(c.nrisk);
  try {
    const r = G.reconstruct(t.map((v, i) => ({ t: v, s: s[i] })), tr.map((v, i) => ({ t: v, n: nr[i] })), c.tot_events == null ? NaN : c.tot_events, c.maxy);
    const ipd = r.ipd; let st = 0, sk = 0, skk = 0, ev = 0;
    ipd.forEach((p, i) => { st += p.time; sk += (i + 1) * p.time; skk += (i + 1) * p.event; ev += p.event; });
    out[c.id] = { refused: false, n: ipd.length, events: ev, sum_time: st, sum_k_time: sk, sum_k_status: skk };
  } catch (e) { out[c.id] = { refused: true }; }
}
process.stdout.write(JSON.stringify(out));
