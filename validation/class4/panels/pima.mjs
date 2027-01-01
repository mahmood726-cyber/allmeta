import { createRequire } from 'node:module';
import { load, put, save } from '../lib.mjs';
const P = createRequire(import.meta.url)('../../../shared/pima.js');
const inp = load();
for (const d of inp.datasets) for (const alpha of inp.alphas) {
  for (const m of ['HTS', 'HK', 'SJ', 'KR', 'APX', 'PL', 'BC']) {
    const g = `${d.id}|${alpha}|${m}`;
    let r = null;
    try { r = (m === 'PL' || m === 'BC') ? P.cima(d.y, d.se, { method: m, alpha }) : P.pima(d.y, d.se, { method: m, alpha }); } catch (e) { r = null; }
    for (const f of ['muhat', 'tau2h', 'lpi', 'upi', 'lci', 'uci']) { if ((m === 'PL' || m === 'BC') && (f === 'lpi' || f === 'upi')) continue; put(`${g}|${f}`, r ? r[f] : null); }
  }
}
for (const d of inp.datasets) for (const alpha of inp.alphas) {
  const g = `${d.id}|${alpha}|PLexact`; let r = null;
  try { r = P.cima(d.y, d.se, { method: 'PL', alpha, tight: true }); } catch (e) { r = null; }
  for (const f of ['muhat', 'tau2h', 'lci', 'uci']) put(`${g}|${f}`, r ? r[f] : null);
}
// bootstrap: same compiled-sampler call as validate/pimeta-bootstrap-native.R
inp.datasets.forEach((d, i) => {
  if (d.y.length > 12) return;
  const seed = 1000 + i, g = `${d.id}|0.05|boot`;
  let r = null;
  try { r = P.pima(d.y, d.se, { method: 'boot', alpha: 0.05, B: 6000, seed, sampling: 'table', nodes: 400 }); } catch (e) { r = null; }
  for (const f of ['muhat', 'tau2h', 'lpi', 'upi', 'lci', 'uci']) put(`${g}|${f}`, r ? r[f] : null);
});
save();
