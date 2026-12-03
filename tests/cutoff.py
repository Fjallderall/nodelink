"""The Fit nodes button's cut-off count (Phase 62). Usage: cutoff.py FILE [SHOTDIR]"""
import sys, pathlib
from playwright.sync_api import sync_playwright

FILE = pathlib.Path(sys.argv[1]).resolve()
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
fails = []

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg = b.new_page(viewport={'width': 1300, 'height': 850})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(FILE.as_uri())
    pg.wait_for_timeout(500)

    def label():
        pg.wait_for_timeout(500)
        return pg.evaluate("() => document.getElementById('xf-fit').textContent")

    def check(name, got, ok):
        print(('ok  ' if ok else 'FAIL'), name, '->', got)
        if not ok:
            fails.append(name)

    def setup(mode, shape, nodes, scale=1):
        pg.evaluate("""([mode, shape, nodes, scale]) => {
            S.mode = mode; S.seed = 4242; S.boundary.shape = shape; S.sym = { n: 1, mirror: false };
            S.xf = { scale, rot: 0, x: 0, y: 0 }; S.layer.mode = 'none';
            S.nodes = nodes.map(n => ({ x: n[0], y: n[1], size: 1, w: 1 }));
            fitView(); syncControls(); renderNodeRoster(); update(); }""", [mode, shape, nodes, scale])

    plain = 'Fit nodes inside'
    setup('pcb', 'none', [[900, 0], [0, 0]])
    t = label(); check('no boundary: nothing to count', t, t == plain)
    setup('pcb', 'circle', [[0, 0], [40, 20]])
    t = label(); check('all inside', t, t == plain)
    setup('pcb', 'circle', [[900, 0], [0, 0], [0, -900]])
    t = label(); check('two nodes outside', t, t.endswith('2 cut off'))

    # A node just inside the edge whose own part sticks out
    pg.evaluate("() => { S.boundary.size = 300; }")
    for mode in ['arcane', 'microscope']:
        setup(mode, 'circle', [[0, 0], [290, 0], [-60, 40]])
        t = label(); check(mode + ': part sticks out', t, 'cut off' in t)
        if SHOTS:
            pg.evaluate("() => document.getElementById('xf-fit').scrollIntoView({block: 'center'})")
            pg.screenshot(path=f'{SHOTS}/{mode}.png')
        pg.evaluate("() => document.getElementById('xf-fit').click()")
        said = pg.evaluate("() => document.getElementById('xf-fit').textContent")
        pg.wait_for_timeout(3400)
        t = label(); check(mode + ': after Fit (' + said + ')', t, t == plain or 'too big' in said)

    setup('chaosgate', 'circle', [[0, 0], [290, 0], [-60, 40]])
    t = label(); check('chaosgate: glyph drawn inwards at the edge', t, t == plain)

    setup('pcb', 'circle', [[900, 0], [0, 0]])
    label()
    pg.evaluate("() => setPlaying(true)")
    t = label(); check('playing: no count', t, t == plain)
    pg.evaluate("() => setPlaying(false)")
    t = label(); check('paused: no count', t, t == plain)
    pg.evaluate("() => document.getElementById('tb-anim-reset').click()")
    t = label(); check('stopped: count back', t, t.endswith('1 cut off'))

    # Never a false alarm straight after Randomise (which fits the nodes)
    bad = []
    for i in range(60):
        pg.evaluate("() => document.getElementById('btn-random-all') ? document.getElementById('btn-random-all').click() : randomizeAll()")
        r = pg.evaluate("() => { const n = cutOffNodes(); const f = fitNodes(); return [n, fitNodes.tooBig, S.mode, f]; }")
        if r[0] > r[1] and r[3] != -2:
            bad.append(r)
    check('60 randomisations: cut off only where too big', bad[:5], not bad)

    times = pg.evaluate("""() => { const out = {};
        for (const m of ['arcane', 'microscope', 'chaosgate', 'vine', 'glass']) {
            S.mode = m; S.density = 10; S.boundary.shape = 'circle'; S.sym = { n: 8, mirror: true }; getDisplayList();
            const t = performance.now(); cutOffNodes(); out[m] = Math.round(performance.now() - t); }
        return out; }""")
    print('count time ms (density 10, 8-fold mirror):', times)
    check('no page errors', errs[:3], not errs)
    b.close()
print('failures:', len(fails))
sys.exit(1 if fails else 0)
