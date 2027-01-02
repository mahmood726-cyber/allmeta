# Page side: pubbias-tests, format "2x2 table", Run analysis; read Peters/Harbord from the page's own result object.
import csv, json
from pw_common import *
rows = []
with Page() as P:
    for f in ["bcg_2x2.csv", "yusuf1985_t6_2x2.csv", "yusuf1985_t9_2x2.csv"]:
        text = "\n".join(f"{r['e1']}, {r['n1']}, {r['e2']}, {r['n2']}" for r in csv.DictReader(open(f)))
        pg = P.open('pubbias-tests/index.html')
        pg.select_option('#format', 'binary'); set_field(pg, '#src', text)
        pg.click('#btn-run'); 
        res = None
        for _ in range(60):
            pg.wait_for_timeout(1000)
            j = pg.evaluate("()=>{try{return JSON.stringify(window._almLastPubbias())}catch(e){return null}}")
            if j and 'peters_t' in j: res = json.loads(j); break
        if res is None: print('NO RESULT', f, P.errs, pg.evaluate('document.querySelector("main").innerText')[:600]); continue
        for mb in ("peters", "harbord"):
            rows.append(dict(data=f, method=mb.capitalize(), k=res['tests_k']['peters'], statistic=res[mb+'_t'], p=res[mb+'_p']))
    print("page errors:", P.errs)
w = csv.DictWriter(open('02_peters_harbord_page.csv', 'w', newline=''), fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
for r in rows: print(r)
