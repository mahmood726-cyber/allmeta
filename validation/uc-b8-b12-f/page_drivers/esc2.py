from pw import *
import json
res={}
with sync_playwright() as p:
    b=launch(p); pg=b.new_page(accept_downloads=True); pg.goto("http://localhost:8765/effect-size-converter/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#esp-measure")
    def setv(i,v):
        pg.fill("#"+i,str(v)); pg.dispatch_event("#"+i,"input"); pg.dispatch_event("#"+i,"change")
    # 1. study-data panel SMD
    pg.select_option("#esp-measure","SMD"); pg.wait_for_timeout(300)
    for i,v in dict(m1i=5.35325,sd1i=3.7979126743041087,n1i=60,m2i=4.836083333333333,sd2i=3.78095149658113,n2i=18).items(): setv("esp-"+i,v)
    pg.click("#btn-esp"); pg.wait_for_timeout(800)
    res["esp_smd_text"]=pg.inner_text("#esp-body"); res["esp_smd_msg"]=pg.inner_text("#esp-msg")
    res["esp_smd_html"]=pg.inner_html("#esp-body")
    # 2. conversion table
    pg.select_option("#in-type","SMD"); pg.select_option("#in-smd-kind","g")
    setv("in-est",0.13495689725042928); setv("in-se",0.2689590573977677); setv("der-n1",60); setv("der-n2",18)
    pg.click("#btn-convert"); pg.wait_for_timeout(800)
    res["conv_page_text"]=pg.inner_text("body")
    # evalue widget
    pg.select_option("#ev-measure","SMD"); setv("ev-point",0.13495689725042928); setv("ev-lo",-0.3921931685650366); setv("ev-hi",0.6621069630658951); pg.wait_for_timeout(500)
    res["ev_text"]=pg.inner_text("body")
    # try intercepting R script download
    with pg.expect_download() as d: pg.click("#btn-download-r")
    res["rscript"]=open(d.value.path(),encoding="utf-8").read()
    b.close()
json.dump(res,open("esc2.json","w"),indent=1)
for k in ("esp_smd_text","esp_smd_msg"): print(k,res[k][:800])
import re
t=res["conv_page_text"]; i=t.find("converted values"); print(t[max(0,i-200):i+1800])
t=res["ev_text"]; i=t.find("E-value"); print(t[i:i+1200])
