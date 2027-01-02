# Page side: copas page, defaults (REML, ngrid 20, sign.rsb 0.1). Reads the page's own export object (orthogonal line)
# and calls the page's own profile-MLE hook at each of the 400 (gamma0, gamma1) grid points used by metasens.
import csv, json
from pw_common import *
d = list(csv.DictReader(open('hackshaw1998.csv')))
text = "\n".join(f"{r['yi']}, {r['sei']}, {r['study']}" for r in d)
grid = list(csv.DictReader(open('03_copas_R_grid.csv')))
with Page() as P:
    pg = P.open('copas/index.html'); set_field(pg, '#src', text); pg.click('#btn-run')
    res = None
    for _ in range(100):
        pg.wait_for_timeout(1500)
        j = pg.evaluate("()=>{try{return JSON.stringify(window._almLastCopas())}catch(e){return null}}")
        if j and j != 'null': res = json.loads(j); break
    json.dump(res, open('04_copas_page_results.json', 'w'), indent=1)
    pts = [[float(g['gamma0']), float(g['gamma1'])] for g in grid]
    out = pg.evaluate("(pts)=>pts.map(p=>{const r=window.__almCopasProfileMLE(p[0],p[1]);return r.TE})", pts)
    w = csv.writer(open('04_copas_page_grid.csv', 'w', newline='')); w.writerow(['i', 'j', 'gamma0', 'gamma1', 'TE'])
    for g, te in zip(grid, out): w.writerow([g['i'], g['j'], g['gamma0'], g['gamma1'], te])
    print('errors', P.errs); print({k: res[k] for k in ('te_adjust', 'pval_rsb_adj', 'n_unpubl_adj', 'slope')})
    for r in res['orthogonal_line']: print(r)
