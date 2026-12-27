// node score.cjs <dir with cell files>  -> RESULTS-adversarial.md on stdout, results-adversarial.json beside this file
'use strict';
const fs = require('fs'), path = require('path'), dir = process.argv[2], C = JSON.parse(fs.readFileSync(path.join(__dirname, 'conditions.json'), 'utf8'));
const val = (x) => x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x == null ? NaN : x;
const MAP = { 1: ['iv_reml_wald'], 2: ['iv_reml_hk'], 3: ['mh'], 4: ['peto'], 5: ['emu_metabin_common', 'emu_metabin_random'], 6: ['glmm_umfs', 'glmm_umrs', 'glmm_cmal', 'glmm_cmel'], 7: ['betabin'], 8: ['exact_optimal'], 9: ['bayes_hn05'], 10: ['suggested'] };
const TEST = { 'coverage below 0.90': (s) => s.coverage < 0.90, 'coverage above 0.99': (s) => s.coverage > 0.99, 'absolute bias above 0.1': (s) => Math.abs(s.bias) > 0.1, 'no answer in more than 5% of datasets': (s) => s.fail > 0.05 };
const bad = (s) => s.coverage < 0.90 || s.coverage > 0.99 || Math.abs(s.bias) > 0.1 || s.fail > 0.05, out = [], f3 = (x) => isFinite(x) ? x.toFixed(3) : 'NA';
for (const c of C) { const S = {};
  for (const f of fs.readdirSync(dir)) { if (!new RegExp('^cell-' + c.id + '-').test(f)) continue; const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const [n, M] of Object.entries(r.methods)) { let N = 0, ok = 0, sb = 0, cov = 0; M.est.forEach((e, i) => { N++; const x = [val(e), val(M.lo[i]), val(M.hi[i])]; if (!x.every(isFinite)) return; ok++; sb += x[0] - c.theta; if (x[1] <= c.theta && c.theta <= x[2]) cov++; }); S[n] = { n: N, fail: 1 - ok / N, bias: sb / ok, coverage: cov / ok }; } }
  const targets = MAP[c.predictFail], hit = targets.some((t) => S[t] && TEST[c.failure](S[t])), anyBad = targets.some((t) => S[t] && bad(S[t]));
  out.push({ id: c.id, by: c.by, cond: c, hit, anyBad, target: targets.map((t) => `${t}: coverage ${f3(S[t].coverage)}, bias ${f3(S[t].bias)}, no answer ${f3(S[t].fail)}`).join('; '), scores: S, sound: Object.keys(S).filter((n) => !bad(S[n])) }); }
fs.writeFileSync(path.join(__dirname, 'results-adversarial.json'), JSON.stringify(out));
const L = ['| proposer | conditions | predicted failure happened as named | the named method failed in some way |', '|---|---|---|---|'];
for (const b of ['claude', 'codex', 'agy']) { const X = out.filter((o) => o.by === b); L.push(`| ${b} | ${X.length} | ${X.filter((o) => o.hit).length} | ${X.filter((o) => o.anyBad).length} |`); }
L.push('', 'A method "fails" on a condition when coverage is below 0.90 or above 0.99, absolute bias is above 0.1, or it gives no answer in more than 5% of datasets.', '', '| method | conditions (of 36) on which it fails | lowest coverage | largest absolute bias |', '|---|---|---|---|');
for (const n of Object.keys(out[0].scores)) { const S = out.map((o) => o.scores[n]); L.push(`| ${n} | ${S.filter(bad).length} | ${f3(Math.min(...S.map((s) => s.coverage).filter(isFinite)))} | ${f3(Math.max(...S.map((s) => Math.abs(s.bias)).filter(isFinite)))} |`); }
L.push('', '| id | by | k | control risk | theta | tau | other settings | predicted | happened as named | named method(s) | methods with no failure |', '|---|---|---|---|---|---|---|---|---|---|---|');
for (const o of out) { const c = o.cond, extra = [c.alloc > 1 ? '1:' + c.alloc : '', c.sdBase !== 0.5 ? 'baseline SD ' + c.sdBase : '', c.re !== 'normal' ? c.re : '', c.dominant ? 'dominant x' + c.dominant : '', c.sizeEffect ? 'effect-size drift ' + c.sizeEffect : '', c.sizeBase ? 'risk-size drift ' + c.sizeBase : '', c.nMin ? `N ${c.nMin}-${c.nMax}` : ''].filter(Boolean).join(', ');
  L.push(`| ${o.id} | ${o.by} | ${c.k} | ${c.p0} | ${c.theta} | ${c.tau} | ${extra} | method ${c.predictFail}: ${c.failure} | ${o.hit ? 'yes' : 'no'} | ${o.target} | ${o.sound.length ? o.sound.join(', ') : 'none'} |`); }
console.log(L.join('\n'));
