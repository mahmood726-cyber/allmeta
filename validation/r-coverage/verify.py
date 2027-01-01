"""Artifact and execution-contract checks, independent of the generated summary counts."""
import argparse,collections,csv,json,subprocess,sys,re,hashlib
from report_checks import validate_manifest, verify_reports, check_render
from artifacts import raw_files
from pathlib import Path
D=Path(__file__).resolve().parent;ROOT=D.parents[1];checks=[];skipped=[]
parser=argparse.ArgumentParser(__doc__)
mode=parser.add_mutually_exclusive_group()
mode.add_argument('--reports',action='store_true',help='Check committed reports only (default); never emits PASS')
mode.add_argument('--full',action='store_true',help='Require and verify every manifested raw artifact')
parser.add_argument('--raw-dir',type=Path,help='Raw bundle root containing evidence.json and runs/')
parser.add_argument('--manifest',type=Path,help='Explicit per-run manifest; defaults to the committed historical manifest')
parser.add_argument('--report-dir',type=Path,help='Report bundle to validate (for isolated artifact checks)')
parser.add_argument('--output',type=Path,default=D/'verification.json')
parser.add_argument('--worktree-baseline',type=Path,help='Explicit JSON path-to-SHA256 map of pre-existing unrelated changes; unchanged bytes are required')
args=parser.parse_args()
if args.raw_dir and not args.full:parser.error('--raw-dir requires --full')
if args.manifest and not args.full:parser.error('--manifest requires --full')
if args.report_dir:D=args.report_dir.resolve()
RAW=args.raw_dir.resolve() if args.raw_dir else D

def skip(name):
 skipped.append(name)

def failed(exc_type, exc, traceback):
 result={'status':'FAIL','checks_passed':len(checks),'checks_skipped':len(skipped),'error':str(exc)}
 args.output.write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
 sys.__excepthook__(exc_type,exc,traceback)

sys.excepthook=failed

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
if args.full:
 allrecords=[]
 for p in selection['selected']+selection.get('supplementary_pages',[]):
  b=load(RAW/'runs'/f'{p}-browser.json');check(p+' actual page transport',b['served_checkout_verified'] and b['url']==f'http://127.0.0.1:8000/{p}/index.html' and b['transport'].startswith('offline route'))
  records=load(RAW/'runs'/f'{p}-page.json');inputs=load(RAW/'runs'/f'{p}-inputs.json');ids={x['id'] for x in inputs}
  check(p+' recorded cases have exact input',all(r['case'] in ids and r['page']==p for r in records))
  check(p+' no duplicate case/method/test',len(records)==len({(r['case'],r['cfg']['method'],r['cfg']['knha']) for r in records}))
  allrecords+=records
 comps=load(RAW/'runs/comparisons.json');check('every generic page result is compared or explicitly unavailable',len(comps)==len(allrecords)==summary['generic_comparison_records'])
 check('no missing R output silently credited',not any(x['R_raw'].get('error')=='R result not recorded' for x in comps))
 check('raw comparison dispositions match reported counts',dict(collections.Counter(x['status'] for x in comps))==summary['comparison_statuses'])
 differences=load(RAW/'runs/all-differences.json')
 check('raw differences ledger count matches summary',len(differences)==summary['difference_or_refusal_ledger_records'])
 check('every raw difference is classified',all(x.get('status') in set(summary['comparison_statuses']) | {'candidate precision defect','page supported by independent formula','guarded nonidentifiable internal call','joint not run / refused before joint call'} for x in differences))
else:
 for p in selection['selected']+selection.get('supplementary_pages',[]):
  for suffix in [' actual page transport',' recorded cases have exact input',' no duplicate case/method/test']:skip(p+suffix)
 for name in ['every generic page result is compared or explicitly unavailable','no missing R output silently credited','raw comparison dispositions match reported counts','raw differences ledger count matches summary','every raw difference is classified']:skip(name)
manifest=load(args.manifest or D/'raw-manifest.json');validate_manifest(manifest,check)
raw_names={f['path'] for f in manifest['files']}
if args.full:
 check('raw bundle contains exactly the manifested files', {p.relative_to(RAW).as_posix() for p in raw_files(RAW) if p.is_file()}==raw_names)
else:skip('raw bundle contains exactly the manifested files')
for entry in manifest['files']:
 name=entry['path'];p=RAW/name
 if args.full:
  check(name+' size and SHA256 match manifest',p.is_file() and p.stat().st_size==entry['size_bytes'] and hashlib.sha256(p.read_bytes()).hexdigest()==entry['sha256'])
  check(name+' no UTF8 BOM',not p.read_bytes().startswith(b'\xef\xbb\xbf'))
  if p.suffix=='.json':load(p)
  else:
   for line in p.read_text(encoding='utf-8').splitlines():json.loads(line,parse_constant=lambda s:(_ for _ in ()).throw(ValueError(s)))
 else:
  skip(name+' size and SHA256 match manifest');skip(name+' no UTF8 BOM')
for p in sorted(D.rglob('*')):
 if p.is_file() and '__pycache__' not in p.parts and p.relative_to(D).as_posix() not in raw_names:
  check(p.relative_to(D).as_posix()+' no UTF8 BOM',not p.read_bytes().startswith(b'\xef\xbb\xbf'))
  if p.suffix=='.json':load(p)
  if p.suffix=='.jsonl':
   for line in p.read_text(encoding='utf-8').splitlines():json.loads(line,parse_constant=lambda s:(_ for _ in ()).throw(ValueError(s)))
  if p.suffix=='.py':compile(p.read_text(encoding='utf-8'),str(p),'exec')
  if p.suffix in ['.js','.cjs','.mjs']:
   r=subprocess.run(['node','--check',str(p)],capture_output=True,text=True);check(p.name+' syntax',r.returncode==0)
for p in [D/'COVERAGE.md',D/'DIFFERENCES.md']:
 text=p.read_text(encoding='utf-8')
 for target in re.findall(r'\]\(([^)]+)\)',text):
  if not target.startswith(('http','#')):check(p.name+' link '+target,(p.parent/target.split('#')[0]).is_file())
 for target in re.findall(r'`([^`]+)` \(regenerated, not committed\)',text):
  check(p.name+' documented raw path '+target,target.split('#')[0] in raw_names)
check('audited commit is part of this history',subprocess.run(['git','merge-base','--is-ancestor',HEAD,'HEAD'],cwd=ROOT).returncode==0)
def git_blobs(commit, files):
 refs=[commit+':'+f for f in files]
 data=subprocess.check_output(['git','cat-file','--batch'],input=('\n'.join(refs)+'\n').encode(),cwd=ROOT)
 result={};offset=0
 for f in files:
  end=data.index(b'\n',offset);header=data[offset:end].split()
  if len(header)!=3 or header[1]!=b'blob':raise ValueError('Missing git blob: '+f)
  size=int(header[2]);offset=end+1;result[f]=data[offset:offset+size];offset+=size+1
 return result

blobs=git_blobs(HEAD,list(prov['source_sha256']))
def matches(f,sha):
 b=blobs[f]
 return sha in (hashlib.sha256(b).hexdigest(),hashlib.sha256(b.replace(b'\r\n',b'\n').replace(b'\n',b'\r\n')).hexdigest())
check('all mapped source files match the audited commit',all(matches(f,sha) for f,sha in prov['source_sha256'].items()))
if args.full and 'runs/regenerated-sources.json' in raw_names:
 regenerated=load(RAW/'runs/regenerated-sources.json')
 check('regenerated first-round sources match reviewed provenance',set(regenerated['source_sha256'])==set(prov['source_sha256']) and all(matches(f,sha) for f,sha in regenerated['source_sha256'].items()))
changed=subprocess.check_output(['git','diff','--name-only'],cwd=ROOT,text=True).splitlines()
if args.worktree_baseline:
 baseline=load(args.worktree_baseline)
 check('pre-existing unrelated changes exactly match explicit baseline', bool(baseline) and all(
  f in changed and (ROOT/f).is_file() and hashlib.sha256((ROOT/f).read_bytes()).hexdigest()==sha
  for f,sha in baseline.items()))
 changed=[f for f in changed if f not in baseline]
outside_scope=[f for f in changed if not (f.startswith('validation/r-coverage/') or f=='.github/workflows/r-coverage.yml')]
if args.full:
 check('working changes restricted to audit artifacts and its workflow',not outside_scope)
current_tracked=subprocess.check_output(['git','ls-files'],cwd=ROOT,text=True).splitlines()
check('no scratch/config files tracked',not any(f.startswith('.codex-scratch/') for f in tracked+current_tracked))
check('all first-round defect pages have actual results',all(p in selection['selected'] for p in summary.get('first_round_candidate_pages',summary['candidate_pages'])))
if args.full:
 j=load(RAW/'runs/multi-outcome-ma-page.json');single=next(x for x in j if x['case']=='one');check('one-study bivariate UI refusal actually exercised','Need' in single['result'].get('ui_single',''))
 l=load(RAW/'runs/living-rob-pool-page.json');check('living missing-input UI guards actually exercised',all(x['result'].get('ui_missing',{}).get('hasResult') is False for x in l if x['case'].startswith('missing_')))
 pb=load(RAW/'runs/pubbias-tests-page.json');pg=next(x['result']['ui_guard'] for x in pb if x['case']=='dominant' and x['cfg']['method']=='begg')
 check('publication-bias k<5 guard exercised in actual UI','at least 5' in pg['text'] and pg['result'] is None)
 defaults=load(RAW/'runs/pubbias-default-and-augmented.json')
 check('documented trim-and-fill defaults match actual R reruns',all(abs(next(r['result']['fit'][{'mu':'est'}.get(f,f)] for r in pb if r['case']==c and r['cfg']['method']=='trimfill')-v)<=1e-6*abs(v)+1e-12 for c,d in defaults.items() for f,v in d['default_R'].items()))
 check('source-defined synthetic inputs match recorded raw fixtures',load(RAW/'runs/inputs.json')==json.loads(subprocess.check_output(['node',D/'runs/fixtures.cjs'],text=True)))
else:
 for name in ['one-study bivariate UI refusal actually exercised','living missing-input UI guards actually exercised','publication-bias k<5 guard exercised in actual UI','documented trim-and-fill defaults match actual R reruns','source-defined synthetic inputs match recorded raw fixtures']:skip(name)
if (D/'round2-summary.json').exists():
 s=load(D/'round2-summary.json');ledger=[json.loads(l) for l in (D/'round2-ledger.jsonl').read_text(encoding='utf-8').splitlines()]
 check('round two at least 25 distinct pages',len(s['selected_pages'])>=25 and len(set(s['selected_pages']))==s['page_count'])
 check('round two complete compact record ledger',len(ledger)==s['records'] and {r['page'] for r in ledger}==set(s['selected_pages']))
 check('round two no duplicate page/case',len(ledger)==len({(r['page'],r['case']) for r in ledger}))
 check('round two decisions explicit',all(r['decision'] in ['agreement','page defect','R numerics','documented choice','oracle unavailable'] for r in ledger))
 check('round two no failed R credited numeric',all(not r['numeric'] or not r['R_error'] for r in ledger))
 check('round two source-defined current fixtures match recorded hashes',all(
  hashlib.sha256(json.dumps(case,sort_keys=True,separators=(',',':')).encode()).hexdigest()==next(r['input_sha256'] for r in ledger if r['page']==page and r['case']==case['id'])
  for page,cases in json.loads(subprocess.check_output(['node','-e',"const m=require('./validation/r-coverage/runs/round2-node.cjs'); console.log(JSON.stringify(Object.fromEntries(Object.keys(m.configs).map(p=>[p,m.casesFor(p)]))))"],cwd=ROOT,text=True)).items() for case in cases))
 for c in summary['classes']:
  check(c+' round two attempted counts',s['attempted_by_class'][c]==sum(any(r['page']==p and c in r['classes'] for r in ledger) for p in s['selected_pages']))
  check(c+' round two numeric counts',s['numeric_by_class'][c]==sum(any(r['page']==p and c in r['classes'] and r['numeric'] for r in ledger) for p in s['selected_pages']))
 check('round two totals',s['after_total']==summary['after_total'] and s['before_total']==sum(s['before_by_class'].values()))
 check('round two audited commit exists in this history',bool(subprocess.check_output(['git','for-each-ref','--contains='+s['audited_commit'],'--format=%(refname)'],cwd=ROOT,text=True).strip()) or subprocess.run(['git','merge-base','--is-ancestor',s['audited_commit'],'HEAD'],cwd=ROOT).returncode==0)
 round2_blobs=git_blobs(s['audited_commit'],list(dict.fromkeys(f for e in s['provenance'].values() for f in e['sources'])))
 for p,entry in s['provenance'].items():
  check(p+' no inline startup errors',not entry['startup_error'])
  for f,sha in entry['sources'].items():
   b=round2_blobs[f]
   check(p+' canonical source '+f,hashlib.sha256(b.replace(b'\r\n',b'\n')).hexdigest()==sha)
 newfiles=['coverage-round1.md','differences-round1.md','round1-baseline.json','round2-summary.json','round2-ledger.jsonl','round2_report.py','run_all.py','runs/round2-node.cjs','runs/round2-reference.R']
 check('new audit files below 300 KB',all((D/f).stat().st_size<300000 for f in newfiles))
 check_render(D,check)
 verify_reports(D,summary,rows,check,load)
 check('preserved first-round second-check findings',all(t in (D/'DIFFERENCES.md').read_text(encoding='utf-8') for t in ['Five candidate page defects','#2297','## D05','two likelihood maxima']))
out={'status':'PASS' if args.full else 'PASS_REPORTS_ONLY','mode':'full' if args.full else 'reports','checks_passed':len(checks),'checks_skipped':len(skipped),'skipped_reason':'SKIPPED: requires --full and the raw-run bundle; reports mode does not verify raw results.' if skipped else None,'skipped':skipped,'unrelated_worktree_changes':outside_scope,'scope':'Artifact integrity, recorded execution and output completeness; not a declaration of numerical correctness. Reports mode checks the report bundle, not cleanliness outside that bundle. Full mode also enforces working-tree hygiene. First-round browser contracts and round-two engine transport are distinct. Candidate defects and unresolved oracles remain in DIFFERENCES.md.','checks':checks}
args.output.write_text(json.dumps(out,indent=2)+'\n',encoding='utf-8');print(json.dumps({k:v for k,v in out.items() if k!='checks'},indent=2))
