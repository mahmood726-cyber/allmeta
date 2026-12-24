// Scale-equivariance checker for the rbug-mf-tol pinning tests.
// run(c) returns any object computed from (c*y, c^2*v). Every numeric leaf must behave as
// a power of c: the exponent is inferred from c = 1 against c = 10, and each other scale is
// compared with the c = 1 value after dividing by c^exponent.
const SKIP = /iter|evals|evaluations|nEval|seed|elapsed|time|ms$|unitScale|threshold|message|note|label|rCall|rcode|script|csv|html|text|warn/i;
const LL = /ll|loglik|aic|bic|dev|logdet|negLL|lik|objective|obj$|fval|value$/i;
export const SCALES = [1e-6, 1e-4, 1e-3, 1e-2, 1, 1e2, 1e3, 1e5];
function leaves(o, p, out, depth) {
    if (depth > 7) return;
    if (typeof o === 'number') out[p] = o;
    else if (o && typeof o === 'object') {
        const ks = Array.isArray(o) ? [...o.keys()] : Object.keys(o);
        if (ks.length > 400) return;
        for (const k of ks) leaves(o[k], p + '.' + k, out, depth + 1);
    }
}
export function equivariance(run, opts = {}) {
    const scales = opts.scales || SCALES, tol = opts.tol || 1e-9, skip = opts.skip || null;
    const res = {};
    for (const c of [1, 10, ...scales.filter(s => s !== 1 && s !== 10)]) { const o = {}; leaves(run(c), '', o, 0); res[c] = o; }
    const base = res[1], ten = res[10];
    const out = { worst: 0, worstAt: '', bad: [], checked: 0 };
    for (const [p, a] of Object.entries(base)) {
        if (SKIP.test(p) || (skip && skip.test(p)) || !Number.isFinite(a)) continue;
        const b = ten[p];
        let e;
        if (a === 0 || !Number.isFinite(b) || b === 0) e = null;
        else { const x = Math.log10(Math.abs(b / a)); e = Math.round(x); if (Math.abs(x - e) > 0.02 || Math.abs(e) > 4) e = undefined; }
        if (e === undefined) { if (!LL.test(p)) out.bad.push(`${p}: not a power of c (${a} at c=1, ${b} at c=10)`); continue; }
        for (const c of Object.keys(res)) {
            if (c === '1') continue;
            const v = res[c][p];
            let d;
            if (e === null) {
                if (a === 0 && (v === 0 || Math.abs(v) < 1e-9 * Math.max(1, (+c) ** 2))) d = 0;
                else { out.bad.push(`${p}: ${a} at c=1 but ${v} at c=${c}`); continue; }
            } else if (!Number.isFinite(v)) { out.bad.push(`${p}: ${v} at c=${c}`); continue; }
            else { const s = v / Math.pow(+c, e); d = Math.abs(s - a) / Math.max(Math.abs(a), 1e-300); if (Math.sign(s) !== Math.sign(a)) d = Math.max(d, 1); }
            out.checked++;
            if (d > out.worst) { out.worst = d; out.worstAt = `${p} at c=${c}`; }
            if (d > tol) out.bad.push(`${p}: c=${c} gives ${v / Math.pow(+c, e || 0)} after rescaling, c=1 gives ${a} (rel ${d.toExponential(2)})`);
        }
    }
    return out;
}
