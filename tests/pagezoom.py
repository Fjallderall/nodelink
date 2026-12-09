# Page zoom and Fit to page (Phase 84). Usage: pagezoom.py /abs/path/index.html
# Fit makes the boundary (with its border) fill 95 % of the limiting page side;
# zoom 2 shows half the world on the same page; the zoom survives save / load and
# is 1 for older files; with zoom 1 the page rectangle is the one from before.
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
    ev("()=>{S.page={preset:'a4',unit:'mm',w:210,h:297,bleed:0,clip:true,zoom:1};S.boundary.shape='hexagon';S.boundary.size=300;syncControls();update()}")
    r1 = ev("pageRect(false)")
    check('zoom 1: page is 800 on the long side', abs(r1['h'] - 800) < 1e-9, r1)
    ev("S.page.zoom=2"); r2 = ev("pageRect(false)")
    check('zoom 2: half the world', abs(r2['h'] - 400) < 1e-9 and abs(r2['w'] - r1['w'] / 2) < 1e-9)
    ev("S.page.zoom=1")
    z = ev("fitPageZoom()"); ev("(z)=>{S.page.zoom=z}", z)
    r = ev("pageRect(false)")
    ext = ev("(()=>{const pad=borderLw()/2;let hx=0,hy=0;boundaryPoly().forEach(p=>{hx=Math.max(hx,Math.abs(p.x)+pad);hy=Math.max(hy,Math.abs(p.y)+pad)});return [hx,hy]})()")
    fill = max(ext[0] / (r['w'] / 2), ext[1] / (r['h'] / 2))
    check('fit: border fills 95 % of the limiting side', abs(fill - 0.95) < 0.002, f'zoom {z}, fill {fill:.4f}')
    d = ev("JSON.stringify(getDesign())")
    ev("(d)=>{applyDesign(JSON.parse(d))}", d)
    check('zoom saved and loaded', abs(ev("S.page.zoom") - z) < 1e-9)
    old = json.loads(d); del old['page']['zoom']
    ev("(d)=>{applyDesign(JSON.parse(d))}", json.dumps(old))
    check('older file: zoom 1', ev("S.page.zoom") == 1)
    ev("()=>{S.page.preset='none';update()}")
    check('no page: nothing to fit', ev("fitPageZoom()") is None)
    check('no page errors', not errs, errs)
sys.exit(0 if ok else 1)
