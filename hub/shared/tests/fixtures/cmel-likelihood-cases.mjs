// Constructed regression inputs, not research observations. Seed/generator match
// the second-review sweep, including its JS floating-point LCG arithmetic.
export const cases = {
  rounding: [[0, 1, 1, 3], [1, .1, 0, .3], [1, .7, 0, 2.1]],
  'ratio 1.001': [[0, 1, 1, 1], [1, 1.001, 0, 1], [1, 2, 0, 2]],
  'ratio 1.2': [[0, 1, 1, 1], [1, 1.2, 0, 1], [1, 2, 0, 2]],
  'two events': [[0, 1, 1, 1], [1, 1, 0, 1], [2, 2, 0, 2]],
  single: [[1, 1, 3, 1]],
  'eight varying ratios': [[0,10,1,9],[1,11,0,12],[1,20,0,22],[1,5,0,4],[0,8,1,9],[1,30,0,28],[0,14,1,15],[1,9,0,10]],
};
export const columns = d => d[0].map((_, i) => d.map(r => r[i]));
export function run(G, d, opts = {}) {
  try { return G.ratio(...columns(d), {model: 'CM.EL', ...opts}); }
  catch (e) { return {error: e.message}; }
}
export function* sweep() {
  let seed = 6;
  const u = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed + .5) / 2147483648; };
  for (const kind of ['sparse', 'ordinary']) for (let index = 0; index < 400; index++) {
    const k = 3 + Math.floor(u() * 8);
    const d = Array.from({length: k}, () => {
      const m = kind === 'sparse' ? 1.2 : 12;
      const poisson = x => {
        let c = 0, g = Math.exp(-x), r = u(), a = 1;
        while ((a *= c ? u() : r) > g && c < 200) c++;
        return c;
      };
      return [poisson(m*u()*2), 1+Math.floor(u()*20), poisson(m*u()*2), 1+Math.floor(u()*20)];
    });
    yield {kind, index, d};
  }
}

// Independent dense trapezoidal integration in standard-normal z. Uniform mesh
// plus a fine mesh around the logistic transition; independent of fitted AGHQ.
// Stable binomial log kernel, exact normal constant, explicit endpoints.
export function denseLogLik(d, theta, tau2, spacing = .002) {
  const tau = Math.sqrt(tau2), softplus = x => Math.max(0, x) + Math.log1p(Math.exp(-Math.abs(x)));
  return d.reduce((total, [a, ta, b, tb]) => {
    const n = a + b, offset = theta + Math.log(ta) - Math.log(tb);
    if (!n) return total;
    let choose = 0;
    for (let j = 1; j <= Math.min(a,b); j++) choose += Math.log((n-j+1)/j);
    const kernel = z => { const eta = offset + tau*z; return -a*softplus(-eta)-b*softplus(eta)-z*z/2; };
    if (!tau) return total + choose + kernel(0);
    const points = [-12,12];
    for (let j=1; j < 24/spacing; j++) points.push(-12+j*spacing);
    const centre = -offset/tau;
    for (let j=-3000; j<=3000; j++) {
      const z = centre + (60/tau)*j/3000;
      if (z > -12 && z < 12) points.push(z);
    }
    points.sort((x,y) => x-y);
    let sum=0, prev=points[0], fp=Math.exp(kernel(prev));
    for (let j=1; j<points.length; j++) {
      const z=points[j], f=Math.exp(kernel(z));
      sum += (z-prev)*(fp+f)/2; prev=z; fp=f;
    }
    return total + choose + Math.log(sum) - .5*Math.log(2*Math.PI);
  }, 0);
}
