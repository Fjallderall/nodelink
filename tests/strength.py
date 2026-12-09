# Layer 2 strength (Phase 83): the layer is laid on as one image at its strength,
# so shapes that overlap inside it (a pad over its trace, a pin over a line) are
# no brighter than the rest. Compares Layer 2 at 100 % with 40 % on the pixels
# the main layer leaves empty: 40 % must equal background + 0.4 × (100 % − background).
# Usage: strength.py /abs/path/index.html
import sys
from playwright.sync_api import sync_playwright
F = sys.argv[1]; ok = True
JS = r"""async (mode) => {
  const cv = document.querySelector('#canvas-container canvas'), g = () => cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  const base = getDesign(), out = {};
  const mk = (l2, st) => { const d = JSON.parse(JSON.stringify(base));
    d.seed = 4242; d.mode = 'constellation'; d.density = 2;
    d.nodes = [{x:0,y:0},{x:160,y:-40},{x:-120,y:110},{x:60,y:170},{x:-150,y:-130}].map(n => ({ ...n, glyph: 0, size: 1, w: 1 }));
    d.layer = l2 ? { mode, density: 6, weight: 1, strength: st } : { mode: 'none', density: 4, weight: 0.6, strength: 60 };
    applyDesign(d); S.showNodes = false; draw(); return Uint8ClampedArray.from(g()); };
  const R0 = mk(false), R1 = mk(true, 100), R4 = mk(true, 40);
  let n = 0, bad = 0, worst = 0;
  for (let i = 0; i < R0.length; i += 4) {
    if (R0[i] !== R0[0] || R0[i+1] !== R0[1] || R0[i+2] !== R0[2]) continue;   // main layer here
    n++;
    for (let c = 0; c < 3; c++) {
      const want = R0[c] + 0.4 * (R1[i + c] - R0[c]), dv = Math.abs(R4[i + c] - want);
      if (dv > worst) worst = dv; if (dv > 3) { bad++; break; }
    }
  }
  return { n, bad, worst };
}"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1200, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + F); pg.wait_for_timeout(600)
    for mode in ['pcb', 'glass', 'microscope', 'vine']:
        r = pg.evaluate(JS, mode)
        good = r['n'] > 1000 and r['bad'] == 0
        ok &= good; print('ok  ' if good else 'FAIL', mode, r)
    ok &= not errs; print('ok  no page errors' if not errs else 'FAIL ' + str(errs))
sys.exit(0 if ok else 1)
