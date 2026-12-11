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
  const c = vm.createContext({ console: { log() {}, warn() {} }, document: { getElementById: () => null, addEventListener() {} } });
  c.window = c;
  vm.runInContext(readFileSync(file('shared/upper-tail.js'), 'utf8'), c);
  return vm.runInContext(`${main.slice(0, end)}\n;({BayesianNMA,PublicationBias,TreatmentRanking})`, c);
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
