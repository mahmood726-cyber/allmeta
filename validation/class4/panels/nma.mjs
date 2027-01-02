// page side: reads the oracle written by nma.R (exact 17-digit input texts) and emits the same flat keys.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { put, save } from '../lib.mjs';
const { harness, engine } = await import(pathToFileURL(resolve('nma-inconsistency/tests/numerics-harness.mjs')).href);
const oracle = JSON.parse(readFileSync(process.argv[4].replace(/\.json$/, '.oracle.json'), 'utf8'));
const h = harness(), E = engine(h.c);
for (const ds of oracle.datasets) for (const model of ['FE', 'DL', 'PM']) {
  const g = `${ds.name}|${model}`;
  h.elements.get('f-model').value = model;
  h.c.__almIncoLoad(ds.text);
  const st = JSON.parse(JSON.stringify(h.c._almLastInco()));
  const ref = ds.models[model];
  if (st.status === 'refused') { put(`${g}|status`, 'refused'); put(`${g}|refusal`, String(st.reason).slice(0, 80)); continue; }
  put(`${g}|status`, 'ok');
  if (ref.status !== 'ok') continue;   // netmeta refused: status key already differs
  put(`${g}|tau2`, st.tau2); put(`${g}|Q`, st.Q); put(`${g}|df`, st.df); put(`${g}|Qrandom`, st.Qrandom);
  const est = model === 'FE' ? st.estimates : st.estimatesRandom;
  for (const t of ref.trts) { put(`${g}|est:${t}`, est && est[t] ? est[t].est : null); put(`${g}|se:${t}`, est && est[t] ? est[t].se : null); }
  put(`${g}|dbtQ`, st.dbt.Q); put(`${g}|dbtdf`, st.dbt.df); put(`${g}|dbtp`, st.dbt.p);
  if (model === 'FE') { const gg = E.dbt(h.c.parse(ds.text), ref.tau2); for (const [k, q, df] of [['total', gg.Qtotal, gg.dfTotal], ['within', gg.Qwithin, gg.dfWithin], ['between', gg.Q, gg.df]]) { put(`${g}|decomp:${k}:Q`, q); put(`${g}|decomp:${k}:df`, df); } }
  const sp = new Map((st.nodeSplit || []).map((s) => [s.comparison, s]));
  for (const r of ref.nodeSplit) {
    const s = sp.get(r.comparison), c = `${g}|split:${r.comparison}:`;
    put(c + 'direct', s ? s.direct.mean : null); put(c + 'directSe', s ? s.direct.se : null); put(c + 'indirect', s ? s.indirect.mean : null); put(c + 'indirectSe', s ? s.indirect.se : null);
    put(c + 'diff', s ? s.diff : null); put(c + 'seDiff', s ? s.seDiff : null); put(c + 'z', s ? s.z : null); put(c + 'p', s ? s.p : null);
  }
  put(`${g}|nsplit`, (st.nodeSplit || []).length);
}
save();
