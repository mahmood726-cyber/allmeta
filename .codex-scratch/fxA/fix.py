from pathlib import Path
import re

root=Path(__file__).resolve().parents[2]
paths=[root/'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html']
def replace_once(text,old,new):
    assert text.count(old)==1,(old[:80],text.count(old))
    return text.replace(old,new,1)

for path in paths:
    with path.open(encoding='utf-8',newline='') as f: raw=f.read()
    newline='\r\n' if '\r\n' in raw else '\n'
    s=raw.replace('\r\n','\n')
    s=replace_once(s,'r[e.key] = "any" === e.step ? parseFloat(n.value) : parseInt(n.value), isNaN(r[e.key]) && (r[e.key] = e.key.includes("mean") || "yi" === e.key ? NaN : 0)',
      'r[e.key] = n.value.trim() === "" ? NaN : Number(n.value), (!Number.isFinite(r[e.key]) || ("any" !== e.step && !Number.isInteger(r[e.key]))) && (r[e.key] = NaN)')
    s=replace_once(s,'r.valid = r.n_t > 0 && r.n_c > 0 && r.events_t <= r.n_t && r.events_c <= r.n_c;',
      'r.valid = r.n_t > 0 && r.n_c > 0 && r.events_t >= 0 && r.events_c >= 0 && r.events_t <= r.n_t && r.events_c <= r.n_c;')
    s=replace_once(s,'  AppState.studies = e\n}', '''  const invalid = getStudyData().filter(row => !row.valid);
  if (invalid.length) {
    a.className = "alert alert--warning";
    a.textContent = `Analysis blocked: incomplete or invalid data in row(s) ${invalid.map(row => row.index).join(", ")}. Correct or remove these rows.`;
  }
  AppState.studies = e
}''')
    helper='''// DL C = sum(w) - sum(w^2)/sum(w). Sum positive cross terms when subtraction
// loses precision (as in shared/ma-core.js); use the same C for typical variance.
function pairwiseDLCoefficient(vi) {
  const w = vi.map(v => 1 / v), W = sum(w), W2 = sum(w.map(v => v * v));
  let C = W - W2 / W;
  if (!(C > 1e-8 * W) || !(W2 > 1e-280) || !Number.isFinite(W2)) {
    C = 0;
    for (let i = 0; i < w.length; i++) {
      let other = 0;
      for (let j = 0; j < w.length; j++) if (j !== i) other += w[j];
      C += w[i] * (other / W);
    }
  }
  return C;
}

'''
    start=s.index('function estimateTau2_DL(');end=s.index('\nfunction estimateTau2_REML(',start)
    dl=s[start:end].replace('    i = sum(a.map(e => e * e)),\n','').replace('l = s - i / s;','l = pairwiseDLCoefficient(t);\n  if (!(l > 0) || !Number.isFinite(l) || !Number.isFinite(o)) throw new RangeError("DL fit is not numerically resolvable");')
    s=s[:start]+helper+dl+s[end:]
    s=replace_once(s,'while (Q_tau(tau2_hi) > k - p && tau2_hi < 1000) {\n    tau2_hi *= 2;\n  }', '''// No absolute cap: the bracket must contain the root on the supplied scale.
  let expansions = 0;
  while (Q_tau(tau2_hi) > k - p) {
    tau2_hi *= 2;
    if (++expansions > 1100 || !Number.isFinite(tau2_hi)) throw new RangeError("EB tau2 could not be bracketed");
  }
  if (k < 2 || !Number.isFinite(Q_tau(0)) || !Number.isFinite(Q_tau(tau2_hi))) throw new RangeError("EB fit is not numerically resolvable");''')
    s=replace_once(s,'i = isFinite(n.tau2) ? Number(n.tau2) : 0','i = n.tau2')
    s=replace_once(s,'  isFinite(i) && i >= 0 || (i = 0);','  if (!Number.isFinite(i) || i < 0 || (n && n.converged === false)) throw new RangeError("Cannot pool an invalid or unconverged tau2 fit");')
    start=s.index('function calculateI2Metafor(');end=s.index('\nfunction calculateHeterogeneity(',start)
    i2=s[start:end]
    i2=replace_once(i2,'''  const i = sum(s),
    r = sum(s.map(e => e * e)),
    o = i * i - r;
  if (!(o > 0)) return 0;
  const l = (a - 1) * i / o;''','''  const C = pairwiseDLCoefficient(t);
  if (!(C > 0) || !Number.isFinite(C)) throw new RangeError("I2 typical variance is not numerically resolvable");
  const l = (a - 1) / C;''')
    s=s[:start]+i2+s[end:]
    start=s.index('function runAnalysis()');end=s.index('\nfunction formatEffect(',start)
    run=s[start:end]
    run=replace_once(run,'      const a = getStudyData().filter(e => e.valid);','''      const rows = getStudyData(), invalid = rows.filter(row => !row.valid);
      if (invalid.length) throw new Error(`Incomplete or invalid data in row(s) ${invalid.map(row => row.index).join(", ")}. Correct or remove these rows before analysis.`);
      const a = rows;''')
    a=run.index('      !1 === u.converged && setTimeout(');b=run.index('\n      try {',a)
    run=run[:a]+'''      if (u.converged === false || !Number.isFinite(p) || p < 0) throw new Error(`${AppState.settings.tau2Method} fit is invalid or did not converge. No pooled result reported.`);'''+run[b:]
    run=replace_once(run,'    } catch (n) {', '''    } catch (n) {
      AppState.results = null;
      const status = document.getElementById("dataStatusAlert");
      if (status) { status.className = "alert alert--warning"; status.textContent = "Analysis blocked: " + n.message; }
      for (const id of ["panel-analysis", "panel-heterogeneity", "panel-bias"]) {
        const panel = document.getElementById(id);
        if (panel) panel.textContent = "No result: " + n.message;
      }''')
    s=s[:start]+run+s[end:]
    with path.open('w',encoding='utf-8',newline='') as f:f.write(s.replace('\n',newline))
    print(path.relative_to(root))
