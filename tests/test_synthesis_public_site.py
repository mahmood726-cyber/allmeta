import unittest
from pathlib import Path
from hashlib import sha256
import base64
import json
import re
import shutil
import subprocess
import tempfile
ROOT=Path(__file__).resolve().parents[1]/'synthesis-preflight'
class SiteTests(unittest.TestCase):
    def test_prompt_exists_and_is_full(self):
        p=(ROOT/'prompt-v1.2.txt').read_text(encoding='utf-8')
        for term in ('Role and objective','Pass A','Pass B','Pass C','Pass D','Pass E','Pass F','Pass G','evidence floor','Evaluation instruction'):
            self.assertIn(term,p)
    def test_source_integrity(self):
        p=(ROOT/'prompt-v1.2.txt').read_bytes().replace(b'\r\n',b'\n')
        page=(ROOT/'index.html').read_text(encoding='utf-8')
        self.assertIn(sha256(p).hexdigest(),page)
        self.assertIn('Role and objective',page)
    def test_no_source_leakage_or_external_script(self):
        page=(ROOT/'index.html').read_text(encoding='utf-8')
        self.assertNotIn('mail.google.com',page)
        self.assertNotIn('@gmail.com',page)
        self.assertIn('<textarea id="fullPrompt" hidden readonly>',page)
        self.assertNotIn('<form',page.lower())
        self.assertIsNone(re.search(r'<script[^>]+src=',page,re.I))
        self.assertIn('Content-Security-Policy',page)
    def test_csp_allows_the_inline_script_and_style(self):
        # A stale hash makes the browser block the script, so no button works.
        page=(ROOT/'index.html').read_bytes().replace(b'\r\n',b'\n')
        for tag in (b'script',b'style'):
            for body in re.findall(b'<'+tag+b'>(.*?)</'+tag+b'>',page,re.S):
                self.assertIn(b'sha256-'+base64.b64encode(sha256(body).digest()),page)
    def test_precise_labels(self):
        page=(ROOT/'index.html').read_text(encoding='utf-8')
        self.assertIn('not a newly trained model',page)
        self.assertIn('false-positive rate',page)
        self.assertIn('No NHS endorsement',page)
    def test_calculators(self):
        # blank fields are refused, and scientific notation keeps its printed precision (Codex #461)
        page=(ROOT/'index.html').read_text(encoding='utf-8')
        script=re.search(r'<script>(.*?)</script>',page,re.S).group(1)
        js='''
const els={};const get=id=>els[id]??=({value:'',className:'',textContent:'',addEventListener(){}});
globalThis.document={getElementById:get,querySelectorAll:()=>[]};
const script=process.argv[2];const out={};
function go(name,v,key){for(const k in els)els[k].value='';for(const k in v)get(k).value=v[k];new Function(script)();out[name]=get(key).className.includes('good');}
go('blank_total',{}, 'totalResult');
go('blank_events',{eventCount:'',denomCount:'100',reportedPercent:'0'},'percentResult');
go('total',{armOne:'10',armTwo:'12',reportedTotal:'22'},'totalResult');
go('sci',{eventCount:'404',denomCount:'1000',reportedPercent:'4.0e1'},'percentResult');
go('plain',{eventCount:'404',denomCount:'1000',reportedPercent:'40'},'percentResult');
go('tenth',{eventCount:'404',denomCount:'1000',reportedPercent:'40.0'},'percentResult');
console.log(JSON.stringify(out));
'''
        node=shutil.which('node')
        if not node:self.skipTest('node not found')
        with tempfile.TemporaryDirectory() as d:
            f=Path(d)/'t.cjs';f.write_text(js,encoding='utf-8')
            r=subprocess.run([node,str(f),script],capture_output=True,text=True,check=True)
        # 4.0e1 has one decimal less its exponent: 40 to the nearest whole percent
        self.assertEqual(json.loads(r.stdout),{'blank_total':False,'blank_events':False,'total':True,'sci':True,'plain':True,'tenth':False})
if __name__=='__main__':unittest.main()
