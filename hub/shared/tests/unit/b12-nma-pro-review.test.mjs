// nma-pro-v2 review fixes (2026-12-11): Bayesian tau priors, the "Bayes factor" card, trim-and-fill.
// Runs BayesianNMA / PublicationBias of nma-pro-v2/nma-pro-v8.0.html. R values: R 4.6.0, metafor 5.2-1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const file = rel => fileURLToPath(new URL(`../../../../${rel}`, import.meta.url));
const html = readFileSync(file('nma-pro-v2/nma-pro-v8.0.html'), 'utf8').replace(/\r\n/g, '\n');

function load() {
  const main = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('const Stats='));
  // Statistics objects only: everything from the start of the script up to the object after PublicationBias.
  const pb = main.indexOf('const PublicationBias=');
  const end = main.indexOf('\n};', pb) + 3;
  assert.ok(pb > 0 && end > pb);
  const c = vm.createContext({ setTimeout, console: { log() {}, warn() {} }, document: { getElementById: () => null, addEventListener() {} } });
  c.window = c;
  vm.runInContext(readFileSync(file('shared/upper-tail.js'), 'utf8'), c);
  const object = (name, close) => { const i = main.indexOf(`const ${name}={`); return main.slice(i, main.indexOf(close, i) + close.length); };
  const later = object('ArmLevelBinomialNMA', '\n}};') + '\n' + object('PriorSensitivity', '\n};');
  return vm.runInContext(`${main.slice(0, end)}\n${later}\n;({BayesianNMA,PublicationBias,TreatmentRanking,FrequentistNMA,AppState,ArmLevelBinomialNMA,PriorSensitivity})`, c);
}
const L = load();
const close = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, want ${want}`);

// R: y=c(.1,.4,-.2,.6,.35); v=c(.04,.09,.06,.1,.05); g=seq(1e-4,6,by=1e-4)  # g = tau
//    post=function(lp){l=sapply(g,function(t){w=1/(v+t^2);m=sum(w*y)/sum(w)
//      c(.5*sum(log(w))-.5*log(sum(w))-.5*sum(w*(y-m)^2),m,1/sum(w))}); w=exp(l[1,]+lp-max(l[1,]+lp)); w=w/sum(w)
//      m=sum(w*l[2,]); c(sum(w*g^2), sqrt(sum(w*(l[3,]+l[2,]^2))-m^2))}       # mean of tau2, SD of mu
//    post(-g^2/.5); post(-log(1+(g/.5)^2)); post(ifelse(g<2,0,-Inf)); post(-2*g);
//    post(-log(g)-.5*((log(g)+1)/.5)^2); post(-.5*((g-.3)/.2)^2); post(-3*log(g^2)-.2/g^2+log(g))
const PRIORS = [
  [{ type: 'halfnormal', scale: 0.5 }, 0.0836738, 0.171894],
  [{ type: 'halfcauchy', scale: 0.5 }, 0.0878824, 0.174276],
  [{ type: 'uniform', upper: 2 }, 0.1714833, 0.217417],
  [{ type: 'exponential', rate: 2 }, 0.0776762, 0.168205],
  [{ type: 'lognormal', meanlog: -1, sdlog: 0.5 }, 0.1134047, 0.188823],
  [{ type: 'informative', mean: 0.3, sd: 0.2 }, 0.085492, 0.173128],
  [{ type: 'invgamma', shape: 2, scale: 0.2 }, 0.1129039, 0.188592]
];
for (const [prior, tau2, sdMu] of PRIORS) {
  test(`Bayesian chain with the ${prior.type} prior matches numerical integration`, () => {
    const y = [0.1, 0.4, -0.2, 0.6, 0.35], v = [0.04, 0.09, 0.06, 0.1, 0.05];
    const N = 60000, burn = 5000;
    const ch = L.BayesianNMA.runChain(y.map(() => [1]), y, v, 5, 1, N + burn, prior, L.TreatmentRanking.createSeededRNG(20261211), 'random', null, undefined, burn);
    const t = ch.tau2.slice(burn), m = ch.beta.slice(burn).map(b => b[0]);
    const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
    const mb = mean(m);
    // Monte Carlo slack 8% for tau2 (heavy tail), 3% for the SD; without the Jacobian half-normal gives 0.175 / 0.219.
    close(mean(t), tau2, 0.08 * tau2, 'posterior mean of tau2');
    close(Math.sqrt(mean(m.map(x => (x - mb) ** 2))), sdMu, 0.03 * sdMu, 'posterior SD of the effect');
  });
}

test('no "Bayes factor" is computed or shown', () => {
  assert.equal(typeof L.BayesianNMA.calcBayesFactor, 'undefined');
  assert.ok(!/BF10|Bayes Factor/.test(html));
});

// R: y=c(.1,.2,.25,.3,.45,.6,.8,1.1,1.4); v=c(.005,.008,.01,.02,.03,.05,.08,.12,.2); t=trimfill(rma(y,v))
//    t$k0 4, rma 0.421768195, t$beta 0.229704357, side left, filled -0.18537524 -0.38537524 -0.68537524 -0.98537524
const Y = [0.1, 0.2, 0.25, 0.3, 0.45, 0.6, 0.8, 1.1, 1.4], V = [0.005, 0.008, 0.01, 0.02, 0.03, 0.05, 0.08, 0.12, 0.2];
test('trim-and-fill matches metafor trimfill (L0), both sides', () => {
  for (const s of [1, -1]) {
    const r = L.PublicationBias.trimAndFill(Y.map(x => s * x), V.map(Math.sqrt), 0.06020501);
    assert.equal(r.k0, 4);
    close(r.originalEstimate, s * 0.421768195, 1e-5, 'original');
    close(r.adjustedEstimate, s * 0.229704357, 1e-5, 'adjusted');
    const f = r.filledStudies.map(x => s * x.yi).sort((a, b) => b - a);
    [-0.18537524, -0.38537524, -0.68537524, -0.98537524].forEach((w, i) => close(f[i], w, 1e-4, 'filled value'));
  }
});

// R: d=escalc("RR",ai=tpos,bi=tneg,ci=cpos,di=cneg,data=dat.bcg); t=trimfill(rma(yi,vi,data=d)); c(t$k0,t$beta)  # 1, -0.657082801 (rma -0.714532348)
test('trim-and-fill matches metafor on the BCG trials', () => {
  const t = [[4, 119, 11, 128], [6, 300, 29, 274], [3, 228, 11, 209], [62, 13536, 248, 12619], [33, 5036, 47, 5761], [180, 1361, 372, 1079], [8, 2537, 10, 619], [505, 87886, 499, 87892], [29, 7470, 45, 7232], [17, 1699, 65, 1600], [186, 50448, 141, 27197], [5, 2493, 3, 2338], [27, 16886, 29, 17825]];
  const y = t.map(([a, b, c, d]) => Math.log(a / (a + b) / (c / (c + d)))), v = t.map(([a, b, c, d]) => 1 / a - 1 / (a + b) + 1 / c - 1 / (c + d));
  const r = L.PublicationBias.trimAndFill(y, v.map(Math.sqrt), 0.3132);
  assert.equal(r.k0, 1);
  close(r.originalEstimate, -0.7145323, 1e-4, 'original');
  close(r.adjustedEstimate, -0.657082801, 1e-4, 'adjusted');
});

test('trim-and-fill is refused when rows compare different pairs; a reversed pair is turned round', () => {
  const rows = Y.map((yi, i) => ({ treatment1: 'A', treatment2: 'B', yi, vi: V[i] }));
  const tf = r => L.PublicationBias.analyze({ processed: r, tau2: 0.06 }).trimFill;
  const ref = tf(rows);
  assert.equal(ref.k0, 4);
  const flip = rows.map((s, i) => i === 8 ? { treatment1: 'B', treatment2: 'A', yi: -s.yi, vi: s.vi } : s);
  close(tf(flip).adjustedEstimate, ref.adjustedEstimate, 1e-12, 'reversed row');
  const mixed = tf(rows.map((s, i) => i < 4 ? { ...s, treatment2: 'C' } : s));
  assert.equal(mixed.applicable, false);
  assert.equal(mixed.adjustedEstimate, undefined);
});

// R, by summing over a grid: theta1 ~ N(mu, tau2/2), theta2 ~ N(mu + d, tau2/2), mu and d ~ N(0, 10^2), tau ~ half-normal(0, 1)
// e1=c(10,22,5,40,8,18); n1=c(100,150,60,200,80,120); e2=c(18,20,14,38,20,40); n2=c(100,140,65,210,85,118)
// z=seq(-6,6,length=41); wz=dnorm(z)/sum(dnorm(z)); d=seq(-1.5,2.5,length=51); tau=seq(.02,4,length=80); ll=matrix(0,51,80)
// for(s in 1:6){m=qlogis((e1[s]+e2[s])/(n1[s]+n2[s]))+seq(-2,2,length=49); for(j in 1:80) for(i in 1:51)
//   ll[i,j]=ll[i,j]+log(sum(dnorm(m,d[i]/2,sqrt(100+tau[j]^2/4))*(outer(m,d[i]+tau[j]*z,function(m,x)
//     dbinom(e1[s],n1[s],plogis(m-x/2))*dbinom(e2[s],n2[s],plogis(m+x/2)))%*%wz)))}
// lp=ll+outer(-d^2/200,-tau^2/2,"+"); p=exp(lp-max(lp)); p=p/sum(p)   # mean of d 0.559, mean of tau2 0.423
const EV = [[10, 100, 18, 100], [22, 150, 20, 140], [5, 60, 14, 65], [40, 200, 38, 210], [8, 80, 20, 85], [18, 120, 40, 118]];
const arms = k => EV.map(([e1, n1, e2, n2], i) => ({ name: `S${i}`, treatment1: 'A', events1: e1 * k, n1: n1 * k, treatment2: 'B', events2: e2 * k, n2: n2 * k }));
test('arm-level binomial model: the data inform tau2, as in numerical integration', () => {
  const r = L.ArmLevelBinomialNMA.analyze(arms(1), { reference: 'A' });
  close(r.treatments[1].logOR, 0.559, 0.03, 'log OR');
  close(r.tau2.mean, 0.423, 0.06, 'tau2');
  // six identical large studies: no heterogeneity
  const same = L.ArmLevelBinomialNMA.analyze(arms(1).map(s => ({ ...s, events1: 1000, n1: 10000, events2: 1500, n2: 10000 })), { reference: 'A' });
  assert.ok(same.tau2.mean < 0.02, `tau2 ${same.tau2.mean}`);
});

test('arm-level binomial model: a three-arm study entered as three rows counts each arm once', () => {
  const two = [...arms(1), { name: 'M', treatment1: 'A', events1: 10, n1: 100, treatment2: 'B', events2: 14, n2: 100 }, { name: 'M', treatment1: 'A', events1: 10, n1: 100, treatment2: 'C', events2: 20, n2: 100 }];
  const three = [...two, { name: 'M', treatment1: 'B', events1: 14, n1: 100, treatment2: 'C', events2: 20, n2: 100 }];
  const run = s => L.ArmLevelBinomialNMA.analyze(s, { reference: 'A', nIter: 400, burnin: 100 });
  assert.equal(JSON.stringify(run(three)), JSON.stringify(run(two)));
  const odd = L.ArmLevelBinomialNMA.analyze([...two, { ...three.at(-1), events1: 15 }], { reference: 'A' });
  assert.equal(odd.applicable, false);
  assert.match(odd.message, /^M: the B arm has different numbers/);
});

test('prior sensitivity shows tau2 and P(best) from the Bayesian sampler', async () => {
  L.AppState.reference = 'A';
  const r = await L.PriorSensitivity.analyze(arms(1));
  assert.equal(r.results.length, 4);
  const own = L.BayesianNMA.analyze(arms(1), { reference: 'A', effectMeasure: 'OR', nChains: 4, nIter: 40000, burnin: 2000, thin: 2, priorTau: { type: 'halfnormal', scale: 0.2 }, seed: 5 });
  close(r.results[2].tau2, own.summary.tau2.mean, 0.1 * own.summary.tau2.mean, 'tau2, half-normal(0, 0.2)');
  assert.equal(r.results[2].bestTreatment, 'A');
  close(r.results[2].pBest, own.samples.beta.filter(b => b[0] > 0).length / own.samples.beta.length, 0.02, 'P(best)');
});

test('Egger, Begg, PET-PEESE and the selection model need one pair of treatments', () => {
  const rows = Y.map((yi, i) => ({ treatment1: 'A', treatment2: 'B', yi, vi: V[i] }));
  const run = r => L.PublicationBias.analyze({ processed: r, tau2: 0.06 });
  const ref = run(rows);
  assert.ok(Number.isFinite(ref.egger.pValue));
  const mixed = run(rows.map((s, i) => i < 4 ? { ...s, treatment2: 'C' } : s));
  for (const k of ['egger', 'begg', 'petPeese', 'selectionModel']) {
    assert.equal(mixed[k].applicable, false, k);
    assert.equal(mixed[k].pValue, undefined, k);
  }
  assert.equal(mixed.summary.risk, 'Not assessed');
  const flipped = run(rows.map((s, i) => i === 8 ? { treatment1: 'B', treatment2: 'A', yi: -s.yi, vi: s.vi } : s));
  for (const k of ['egger', 'begg', 'petPeese', 'selectionModel']) assert.equal(JSON.stringify(flipped[k]), JSON.stringify(ref[k]), k);
});

test('a sample size that is not a whole number above 0 is refused, row by row', () => {
  const row = arms(1)[0];
  for (const bad of [99.5, 0, -5, 'x']) {
    const [refused, kept] = L.FrequentistNMA.calcEffects([{ ...row, n2: bad }, row], 'OR');
    assert.ok(!Number.isFinite(refused.yi), String(bad));
    assert.match(refused.notComputableReason, /n2 = .* is not a whole number above 0/);
    assert.ok(Number.isFinite(kept.yi));
  }
  // an entered effect does not hide a bad sample size
  assert.ok(!Number.isFinite(L.FrequentistNMA.calcEffects([{ ...row, n1: 10.5, yi: 0.2, se: 0.1 }], 'OR')[0].yi));
  assert.equal(L.ArmLevelBinomialNMA.analyze([...arms(1), { ...row, name: 'X', n1: 99.5 }], { reference: 'A' }).applicable, false);
});

test('publication-bias numbers keep one direction whatever the row order, and name it', () => {
  const rows = Y.map((yi, i) => ({ treatment1: 'B', treatment2: 'A', yi, vi: V[i] }));
  const run = (r, reference) => L.PublicationBias.analyze({ processed: r, tau2: 0.06, reference });
  const ref = run(rows, 'A');
  assert.equal(ref.comparison, 'B vs A');
  assert.equal(ref.trimFill.comparison, 'B vs A');
  close(ref.trimFill.originalEstimate, 0.421768195, 1e-5, 'B vs A');
  // only the first row entered the other way round: same numbers
  const first = run(rows.map((s, i) => i === 0 ? { treatment1: 'A', treatment2: 'B', yi: -s.yi, vi: s.vi } : s), 'A');
  for (const k of ['egger', 'begg', 'petPeese', 'selectionModel', 'trimFill']) assert.equal(JSON.stringify(first[k]), JSON.stringify(ref[k]), k);
  // the reference decides the direction; without it (or when it is not in the pair) the first name alphabetically is the comparator
  const other = run(rows, 'B');
  assert.equal(other.comparison, 'A vs B');
  close(other.trimFill.originalEstimate, -0.421768195, 1e-5, 'A vs B');
  close(other.egger.intercept, -ref.egger.intercept, 1e-9, 'Egger');
  assert.equal(run(rows, 'C').comparison, 'B vs A');
});

// R: trimfill(rma(c(.1,.5,.9), c(.01,.05,.1))): k0 2, side left, 0.426861465 -> 0.1
//    trimfill(rma(c(-.3,-.1,0,.1,.3), c(.01,.04,.09,.04,.01))): k0 0, side left
test('trim-and-fill at k = 3 and on exactly mirrored data, as metafor', () => {
  const a = L.PublicationBias.trimAndFill([0.1, 0.5, 0.9], [0.01, 0.05, 0.1].map(Math.sqrt));
  assert.equal(a.k0, 2);
  assert.equal(a.side, 'left');
  close(a.originalEstimate, 0.426861465, 1e-5, 'original');
  close(a.adjustedEstimate, 0.1, 1e-5, 'adjusted');
  const b = L.PublicationBias.trimAndFill([-0.3, -0.1, 0, 0.1, 0.3], [0.01, 0.04, 0.09, 0.04, 0.01].map(Math.sqrt));
  assert.equal(b.k0, 0);
  assert.equal(b.side, 'left');
  close(b.adjustedEstimate, 0, 1e-9, 'adjusted');
});
