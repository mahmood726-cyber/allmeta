// nmi page engine (shared/nmi.js) on the B10 case B1 (4 studies, subgroups x=0/1, target 0.511, reference A, independent covariance)
const fs = require('fs'), path = require('path');
const NMI = require(path.resolve(__dirname, '../../shared/nmi.js'));
const L = fs.readFileSync(path.join(__dirname, 'nmi_B1.csv'), 'utf8').trim().split('\n').map(l => l.split(',').map(s => s.trim()));
const studies = L.map(([s, t1, t2, x1, e1, s1, x2, e2, s2]) => ({ study: s, t1, t2, X: [[+x1], [+x2]], TE: [+e1, +e2], se: [+s1, +s2] }));
const out = {};
for (const model of ['fe', 're']) {
  const f = NMI.fit(studies, [0.511], { ref: 'A', model, cov: 'independent', points: 'subgroups' });
  if (!f.ok) throw new Error(f.error);
  out[model] = { contrasts: f.contrasts.map(c => ({ from: c.from, to: c.to, est: c.est, se: c.se })), tau2: f.tau2, Q: f.Q, df: f.df };
}
fs.writeFileSync(path.join(__dirname, 'nmi_page.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.fe.contrasts), out.re.tau2, out.fe.Q, out.fe.df);
