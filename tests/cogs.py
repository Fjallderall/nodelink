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
    # Phase 68: the depth layer and the stencil render of cogs on paper
    r = pg.evaluate("""() => {
      S.mode = 'cogs'; S.density = 5; S.sigma = 40; S.seed = 22; S.layer.mode = 'none'; S.sym = { n: 1, mirror: false }; S.boundary.shape = 'none';
      S.nodes = [[-170, -130], [180, -170], [0, 160]].map(p => ({ x: p[0], y: p[1], size: 1, w: 1 }));
      const run = depth => {
        S.cogs = sanCogs({ spare: 60, style: 'flat', set: 'brass', depth }); update();
        const P = cutPrep(600); let ink = 0, h = 0;
        for (let i = 0; i < P.rgba.length; i += 4) { if (P.rgba[i] < 128) ink++; h = (h * 31 + P.rgba[i]) | 0; }
        const ops = record(x => renderMode(x, 'cogs', 5, 1, 0.22));
        const move = [5, 12].every(dur => [ops, ops.back].every(L => !L || L.turns.every(t => {
          const teeth = ringSpeed(t, { dur }) * dur * t.teeth / (2 * Math.PI);
          return Math.abs(teeth - Math.round(teeth)) < 1e-9 && Math.round(teeth) !== 0; })));
        return { cut: [P.L.W, P.L.H, h], ink: ink / (P.rgba.length / 4), move, back: !!ops.back };
      };
      const on = run(true), B = renderCogs.last.back;
      const gears = B.gears.map(g => ({ ...g, pts: cogOutline(g, B.m) }));
      return { on, off: run(false), gears, m: B.m, shown: B.shown.length, old: sanCogs({ spare: 60 }).depth };
    }""")
    G, m = r['gears'], r['m']
    worst = max(turned(g, st / 12).intersection(turned(G[g['from']], st / 12)).area / (m * m) for g in G if g['from'] >= 0 for st in range(12))
    ok = (r['on']['back'] and not r['off']['back'] and r['shown'] > 0 and worst < 0.01 and r['on']['cut'] == r['off']['cut']
          and 0.05 < r['on']['ink'] < 0.7 and r['on']['move'] and r['off']['move'] and r['old'] is False)
    bad += not ok
    print(('ok ' if ok else 'FAIL'), 'depth layer: %d cogs shown, overlap %.4f m², cut ink %.2f, same cut without it %s, whole teeth per loop %s'
          % (r['shown'], worst, r['on']['ink'], r['on']['cut'] == r['off']['cut'], r['on']['move']))
    # Phase 69: every tooth shape meshes without overlap, same layout
    for tooth in ('standard', 'square', 'pointed'):
        r = pg.evaluate("""tooth => {
          S.cogs = sanCogs({ spare: 60, style: 'flat', set: 'brass', tooth }); S.density = 6; S.seed = 33; update();
          const L = cogLayout(S.nodes, 6, 60, 33, S.cogs);
          const pairs = [[10, 10], [10, 40], [13, 13], [16, 34], [60, 120]];
          const sized = pairs.map(([a, b]) => {
            const m = 10, g = { x: 0, y: 0, n: a, r: m * a / 2, a: 0, dir: 1 }, h = { x: m * (a + b) / 2, y: 0, n: b, r: m * b / 2, dir: -1 };
            h.a = Math.PI - 2 * Math.PI / b * 0.5;
            return [g, h].map(c => ({ ...c, pts: cogOutline(c, m, undefined, 6, tooth) }));
          });
          return { sized, old: sanCogs({}).tooth, n: L.gears.length };
        }""", tooth)
        worst, grip = 0.0, 0.0
        for A, B in r['sized']:
            far = 0.0
            for st in range(24):
                pa, pb = turned(A, st / 24), turned(B, st / 24)
                worst = max(worst, pa.intersection(pb).area / 100)
                far = max(far, pa.distance(pb) / 10)
            grip = max(grip, far)
        ok = worst < 0.01 and grip < 0.35 and r['old'] == 'standard'
        bad += not ok
        print(('ok ' if ok else 'FAIL'), '%s teeth: overlap %.4f m², widest gap %.2f m' % (tooth, worst, grip))
        if shots:
            pg.wait_for_timeout(300)
            pg.screenshot(path=str(shots / ('teeth-%s.png' % tooth)))
    # Phase 70: escapements: placed clear, pallets never cut into the wheel,
    # everything back where it started after a loop step, hairspring not in the cut
    r = pg.evaluate("""() => {
      const pts = [[-190,-140],[200,-160],[20,180],[-230,140],[260,150],[0,-260],[-300,-20]];
      S.mode = 'cogs'; S.layer.mode = 'none'; S.sym = { n: 1, mirror: false }; S.boundary.shape = 'none';
      const placed = [3, 5, 7].map(n => {
        S.nodes = pts.slice(0, n).map(p => ({ x: p[0], y: p[1], size: 1, w: 1 }));
        const o = sanCogs({ spare: 100, escape: true }), L = cogLayout(S.nodes, 5, 40, 0.33, o);
        const E = L.gears.filter(g => g.kind === 'esc');
        const gap = Math.min(...E.map(e => { const B = escPoints(e, L.m).B; return Math.min(...L.gears.filter(g => g !== e).map(g => Math.hypot(B.x - g.x, B.y - g.y) - g.r - ESC.bal * L.m)) / L.m; }));
        return [E.length, gap];
      });
      const poses = [1, -1].flatMap(dir => Array.from({ length: 96 }, (_, i) => {
        const m = 10, g = { x: 0, y: 0, n: 16, r: 80, dir, esc: 0.3, a: 0 }, tau = ESC.beat * 4 * i / 96;
        const F = escForkShapes(g, m, escForkAt(tau));
        return { wheel: escWheelOutline(g, m, escWheelAngle(g) + dir * escTickTau(tau) * 2 * Math.PI / 16), parts: F.arms.concat(F.jewels) };
      }));
      const closes = [escForkAt(4) - escForkAt(0), escBalanceAt(4) - escBalanceAt(0), escTickTau(4) - 4];
      S.cogs = sanCogs({ spare: 60, style: 'flat', set: 'brass', escape: true }); update();
      const ops = record(x => renderMode(x, 'cogs', 5, 1, 0.33));
      const loop = [5, 10, 60].every(dur => ops.turns.every(t => { const teeth = Math.abs(ringSpeed(t, { dur })) * dur * t.teeth / (2 * Math.PI); return Math.abs(teeth / 4 - Math.round(teeth / 4)) < 1e-9; }));
      const strokes = L => L.filter((v, i) => i % 3 === 1 && (v === 'stroke' || v === 'fill')).length;
      return { placed, poses, closes, loop, cut: strokes(ops) - strokes(cutOps(ops)), old: sanCogs({ spare: 60 }).escape };
    }""")
    worst = max(Polygon(s['wheel']).intersection(Polygon(q)).area / 100 for s in r['poses'] for q in s['parts'])
    ok = (all(1 <= n <= 3 and gap >= 0.4 for n, gap in r['placed']) and worst < 0.01 and max(map(abs, r['closes'])) < 1e-9
          and r['loop'] and r['cut'] > 0 and r['old'] is False)
    bad += not ok
    print(('ok ' if ok else 'FAIL'), 'escapement: placed %s, pallet overlap %.4f m², loop closes %s, whole steps %s, ops left out of cut %d'
          % ([n for n, _ in r['placed']], worst, max(map(abs, r['closes'])) < 1e-9, r['loop'], r['cut']))
    # Phase 72: the ticking depth layer steps on the escapement's beats, whole
    # teeth per loop; Smooth keeps its own pace
    r = pg.evaluate("""() => {
      S.density = 5; S.seed = 22; S.nodes = [[-170, -130], [180, -170], [0, 160]].map(p => ({ x: p[0], y: p[1], size: 1, w: 1 }));
      const run = beat => {
        S.cogs = sanCogs({ spare: 60, style: 'flat', set: 'brass', depth: true, escape: true, beat }); update();
        const ops = record(x => renderMode(x, 'cogs', 5, 1, 0.22));
        const front = ops.turns.find(t => !t.part || t.part === 'wheel'), back = ops.back.turns[0];
        const loop = [5, 12, 60].every(dur => ops.back.turns.every(t => {
          const n = ringSpeed(t, { dur }) * dur * t.teeth / (2 * Math.PI);
          return Math.abs(n - Math.round(n)) < 1e-9 && Math.round(n) !== 0; }));
        // which 1/100 s steps each plane moves in, over 4 s, live and in a loop
        const same = [null, { dur: 5 }].every(rl => Array.from({ length: 400 }, (_, i) => i / 100).every(t =>
          [front, back].map(T => Math.abs(turnAngle(T, t + 0.01, rl) - turnAngle(T, t, rl)) > 1e-9).reduce((a, b) => a === b)));
        return { loop, same, tick: !!back.tick, pace: Math.abs(back.w * back.teeth / (front.w * front.teeth)) };
      };
      return { tick: run('tick'), smooth: run('smooth') };
    }""")
    t, m2 = r['tick'], r['smooth']
    ok = t['tick'] and t['same'] and t['loop'] and abs(t['pace'] - 0.5) < 1e-9 and not m2['tick'] and abs(m2['pace'] - 0.4) < 1e-9
    bad += not ok
    print(('ok ' if ok else 'FAIL'), 'ticking depth layer: same beats %s, whole teeth per loop %s, pace %.2f (smooth %.2f)' % (t['same'], t['loop'], t['pace'], m2['pace']))
    b.close()
print('page errors:', errors)
sys.exit(1 if bad or errors else 0)
