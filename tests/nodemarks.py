# Node marks (Phase 55): the checkbox hides the marks on the nodes in Lightning, PCB, Web, Constellation and Nebula.
# Checks: marks off changes the canvas in those modes only, on equals the default, save/load round trip, the checkbox
# shows only for those modes, and Layer 2 has its own value. Usage: nodemarks.py /abs/path/index.html
import sys, json
from playwright.sync_api import sync_playwright
JS = r"""
async () => {
  const md5 = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(16) + ':' + s.length; };
  const cv = document.querySelector('#canvas-container canvas');
  const base = () => { const d = getDesign(); d.nodeMarks = true; d.seed = 4242; d.sigma = 60; d.density = 6; d.weight = 1;
    d.nodes = [{x:0,y:0},{x:160,y:-40},{x:-120,y:110},{x:60,y:170},{x:-150,y:-130}].map(n => ({...n, glyph: 0, size: 1, w: 1}));
    d.sym = { n: 1, mirror: false }; d.layer = { mode: 'none', density: 4, weight: 0.6, strength: 60 }; d.boundary = { shape: 'none', size: 300, border: 'single' }; d.xf = { scale: 1, rot: 0, x: 0, y: 0 };
    d.palette = { mode: 'original', ink: '#000000', paper: '#ffffff', glow: '#ffffff', preset: 'custom', l2: null }; return d; };
  const shot = d => { applyDesign(d); draw(); return md5(cv.toDataURL()); };
  const res = { modes: {}, ui: {} };
  for (const m of MODES) {
    const on = base(); on.mode = m; const off = base(); off.mode = m; off.nodeMarks = false;
    const a = shot(on), b = shot(off), c = shot(on);
    res.modes[m] = { changes: a !== b, stable: a === c, marked: NODE_MARK_MODES.includes(m) };
  }
  // default: a design without the key is the same as nodeMarks true
  { const d = base(); d.mode = 'lightning'; const a = shot(d); delete d.nodeMarks; res.defaultSame = a === shot(d); }
  // save / load
  { const d = base(); d.mode = 'pcb'; d.nodeMarks = false; applyDesign(d); const g = getDesign(); res.roundTrip = g.nodeMarks === false; }
  // Layer 2 has its own value: PCB layer 1 with marks, Nebula layer 2 without
  { const mk = (l1, l2) => { const d = base(); d.mode = 'pcb'; d.layer = { mode: 'nebula', density: 5, weight: 0.8, strength: 70 }; if (l2 === false) d.layer.nodeMarks = false; if (l1 === false) d.nodeMarks = false; return shot(d); };
    const both = mk(), l2off = mk(true, false), l1off = mk(false, true);
    res.layer2 = { l2OffChanges: both !== l2off, l1OffChanges: both !== l1off, differ: l2off !== l1off }; }
  // checkbox visibility
  for (const m of ['pcb', 'lightning', 'foam', 'microscope']) { const d = base(); d.mode = m; applyDesign(d); syncControls(); syncVals();
    res.ui[m] = !document.getElementById('node-cg').classList.contains('hidden'); }
  // the checkbox itself
  { const d = base(); d.mode = 'lightning'; applyDesign(d); syncControls(); syncVals(); const bx = document.getElementById('node-marks');
    bx.checked = false; bx.dispatchEvent(new Event('change', { bubbles: true })); res.boxSets = S.nodeMarks === false; }
  return res;
}
"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + sys.argv[1]); pg.wait_for_timeout(800)
    r = pg.evaluate(JS)
    for m, v in r['modes'].items(): print(f"{m:14s} marks-off changes picture: {v['changes']!s:5s} expected: {v['marked']!s:5s} {'OK' if v['changes']==v['marked'] and v['stable'] else 'CHECK'}")
    print({k: v for k, v in r.items() if k != 'modes'}); print('page errors:', errs); b.close()
