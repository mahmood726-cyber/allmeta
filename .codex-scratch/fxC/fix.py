from pathlib import Path
root=Path(__file__).resolve().parents[2]
page=root/'IPD-Meta-Pro/ipd-meta-pro.html'
s=page.read_text(encoding='utf-8')
def replace(a,b):
    global s
    assert s.count(a)==1,(a[:90],s.count(a))
    s=s.replace(a,b)

replace('let change = threshold + 1;', 'let change = Infinity; // Always evaluate one update before testing scale-relative convergence.')
replace('H2 = 1 / Math.max(MetaAnalysis.MIN_VARIANCE, 1 - I2 / 100);',
        'H2 = 1 + tau2Safe / vTilde; // Avoid rounding I2 near 100% and an artificial upper cap.')

# Preserve the regression's API and weighted residual-variance convention.
start=s.index(' linearRegression: (x, y, weights = null) => {')
end=s.index('\n },',start)+len('\n },')
old=s[start:end]
new=''' linearRegression: (x, y, weights = null) => {
 const n = x.length;
 const w = weights || new Array(n).fill(1);
 const refuse = () => ({ error: 'Not computed: regression needs at least three finite observations and a varying predictor.',
 slope: NaN, intercept: NaN, seSlope: NaN, seIntercept: NaN, rSquared: NaN, mse: NaN });
 if (n < 3 || y.length !== n || w.length !== n ||
 !x.every(Number.isFinite) || !y.every(Number.isFinite) || !w.every(v => Number.isFinite(v) && v > 0)) return refuse();
 const sumW = w.reduce((a, b) => a + b, 0);
 const xMean = Stats.weightedMean(x, w), yMean = Stats.weightedMean(y, w);
 let sxx = 0, sxy = 0;
 for (let i = 0; i < n; i++) {
 const dx = x[i] - xMean;
 sxx += w[i] * dx * dx;
 sxy += w[i] * dx * (y[i] - yMean);
 }
 if (!(sxx > 0) || !Number.isFinite(sxx)) return refuse();
 const slope = sxy / sxx;
 const intercept = yMean - slope * xMean;
 let ssRes = 0, ssTot = 0;
 for (let i = 0; i < n; i++) {
 const dy = y[i] - yMean;
 ssRes += w[i] * Math.pow(dy - slope * (x[i] - xMean), 2);
 ssTot += w[i] * dy * dy;
 }
 const rSquared = 1 - ssRes / ssTot;
 const mse = ssRes / (n - 2);
 const seSlope = Math.sqrt(mse / sxx);
 const seIntercept = Math.sqrt(mse * (1 / sumW + xMean * xMean / sxx));
 return { slope, intercept, rSquared, seSlope, seIntercept, mse };
 },'''
replace(old,new)

start=s.index(' if (rows.length < 5) {',s.index('const Statistics = {'))
end=s.index('\n const times = rows.map',start)
replace(s[start:end]," const refuse = reason => ({ error: 'Not computed: Cox regression ' + reason });\n if (rows.length < 2) return refuse('needs at least two observations.');\n")
replace(''' const beta = (fit.beta && Number.isFinite(fit.beta[0])) ? Number(fit.beta[0]) : 0;
 const se = (fit.se && Number.isFinite(fit.se[0]) && fit.se[0] > 0) ? Number(fit.se[0]) : 1;''',
''' const beta = fit.beta && fit.beta[0];
 const se = fit.se && fit.se[0];
 if (!Number.isFinite(beta) || !Number.isFinite(se) || se <= 0) return refuse('has no identifiable finite estimate.');''')
start=s.index(' } catch (e) {',s.index('const Statistics = {'))
end=s.index('\n }\n }\n\n};',start)
replace(s[start:end]," } catch (e) {\n return refuse('failed: ' + e.message);")

replace(' const reg = Stats.linearRegression(precision, standardized);',
''' const reg = Stats.linearRegression(precision, standardized);
 if (reg.error) return { error: reg.error, intercept: NaN, se: NaN, t: NaN, p: NaN };''')
start=s.index(' beggTest: (effects, variances) => {')
end=s.index('\n },',start)+len('\n },')
replace(s[start:end],''' beggTest: (effects, variances) => {
 const n = effects.length;
 const refuse = () => ({ error: 'Not computed: Begg rank correlation is undefined for these effects or variances.', tau: NaN, z: NaN, p: NaN });
 if (n < 2 || variances.length !== n || !effects.every(Number.isFinite) ||
 !variances.every(v => Number.isFinite(v) && v > 0)) return refuse();
 const weights = variances.map(v => 1 / v);
 const meanVariance = 1 / weights.reduce((a, b) => a + b, 0);
 const pooled = Stats.weightedMean(effects, weights);
 const standardized = effects.map((e, i) => (e - pooled) / Math.sqrt(variances[i] - meanVariance));
 if (!standardized.every(Number.isFinite)) return refuse();
 let score = 0;
 for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
 score += Math.sign(standardized[i] - standardized[j]) * Math.sign(variances[i] - variances[j]);
 }
 // Kendall tau-b and tie-corrected asymptotic variance, as R cor.test(exact=FALSE).
 const ties = values => {
 const counts = new Map();
 values.forEach(v => counts.set(v, (counts.get(v) || 0) + 1));
 return [...counts.values()].reduce((a, t) => [a[0] + t*(t-1), a[1] + t*(t-1)*(2*t+5), a[2] + t*(t-1)*(t-2)], [0,0,0]);
 };
 const tx = ties(standardized), ty = ties(variances), pairs2 = n*(n-1);
 const denom = Math.sqrt((pairs2-tx[0])*(pairs2-ty[0])) / 2;
 if (!(denom > 0)) return refuse();
 const variance = (pairs2*(2*n+5)-tx[1]-ty[1])/18 + tx[0]*ty[0]/(2*pairs2)
 + (n > 2 ? tx[2]*ty[2]/(9*pairs2*(n-2)) : 0);
 if (!(variance > 0)) return refuse();
 const tau = score / denom, z = score / Math.sqrt(variance);
 const p = 2 * AlmTail.pnormUpper(Math.abs(z));
 return { tau, z, p };
 },''')

page.write_text(s,encoding='utf-8',newline='')
# Apply only the changed functions to corresponding development sources, not whole stale modules.
def sync(module,begin,end):
    p=root/'IPD-Meta-Pro/dev/modules'/module
    text=p.read_text(encoding='utf-8')
    a=text.index(begin); b=text.index(end,a)
    aa=s.index(begin); bb=s.index(end,aa)
    p.write_text(text[:a]+s[aa:bb]+text[b:],encoding='utf-8',newline='')
sync('02_06_stats.js',' linearRegression: (x, y, weights = null) => {','\n };')
sync('02_09_survival-analysis.js','const Statistics = {','\n const MatrixUtils = {')
sync('02_12_publication-bias.js'," // Egger\\'s regression test",' trimAndFill:')
# The development estimator lacks the live page's scale-relative tolerance; patch only the first-step guard there.
p=root/'IPD-Meta-Pro/dev/modules/02_08_meta-analysis.js'
t=p.read_text(encoding='utf-8')
t=t.replace('let change = threshold + 1;', 'let change = Infinity; // Always evaluate one update before testing convergence.')
t=t.replace('H2 = 1 / Math.max(MetaAnalysis.MIN_VARIANCE, 1 - I2 / 100);','H2 = 1 + tau2Safe / vTilde; // Avoid rounding I2 near 100% and an artificial upper cap.')
p.write_text(t,encoding='utf-8',newline='')
