# Close narrow gaps (Phase 85). Usage: cutgaps.py /abs/path/index.html
# On: a Spiderweb cut with Min gap 1 mm closes gaps (closedPx > 0). Off: closes none,
# whatever Min gap says, and the value is kept. The checkbox follows E and disables the
# Min gap field; the three cut fields have explaining tooltips (Min line, Min gap, Min hole).
import sys
from playwright.sync_api import sync_playwright
ok = True
def check(name, cond, info=''):
    global ok; ok &= bool(cond); print('ok  ' if cond else 'FAIL', name, info)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + sys.argv[1]); pg.wait_for_timeout(600)
    closed = lambda: pg.evaluate("()=>{const P=cutPrep(1200);return cutTraceSync(P).stats.closedPx}")
    pg.evaluate("()=>{S.mode='spiderweb';S.density=6;S.nodes.forEach((n,i)=>{n.x*=0.6;n.y*=0.6});E.minGapMm=1;E.closeGaps=true;E.cm=10;syncExportControls();draw()}")
    on = closed(); check('closing on: gaps closed', on > 0, on)
    pg.evaluate("()=>{E.closeGaps=false;syncExportControls()}")
    off = closed(); check('closing off: none closed', off == 0, off)
    check('Min gap value kept', pg.evaluate("E.minGapMm") == 1)
    check('checkbox off and Min gap field disabled', not pg.evaluate("document.getElementById('ex-closegaps').checked") and pg.evaluate("document.getElementById('ex-mingap').disabled"))
    check('summary says gaps kept', 'kept as drawn' in pg.evaluate("document.getElementById('ex-cut-sum').textContent"))
    pg.evaluate("()=>{E.closeGaps=true;syncExportControls()}")
    check('on again: closes again', closed() == on)
    for i in ['ex-minmm', 'ex-mingap', 'ex-minpiece']:
        t = pg.evaluate("i=>document.getElementById(i).title", i)
        check(f'tooltip on {i}', len(t) > 80, t[:50])
    check('no page errors', not errs, errs)
sys.exit(0 if ok else 1)
