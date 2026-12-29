"""Compact, deterministic record ledger and report rendering (no numerical engines)."""
import collections
import csv
import hashlib
import json
import math
import subprocess
from pathlib import Path
from artifacts import read_table

D = Path(__file__).resolve().parent
ROOT = D.parents[1]
CL = ['one_study','two_studies','tiny_variances','huge_variances','zero_cells','all_zero_or_one','identical_studies','large_k','missing_values','mixed_sign','dominant_weight']
SCOPES = {
 'rve-meta':'AlmRVE.fitCORR, intercept only, one effect per independent study, rho=0.8; robust SE.',
 'multivariate-ma':'AlmMultivariate.fitUnivariate, REML (the univariate engine panel); joint outcomes not covered.',
 'prediction-model-ma':'AlmPredictionModel.pool, supplied analysis-scale effect/SE, DL/z; c-statistic reconstruction not covered.',
 'fragility':'AlmFragility.fragility, OR, mh-peto-v1 convention; compare initial pooled estimate/CI; FI search not independently validated.',
 'beta-binomial-ma':'AlmBetaBinomialMA.fit on two-arm counts, common rho, Wald fit, profile=false.',
 'rate-glmm':'AlmRateGlmm.single, Poisson lognormal rate, nAGQ=7; event/person-time input.',
 'cross-design':'AlmCrossDesign.fit_naive, all studies labelled RCT, DL; design-bias/power-prior branches not covered.',
 'dose-response-ma':'AlmDoseResponse.fitDR, two-stage linear REML, independent covariance, reference dose 0 and one contrast at dose 1 per study.',
 'gosh':'Actual inline pool(rows, RE), DL full-set/subset kernel; subset enumeration/displays not covered.',
 'meta-regression':'Actual inline fit(studies,0), known-variance WLS with alternating 0/1 moderator; intercept/slope.',
 'proportion-ma':'Actual inline logitTransform then pool(DL), native event/total input.',
 'multilevel-ma':'AlmMultilevelREML.fit, one observation per independent cluster; sum of variance components compared because components cannot be separated.',
 'everything-model':'AlmEverythingModel.fit, one outcome/time, independent studies, biasScale=0; ML marginal model.',
 'gosh-metareg':'Actual inline wls, generalized DL with alternating moderator; full-set kernel, not exhaustive subset search.',
 'crossed-ma':'AlmCrossedMa.fit, one study random-intercept term, REML, profile=false; crossed multi-factor designs not covered.',
 'heterogeneity':'Actual inline computeAll(studies, pm), including Q-profile/leave-one-out; primary PM pool compared.',
 'correlation-ma':'Page-loaded AlmMaCore.pool, DL on Fisher-z and 1/(n-3) from valid correlations/sample sizes; engine panel only.',
 'multiplicative-ma':'AlmUWLS.uwls, unfloored multiplicative overdispersion; intercept and SE compared to weighted lm.',
 'multivariate-outcomes':'AlmMultivariateOutcomes.fit, two opposite outcomes with diagonal within-study covariance, REML; first outcome mean/SE.',
 'spec-collapse':'AlmSpecCollapse.analyze runs full specification grid; first DL/z/no-exclusion/unfilled specification compared; mixture aggregation not covered.',
 'prediction-interval-ma':'AlmPima.pima(method=HTS), DL mean/model SE/tau2; k-2 prediction interval convention not compared to generic R default.',
 'exact-rare-events':'AlmGmetaExact.exact1 on native two-arm counts; confidence-distribution point estimate; oracle availability recorded.',
 'mh-peto':'Actual inline mhOR, Mantel-Haenszel common OR and SE; Peto/RR/RD not covered.',
 'quantile-ma':'AlmQuantileMA.analyze at two quantiles with identical supplied effects; first quantile DL pool; profile Wald test not compared.',
 'missing-outcome-ma':'AlmMissingOutcome.availableCase, OR/DL, missing outcome counts zero; native count missingness/refusal exercised.',
 'influence':'Actual inline pool, REML full-set/leave-one-out kernel; plot/navigation not covered.',
 'vibration-of-effects':'AlmVoE.run, one RE/DL/Wald specification; supplied generic vectors; factor expansion not covered.',
 'dta-sroc':'AlmDTABivariate.fit, Reitsma REML, all-study 0.5 correction if any zero; logit sensitivity/FPR.',
 'dta-glmm':'AlmDtaGlmm.fit, bivariate binomial GLMM, default Laplace nAGQ=1; logit sensitivity/specificity.',
 'hsroc':'Page-loaded AlmDTABivariate.fit, Reitsma REML parameterization; logit sensitivity/FPR, not a separate HSROC likelihood.',
}


def load(p):
    return json.loads(p.read_text(encoding='utf-8'))


def save(p, x):
    p.write_text(json.dumps(x,indent=2,ensure_ascii=False,allow_nan=False)+'\n',encoding='utf-8',newline='\n')


def finite(x):
    return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x)


def close(x,y):
    return finite(x) and finite(y) and abs(x-y)<=(1e-12 if y==0 else 1e-6*abs(y))


def summarize(raw, selected, config):
    baseline=load(D/'round1-baseline.json')
    ledger=[]; provenance={}; bypage={}; allinputs={}
    for p in selected:
        data=load(raw/(p+'-page.json')); refs={r['case']:r for r in load(raw/(p+'-r.json'))}
        provenance[p]={'sources':data['sources'],'transport':data['transport'],'startup_error':data['startupError']}
        if data['startupError']:
            raise AssertionError('Unresolved transport startup error: '+p)
        for x in data['results']:
            if x['case'] not in refs:raise AssertionError('R attempt not recorded: '+p+'/'+x['case'])
            ref=refs[x['case']]; rr=ref['raw']['result']; ff=(ref.get('formula') or {}).get('result') or {}
            pn=x['normalized']; exposed=set(pn) or {'mu','se','tau2','slope','seSlope','mu2','rho'}; fieldrefs={f:rr[f] for f in sorted(exposed) if f in rr}
            fields=[f for f in pn if f in rr and not close(pn[f],rr[f])]
            fd=[f for f in pn if finite(ff.get(f)) and not close(pn[f],ff[f])]
            numeric=not x.get('error') and not rr.get('error') and any(finite(v) and finite(rr.get(f)) for f,v in pn.items())
            decision='agreement';note='Exposed fields agree at 1e-6 relative (1e-12 absolute at exact zero).'
            invalid=x['case'].startswith('missing')
            k=len(x['input'].get('y',x['input'].get('rows',[])))
            minimum={'prediction-interval-ma':3,'dta-sroc':4,'hsroc':4}.get(p,2)
            if x.get('error') or not any(finite(v) for v in pn.values()):
                decision='documented choice';note='Engine refusal/no exposed finite estimate; not numerical agreement. UI transport was not exercised.'
                if 'timed out' in (x.get('error') or '').lower():decision='oracle unavailable';note='Page engine exceeded deterministic 20-second execution deadline; no result credited.'
                elif k>=minimum and not invalid and ff and any(finite(ff.get(f)) for f in ('mu','se')):
                    decision='page defect';note='Candidate engine range/refusal limitation on finite valid input; independent formula yields a finite pool. UI reachability not established.'
            elif rr.get('error'):
                decision='oracle unavailable';note='R refusal/failure retained; no agreement claimed.'
            elif fields:
                if invalid:
                    decision='documented choice';note='Direct engine missing-input contract differs from R complete-case omission; UI parsing/guards not covered, not a demonstrated page defect.'
                elif fd:
                    decision='page defect';note='Independent stable pooling formula disagrees with the executed engine. Candidate limited to this configuration.'
                elif all(f in ff and close(pn[f],ff[f]) for f in fields):
                    decision='R numerics';note='Stable independent formula supports the page; default R loses precision or stops at a boundary tolerance.'
                else:
                    decision='oracle unavailable';note='Raw numerical disagreement retained; no independent matched formula established for these fields. Unresolved, not a page pass.'
            # Formula disagreement is evidence even when raw R fails or agrees.
            if fd and not invalid and x['case'] not in ('one',) and decision!='page defect':
                decision='page defect';note='Raw R is not decisive: independent stable formula identifies an engine discrepancy.'
            if p in ('dta-sroc','hsroc') and fd and not invalid:
                decision='documented choice';note='Independent Reitsma score refinement differs from the ported mada single-start stopping rule (sqrt(epsilon), 100 iterations, shared/dta-bivariate.js). No higher-precision default is claimed; raw/default and formula differences remain visible.'
            row={'page':p,'case':x['case'],'classes':x['classes'],'method':x['method'],'page_values':pn,'R_values':fieldrefs,
                'formula':{f:ff[f] for f in sorted(exposed) if f in ff},'raw_fields':fields,'formula_fields':fd,'decision':decision,'numeric':numeric,
                'page_error':x.get('error'),'R_error':rr.get('error'),'oracle':ref.get('oracle','unavailable'),
                'note':note,'formula_basis':ff.get('formula',ff.get('exact_symmetry','stable '+x['method']+' pooling' if ff and not ff.get('error') else None)),'formula_error':ff.get('error'),'input_sha256':hashlib.sha256(json.dumps(x['input'],sort_keys=True,separators=(',',':')).encode()).hexdigest()}
            ledger.append(row)
            allinputs[p+'/'+x['case']]=x['input']
        bypage[p]={'scope':SCOPES[p],'engine':config[p][0],'method':config[p][1],'input_type':config[p][2]}
    # Compact tracked ledger includes every configuration, including successes.
    with (D/'round2-ledger.jsonl').open('w',encoding='utf-8',newline='\n') as f:
        for row in ledger:f.write(json.dumps(row,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')
    attempted={c:sum(any(r['page']==p and c in r['classes'] for r in ledger) for p in selected) for c in CL}
    numeric={c:sum(any(r['page']==p and c in r['classes'] and r['numeric'] for r in ledger) for p in selected) for c in CL}
    before=baseline['summary']['after_by_class']
    after={c:before[c]+sum(baseline['states'][p][c+'_after']=='not established' and any(r['page']==p and c in r['classes'] for r in ledger) for p in selected) for c in CL}
    selection=load(D/'selection.json')
    deferred=[r['page'] for r in selection['ranked_candidates'] if r['page'] not in selected+selection['selected']+selection.get('supplementary_pages',[])]
    skips={'parity':'Comparison catalogue, no study synthesis input.', 'IPD-Meta-Pro':'Root is a product landing page; embedded asset applications are separate engines.', 'Pairwiseai':'Root is a landing page; no study synthesis engine at this index.'}
    for p in skips:
        if p in deferred:deferred.remove(p)
    # All inventory entries remain mapped; pure archive/alias/utility scopes are not new run targets.
    inventory=read_table(D/'inventory.json')
    for r in inventory:
        if any(word in r['scope'].lower() for word in ('landing','archive','alias')) and r['page'] not in selected:
            skips.setdefault(r['page'],'Inventory scope: '+r['scope']+'; no independent synthesis engine selected.')
    summary={'audited_commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'node':subprocess.check_output(['node','--version'],text=True).strip(),'selected_pages':selected,'page_count':len(selected),'before_by_class':before,'after_by_class':after,
        'before_total':sum(before.values()),'after_total':sum(after.values()),'attempted_by_class':attempted,'numeric_by_class':numeric,
        'attempted_total':sum(attempted.values()),'numeric_total':sum(numeric.values()),'records':len(ledger),
        'decisions':dict(collections.Counter(r['decision'] for r in ledger)),
        'candidate_pages':sorted({r['page'] for r in ledger if r['decision']=='page defect'}),
        'pages':bypage,'provenance':provenance,'skipped':skips,'deferred':deferred,
        'environment':load(raw/'environment.json'),
        'selection_rule':'Remaining study-level engines in descending existing gap priority, then DTA. Stop after 30 pages this round; NMA, survival, Bayesian and bias queue retained explicitly.',
        'raw_output':'Regenerate with run_all.py; large raw files are local scratch/CI artifacts, not tracked site files.'}
    save(D/'round2-summary.json',summary)


def fmt(x):
    return format(x,'.12g') if finite(x) else str(x)


def esc(x):
    return str(x).replace('|','&#124;').replace('\n',' ')


def render(report_dir=D):
    D = Path(report_dir)
    s=load(D/'round2-summary.json');base=load(D/'round1-baseline.json')
    ledger=[json.loads(l) for l in (D/'round2-ledger.jsonl').read_text(encoding='utf-8').splitlines()]
    with (D/'coverage.csv').open(encoding='utf-8',newline='') as f:
        rd=csv.DictReader(f); fields=list(rd.fieldnames);rows=list(rd)
    for r in rows:
        r.update(base['states'][r['page']])
        for c in CL:
            matches=[x for x in ledger if x['page']==r['page'] and c in x['classes']]
            r[c+'_round2']='numeric comparison' if any(x['numeric'] for x in matches) else 'attempt / refusal / oracle unavailable' if matches else 'not run'
            if matches:
                if r[c+'_after']=='not established':r[c+'_after']='fresh attempt (round 2)'
                if any(x['numeric'] for x in matches):r[c+'_fresh']='recorded numeric comparison'
                elif r[c+'_fresh']!='recorded numeric comparison':r[c+'_fresh']='recorded refusal or R failure (see runs)'
        if r['page'] in s['selected_pages']:
            r['fresh_engine_scope']=SCOPES[r['page']];r['fresh_records']=sum(x['page']==r['page'] for x in ledger)
    fields+= [c+'_round2' for c in CL if c+'_round2' not in fields]
    with (D/'coverage.csv').open('w',encoding='utf-8',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=fields,lineterminator='\n');writer.writeheader();writer.writerows(rows)
    first=['HTA','nma-inconsistency','forest-plot','multi-outcome-ma','rare-events-glmm']
    summary=dict(base['summary']);summary.update(after_by_class=s['after_by_class'],after_total=s['after_total'],new_page_class_cells=s['after_total']-summary['before_total'],round2=s,
        first_round_candidate_defects=5,first_round_candidate_pages=first,
        candidate_defects=5+len(s['candidate_pages']),candidate_pages=first+s['candidate_pages'])
    for dest,src in [('fresh_attempted_by_class','attempted_by_class'),('fresh_numeric_by_class','numeric_by_class')]:
        summary[dest]={c:base['summary'][dest][c]+s[src][c] for c in CL}
    summary['fresh_attempted_total']=sum(summary['fresh_attempted_by_class'].values())
    summary['fresh_numeric_total']=sum(summary['fresh_numeric_by_class'].values())
    summary['all_generic_comparison_records']=summary['generic_comparison_records']+s['records']
    summary['candidate_defects_note']='Five first-round candidates preserved; additional engine candidates are scoped separately in round2.candidate_pages. Counts group configurations by affected page, not output field.'
    save(D/'summary.json',summary)
    text=['## Round 2 — remaining study-level pages and DTA','',s['selection_rule'],'',
        f"**{s['page_count']} pages; {s['records']} deterministic engine/R configurations. Page × class coverage: {s['before_total']} before → {s['after_total']} after.** Fresh attempts: {s['attempted_total']} cells; finite paired comparisons: {s['numeric_total']}. These are coverage cells, not pass rates.",'',
        'The first-round narrative and its five candidates are preserved below verbatim. Its totals and per-page table are historical; the current combined map is [coverage.csv](coverage.csv). This round uses unchanged page engines in Node VM contexts, not a browser E2E test. Only the explicitly stated engine/configuration is covered; other panels retain their gaps.','',
        '| Class | Before round 2 | After round 2 | Round 2 attempts | Round 2 numeric |','|---|---:|---:|---:|---:|']
    text += [f"| {c} | {s['before_by_class'][c]} | {s['after_by_class'][c]} | {s['attempted_by_class'][c]} | {s['numeric_by_class'][c]} |" for c in CL]
    text += ['','| Page (execution priority) | Exact engine scope | Attempted classes |','|---|---|---|']
    for p in s['selected_pages']:
        classes=[c for c in CL if any(r['page']==p and c in r['classes'] for r in ledger)]
        text.append('| '+p+' | '+esc(SCOPES[p])+' | '+', '.join(classes)+' |')
    text += ['','Applicability: zero/all-zero/all-one cells require a native count interface; generic effect/variance engines do not receive invented event counts. Native count models cannot accept arbitrary huge variances. Fisher-z correlations with valid integer n>3 cannot attain vi≥1e10. Rate inputs have unbounded counts: all-zero events are exercised, but “all patients had an event” is not a binomial rate model boundary.','',
        'Reproduce from the repository root: `python validation/r-coverage/run_all.py --rscript <Rscript-path>`. No Playwright, WebR, package installation or network calls. Raw JSON is recreated in `.codex-scratch/fxY/raw/` (or `--output-dir`). The compact [per-case ledger](round2-ledger.jsonl) and [summary/provenance](round2-summary.json) are tracked; raw files are uploaded by the manual workflow.','',
        '| Component | Static choices | Dynamic evidence |','|---|---|---|',
        '| Fixtures | Explicit synthetic vectors/counts, no trial IDs or study dates | Same input hash used for both engines |',
        '| Transport | Inert DOM for inline function capture; numeric source unchanged | Canonical-LF source SHA256 and actual engine outputs |',
        '| References | Matched estimator, likelihood and model settings | Installed R packages, warnings and independent stable formulas |',
        '| Deadline | 20 seconds per Node call; bounded R processes | Refusals/timeouts retained, never credited as agreement |','',
        '### Skipped landing/archive/alias entries','', '| Page | Reason |','|---|---|']
    text += ['| '+p+' | '+esc(reason)+' |' for p,reason in sorted(s['skipped'].items())]
    text += ['','### Remaining queue','',', '.join(s['deferred'])+'. These pages are deferred, not claimed as covered in this round.','']
    coverage=(D/'coverage-round1.md').read_text(encoding='utf-8');pos=coverage.index('## How to read this map')
    (D/'COVERAGE.md').write_text(coverage[:pos]+'\n'.join(text)+'\n'+coverage[pos:],encoding='utf-8',newline='\n')
    diff=['## Round 2 — deterministic synthetic boundary checks','',
        f"{s['records']} configurations across {s['page_count']} pages. Dispositions: "+', '.join(f'{k}: {v}' for k,v in s['decisions'].items())+'.','',
        'Every raw mismatch, refusal, formula comparison and unavailable oracle is retained in [round2-ledger.jsonl](round2-ledger.jsonl). Candidate engine defects below require source/UI follow-up before a user-visible defect is asserted; no page code was changed. The pages were run as they were at commit '+s['audited_commit'][:9]+'; later repairs are named where known. Unresolved specialized likelihood discrepancies are labelled oracle unavailable, not silently resolved in favour of R.','',
        'Formula adjudication uses positive-sum DL C (no catastrophic subtraction), scaled PM Q-root, and a scalar profile ML/REML likelihood including the zero boundary. k=2 REML has tau2=max(0,((y2−y1)^2−v1−v2)/2). UWLS uses the fixed-effect weighted mean and residual Q/(k−1) overdispersion. Generic effects are independently reconstructed from count inputs in R.','',
        '### New candidate engine defects','', '| Page | Input / method | Field | Page | R | Independent formula |','|---|---|---|---:|---:|---:|']
    candidates=[r for r in ledger if r['decision']=='page defect']
    for r in candidates:
        fs=r['formula_fields'] or r['raw_fields'] or ['mu']
        for f in fs:diff.append('| '+r['page']+' | '+r['case']+' / '+r['method']+' | '+f+' | '+esc(fmt(r['page_values'].get(f,r['page_error'])))+' | '+esc(fmt(r['R_values'].get(f,r['R_error'])))+' | '+esc(fmt(r['formula'].get(f)))+' |')
    explanations={
        'dose-response-ma': 'The independent-covariance two-stage linear model has one dose-1 slope per study, so it reduces exactly to univariate REML on the supplied effects and variances. With equal variances, tau2=max(0, sample_variance(y)-v). With two studies, tau2=max(0,((y2-y1)^2-v1-v2)/2). The executed fitDR returns materially different uncertainty/heterogeneity at the tiny, huge and dominant boundaries; the table retains both raw R and formula values.',
        'multilevel-ma': 'With one effect per independent cluster, the two variance components are not separately identifiable, but their sum is the ordinary univariate REML tau2. For y=[0,10], v=[1e-20,1], that sum is 49.5; the mean is 4.95. The engine returns a much smaller variance sum and uncertainty. This is a total-variance error, not a disagreement about how to split unidentifiable components.',
        'gosh': 'The actual inline DL pooling kernel refuses y=[0,10], v=[1e-20,1] when its subtraction-based C denominator cancels. Positive cross-products or the two-study DL formula give tau2=49.5 and mean=4.95. The refusal is fail-closed; it is a candidate numerical-range limitation, not a fabricated displayed estimate. Subset enumeration was not claimed as covered. Since repaired on main (#2297): run on main at 9751351ec, the same input gives tau2=49.5 and mean=4.95.',
        'prediction-interval-ma': 'The HTS engine was additionally called with three studies to satisfy its k>=3 guard: y=[0,10,-3], v=[1e-20,1,2]. Positive-sum DL gives tau2=34.1666666667, mean=2.35971002119, SE=3.42284989493. The page returns nonfinite values. Raw metafor can also lose precision at this weight ratio; the independent stable formula adjudicates, not the default package output. Since repaired on main (#2297): run on main at 9751351ec, the same input gives tau2=34.1667, mean=2.35971 and SE=3.42285.'
    }
    for number,p in enumerate([p for p in s['selected_pages'] if p in s['candidate_pages']],6):
        diff+=['',f'### D{number:02d} - {p}', '', SCOPES[p], '', explanations.get(p,'The recorded engine result disagrees with the independent matched formula in the table above.'), '', 'Reproduce with `node validation/r-coverage/runs/round2-node.cjs '+p+' <output-directory>`. Exact vectors, normalized outputs and R warnings are regenerated by the root run_all.py command; the compact ledger records their input hashes.']
    diff+=['','### Every round-two disagreement / refusal','', '| Page | Input / method | Raw fields | Formula fields | Disposition / evidence |','|---|---|---|---|---|']
    for r in ledger:
        if r['decision']=='agreement':continue
        diff.append('| '+r['page']+' | '+r['case']+' / '+r['method']+' | '+(', '.join(r['raw_fields']) or 'unavailable')+' | '+(', '.join(r['formula_fields']) or 'none')+' | '+esc(r['decision']+'; '+r['note']+' '+(r['page_error'] or '')+' '+(r['R_error'] or ''))+' |')
    diff+=['','## First-round adjudication (preserved second-check text)','']
    old=(D/'differences-round1.md').read_text(encoding='utf-8');pos=old.index('## D01')
    (D/'DIFFERENCES.md').write_text(old[:pos]+'\n'.join(diff)+'\n'+old[pos:],encoding='utf-8',newline='\n')
