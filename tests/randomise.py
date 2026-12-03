# Randomise's animation effects (Phase 57 rules): 2–3 effects, with a Layer 2 both layers move, no effect a
# layer's mode does not suggest, never Flow together with Drift or Glitch, Layer 2 keeps its own speeds;
# without a Layer 2 no leftovers. Usage: randomise.py /abs/path/index.html
import sys
from playwright.sync_api import sync_playwright
JS = r"""
() => {
  const bad = [], seen = { one: 0, two: 0 };
  const GLOBAL = ANIM_BOOLS.filter(k => !ANIM_L_BOOLS.includes(k));
  const run = (m1, m2) => {
    S.mode = m1; S.layer.mode = m2;
    ANIM.opts2.curSpd = 2;                               // a Layer 2 speed of its own
    randomizeAnim();
    const o1 = ANIM.opts, o2 = animO2(), two = m2 !== 'none', tag = m1 + ' + ' + m2;
    const l1 = ANIM_L_BOOLS.filter(k => k !== 'rpDrip' && o1[k]), l2 = two ? ANIM_L_BOOLS.filter(k => k !== 'rpDrip' && o2[k]) : [];
    // rpDrip and dewroll are settings as much as effects: only what Randomise can pick counts
    const g = GLOBAL.filter(k => o1[k]);
    const n = l1.length + l2.length + g.length, s1 = suggestedFor(m1, 1), s2 = two ? suggestedFor(m2, 2) : [];
    seen[two ? 'two' : 'one']++;
    if (n < 2 || n > 3) bad.push([tag, 'count', n, l1, l2, g]);
    if (two && !(l1.length || g.some(k => s1.includes(k)))) bad.push([tag, 'layer 1 still']);
    if (two && !(l2.length || g.some(k => s2.includes(k)))) bad.push([tag, 'layer 2 still']);
    l1.forEach(k => { if (!s1.includes(k)) bad.push([tag, 'unsuited on layer 1', k]); });
    l2.forEach(k => { if (!s2.includes(k)) bad.push([tag, 'unsuited on layer 2', k]); });
    g.forEach(k => { if (!s1.includes(k) && !s2.includes(k)) bad.push([tag, 'unsuited whole-design', k]); });
    const all = new Set([...l1, ...l2, ...g]);
    if (all.has('flow') && (all.has('drift') || all.has('glitch'))) bad.push([tag, 'clash', [...all]]);
    if (two && ANIM.opts2.curSpd !== 2) bad.push([tag, 'layer 2 speed lost']);
    if (!two && Object.keys(ANIM.opts2).length) bad.push([tag, 'leftovers', Object.keys(ANIM.opts2)]);
  };
  for (let i = 0; i < 40; i++) MODES.forEach((m, j) => {
    run(m, MODES[(j + 1 + i % (MODES.length - 1)) % MODES.length]);
    if (i % 4 === 0) run(m, 'none');
  });
  return { seen, bad: bad.slice(0, 12), badTotal: bad.length };
}
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + sys.argv[1]); pg.wait_for_timeout(500)
    r = pg.evaluate("(() => { let s = 7; Math.random = () => (s = (s * 48271) % 2147483647) / 2147483647; })()")
    r = pg.evaluate(JS)
    print(r['seen'], 'failures:', r['badTotal'], r['bad'], 'page errors:', errs)
    b.close()
    sys.exit(1 if r['badTotal'] or errs else 0)
