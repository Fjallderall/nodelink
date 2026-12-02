# Strokes SVG with "Merge lines of the same colour" (Phase 54): export with merge off and on for several
# designs, time it, count paths, and compare the two renders in Chrome (pixel diff).
# Usage: merge.py /abs/path/index.html [case…]   Cases: pcb, pcbhex, pcbnebula6, lightning, microscope, glass, vine, foam
import sys, json
from playwright.sync_api import sync_playwright
html = sys.argv[1]
only = sys.argv[2:]
JS = r"""
async (names) => {
  const base = () => {
    const d = getDesign();
    d.seed = 4242; d.sigma = 60; d.density = 6; d.weight = 1;
    d.nodes = [{x:0,y:0},{x:160,y:-40},{x:-120,y:110},{x:60,y:170},{x:-150,y:-130}].map(n => ({...n, glyph: 0, size: 1, w: 1}));
    delete d.arcane; delete d.micro; d.lightning = { glow: true };
    d.sym = { n: 1, mirror: false }; d.layer = { mode: 'none', density: 4, weight: 0.6, strength: 60 };
    d.boundary = { shape: 'none', size: 300, border: 'single' }; d.xf = { scale: 1, rot: 0, x: 0, y: 0 };
    d.palette = { mode: 'original', ink: '#000000', paper: '#ffffff', glow: '#ffffff', preset: 'custom', l2: null };
    return d;
  };
  const cases = {
    pcb: d => { d.mode = 'pcb'; },
    pcbhex: d => { d.mode = 'pcb'; d.pcb = { pour: 100, meander: true, silk: true }; d.boundary.shape = 'hexagon'; },
    pcbnebula6: d => { d.mode = 'pcb'; d.layer = { mode: 'nebula', density: 5, weight: 0.8, strength: 70 }; d.sym = { n: 6, mirror: true }; },
    lightning: d => { d.mode = 'lightning'; d.density = 10; d.sigma = 98; },
    microscope: d => { d.mode = 'microscope'; },
    glass: d => { d.mode = 'glass'; },
    vine: d => { d.mode = 'vine'; },
    foam: d => { d.mode = 'foam'; },
  };
  const sel = names.length ? names : Object.keys(cases);
  const load = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('svg did not load')); im.src = src; });
  const res = {};
  for (const name of sel) {
    const d = base(); cases[name](d); applyDesign(d); draw();
    const out = {};
    for (const merge of [false, true]) {
      const L = exportLayout(exportPx()); const svg = new C2S(L.W, L.H, L.cmW * 10, L.cmH * 10); svg.merge = merge;
      const t0 = performance.now();
      renderTo(svg, L.W, L.H, L.view, { map: makeColorMap(S.palette), plain: true });
      const text = svgPlainColours(svg.getSvg());
      out[merge ? 'on' : 'off'] = { ms: Math.round(performance.now() - t0), bytes: text.length, paths: (text.match(/<path /g) || []).length, stats: svg.mergeStats, text };
    }
    // Render both at the same size and compare
    const W = 900, H = Math.round(W * exportLayout(exportPx()).H / exportLayout(exportPx()).W);
    const px = [];
    for (const k of ['off', 'on']) {
      const im = await load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(out[k].text));
      const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(im, 0, 0, W, H);
      px.push(x.getImageData(0, 0, W, H).data);
    }
    let diff = 0, big = 0;
    for (let i = 0; i < px[0].length; i += 4) {
      const m = Math.max(Math.abs(px[0][i] - px[1][i]), Math.abs(px[0][i + 1] - px[1][i + 1]), Math.abs(px[0][i + 2] - px[1][i + 2]));
      if (m > 24) diff++; if (m > 96) big++;
    }
    res[name] = { off: { ms: out.off.ms, bytes: out.off.bytes, paths: out.off.paths }, on: { ms: out.on.ms, bytes: out.on.bytes, paths: out.on.paths, stats: out.on.stats },
      diffPx: diff, bigDiffPx: big, totalPx: W * H, svgOn: out.on.text, svgOff: out.off.text };
  }
  return res;
}
"""
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1400, 'height': 900})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + html)
    pg.wait_for_timeout(800)
    r = pg.evaluate(JS, only)
    for k, v in r.items():
        open(f'/tmp/out/merge-{k}-on.svg', 'w').write(v.pop('svgOn')); open(f'/tmp/out/merge-{k}-off.svg', 'w').write(v.pop('svgOff'))
        print(k, json.dumps(v))
    print('page errors:', errs)
    b.close()
