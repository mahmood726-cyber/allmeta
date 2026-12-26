import json, re, io, sys
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
pg = json.load(open("tsa_page_values.json")); txt = open("b7_tsa_R_output.txt", encoding="utf-8").read()
def blk(tag):
    m = re.search(r"\[%s\](.*?)(?=\n\[|\n####|\nRC DARIS|\Z)" % re.escape(tag), txt, re.S); return m.group(1)
def f(rx, s): m = re.search(rx, s); return [float(x) for x in m.groups()] if m else None
rows = []
for tag, key in (("B7-DL","B7-DL"),("B7-FE","B7-FE"),("RC-DL","RC-DL-exact"),("RC-FE","RC-FE-exact")):
    b = blk(tag); p = pg[key]
    R = {}
    R["ris"] = (f(r"DARIS ([\d.]+)", b) or f(r"RIS \(no heterogeneity adjustment\) ([\d.]+)", b))[0]
    x = f(r"= ([\d.]+) % of", b); R["pct"] = x[0]
    x = f(r"pooled \(\w+\) (-?[\d.]+)\s+95% CI (-?[\d.]+) to (-?[\d.]+)\s+cumulative Z (-?[\d.]+)", b); R["mu"], R["lo"], R["hi"], R["z"] = x
    x = f(r"boundary now ([\d.]+)", b); R["bnd"] = x[0]
    x = f(r"TSA-adjusted CI (-?[\d.]+) to (-?[\d.]+)", b); R["tlo"], R["thi"] = x
    if tag.endswith("DL"): R["tau2"] = f(r"tau2 \(DL\) ([\d.]+)", b)[0]; R["D2"] = f(r"D2 ([\d.]+)", b)[0]
    print(tag)
    for k, v in R.items():
        d = abs(v - p[k]); print(f"  {k:5s} R {v:<14.8g} page {p[k]:<22.12g} |diff| {d:.2e}")
