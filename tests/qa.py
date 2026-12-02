# QA fixes (Phase 55b): node coordinates are clamped on load (±1e5, so 1e308 cannot freeze the page), and a PNG capped at
# MAX_EXPORT_PX writes the effective DPI (physical size right). Usage: qa.py /abs/path/index.html
import sys, struct
from playwright.sync_api import sync_playwright
JS = r"""
() => { const out = { t: {} };
  const base = (mode, x) => { const d = getDesign(); d.mode = mode; d.seed = 4242;
    d.nodes = [{x:0,y:0},{x,y:-x/3},{x:-120,y:110},{x:60,y:170},{x:-150,y:-130}].map(n => ({...n, glyph:0, size:1, w:1}));
    d.sym = {n:1,mirror:false}; d.layer = {mode:'none',density:4,weight:.6,strength:60}; d.boundary = {shape:'none',size:300,border:'single'}; d.xf = {scale:1,rot:0,x:0,y:0}; return d; };
  applyDesign(base('foam', 1e308)); out.clamped = S.nodes.slice(0, 2).map(n => [n.x, Math.round(n.y)]);
  applyDesign(base('foam', 'abc')); out.nan = S.nodes[1].x;
  for (const m of MODES) { const t0 = performance.now(); applyDesign(base(m, 1e5)); draw(); out.t[m] = Math.round(performance.now() - t0); }
  return out; }
"""
def phys(data):
    i = 8
    while i < len(data):
        ln, = struct.unpack('>I', data[i:i+4]); t = data[i+4:i+8]
        if t == b'pHYs': x, y, u = struct.unpack('>IIB', data[i+8:i+17]); return round(x * 0.0254, 1)
        i += 12 + ln
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(accept_downloads=True, viewport={'width': 1400, 'height': 900}); pg = ctx.new_page(); pg.set_default_timeout(120000)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + sys.argv[1]); pg.wait_for_timeout(700)
    r = pg.evaluate(JS); print('clamped', r['clamped'], 'NaN ->', r['nan'], 'slowest mode at 1e5:', max(r['t'].items(), key=lambda kv: kv[1]))
    assert r['clamped'][1] == [100000, -100000] and r['nan'] == 0 and max(r['t'].values()) < 3000
    for cm, dpi in [(10, 300), (100, 600)]:
        pg.evaluate("([cm,dpi]) => { E.fmt='png'; E.cm=cm; E.dpi=dpi; E.frame='bounds'; }", [cm, dpi])
        with pg.expect_download(timeout=90000) as dl: pg.evaluate("document.getElementById('btn-export-go').click()")
        dl.value.save_as('/tmp/out/t.png'); d = open('/tmp/out/t.png', 'rb').read(); w, h = struct.unpack('>II', d[16:24]); dp = phys(d)
        size = max(w, h) / dp * 2.54; print(f'cm={cm} dpi={dpi}: {w}x{h}px, file DPI {dp}, physical {size:.1f} cm'); assert abs(size - cm) < 1
    print('page errors:', errs); b.close()
