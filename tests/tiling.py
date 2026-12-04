# Tiling mode (Phase 73). Usage: tiling.py /abs/path/index.html [SHOTDIR]
import sys, itertools
from playwright.sync_api import sync_playwright
F = sys.argv[1]; SHOT = sys.argv[2] if len(sys.argv) > 2 else None
ok = True
def check(name, cond, info=''):
    global ok; ok &= bool(cond); print('ok ' if cond else 'FAIL', name, info)
GEOM = """() => {
  const S2 = TILE_SHAPES, N = TILE_N, bad = [], out = [];
  const cr = (ax, ay, bx, by) => ax * by - ay * bx;
  const crosses = c => { for (let i = 0; i < N - 1; i++) for (let j = i + 2; j < N - 1; j++) {
    const px = c[2*i], py = c[2*i+1], rx = c[2*i+2] - px, ry = c[2*i+3] - py, qx = c[2*j], qy = c[2*j+1], sx = c[2*j+2] - qx, sy = c[2*j+3] - qy;
    const den = cr(rx, ry, sx, sy); if (Math.abs(den) < 1e-14) continue;
    const t = cr(qx - px, qy - py, sx, sy) / den, u = cr(qx - px, qy - py, rx, ry) / den;
    if (t > 0 && t < 1 && u > 0 && u < 1) return true; } return false; };
  const combos = [];
  S2.forEach((a, i) => { combos.push([[a, 1]]); S2.slice(i + 1).forEach((b, j) => {
    for (let w = 1; w < 20; w++) combos.push([[a, w / 20], [b, 1 - w / 20]]);
    S2.slice(i + j + 2).forEach(c => { for (let u = 1; u < 10; u++) for (let v = 1; u + v < 10; v++) combos.push([[a, u / 10], [b, v / 10], [c, 1 - (u + v) / 10]]); }); }); });
  for (const dir of ['h', 'v']) for (const m of combos) {  // the triangle grid only scales y down, which keeps both properties
    const c = new Float64Array(2 * N);
    m.forEach(([n, w]) => tilePoly(n)[dir].forEach((v, k) => { c[k] += w * v; }));
    for (let k = 0; k < N; k++) if (Math.abs(c[2*k+1]) > TILE_SLOPE * Math.min(c[2*k], 1 - c[2*k]) + 1e-9) { out.push(m); break; }
    if (crosses(c)) bad.push(dir + JSON.stringify(m));
  }
  return { n: combos.length * 2, bad: bad.slice(0, 4), nbad: bad.length, out: out.length };
}"""
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + F); pg.wait_for_timeout(500)
    g = pg.evaluate(GEOM)
    check('blends stay in their diamond', g['out'] == 0, g['out'])
    check('no blend crosses itself', g['nbad'] == 0, f"{g['nbad']} of {g['n']} {g['bad']}")
    pg.select_option('#mode', 'tiling'); pg.wait_for_timeout(500)
    r = pg.evaluate("""() => {
      const shot = () => { update(); return JSON.stringify(getDisplayList().main); };
      const base = shot();
      S.nodes[0].shape = 'tendril'; const changed = shot() !== base;
      const d = JSON.parse(JSON.stringify(getDesign()));
      delete S.nodes[0].shape; applyDesign(d); const kept = S.nodes[0].shape === 'tendril';
      d.nodes[0].shape = '__proto__'; applyDesign(d); const clean = S.nodes[0].shape === undefined;
      const times = {};
      for (const dn of [1, 6, 10]) { S.density = dn; S.boundary.shape = 'none'; const t = performance.now(); record(c => renderMode(c, 'tiling', dn, 1, 0.3)); times[dn] = Math.round(performance.now() - t); }
      S.nodes = [{ id: 1, x: -1e5, y: 0, size: 1, w: 1 }, { id: 2, x: 1e5, y: 1e5, size: 3, w: 1 }];
      const far = record(c => renderMode(c, 'tiling', 10, 1, 0.3)).length;
      return { changed, kept, clean, times, far };
    }""")
    cov = pg.evaluate("""() => {
      const bad = [], keep = JSON.stringify(S.boundary);
      for (const shape of ['circle', 'square', 'pentagon', 'hexagon']) for (const dn of [1, 6, 10]) {
        S.boundary.shape = shape;
        const P = boundaryPoly(); if (!P) continue;
        const g = tileGrid(S.nodes, dn), m = 0.5 * TILE_SLOPE * g.T;
        if (P.map(ixf).some(q => q.x < g.i0 * g.T + m || q.x > g.i1 * g.T - m || q.y < g.j0 * g.T + m || q.y > g.j1 * g.T - m)) bad.push(shape + dn);
      }
      S.boundary = JSON.parse(keep); return bad;
    }""")
    check('grid runs past every boundary', not cov, cov)
    tri = pg.evaluate("""() => {
      const keep = JSON.stringify(S.tiling), out = {};
      for (const grid of ['square', 'tri', 'hex']) for (const alt of [false, true]) {
        S.tiling = sanTiling({ grid, alt });
        const t = performance.now(), n = record(c => renderMode(c, 'tiling', 10, 1, 0.3)).length;
        out[grid + alt] = [n, Math.round(performance.now() - t)];
      }
      S.tiling = JSON.parse(keep); return out;
    }""")
    check('triangle grid and alternate edges render', all(n > 100 and ms < 2000 for n, ms in tri.values()), tri)
    hx = pg.evaluate("""() => {
      const keep = JSON.stringify([S.tiling, S.boundary]), gaps = [];
      S.tiling = sanTiling({ grid: 'hex' });
      // every cell corner is shared exactly, and the cells reach past each boundary
      for (const shape of ['circle', 'square', 'pentagon', 'hexagon']) for (const dn of [1, 6, 10]) {
        S.boundary.shape = shape;
        const g = tileGrid(S.nodes, dn, 'hex'), w = Math.sqrt(3) * g.s;
        if (boundaryPoly().map(ixf).some(q => q.y < (g.j0 + 1) * 1.5 * g.s || q.y > (g.j1 - 1) * 1.5 * g.s || q.x < (g.i0 + 1) * w || q.x > (g.i1 - 1) * w)) gaps.push(shape + dn);
      }
      [S.tiling, S.boundary] = JSON.parse(keep);
      const nodes = S.nodes.map((n, i) => ({ ...n, pull: i ? -1 : 1 }));
      const a = JSON.stringify(record(c => renderTiling(c, S.nodes, 6, 0, 1, 0.3))), b = JSON.stringify(record(c => renderTiling(c, nodes, 6, 0, 1, 0.3)));
      ANIM.opts.drift = true; const d = animNodes(3).some(n => n.pull);
      return { gaps, kept: sanTiling({ grid: 'hex' }).grid, pull: a !== b, drift: d };
    }""")
    check('hexagon grid is kept and runs past every boundary', hx['kept'] == 'hex' and not hx['gaps'], hx['gaps'])
    check('Drift pull changes the shape mix', hx['pull'] and hx['drift'], hx)
    check('a node shape changes the picture', r['changed'])
    check('shape saved and loaded, unknown dropped', r['kept'] and r['clean'])
    check('record time ms by density, far nodes capped', max(r['times'].values()) < 1500 and r['far'] < 2e6, f"{r['times']} {r['far']}")
    pg.reload(); pg.wait_for_timeout(500)
    pg.select_option('#mode', 'tiling'); pg.wait_for_timeout(600)
    ink = pg.evaluate("""() => { const N = 600, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
      renderTo(x, N, N, { scale: N / 600, tx: N / 2, ty: N / 2 }, { map: STENCIL_MAP, plain: true });
      const d = x.getImageData(150, 150, 300, 300).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) k++; return k / (d.length / 4); }""")
    check('cut render holds lines only', 0.01 < ink < 0.3, round(ink, 3))
    pg.click('#node-roster .glyph-btn') if pg.is_visible('#node-roster .glyph-btn') else None
    n = pg.evaluate("() => ({ sel: !!document.getElementById('nd-shape'), sum: document.querySelector('.node-sum').textContent })")
    check('node list shows the shape', 'Straight' in n['sum'], n)
    pg.reload(); pg.wait_for_timeout(500)
    pg.select_option('#mode', 'pcb'); pg.evaluate("S.boundary.shape = 'none'; tilingBnd = null"); pg.wait_for_timeout(200)
    seq = []
    for m in ['tiling', 'pcb', 'tiling']:
        pg.select_option('#mode', m); pg.wait_for_timeout(200); seq.append(pg.evaluate('S.boundary.shape'))
    pg.evaluate("S.boundary.size = 400"); pg.select_option('#mode', 'pcb'); seq.append(pg.evaluate('S.boundary.shape'))
    check('circle set with Tiling, removed on leaving unless changed', seq == ['circle', 'none', 'circle', 'circle'], seq)
    if SHOT:
        pg.screenshot(path=SHOT + '/tiling_ui.png')
        for name, js in [('line', "S.tiling.style='line'"), ('bnd', "S.tiling.style='flat'; S.tiling.set='brass'; S.boundary.shape='circle'"),
                         ('sym', "S.boundary.shape='none'; S.sym={n:6,mirror:true}; S.tiling.set='moss'"), ('layer', "S.sym={n:1,mirror:false}; S.mode='cogs'; S.layer={mode:'tiling',density:5,weight:0.6,strength:50}")]:
            pg.evaluate(js + "; syncControls(); syncVals(); update(); fitView()"); pg.wait_for_timeout(700)
            pg.screenshot(path=f'{SHOT}/tiling_{name}.png')
    # Phase 76: a slow but not heavy Tiling drifts live (no dissolve); a heavy
    # one dissolves with the old design kept solid under the new
    live = pg.evaluate("""async () => {
        S.mode = 'tiling'; S.layer.mode = 'none'; S.tiling.style = 'flat'; syncControls(); update();
        Object.assign(ANIM.opts, { drift: true, draw: false, flow: false, morph: false, pulse: false });
        const wait = ms => new Promise(r => setTimeout(r, ms));
        document.getElementById('tb-anim').click();
        let faded = 0;
        for (let k = 0; k < 40; k++) { ANIM.recEMA = 30; await wait(50); if (ANIM.prev) faded++; }
        let under = 1;
        for (let k = 0; k < 60; k++) { ANIM.recEMA = 150; ANIM.heavy = true; await wait(50); if (ANIM.prev && ANIM.frame.items.length > 1) under = Math.min(under, ANIM.frame.items[0].alpha); }
        return { faded, under, slow: ANIM.heavy };
    }""")
    check('slow Tiling drifts live, heavy one keeps the old design solid', live['faded'] == 0 and live['under'] == 1 and live['slow'], live)
    # Phase 77: a design-scale change records the boundary fill again and
    # judges the recording cost afresh; Ambient keeps its own zoom and pan
    stale = pg.evaluate("""async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const e = document.getElementById('xf-scale'), set = v => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
        ANIM.heavy = true; ANIM.slow = true; ANIM.recEMA = 140;
        set(50); await wait(800);
        const heavy = ANIM.heavy;
        document.getElementById('tb-anim-reset').click(); await wait(300);
        const shown = getDisplayList().main.length; DL.key = null;
        return { shown, fresh: getDisplayList().main.length, heavy };
    }""")
    check('design scale records the fill again, heavy is judged afresh', stale['shown'] == stale['fresh'] and not stale['heavy'], stale)
    pg.evaluate('document.documentElement.requestFullscreen = null')
    pg.keyboard.press('f'); pg.wait_for_timeout(400)
    st = lambda: pg.evaluate('[S.zoom, S.pan.x, S.pan.y].map(v => +v.toFixed(3))')
    pg.evaluate('S.zoom *= 1.4; S.pan = { x: 40, y: -20 }'); mine = st()
    for w, h in ((1000, 1200), (1400, 900)):
        pg.set_viewport_size({'width': w, 'height': h}); pg.wait_for_timeout(300)
    check('Ambient keeps zoom and pan through window changes', st() == mine, (mine, st()))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    check('no page errors', not errs, errs[:3])
    b.close()
sys.exit(0 if ok else 1)
