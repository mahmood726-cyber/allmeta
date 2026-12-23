// Seeded planted-inconsistency benchmark for shared/rob2-check.js. Run: node simulate.cjs  (writes results.json, prints a table)
const C = require('../../../shared/rob2-check.js'), fs = require('fs');
let s = 20261223; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const V = ['Y', 'PY', 'PN', 'N', 'NI'], pick = a => a[Math.floor(rnd() * a.length)];
const LEV = ['low', 'some', 'high'];
function randomAssessment(skew) { // skew: weights favouring a well-conducted trial (Y/PY on 'good' answers is domain specific, so just bias to N/PN for 'bad event' questions is not attempted; uniform vs NI-heavy)
  const a = {}; for (const d of C.ORDER) { a[d] = {}; for (const q of C.DOMAINS[d].qs) a[d][q] = skew === 'ni-light' ? pick(['Y', 'PY', 'PN', 'N']) : pick(V); } return a; }
function judged(ans) { const m = {}; let ok = true; for (const d of C.ORDER) { const r = C.derive(d, ans[d]); if (r.judgement === 'ni') ok = false; m[d] = r.judgement; } m.overall = C.overall(C.ORDER.map(d => m[d])); return ok ? m : null; }
const serious = r => r.issues.filter(i => i.severity !== 'info');
const out = { seed: 20261223, scenarios: {} };
for (const skew of ['uniform', 'ni-light']) {
  const N = 20000, R = { assessments: 0, consistentFlagged: 0, p1: { n: 0, flagged: 0 }, p2: { n: 0, flagged: 0 }, p3: { n: 0, verdictChanged: 0, flagged: 0, byDomain: {} } };
  for (const d of C.ORDER) R.p3.byDomain[d] = { n: 0, changed: 0 };
  while (R.assessments < N) {
    const ans = randomAssessment(skew), m = judged(ans); if (!m) continue; R.assessments++;
    if (serious(C.check({ answers: ans, manual: m })).length) R.consistentFlagged++;               // false alarms on consistent assessments
    const d = pick(C.ORDER), other = LEV.filter(x => x !== m[d]), wrong = pick(other);              // P1: one wrong domain judgement (overall left as the consistent one)
    R.p1.n++; if (serious(C.check({ answers: ans, manual: { ...m, [d]: wrong } })).some(i => i.code === 'DOMAIN_MISMATCH' && i.domain === d)) R.p1.flagged++;
    if (m.overall !== 'low') { R.p2.n++; const lower = LEV[LEV.indexOf(m.overall) - 1]; if (serious(C.check({ answers: ans, manual: { ...m, overall: lower } })).some(i => i.code === 'OVERALL_TOO_LOW')) R.p2.flagged++; } // P2: overall one level too low
    const dd = pick(C.ORDER), q = pick(C.DOMAINS[dd].qs), old = ans[dd][q], nv = pick(V.filter(v => v !== old));   // P3: one mis-entered answer, judgements left from the original answers
    const ans2 = JSON.parse(JSON.stringify(ans)); ans2[dd][q] = nv; const changed = C.derive(dd, ans2[dd]).judgement !== m[dd];
    R.p3.n++; R.p3.byDomain[dd].n++; if (changed) { R.p3.verdictChanged++; R.p3.byDomain[dd].changed++; }
    if (serious(C.check({ answers: ans2, manual: m })).some(i => i.code === 'DOMAIN_MISMATCH' && i.domain === dd)) R.p3.flagged++;
  }
  out.scenarios[skew] = R;
}
fs.writeFileSync(__dirname + '/results.json', JSON.stringify(out, null, 1));
for (const [k, R] of Object.entries(out.scenarios)) {
  console.log(k, 'consistent assessments flagged (error/warn):', R.consistentFlagged, 'of', R.assessments);
  console.log('  P1 wrong domain judgement flagged:', R.p1.flagged, 'of', R.p1.n, '| P2 overall too low flagged:', R.p2.flagged, 'of', R.p2.n);
  console.log('  P3 one mis-entered answer: verdict changed in', R.p3.verdictChanged, 'of', R.p3.n, '(' + (100 * R.p3.verdictChanged / R.p3.n).toFixed(1) + '%); flagged', R.p3.flagged, '; by domain', Object.entries(R.p3.byDomain).map(([d, v]) => d + ' ' + (100 * v.changed / v.n).toFixed(0) + '%').join(' '));
}
