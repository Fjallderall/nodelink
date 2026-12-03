#!/usr/bin/env python3
"""Cogs (Phase 65): do the cogs really mesh? usage: cogs.py FILE [SHOTDIR]
For several designs: every driven pair sits exactly a pitch distance apart, the
outlines never overlap at any point of a turn, they come close (they do grip),
and cogs that don't mesh stay clear. Needs shapely."""
import sys, math, pathlib
from playwright.sync_api import sync_playwright
from shapely.geometry import Polygon, Point

url = pathlib.Path(sys.argv[1]).resolve().as_uri()
shots = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None
CASES = [(d, j, seed, n) for d, j, seed, n in
         [(1, 0, 11, 3), (4, 40, 22, 5), (6, 60, 33, 4), (8, 100, 44, 6), (10, 30, 55, 9), (5, 50, 66, 1), (5, 50, 77, 2)]]
JS = """([d, j, seed, n]) => {
  const pts = [[260,300],[640,260],[470,640],[150,620],[760,560],[420,120],[820,180],[300,820],[660,820]];
  S.mode = 'cogs'; S.density = d; S.sigma = j; S.seed = seed;
  S.nodes = pts.slice(0, n).map((p, i) => ({ x: p[0], y: p[1], size: i === 1 ? 1.6 : 1, w: 1 }));
  const t0 = performance.now(); record(r => renderMode(r, 'cogs', d, 1, seed / 100)); const ms = performance.now() - t0;
  const L = renderCogs.last;
  return { ms, m: L.m, gears: L.gears.map(g => ({ ...g, pts: cogOutline(g, L.m) })) };
}"""

def turned(g, steps):                      # outline after `steps` teeth of train movement
    a = g['dir'] * steps * 2 * math.pi / g['n']
    c, s = math.cos(a), math.sin(a)
    return Polygon([(g['x'] + (x - g['x']) * c - (y - g['y']) * s, g['y'] + (x - g['x']) * s + (y - g['y']) * c) for x, y in g['pts']])

bad = 0
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1300, 'height': 850})
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(600)
    for case in CASES:
        r = pg.evaluate(JS, list(case)); G, m = r['gears'], r['m']
        meshes = [(i, g['from']) for i, g in enumerate(G) if g['from'] >= 0]
        # a bridging cog also drives the node cog it reaches: that node's `from` is the bridge
        linked = set(frozenset(e) for e in meshes)
        worst, grip, off = 0.0, 0.0, 0.0
        for i, k in meshes:
            A, B = G[i], G[k]
            off = max(off, abs(math.hypot(A['x'] - B['x'], A['y'] - B['y']) - A['r'] - B['r']))
            gapmax = 0
            for st in range(12):
                pa, pb = turned(A, st / 12), turned(B, st / 12)
                worst = max(worst, pa.intersection(pb).area / (m * m))
                gapmax = max(gapmax, pa.distance(pb) / m)
            grip = max(grip, gapmax)
        clash = 0
        for i in range(len(G)):
            for k in range(i + 1, len(G)):
                if frozenset((i, k)) in linked: continue
                A, B = G[i], G[k]
                if math.hypot(A['x'] - B['x'], A['y'] - B['y']) < A['r'] + B['r'] + 1.8 * m: clash += 1
        nodes = [g for g in G if g['node'] >= 0]
        loose = sum(1 for g in nodes if g['from'] < 0) - (1 if nodes else 0)
        ok = worst < 0.01 and grip < 0.35 and off < 1e-6 and not clash
        bad += not ok
        print(('ok ' if ok else 'FAIL'), 'density %d jitter %d seed %d nodes %d:' % case, len(G), 'cogs,', len(meshes), 'meshes,',
              'overlap %.4f m², widest gap %.2f m, clashes %d, unlinked nodes %d, %.0f ms' % (worst, grip, clash, loose, r['ms']))
        if shots:
            pg.evaluate("() => { S.boundary.shape = 'none'; update(); }")
            pg.wait_for_timeout(300)
            pg.screenshot(path=str(shots / ('cogs-%d.png' % case[2])))
    b.close()
print('page errors:', errors)
sys.exit(1 if bad or errors else 0)
