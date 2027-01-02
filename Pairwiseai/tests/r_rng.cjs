'use strict';
// R's set.seed(seed); rnorm(n, mean, sd) (Mersenne-Twister, inversion, Wichura AS241 qnorm), reimplemented so a test can
// rebuild the synthetic draws of validation/r-misc/evppi_r.R without R. Checked against R 4.x values in the test that uses it.
function qnorm(p) {   // AS241 PPND16, as R's qnorm5 (lower tail, mean 0, sd 1)
  const q = p - 0.5; let r, v;
  if (Math.abs(q) <= 0.425) {
    r = 0.180625 - q * q;
    return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608) /
      (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
  }
  r = q < 0 ? p : 1 - p; r = Math.sqrt(-Math.log(r));
  if (r <= 5) {
    r -= 1.6;
    v = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r + 1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r + 1.42343711074968357734) /
      (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r + 0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
  } else {
    r -= 5;
    v = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r + 0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r + 6.6579046435011037772) /
      (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
  }
  return q < 0 ? -v : v;
}
function setSeed(seed) {
  const N = 624, M = 397, mt = new Uint32Array(N); let mti = N;
  let s = seed >>> 0;
  for (let j = 0; j < 50; j++) s = (Math.imul(69069, s) + 1) >>> 0;
  s = (Math.imul(69069, s) + 1) >>> 0;   // dummy[0] (mti slot) is overwritten below
  for (let j = 0; j < N; j++) { s = (Math.imul(69069, s) + 1) >>> 0; mt[j] = s; }
  const gen = () => {
    const mag = [0, 0x9908b0df];
    if (mti >= N) {
      let kk = 0, y;
      for (; kk < N - M; kk++) { y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff); mt[kk] = mt[kk + M] ^ (y >>> 1) ^ mag[y & 1]; }
      for (; kk < N - 1; kk++) { y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff); mt[kk] = mt[kk + (M - N)] ^ (y >>> 1) ^ mag[y & 1]; }
      y = (mt[N - 1] & 0x80000000) | (mt[0] & 0x7fffffff); mt[N - 1] = mt[M - 1] ^ (y >>> 1) ^ mag[y & 1]; mti = 0;
    }
    let y = mt[mti++]; y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18;
    return (y >>> 0) * 2.3283064365386963e-10;
  };
  const unif = () => { const v = gen(); return v <= 0 ? 0.5 * 2.328306437080797e-10 : (1 - v) <= 0 ? 1 - 0.5 * 2.328306437080797e-10 : v; };
  return { rnorm(n, mean, sd) { const BIG = 134217728, out = []; for (let i = 0; i < n; i++) { let u = unif(); u = Math.floor(BIG * u) + unif(); out.push(mean + sd * qnorm(u / BIG)); } return out; } };
}
module.exports = { setSeed, qnorm };
