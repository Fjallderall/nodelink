# Cogs finish (Phase 89). Usage: finish.py /abs/path/index.html
# Machined changes the flat picture and not the cut; flat equals a design without
# the key; unknown values fall back to flat; saved and loaded; the select is
import sys, json
from playwright.sync_api import sync_playwright
ok = True
def check(name, cond, info=''):
    global ok; ok &= bool(cond); print('ok  ' if cond else 'FAIL', name, info)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + sys.argv[1]); pg.wait_for_timeout(600)
    ev = pg.evaluate
    ev("""()=>{S.mode='cogs';S.density=5;S.sigma=40;S.seed=22;S.layer.mode='none';S.sym={n:1,mirror:false};S.boundary.shape='none';
      S.nodes=[[-170,-130],[180,-170],[0,160]].map(p=>({x:p[0],y:p[1],size:1,w:1}));window.__run=f=>{
        S.cogs=sanCogs({spare:60,style:'flat',set:'brass',depth:true,escape:true,finish:f});update();
        const c=document.querySelector('#canvas-container canvas');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0;
        for(let i=0;i<d.length;i+=4)h=(h*31+d[i]+d[i+1]*3+d[i+2]*7)>>>0;
        const P=cutPrep(600);let k=0;for(let i=0;i<P.rgba.length;i+=4)k=(k*31+P.rgba[i])|0;return [h,k]}}""")
    def run(f):
        r = ev(f"()=>__run({json.dumps(f)})"); pg.wait_for_timeout(300); return ev(f"()=>__run({json.dumps(f)})")
    flat, mach, junk = run('flat'), run('machined'), run('gold-plated')
    check('machined changes the screen picture', flat[0] != mach[0])
    check('machined leaves the cut unchanged', flat[1] == mach[1], (flat[1], mach[1]))
    check('unknown finish falls back to flat', junk == flat)
    old = ev("()=>{const o={spare:60,style:'flat',set:'brass',depth:true,escape:true};return sanCogs(o).finish}")
    check('a design without the key is flat', old == 'flat', old)
    ev("()=>{S.cogs=sanCogs({style:'flat',finish:'machined'});update()}")
    d = ev("()=>JSON.stringify(getDesign())")
    check('finish saved', json.loads(d)['cogs']['finish'] == 'machined')
    ev("()=>{S.cogs=sanCogs({});}"); ev("(d)=>applyDesign(JSON.parse(d))", d)
    check('finish loaded', ev("()=>S.cogs.finish") == 'machined')
    check('select shows the value', ev("()=>document.getElementById('cogs-finish').value") == 'machined')
    ev("()=>{S.cogs.style='line';syncControls()}")
    check('select hidden in line work', ev("()=>document.getElementById('cogs-set-row').classList.contains('hidden')") and ev("()=>!!document.getElementById('cogs-set-row').contains(document.getElementById('cogs-finish'))"))
    pg.select_option('#cogs-style', 'flat'); pg.select_option('#cogs-finish', 'flat')
    check('select drives the setting', ev("()=>S.cogs.finish") == 'flat')
    ev("()=>{S.mode='pcb';S.layer={mode:'cogs',density:5,weight:0.8,strength:70,cogs:sanCogs({style:'flat',finish:'machined'})};update()}"); pg.wait_for_timeout(300)
    check('no page errors', not errs, errs)
sys.exit(0 if ok else 1)
