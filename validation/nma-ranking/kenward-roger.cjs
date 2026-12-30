// Kenward-Roger covariance of the basic parameters at the REML tau2, as in the CRAN package NMA (method "NH"); the same code as
// nma/small-sample-panel.js of pull request 1492, here only as a competitor for the simulation.
const api = {};
function zeros(n, m) { var a = []; for (var i = 0; i < n; i++) a.push(new Array(m).fill(0)); return a; }
function mul(A, B) { return A.map(function (r) { return B[0].map(function (_, j) { var s = 0; for (var k = 0; k < r.length; k++) s += r[k] * B[k][j]; return s; }); }); }
function t(A) { return A[0].map(function (_, j) { return A.map(function (r) { return r[j]; }); }); }
function tr(A) { var s = 0; for (var i = 0; i < A.length; i++) s += A[i][i]; return s; }
function add(A, B) { for (var i = 0; i < A.length; i++) for (var j = 0; j < A[0].length; j++) A[i][j] += B[i][j]; }
api.pieces = function (asm, tau2, Phi) {
  var K = asm.K, P = zeros(K, K), Q = zeros(K, K), tr2 = 0;
  asm.blocks.forEach(function (b) {
    var n = b.len, R = zeros(n, n), V = zeros(n, n), X = asm.X.slice(b.start, b.start + n), i, j;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) { R[i][j] = i === j ? 1 : 0.5; V[i][j] = asm.V[b.start + i][b.start + j] + tau2 * R[i][j]; }
    var W = n === 1 ? [[1 / V[0][0]]] : globalThis.AlmNmaMultiarm._invert(V);
    if (!W) throw new Error("the covariance matrix of a trial cannot be inverted.");
    var WR = mul(W, R), WRW = mul(WR, W), WRWRW = mul(WR, WRW), Xt = t(X);
    add(P, mul(mul(Xt, WRW), X)); add(Q, mul(mul(Xt, WRWRW), X)); tr2 += tr(mul(WR, WR));
  });
  var FP = mul(Phi, P), I = 0.5 * (tr2 - 2 * tr(mul(Phi, Q)) + tr(mul(FP, FP)));   // expected REML information of tau2
  if (!(I > 0) || !isFinite(I)) throw new Error("the data hold no information on tau2.");
  var PFP = mul(mul(P, Phi), P), D = Q.map(function (r, a) { return r.map(function (x, c) { return x - PFP[a][c]; }); });
  var A = mul(mul(Phi, D), Phi), FPF = mul(FP, Phi);
  return { info: I, PhiA: Phi.map(function (r, a) { return r.map(function (x, c) { return x + 2 * A[a][c] / I; }); }), FPF: FPF };
};
module.exports = { PhiA: (asm, tau2, Phi) => api.pieces(asm, tau2, Phi).PhiA };
