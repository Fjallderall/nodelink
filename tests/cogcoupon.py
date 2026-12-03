"""Cog test sheet (Phase 66): size, parts clear of each other, holes inside
their part, each pair meshes on the base board at the pitch distance through a
turn without overlap and with the drawn gap, and the export button.
Usage: cogcoupon.py FILE [SHOTDIR]"""
import sys, math, pathlib
from playwright.sync_api import sync_playwright
from shapely.geometry import Polygon
from shapely import affinity

bad = []
def check(ok, msg):
    if not ok: bad.append(msg)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg = b.new_page(viewport={'width': 1300, 'height': 850})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + sys.argv[1]); pg.wait_for_timeout(800)
    for machine in ('laser', 'cricut'):
        for m, peg in ((None, None), (3, 2), (10, 12), (3, 12), (4.5, 6.35)):
            r = pg.evaluate('''([k,m,peg]) => { E.cogMachine = k; if (m) { E.cogM = m; E.cogPeg = peg } else { delete E.cogM; delete E.cogPeg }
              const s = cogCutSettings(); return { s, c: cogCoupon(s), svg: cogCouponSVG(s).svg, gaps: COG_MACHINES[k].gaps } }''', [machine, m, peg])
            s, c = r['s'], r['c']; tag = f"{machine} m{s['m']} peg{s['peg']}"
            parts = {q['name']: Polygon(q['outline']) for q in c['parts']}
            check(len(parts) == 8, tag + ' part count')
            names = list(parts)
            for i, a in enumerate(names):
                x0, y0, x1, y1 = parts[a].bounds
                check(x0 >= 0 and y0 >= 0 and x1 <= c['w'] and y1 <= c['h'], f'{tag} {a} off the sheet')
                for n in names[i + 1:]:
                    check(parts[a].distance(parts[n]) > 1, f'{tag} {a} touches {n}')
            for q in c['parts']:
                hs = [Polygon(h) for h in q['holes']]
                for i, h in enumerate(hs):
                    check(parts[q['name']].buffer(-0.8).contains(h), f"{tag} {q['name']} hole {i} near or over the edge")
                    for h2 in hs[i + 1:]:
                        check(h.distance(h2) > 0.8, f"{tag} {q['name']} holes too close")
            C = c['centre']; gaps = []
            for i in range(3):
                polys = []
                for k, ab in enumerate('ab'):
                    q = next(q for q in c['parts'] if q['name'] == f'cog-{i+1}{ab}')
                    pts = q['holes'][0]
                    cx = sum(v[0] for v in pts) / len(pts); cy = sum(v[1] for v in pts) / len(pts)
                    polys.append(affinity.translate(Polygon(q['outline']), -cx + k * C, -cy))
                worst, near = 0, 1e9
                for t in range(36):
                    th = t / 36 * 36                      # one tooth, in degrees
                    A = affinity.rotate(polys[0], th, origin=(0, 0))
                    B = affinity.rotate(polys[1], 180 + 18 - th, origin=(C, 0))
                    worst = max(worst, A.intersection(B).area); near = min(near, A.distance(B))
                check(worst < 0.02, f'{tag} pair {i+1} overlaps {worst:.3f} mm2')
                gaps.append(round(near, 3))
            check(gaps[0] <= gaps[1] <= gaps[2] and gaps[2] > gaps[0], f'{tag} gaps not increasing {gaps}')
            check(('stroke="#ff0000"' in r['svg']) == (machine == 'laser'), tag + ' style')
            print(f"{tag}: sheet {c['w']} x {c['h']} mm, pitch {C} mm, closest flanks {gaps} (drawn {r['gaps']})")
    # The controls: only with Cogs, and the button saves a file
    pg.evaluate('() => { delete E.cogMachine; delete E.cogM; delete E.cogPeg; E.fmt = "cut"; S.mode = "pcb"; syncControls(); setDrawer(true); syncExportControls() }')
    check(not pg.is_visible('#ex-cog'), 'shown without Cogs')
    pg.evaluate('() => { S.mode = "cogs"; syncControls(); setDrawer(true) }')
    pg.wait_for_timeout(300)
    check(pg.is_visible('#ex-cog'), 'hidden with Cogs')
    with pg.expect_download() as dl:
        pg.click('#ex-cog-go')
    f = dl.value; check(f.suggested_filename == 'nodelink-cog-test-laser-m4-peg4.svg', f.suggested_filename)
    if len(sys.argv) > 2:
        out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
        f.save_as(out / f.suggested_filename)
        pg.screenshot(path=str(out / 'desktop.png'))
        pg.set_viewport_size({'width': 360, 'height': 740}); pg.wait_for_timeout(400)
        pg.evaluate('() => document.getElementById("ex-cog-go").scrollIntoView({block: "center"})')
        pg.screenshot(path=str(out / 'phone.png'))
        sp = b.new_page(viewport={'width': 660, 'height': 690})      # a plain page, away from the app's handlers
        svg = (out / f.suggested_filename).read_text().split('?>', 1)[1].replace('stroke-width="0.02"', 'stroke-width="0.4"')
        sp.set_content('<body style="margin:0;background:#fff">' + svg.replace('width="162.4mm" height="168.6mm"', 'width="650" height="675"'))
        sp.screenshot(path=str(out / 'sheet.png'))
    check(not errs, str(errs))
    b.close()
print('FAIL ' + '\n'.join(bad) if bad else 'ok')
