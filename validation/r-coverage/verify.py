"""Artifact and execution-contract checks, independent of the generated summary counts."""
import csv,json,subprocess,sys,re,hashlib
from pathlib import Path
D=Path(__file__).resolve().parent;ROOT=D.parents[1];checks=[]
def check(name,ok):
 checks.append({'check':name,'pass':bool(ok)})
 if not ok:raise AssertionError(name)
def load(p):return json.loads(p.read_text(encoding='utf-8'),parse_constant=lambda s:(_ for _ in ()).throw(ValueError('Invalid JSON numeric token '+s)))
# Everything about the pages is checked at the audited commit, so later commits and Windows line endings do not matter.
prov=load(D/'provenance.json');HEAD=prov['head']
tracked=subprocess.check_output(['git','ls-tree','-r','--name-only',HEAD],cwd=ROOT,text=True).splitlines();expected={str(Path(f).parent).replace('\\','/') for f in tracked if f=='index.html' or f.endswith('/index.html')}
with (D/'coverage.csv').open(encoding='utf-8',newline='') as f:rows=list(csv.DictReader(f))
check('exactly one CSV row for every tracked index page',len(rows)==len(expected) and {r['page'] for r in rows}==expected)
summary=load(D/'summary.json');check('reported page count',summary['pages_mapped']==len(rows))
for c in summary['classes']:
 check(c+' before count',sum(r[c+'_before'].startswith('recorded') for r in rows)==summary['before_by_class'][c])
 check(c+' after count',sum(r[c+'_after']!='not established' for r in rows)==summary['after_by_class'][c])
check('aggregate before/after counts',summary['before_total']==sum(summary['before_by_class'].values()) and summary['after_total']==sum(summary['after_by_class'].values()))
# Guard the evidence-extraction distinctions that affect historical coverage counts.
import importlib.util
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('audit_inventory',D/'inventory.py');inv=importlib.util.module_from_spec(spec);spec.loader.exec_module(inv)
check('a multivariate outcome vector is not two studies','two_studies' not in inv.classify({'y':[1,2],'V':[[1,0],[0,1]]}))
check('two multivariate study records really are two studies','two_studies' in inv.classify({'studies':[{'y':[1,2],'V':[[1,0],[0,1]]},{'y':[3,4],'V':[[1,0],[0,1]]}]}))
check('a single zero cell is not all-zero events','all_zero_or_one' not in inv.classify({'ai':[0,1],'bi':[9,9],'ci':[1,2],'di':[9,8]}))
check('SE squared identifies a tiny variance','tiny_variances' in inv.classify({'rows':[{'te':-1,'se':1e-5},{'te':1,'se':1e-5}]}))
check('JavaScript imports are not R packages',not any(re.search(r'(?:^|; )(?:fs|path|vm|node)(?: \(|::)',r['oracles']) for r in rows))
selection=load(D/'selection.json');check('ten selected pages',len(selection['selected'])==10 and len(set(selection['selected']))==10)
check('selected pages are top priorities',set(selection['selected'])=={x['page'] for x in sorted(selection['ranked_candidates'],key=lambda r:(-r['priority'],r['page']))[:10]})
allrecords=[]
for p in selection['selected']+selection.get('supplementary_pages',[]):
 b=load(D/'runs'/f'{p}-browser.json');check(p+' actual page transport',b['served_checkout_verified'] and b['url']==f'http://127.0.0.1:8000/{p}/index.html' and b['transport'].startswith('offline route'))
 records=load(D/'runs'/f'{p}-page.json');inputs=load(D/'runs'/f'{p}-inputs.json');ids={x['id'] for x in inputs}
 check(p+' recorded cases have exact input',all(r['case'] in ids and r['page']==p for r in records))
 check(p+' no duplicate case/method/test',len(records)==len({(r['case'],r['cfg']['method'],r['cfg']['knha']) for r in records}))
 allrecords+=records
comps=load(D/'runs/comparisons.json');check('every generic page result is compared or explicitly unavailable',len(comps)==len(allrecords)==summary['generic_comparison_records'])
check('no missing R output silently credited',not any(x['R_raw'].get('error')=='R result not recorded' for x in comps))
for p in D.rglob('*'):
 if p.is_file() and '__pycache__' not in p.parts:
  check(str(p.relative_to(D))+' no UTF8 BOM',not p.read_bytes().startswith(b'\xef\xbb\xbf'))
  if p.suffix=='.json':load(p)
  if p.suffix=='.py':compile(p.read_text(encoding='utf-8'),str(p),'exec')
  if p.suffix in ['.js','.cjs','.mjs']:
   r=subprocess.run(['node','--check',str(p)],capture_output=True,text=True);check(p.name+' syntax',r.returncode==0)
for p in [D/'COVERAGE.md',D/'DIFFERENCES.md']:
 for target in re.findall(r'\]\(([^)]+)\)',p.read_text(encoding='utf-8')):
  if not target.startswith(('http','#')):check(p.name+' link '+target,(p.parent/target.split('#')[0]).exists())
check('audited commit is part of this history',subprocess.run(['git','merge-base','--is-ancestor',HEAD,'HEAD'],cwd=ROOT).returncode==0)
def matches(f,sha):
 b=subprocess.check_output(['git','show',f'{HEAD}:{f}'],cwd=ROOT)
 return sha in (hashlib.sha256(b).hexdigest(),hashlib.sha256(b.replace(b'\r\n',b'\n').replace(b'\n',b'\r\n')).hexdigest())
check('all mapped source files match the audited commit',all(matches(f,sha) for f,sha in prov['source_sha256'].items()))
changed=subprocess.check_output(['git','diff','--name-only'],cwd=ROOT,text=True).splitlines();check('no tracked file changes',not changed)
check('no scratch/config files tracked',not any(f.startswith('.codex-scratch/') for f in tracked))
check('all four defect pages have actual results',all(p in selection['selected'] for p in summary['candidate_pages']))
j=load(D/'runs/multi-outcome-ma-page.json');single=next(x for x in j if x['case']=='one');check('one-study bivariate UI refusal actually exercised','Need' in single['result'].get('ui_single',''))
l=load(D/'runs/living-rob-pool-page.json');check('living missing-input UI guards actually exercised',all(x['result'].get('ui_missing',{}).get('hasResult') is False for x in l if x['case'].startswith('missing_')))
pb=load(D/'runs/pubbias-tests-page.json');pg=next(x['result']['ui_guard'] for x in pb if x['case']=='dominant' and x['cfg']['method']=='begg')
check('publication-bias k<5 guard exercised in actual UI','at least 5' in pg['text'] and pg['result'] is None)
defaults=load(D/'runs/pubbias-default-and-augmented.json')
check('documented trim-and-fill defaults match actual R reruns',all(abs(next(r['result']['fit'][{'mu':'est'}.get(f,f)] for r in pb if r['case']==c and r['cfg']['method']=='trimfill')-v)<=1e-6*abs(v)+1e-12 for c,d in defaults.items() for f,v in d['default_R'].items()))
out={'status':'PASS','checks_passed':len(checks),'scope':'Artifact integrity, real page execution and recorded-output completeness; not a declaration of numerical correctness. Five candidate defects were found, see DIFFERENCES.md.','checks':checks}
(D/'verification.json').write_text(json.dumps(out,indent=2)+'\n',encoding='utf-8');print(json.dumps({k:v for k,v in out.items() if k!='checks'},indent=2))
