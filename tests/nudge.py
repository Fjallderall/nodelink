# Node nudge (Phase 82): click a node, arrows move it by the Nudge step on screen
# (Fine 0.1 mm / Shift 1 mm, Normal 1 / 5 mm, px on a px page), also with a scaled
# and rotated design; a plain click on the background deselects. Usage: nudge.py FILE
import sys
from playwright.sync_api import sync_playwright
ok = True
def check(name, cond):
    global ok; ok &= bool(cond); print('ok  ' if cond else 'FAIL', name)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + sys.argv[1]); pg.wait_for_timeout(600)
    def ctl(i, v):
        pg.evaluate("([i,v])=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}))}", [i, v]); pg.wait_for_timeout(250)
    ctl('pg-preset', 'a4')
    pg.locator('.node-el').first.click(); pg.wait_for_timeout(200)
    check('click selects node 1', pg.evaluate("selNode") == 0)
    k = pg.evaluate("nudgeWorld(1)")
    def pos(): return pg.evaluate("dxf(S.nodes[0])")
    a = pos(); pg.keyboard.press('ArrowRight'); b1 = pos()
    check('fine: 0.1 mm right', abs((b1['x'] - a['x']) / k - 0.1) < 1e-6 and abs(b1['y'] - a['y']) < 1e-9)
    pg.keyboard.press('Shift+ArrowDown'); b2 = pos()
    check('fine + Shift: 1 mm down', abs((b2['y'] - b1['y']) / k - 1) < 1e-6)
    ctl('nudge-mode', 'normal'); pg.keyboard.press('ArrowLeft'); b3 = pos()
    check('normal: 1 mm left', abs((b3['x'] - b2['x']) / k + 1) < 1e-6)
    pg.keyboard.press('Shift+ArrowUp'); b4 = pos()
    check('normal + Shift: 5 mm up', abs((b4['y'] - b3['y']) / k + 5) < 1e-6)
    pg.evaluate("S.xf.scale=2;S.xf.rot=30;update()"); pg.wait_for_timeout(200)
    a = pos(); pg.keyboard.press('ArrowUp'); c = pos()
    check('scaled + rotated design: still 1 mm straight up on screen', abs((c['y'] - a['y']) / k + 1) < 1e-6 and abs(c['x'] - a['x']) < 1e-6)
    pg.evaluate("S.xf.scale=1;S.xf.rot=0;update()")
    ctl('pg-unit', 'px')
    check('px page: steps in px', 'px' in pg.evaluate("document.getElementById('nudge-mode').options[0].textContent"))
    pg.evaluate("document.getElementById('canvas-container').dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));window.dispatchEvent(new MouseEvent('mouseup'))")
    check('background click deselects', pg.evaluate("selNode") == -1)
    a = pos(); pg.keyboard.press('ArrowRight')
    check('no selection: arrows leave nodes alone', pos() == a)
    check('no page errors', not errs)
sys.exit(0 if ok else 1)
