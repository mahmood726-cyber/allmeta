from pathlib import Path

root = Path(__file__).resolve().parents[2]
def extract(text, name):
    start = text.index('function ' + name + '(')
    depth = 0
    for end in range(text.index('{', start), len(text)):
        if text[end] == '{': depth += 1
        if text[end] == '}':
            depth -= 1
            if depth == 0: return text[start:end+1]
    raise ValueError(name)

eb = '''function estimateTau2_EB(yi, vi, maxIter = 100, tol = 1e-8) {
      const k = yi.length;
      if (k < 2) return { tau2: 0, converged: true, iterations: 0, method: 'EB' };
      // Empirical Bayes solves Q(tau2) = k - 1 (the Paule-Mandel equation).
      const Q = t2 => {
        const wi = vi.map(v => 1 / (v + t2));
        const theta = sum(yi.map((y, i) => wi[i] * y)) / sum(wi);
        return sum(yi.map((y, i) => wi[i] * Math.pow(y - theta, 2)));
      };
      if (Q(0) <= k - 1) return { tau2: 0, converged: true, iterations: 0, method: 'EB' };
      // At the unweighted sample variance Q <= k - 1 for positive vi.
      const y_bar = mean(yi);
      let lower = 0;
      let upper = sum(yi.map(y => Math.pow(y - y_bar, 2))) / (k - 1);
      if (!Number.isFinite(upper) || !(upper > 0) || !(Q(upper) <= k - 1)) {
        throw new Error('EB could not bracket a finite estimate');
      }
      for (let iter = 0; iter < maxIter; iter++) {
        const tau2 = lower + (upper - lower) / 2;
        const q = Q(tau2);
        if (!Number.isFinite(q)) throw new Error('EB encountered nonfinite weights or residuals');
        if (Math.abs(q - (k - 1)) < tol) {
          return { tau2, converged: true, iterations: iter + 1, method: 'EB' };
        }
        if (q > k - 1) lower = tau2;
        else upper = tau2;
      }
      throw new Error('EB failed to converge; no estimate reported');
    }'''
for file in ['Pairwiseai/pairwise-pro-v2_2_evalue (5).html',
             'Pairwiseai/e156-submission/assets/pairwise-pro-v2_2_evalue (5).html']:
    p = root/file
    text = p.read_bytes().decode('utf-8')
    newline = '\r\n' if '\r\n' in text else '\n'
    old = extract(text,'estimateTau2_HS')
    new = old.replace('(Q - (k - 1)) / sumW', '(Q - k) / sumW')
    assert old != new
    text = text.replace(old,new,1)
    old = extract(text,'estimateTau2_SJ')
    new = old.replace('const k = yi.length;', "const k = yi.length;\n      if (k < 2) return { tau2: 0, Q: 0, method: 'SJ', converged: true };".replace('\n',newline))
    start = new.index('      // Step 1: Initial estimate')
    end = new.index('      // Step 2: Weighted estimate')
    new = new[:start] + '''      // Step 1: Unweighted population variance (SJ, not Hedges).
      const y_bar = mean(yi);
      const tau2_init = sum(yi.map(y => Math.pow(y - y_bar, 2))) / k;
      
'''.replace('\n',newline) + new[end:]
    start = new.index('      const sumW2')
    end = new.index('      return { tau2, Q')
    new = new[:start] + '''      const tau2 = tau2_init * Q / (k - 1);
      
'''.replace('\n',newline) + new[end:]
    text = text.replace(old,new,1)
    text = text.replace(extract(text,'estimateTau2_EB'),eb.replace('\n',newline),1)
    p.write_bytes(text.encode('utf-8'))
