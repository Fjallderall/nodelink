# Keyframe dissolves and Ambient framing (Phase 79). Usage: dissolve.py /abs/path/index.html
# 1: with the same recording as old and new, any point of a dissolve must look
# like the solid picture (nothing dims), in every mode and with symmetry and Layer 2.
# 2: a framing set by hand in Ambient comes back the next time.
import sys
from playwright.sync_api import sync_playwright
F = sys.argv[1]; ok = True
def check(name, cond, info=''):
    global ok; ok &= bool(cond); print('ok ' if cond else 'FAIL', name, info)
DIM = r"""async () => {
  const cv = document.querySelector('#canvas-container canvas'), g = () => cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  const base = getDesign(), out = {};
  const cases = [...MODES.map(m => [m, d => { d.mode = m; }]),
    ['glass sym6', d => { d.mode = 'glass'; d.sym = { n: 6, mirror: true }; }],
    ['glass + L2 pcb', d => { d.mode = 'glass'; d.layer = { mode: 'pcb', density: 5, weight: 0.8, strength: 60 }; }],
    ['pcb + L2 glass, hexagon', d => { d.mode = 'pcb'; d.layer = { mode: 'glass', density: 5, weight: 0.8, strength: 60 }; d.boundary.shape = 'hexagon'; }]];
  for (const [name, set] of cases) {
    const d = JSON.parse(JSON.stringify(base));
    d.seed = 4242; d.density = 6; d.nodes = [{x:0,y:0},{x:160,y:-40},{x:-120,y:110},{x:60,y:170},{x:-150,y:-130}].map(n => ({ ...n, glyph: 0, size: 1, w: 1 }));
    set(d); applyDesign(d); S.showNodes = false; draw();
    const dl = getDisplayList();
    const copy = l => l && Object.assign(l.slice(), l);
    const item = (a, key) => ({ dl: { main: copy(dl.main), layer: copy(dl.layer) }, alpha: a, alpha2: a, prog: 1, prog2: 1, key });
    const run = items => {
      ANIM.playing = true;
      ANIM.frame = { items, o: ANIM.opts, lw: 1, np: null, rt: 0, rl: null, ct: null, tt: null, st: null, sk: null, lt: null, su: null, rp: null, br: null };
      ITEM_CACHE.clear(); draw(); draw();
      const r = g(); ANIM.playing = false; ANIM.frame = null; return r;
    };
    const A = run([item(1, false)]);
    let worst = 0;
    for (const e of [0.2, 0.5, 0.8]) {
      const B = run([item(1 - e, true), item(e, true)]);
      let n = 0;
      for (let i = 0; i < A.length; i += 4) if (Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i+1] - B[i+1]), Math.abs(A[i+2] - B[i+2])) > 8) n++;
      worst = Math.max(worst, 100 * n / (A.length / 4));
    }
    out[name] = +worst.toFixed(2);
  }
  return out;
}"""
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    pg = b.new_page(viewport={'width': 1200, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + F); pg.wait_for_timeout(800)
    r = pg.evaluate(DIM)
    check('no dimming mid-dissolve (% pixels off, worst of three points)', max(r.values()) < 0.2, r)
    pg.reload(); pg.wait_for_timeout(800)
    view = lambda: pg.evaluate("[+S.zoom.toFixed(4), +S.pan.x.toFixed(2), +S.pan.y.toFixed(2)]")
    enter = lambda: (pg.evaluate('enterAmbient()'), pg.wait_for_timeout(300))
    leave = lambda: (pg.evaluate('exitAmbient()'), pg.wait_for_timeout(300))
    ed = view(); enter(); plain = view()
    pg.evaluate('S.zoom *= 1.5; S.pan = { x: 40, y: -20 }'); mine = view(); leave()
    check('the editor view is restored', view() == ed, (ed, view()))
    enter(); check('the Ambient framing comes back', view() == mine, (mine, view())); leave()
    pg.set_viewport_size({'width': 900, 'height': 1200}); pg.wait_for_timeout(300)
    enter(); v = view(); pg.evaluate('S.zoom'); leave(); enter()
    check('and stays the same on another screen shape', view() == v, (v, view())); leave()
    pg.set_viewport_size({'width': 1200, 'height': 900}); pg.wait_for_timeout(300)
    pg.evaluate('S.zoom *= 1.2; update()'); enter(); w = view(); leave()
    check('a changed editor view is followed again', w != mine, (mine, w))
    enter(); pg.evaluate('S.pan = { x: 15, y: 15 }'); leave(); pg.evaluate('fitView(); update()')
    ed = view(); enter(); w = view(); leave()
    check('Fit forgets the Ambient framing', w[1:] == [0, 0], w)
    check('no page errors', not errs, errs)
sys.exit(0 if ok else 1)
