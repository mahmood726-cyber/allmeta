'use strict';
// Fail-first: the committed stress results must exist and satisfy the claims in the README.
const fs = require('fs'), path = require('path');
const f = path.join(__dirname, 'bayesmeta-stress.csv');
if (!fs.existsSync(f)) { console.error('FAIL missing bayesmeta-stress.csv'); process.exit(1); }
const [h, ...rows] = fs.readFileSync(f, 'utf8').trim().split(/\r?\n/);
const cols = h.split(',').map(s => s.replace(/"/g, ''));
const r = rows.map(l => { const v = l.split(','); const o = {}; cols.forEach((c, i) => o[c] = v[i].replace(/"/g, '')); return o; });
let bad = 0; const ck = (c, m) => { if (!c) { bad++; console.error('FAIL ' + m); } };
ck(new Set(r.map(x => x.id)).size === 240, '240 datasets');
ck(r.length === 912, '912 fits');
ck(r.filter(x => x.refused === 'TRUE').length === 0, '0 refusals');
const out = r.filter(x => Math.abs(+x.sd_rel) > 0.05);
ck(out.length === 96, '96 fits over 5%');
ck(out.every(x => (x.prior === 'halfcauchy0.5' && x.k === '2') || (x.prior === 'uniform' && x.k === '3')), '>5% only for halfcauchy k=2 and uniform k=3');
ck(Math.max(...r.map(x => Math.abs(+x.mu_abs))) < 2e-4, 'mu agreement < 2e-4');
if (bad) process.exit(1); console.log('ok: bayesmeta stress results consistent with README');
