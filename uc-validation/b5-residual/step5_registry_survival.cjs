// registry-survival: run the page (its shared RIPD engine + its own inline summary code) on three trials, write the
// reconstructed pseudo-IPD it produced and the numbers its "Survival summary" panel shows (median, RMST, RMST difference).
'use strict';
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..'), out = path.join(__dirname, 'out');
const { makePage } = require('./page_dom.cjs');
const fx = JSON.parse(fs.readFileSync(path.join(root, 'km-reconstructor', 'tests', 'fixtures', 'b5-two-arm.json'), 'utf8')).pairs.find(p => p.id === 'radiation');
// (1) the page's own Tier A example, (2) the engine test's Tier A trial, (3) the published radiotherapy curve of IPDfromKM, as registry-style anchors
const base = makePage(root, 'registry-survival', /registry-ipd|survival-reconstruction/);
const exA = base.ctx.RIPD_EXAMPLES.tierA.trial || base.ctx.RIPD_EXAMPLES.tierA;
const testA = (0, eval)("(" + "{nct_id:'A',time_unit:'months',arms:[" +
  "{arm_id:'e',label:'Drug',role:'experimental',N:200,total_events:131,follow_up_max:24,km_points:[{t:0,S:1},{t:4,S:0.905},{t:8,S:0.81},{t:12,S:0.69},{t:16,S:0.59},{t:20,S:0.505}],number_at_risk:[{t:0,n:200},{t:8,n:150},{t:16,n:95},{t:24,n:40}]}," +
  "{arm_id:'c',label:'Placebo',role:'comparator',N:200,total_events:150,follow_up_max:24,km_points:[{t:0,S:1},{t:4,S:0.86},{t:8,S:0.71},{t:12,S:0.55},{t:16,S:0.43},{t:20,S:0.33}],number_at_risk:[{t:0,n:200},{t:8,n:135},{t:16,n:78},{t:24,n:28}]}]}" + ")");
const parse = t => t.trim().split('\n').map(l => l.split(',').map(Number));
function anchors(a) { const c = parse(a.curve_txt), pts = [{ t: 0, S: 1 }];
  for (const tt of [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]) { let s = 1; for (const r of c) if (r[0] <= tt) s = r[1] / 100; pts.push({ t: tt, S: s }); }
  return pts; }
const rad = { nct_id: 'RADIATION-IPDfromKM', arms: [
  { arm_id: 'rt', label: 'Radiotherapy', role: 'comparator', N: fx.n1, total_events: 134, follow_up_max: 50, km_points: anchors(fx.arm1), number_at_risk: parse(fx.arm1.risk_txt).map(r => ({ t: r[0], n: r[1] })) },
  { arm_id: 'rtc', label: 'Radiotherapy + cetuximab', role: 'experimental', N: fx.n2, total_events: 110, follow_up_max: 50, km_points: anchors(fx.arm2), number_at_risk: parse(fx.arm2.risk_txt).map(r => ({ t: r[0], n: r[1] })) }] };
const cases = { page_example_tierA: exA, engine_test_tierA: testA, radiation_curve_as_anchors: rad };
const res = {}, ipdRows = [];
for (const [name, trial] of Object.entries(cases)) {
  const pg = makePage(root, 'registry-survival', /registry-ipd|survival-reconstruction|toast/);
  pg.els['f-trial'].value = JSON.stringify(trial);
  pg.els['btn-run'].fire('click');
  const shown = pg.els['surv-summary'].innerHTML;
  const RIPD = pg.ctx.RIPD, E = RIPD._;
  const r = RIPD.reconstruct(JSON.parse(JSON.stringify(trial)), { bootstrap: 200 });
  const taus = trial.arms.map(a => { const p = (a.km_points || []).map(x => x.t); return p.length ? Math.max(...p) : (a.follow_up_max || 0); }).filter(x => x > 0);
  const tau = Math.min(...taus);
  const arms = r.arms.map(arm => { const km = E.kmFromIPD(arm.ipd);
    for (const x of arm.ipd) ipdRows.push(`${name},${arm.arm_id},${arm.role},${x.time},${x.status}`);
    return { arm_id: arm.arm_id, role: arm.role, n: arm.ipd.length, events: arm.ipd.reduce((s, x) => s + x.status, 0),
      median_interp: E.medianFromKM(km, { interpolate: true }), median_step: E.medianFromKM(km), rmst: E.rmst(km, tau) }; });
  const e = arms.find(a => a.role === 'experimental'), c = arms.find(a => a.role === 'comparator');
  res[name] = { tier: r.tier, method: r.method, tau, arms, rmst_diff: e.rmst - c.rmst, shown_text: shown.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() };
  console.log(name, r.tier, r.method, 'tau', tau, 'rmst', arms.map(a => a.rmst.toFixed(4)).join('/'), 'diff', res[name].rmst_diff.toFixed(4), '|', res[name].shown_text.slice(0, 220));
}
fs.writeFileSync(path.join(out, 'page_registry_survival.json'), JSON.stringify(res, null, 1));
fs.writeFileSync(path.join(out, 'page_registry_ipd.csv'), 'case,arm_id,role,time,status\n' + ipdRows.join('\n') + '\n');
