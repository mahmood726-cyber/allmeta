"""Compare recorded results. No page calculations are reimplemented here."""
import json,math,collections
from pathlib import Path
import os
S=Path(__file__).resolve().parent;D=Path(os.environ.get('R_COVERAGE_RAW_DIR',str(S)))
FIELDS=['mu','se','lo','hi','tau2','I2','p','Q','piLo','piHi','slope','slope_se','p_Q']
def load(f):
 p=D/f
 return json.loads(p.read_text(encoding='utf-8')) if p.exists() else []
def save(f,x):(D/f).write_text(json.dumps(x,indent=2,allow_nan=False)+'\n',encoding='utf-8')
def finite(x):return isinstance(x,(float,int)) and not isinstance(x,bool) and math.isfinite(x)
def norm(p,r):
 if r is None:return {},'no estimate (refused / unavailable)'
 if r.get('error'):return {},r['error']
 o={}
 def cp(d,mapping):
  if d:
   for a,b in mapping.items():
    if b in d:o[a]=d[b]
 common={'mu':'mu','se':'se','lo':'lo','hi':'hi','tau2':'tau2','I2':'I2','Q':'Q','p':'p'}
 if p in ['analyse-my-data','review-dashboard']:
  f=r.get('fit');
  if not f:return {},'no estimate (fewer than two usable studies)'
  if f.get('error'):return {},f['error']
  cp(f,common);cp(f.get('pi'),{'piLo':'lo','piHi':'hi'})
 elif p=='HTA':
  cp(r.get('random'),{'mu':'effect','se':'se','lo':'ci_lower','hi':'ci_upper','p':'pValue'})
  cp(r.get('heterogeneity'),{'tau2':'tauSquared','I2':'I2','Q':'Q','p_Q':'pValueQ'});cp(r.get('heterogeneity',{}).get('predictionInterval'),{'piLo':'lower','piHi':'upper'})
 elif p=='forest-plot':
  cp(r.get('random'),{'mu':'est','se':'se','lo':'lo','hi':'hi','p':'p'});cp(r.get('het'),{'tau2':'tau2','I2':'I2_tau2','Q':'Q','p_Q':'Q_p'});cp(r.get('predict'),{'piLo':'lo','piHi':'hi'})
 elif p=='cumulative-subgroup':
  cp(r['steps'][-1],{'mu':'est','se':'se','lo':'ci_lo','hi':'ci_hi','p':'p','tau2':'tau2','I2':'I2_tau2','Q':'Q','p_Q':'Q_p','piLo':'pi_lo','piHi':'pi_hi'})
 elif p=='pubbias-tests':
  cp(r.get('fit'),{'mu':'est','se':'se','tau2':'tau2','p':'p','stat':'statistic','slope':'b0','slope_se':'seB0','tau':'tau','k0':'k0'})
  if 'limit' in r.get('fit',{}):o['mu']=r['fit']['limit']
 elif p=='nma-inconsistency':
  f=r.get('fit',{});o={'mu':f['beta'][0],'se':math.sqrt(f['cov'][0][0]),'tau2':r['tau2']}; h=r.get('display',{}).get('het',{}); cp(h,{'Q':'Q','p_Q':'p'}); o.update({'I2':100*h['I2']} if finite(h.get('I2')) else {})
 elif p=='living-rob-pool':
  if r.get('warning') and r.get('k',0)<2:return {},r['warning']
  cp(r,{'mu':'mu','se':'se','lo':'ci_lo','hi':'ci_hi','tau2':'tau2','piLo':'pi_lo','piHi':'pi_hi'})
 elif p=='personalised-te':
  cp(r.get('overall'),{'mu':'mu','se':'se','lo':'ci_lo','hi':'ci_hi'});cp(r.get('subgroups',{}).get('single_subgroup'),{'tau2':'tau2_within'})
 elif p=='multi-outcome-ma':
  f=r.get('univariate',[None])[0]
  if f is None:return {},'no univariate pool (fewer than two usable observations)'
  cp(f,{'mu':'mu','se':'se','lo':'ci_lo','hi':'ci_hi','tau2':'tau2'})
 elif p=='nma-meta-reg':
  cp(r.get('beta_at_mean',{}).get('B'),{'mu':'estimate','se':'se','lo':'ci_lo','hi':'ci_hi'});cp(r.get('gamma',{}).get('B'),{'slope':'estimate','slope_se':'se'});cp(r,{'tau2':'tau2','Q':'QE'})
 elif p=='rare-events-glmm':cp(r,{'mu':'theta','se':'se_theta','lo':'ci_lb','hi':'ci_ub','tau2':'tau2'})
 return o,None

def delta(a,b):
 if not finite(a) or not finite(b):return {'page':a,'R':b,'status':'nonfinite','different':a!=b}
 err=abs(a-b);tol=1e-6*abs(b) if b!=0 else 1e-12
 return {'page':a,'R':b,'abs':err,'relative':err/abs(b) if b else None,'tolerance':tol,'different':err>tol}

def main():
 base={(x['case'],x['method'],x['knha']):x for x in load('r-output.json')}
 special={p:{(x['case'],x['method']):x for x in load(p+'-r.json')} for p in ['nma-meta-reg','rare-events-glmm','pubbias-tests']}
 out=[];diffs=[];stats=collections.Counter()
 selection=json.loads((S.parent/'selection.json').read_text(encoding='utf-8'))
 for page in selection['selected']+selection.get('supplementary_pages',[]):
  for idx,item in enumerate(load(page+'-page.json')):
   c=item['case'];method=item['cfg']['method'];hk=item['cfg']['knha'];got,error=norm(page,item['result'])
   rec={'page':page,'case':c,'method':method,'knha':hk,'classes':item['classes'],'page_record':page+'-page.json#'+str(idx),'normalized':got,'page_error':error,'fields_not_exposed':[f for f in FIELDS[:7] if f not in got]}
   if page in special:
    rr=special[page].get((c,method))
    if page=='pubbias-tests':
     raw=rr['raw']['result'] if rr else {'error':'R result not recorded'};adjud=rr['scaled']['result'] if rr else raw;adjud_source='metafor::regtest/ranktest/trimfill with matched units'
    else:raw=rr['result'] if rr else {'error':'R result not recorded'};adjud=raw;adjud_source='metafor::rma scaled moderator model' if page=='nma-meta-reg' else 'metafor::rma.glmm'
   else:
    rr=base.get((c,method,hk));raw=rr['raw']['result'] if rr else {'error':'R result not recorded'}
    adjud=(rr.get('formula') or rr['scaled']['result']) if rr else raw;adjud_source='base R stable closed-form FE/DL' if rr and rr.get('formula') else 'metafor::rma after unit scaling'
   rec['R_raw']=raw;rec['R_adjudication']=adjud;rec['adjudication_source']=adjud_source
   # HTA intentionally reports Q-based I2 for every estimator. Other compared I2 values are tau2-based.
   rec['formula_notes']=[]
   if page=='pubbias-tests':
    check=load('pubbias-formula-checks.json').get(c+'_'+method)
    if check:
     adjud=dict(adjud,**{k:v for k,v in check.items() if k in got});adjud_source='Independent REML score root / exact two-rank Kendall formula'
     rec['formula_notes'].append('Independent formula in pubbias-formula-checks.json; REML stopping tolerance is documented at index.html:950-954 and 1144-1159. Page unit-check output and note are recorded.')
    if c in ['ordinary','zero_cell'] and method=='trimfill':rec['R_matched_default']=load('pubbias-default-and-augmented.json')[c]['default_R']
   if rr and page not in special and c=='dominant' and method in ['PM','REML']:
    adjud=base[(c,'DL',False)]['formula'];adjud_source='k=2 exact tau2=(difference^2-v1-v2)/2; stable Q and typical variance'
    rec['formula_notes'].append('Raw/scaled metafor Q and I2 lose precision at extreme weight ratios; k=2 formulas adjudicate.')
   if c=='zero_cell' and method=='REML' and page in ['analyse-my-data','review-dashboard']:
    adjud=dict(adjud,tau2=0,I2=0);rec['formula_notes'].append('Restricted-likelihood score at zero is negative (formula-checks.json); page zero is correct, R tiny positive tau2 is stopping tolerance.')
   if page in ['forest-plot','cumulative-subgroup'] and hk:
    plain=base[(c,method,False)];pr=plain.get('formula') or plain['scaled']['result'];adjud=dict(adjud)
    for f in ['piLo','piHi']:adjud[f]=pr.get(f)
    rec['formula_notes'].append('Forest pi=V uses classic SE for the prediction interval independently of HK mean CI (documented meta convention).')
   if page=='nma-meta-reg' and c=='identical':
    adjud=dict(adjud,slope=0);rec['formula_notes'].append('Constant outcomes imply exactly zero slope; R 4.44e-17 is roundoff.')
   if page=='rare-events-glmm' and c=='zero_cell':
    check=load('formula-checks.json')['page_parameters'];adjud=dict(adjud,se=check['se'],lo=check['lo'],hi=check['hi']);rec['formula_notes'].append('Independent integrated likelihood information matches page SE; default R Hessian differs.')
   rec['R_adjudication']=adjud;rec['adjudication_source']=adjud_source
   if page not in special and c.startswith('dominant'):
    stable=base[(c,'DL',False)]['formula'];adjud=dict(adjud,Q=stable['Q'],p_Q=stable.get('p_Q'))
    if method!='FE' and finite(adjud.get('tau2')):
     typical=(stable['k']-1)*stable['tau2']/(stable['Q']-stable['k']+1)
     adjud['I2']=100*adjud['tau2']/(adjud['tau2']+typical)
    rec['R_adjudication']=adjud;rec['formula_notes'].append('Q and Q-tail re-evaluated by the independent positive-sum R formula; R projection subtraction is unstable here.')
   native_i2=adjud.get('I2')
   if page in ['HTA','nma-inconsistency'] and finite(adjud.get('Q')):
    adjud=dict(adjud);q=adjud['Q'];k=adjud.get('k',0);adjud['I2']=max(0,100*(q-k+1)/q) if q>0 and k>1 else 0
    rec['I2_definition']='Q-based; raw metafor I2 is tau2-based';rec['R_adjudication']=adjud
   rec['raw_differences']={f:delta(v,raw[f]) for f,v in got.items() if f in raw and raw[f] is not None and delta(v,raw[f])['different']}
   rec['adjudicated_differences']={f:delta(v,adjud[f]) for f,v in got.items() if f in adjud and adjud[f] is not None and delta(v,adjud[f])['different']}
   if error:
    rec['status']='both_refused' if raw.get('error') else 'page_refused_R_returned'
   elif raw.get('error'):
    rec['status']='R_could_not_run_raw'
   elif rec['adjudicated_differences']:rec['status']='candidate_defect'
   elif any(finite(v) and finite(adjud.get(f)) for f,v in got.items()):rec['status']='agree_on_exposed_fields'
   else:rec['status']='no_finite_comparable_output'
   if page=='living-rob-pool' and c.startswith('missing_') and item['result'].get('ui_missing',{}).get('hasResult') is False:
    rec['status']='guarded_internal_difference';rec['formula_notes'].append('Internal helper accepts invalid numeric rows; actual CSV UI refuses missing values and publishes no result. UI record retained in page-output JSON.')
   if page=='pubbias-tests' and c=='dominant' and method=='begg' and 'at least 5' in item['result'].get('ui_guard',{}).get('text',''):
    rec['status']='guarded_internal_difference';rec['formula_notes'].append('Stable standardized-effect variances give Kendall tau=1, p=1; internal subtraction loses the first rank. Actual main UI refuses k<5 and exposes no result, verified in ui_guard.')
   if page=='pubbias-tests' and c in ['ordinary','large1000','zero_cell'] and method in ['trimfill','thompson'] and rec['adjudicated_differences']:
    rec['status']='documented_stopping_rule';rec['formula_notes'].append('Page deliberately retains metafor default absolute tau2 change threshold 1e-5. The mathematical optimum is the formula reference; neither default stopping result is asserted exact at 1e-6. This is a documented numerical convention, not a new page defect.')
   if page=='forest-plot' and c=='huge150' and error:
    rec['status']='candidate_range_refusal';rec['formula_notes'].append('Finite equal-variance Q-profile bounds exceed the hard-coded bracket range; see formula-checks.json and D03.')
   stats[rec['status']]+=1;out.append(rec)
   if rec['raw_differences'] or rec['adjudicated_differences'] or rec['status']!='agree_on_exposed_fields':diffs.append(rec)
 save('comparisons.json',out);save('differences.json',diffs);save('comparison-counts.json',dict(stats))
 print(json.dumps({'counts':dict(stats),'records':len(out),'differences':[{'page':x['page'],'case':x['case'],'method':x['method'],'hk':x['knha'],'fields':list(x['adjudicated_differences'])} for x in out if x['adjudicated_differences']]},indent=2))
if __name__=='__main__':main()
