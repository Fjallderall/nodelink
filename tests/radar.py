# Radar scope, static part (Phase 87). Usage: radar.py /abs/path/index.html
# The scope is sized by the boundary, else the page, else the nodes; contacts read
# bearing (north up, clockwise) and range; Labels toggles the text; the setting is
# saved and loaded (labels on for older files); the page re-records a boundary-less
# scope; Radar works as Layer 2; the panel shows only for Radar.
import sys, json
from playwright.sync_api import sync_playwright
ok = True
def check(name, cond, info=''):
    global ok; ok &= bool(cond); print('ok  ' if cond else 'FAIL', name, info)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + sys.argv[1]); pg.wait_for_timeout(600)
    def ev(js, arg=None): return pg.evaluate(js, arg)
    def shot():
        ev("()=>update()"); pg.wait_for_timeout(300)
        return ev("()=>{const c=document.querySelector('#canvas-container canvas');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0,g=0;for(let i=0;i<d.length;i+=4){h=(h*31+d[i]+d[i+1]*3+d[i+2]*7)>>>0;if(d[i+1]>150&&d[i]<160)g++}return [h,g]}")
    ev("()=>{S.mode='radar';S.nodes=[{x:0,y:-100,size:1,w:1},{x:100,y:0,size:1,w:1},{x:-60,y:80,size:1,w:1}];S.boundary.shape='none';S.page.preset='none';S.xf={scale:1,rot:0,x:0,y:0};syncControls();update()}")
    h0, g0 = shot()
    check('renders phosphor pixels', g0 > 200, g0)
    gm = ev("()=>radarGeom(S.nodes)")
    check('no boundary, no page: centred on the nodes', abs(gm['cx'] - 13.333) < 0.01 and abs(gm['cy'] + 6.667) < 0.01 and gm['R'] >= 160, gm)
    ev("()=>{S.boundary.shape='circle';S.boundary.size=300;update()}")
    gm = ev("()=>radarGeom(S.nodes)")
    check('boundary: fills it (96 %)', abs(gm['cx']) < 1e-6 and abs(gm['R'] - 288) < 0.5, gm)
    ev("()=>{S.boundary.shape='none';S.page={preset:'a4',unit:'mm',w:210,h:297,bleed:0,clip:true,zoom:1};update()}")
    gm = ev("()=>radarGeom(S.nodes)")
    check('page: 94 % of the short half side', abs(gm['R'] - 210 / 297 * 800 / 2 * 0.94) < 0.5, gm)
    a = shot()[0]
    ev("()=>{S.page.zoom=2;update()}"); z = shot()[0]
    check('page zoom re-records the scope', a != z)
    ev("()=>{S.page.preset='none';S.page.zoom=1;update()}")
    ev("()=>{S.xf={scale:1,rot:0,x:0,y:0}}")
    r = ev("()=>[radarReadout({cx:0,cy:0,R:200},0,-100),radarReadout({cx:0,cy:0,R:200},100,0),radarReadout({cx:0,cy:0,R:200},0,100),radarReadout({cx:0,cy:0,R:200},-100,0)]")
    check('bearings: N 0, E 90, S 180, W 270', [x['bearing'] for x in r] == [0, 90, 180, 270], r)
    check('range: half radius reads 12.5', abs(r[0]['range'] - 12.5) < 1e-9, r[0])
    h1 = shot()[0]
    ev("()=>{S.radar.labels=false;update()}"); h2 = shot()[0]
    check('Labels off changes the picture', h1 != h2)
    d = ev("()=>JSON.stringify(getDesign())")
    check('labels saved', json.loads(d)['radar']['labels'] is False)
    ev("(d)=>{applyDesign(JSON.parse(d))}", d)
    check('labels loaded', ev("()=>S.radar.labels") is False)
    old = json.loads(d); del old['radar']
    ev("(d)=>{applyDesign(JSON.parse(d))}", json.dumps(old))
    check('older file: labels on', ev("()=>S.radar.labels") is True)
    check('panel shown for Radar', not ev("()=>document.getElementById('radar-cg').classList.contains('hidden')"))
    ev("()=>{S.mode='pcb';syncControls()}")
    check('panel hidden otherwise', ev("()=>document.getElementById('radar-cg').classList.contains('hidden')"))
    ev("()=>{S.mode='pcb';S.layer={mode:'radar',density:5,weight:0.8,strength:70};update()}")
    check('Radar as Layer 2 renders', shot()[1] > 100)
    check('no page errors', not errs, errs)
sys.exit(0 if ok else 1)
