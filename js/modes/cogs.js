// ── COGS ───────────────────────────────────────────────────────────────────
// Clockwork: a big cog on every node, trains of cogs linking the nodes, spare
// cogs hanging off the train. The teeth really mesh and the whole thing can
// turn.
// The rules that make it work:
//   1. One tooth size (module m) for every cog: pitch radius = m × teeth / 2.
//      Two cogs mesh when their centres are exactly their pitch radii apart.
//   2. Teeth are involutes (pressure angle COG_PA), thinned by COG_PLAY so
//      lines don't merge.
//   3. The meshing graph is a tree. A closed ring of an odd number of cogs
//      cannot turn, so every new cog touches exactly the cog it hangs from
//      (a cog closing a gap also takes one node cog that is not driven yet)
//      and stays clear of all others.
//   4. A cog's angle follows from its driver's, so tooth meets gap; its speed
//      is -driver × driver teeth / own teeth (Rec.turn, Turning cogs).
// Density = how fine the teeth are, Jitter = how much the trains wander and the
// sizes vary, Stroke weight = line width, node Size = that node's cog.
// Options (S.cogs): spare 0–100 (cogs off the main train), spokes ('mixed',
// 'straight', 'curved', 'holes'), style ('flat' solid cogs, 'line' outlines),
// set (flat colours, COG_SETS). A saved design without a style stays 'line'.
// cogsPaper(): the main design is on a light background (palette.js, compose.js).
// renderCogs.last: the cogs of the last recording, for tests/cogs.py.
// Used by: RENDERERS.
const COG_SPOKES = ['mixed', 'straight', 'curved', 'holes'];
const COG_PA = 25 * Math.PI / 180;     // pressure angle: no undercut trouble on small cogs
const COG_ADD = 0.9, COG_DED = 1.15;   // tooth height above / below the pitch circle, × m
const COG_PLAY = 0.14;                 // backlash: tooth thinner than half a pitch by this × m
const COG_MIN = 10;                    // fewest teeth
const COG_CLEAR = 0.45;                // gap between tips of cogs that don't mesh, × m
const COG_AXLE = 0.85;                 // axle hole radius, × m: the same on every cog
const COG_RATE = 2;                    // teeth passing a mesh per second while turning
const COG_MAX = 420;
const COG_COL = { node: '#e8c47a', train: '#ddd6c8', spare: '#b9a98c' };
const COG_STYLES = ['flat', 'line'];
// Flat print: node cogs in `node`; the others take one of three colours that
// differs from their driver's
const COG_SETS = {
  poster: { bg: '#efe6d2', node: '#c8462f', rest: ['#1f3a5f', '#d99a2b', '#3f7f74'] },
  brass: { bg: '#17120b', node: '#f0cf7a', rest: ['#c79a43', '#a57a30', '#8a6a38'] },
  steel: { bg: '#0f1215', node: '#e8edf1', rest: ['#b4bfc8', '#87949f', '#5f7382'] },
  copper: { bg: '#17100d', node: '#eda77a', rest: ['#c8754b', '#a5573a', '#8c6150'] },
  mixed: { bg: '#14110e', node: '#e6bd5c', rest: ['#b8c2ca', '#c26f48', '#8f7a45'] }
};
const cogsPaper = () => S.mode === 'cogs' && sanCogs(S.cogs).style === 'flat' && sanCogs(S.cogs).set === 'poster';

function sanCogs(v) {
  v = v || {};
  const spare = (typeof v.spare === 'number' && isFinite(v.spare)) ? Math.min(100, Math.max(0, v.spare)) : 60;
  return {
    spare, spokes: COG_SPOKES.includes(v.spokes) ? v.spokes : 'mixed',
    style: COG_STYLES.includes(v.style) ? v.style : 'line',
    set: Object.prototype.hasOwnProperty.call(COG_SETS, v.set) ? v.set : 'poster'
  };
}

// Where every cog goes: [{ x, y, n (teeth), r (pitch radius), a (angle of
// tooth 0), dir, from (driver's index or -1), node (index or -1), kind }]
function cogLayout(nodes, density, sigma, seed, o) {
  let s = Math.floor(seed * 1e6) * 23 + 11;
  const R = () => sr(s++);
  const m = Math.max(3, 9.2 - 0.62 * density);
  const jit = sigma / 100;
  const gears = [];
  const mk = (x, y, n, extra) => ({ x, y, n, r: m * n / 2, a: 0, dir: 1, from: -1, node: -1, kind: 'train', ...extra });
  const tips = 2 * COG_ADD * m + COG_CLEAR * m;       // centre distance beyond the pitch radii for no contact
  const clear = (x, y, r, skipA, skipB) => gears.every(g => g === skipA || g === skipB || Math.hypot(x - g.x, y - g.y) >= r + g.r + tips);

  // Node cogs: sized by the node spacing and node Size, shrunk until apart
  let nn = 0;
  if (nodes.length > 1) {
    nodes.forEach(a => { let d = Infinity; nodes.forEach(b => { if (a !== b) d = Math.min(d, Math.hypot(a.x - b.x, a.y - b.y)); }); nn += d; });
    nn /= nodes.length;
  } else nn = 220;
  const base = Math.min(95, Math.max(26, nn * 0.27));
  const want = nodes.map(p => Math.max(COG_MIN, Math.min(120, Math.round(2 * base * (p.size || 1) / m))));
  for (let pass = 0; pass < 200; pass++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
      if (d >= m * (want[i] + want[j]) / 2 + tips) continue;
      const k = want[i] >= want[j] ? i : j;
      if (want[k] > COG_MIN) { want[k]--; moved = true; }
    }
    if (!moved) break;
  }
  // (two nodes closer than two smallest cogs: the later one gets none)
  const nodeCog = nodes.map((p, i) => mk(p.x, p.y, want[i], { node: i, kind: 'node' }));
  const usable = nodeCog.filter((g, i) => nodeCog.every((h, j) => j >= i || Math.hypot(g.x - h.x, g.y - h.y) >= g.r + h.r + tips));
  if (!usable.length) return { gears, m };

  // Angle and direction of g from its driver p: a tooth of one meets a gap of
  // the other on the line between the centres
  const mesh = (g, p) => {
    const al = Math.atan2(g.y - p.y, g.x - p.x);
    const u = (al - p.a) * p.n / (2 * Math.PI);
    g.a = al + Math.PI - 2 * Math.PI / g.n * (0.5 - (u - Math.floor(u)));
    g.dir = -p.dir;
    g.from = gears.indexOf(p);
  };
  const add = (g, p) => { mesh(g, p); gears.push(g); return g; };

  // The node cogs are placed first (so trains steer round them); they join
  // the drive when a train reaches them
  usable.forEach(g => gears.push(g));
  usable[0].a = R() * 2 * Math.PI;
  const driven = [usable[0]];
  const waiting = usable.slice(1);
  const idlerMax = Math.max(COG_MIN + 4, Math.min(40, Math.round(base * 1.5 / m)));

  // One cog that meshes both p and the waiting node cog t
  const bridge = (p, t) => {
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    const first = Math.max(COG_MIN, Math.ceil(2 * ((d - p.r - t.r) / 2 + 0.05 * m) / m));
    const flip = R() < 0.5 ? 1 : -1;
    for (let n = first; n <= idlerMax + 8; n++) {
      const r = m * n / 2, ra = p.r + r, rb = t.r + r;
      const x = (ra * ra - rb * rb + d * d) / (2 * d), h2 = ra * ra - x * x;
      if (h2 < 0) continue;
      const h = Math.sqrt(h2), ux = (t.x - p.x) / d, uy = (t.y - p.y) / d;
      for (const side of [flip, -flip]) {
        const g = mk(p.x + ux * x - uy * h * side, p.y + uy * x + ux * h * side, n);
        if (!clear(g.x, g.y, g.r, p, t)) continue;
        add(g, p);
        mesh(t, g);
        return true;
      }
    }
    return false;
  };

  // A train from the cog p towards t, steering round whatever is in the way
  const train = (p, t, wander) => {
    const mark = gears.length;
    let cur = p;
    for (let step = 0; step < 60 && gears.length < COG_MAX; step++) {
      if (bridge(cur, t)) return true;
      const aim = Math.atan2(t.y - cur.y, t.x - cur.x);
      const size = Math.round(COG_MIN + (idlerMax - COG_MIN) * (0.5 + (R() - 0.5) * (0.3 + 0.7 * wander)));
      const turns = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.5, -1.5, 2, -2];
      const lean = (R() - 0.5) * 1.6 * wander;
      let next = null;
      for (let k = 0; k < turns.length && !next; k++) for (const n of [size, COG_MIN]) {
        const r = m * n / 2, a = aim + lean + turns[k];
        const g = mk(cur.x + Math.cos(a) * (cur.r + r), cur.y + Math.sin(a) * (cur.r + r), n);
        if (clear(g.x, g.y, g.r, cur)) { next = g; break; }
      }
      if (!next) break;
      cur = add(next, cur);
    }
    gears.length = mark;                       // dead end: take the whole train out again
    return false;
  };

  // Link the nodes, nearest first (a spanning tree)
  while (waiting.length) {
    const pairs = [];
    driven.forEach(a => waiting.forEach(b => pairs.push({ a, b, d: Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r })));
    pairs.sort((p, q) => p.d - q.d);
    let done = null;
    // straight first, then any other driven cog, wandering more
    for (let k = 0; k < Math.min(6, pairs.length) && !done; k++) if (train(pairs[k].a, pairs[k].b, jit)) done = pairs[k].b;
    if (!done) {
      const from = gears.filter(g => g === usable[0] || g.from >= 0);
      for (let tries = 0; tries < 30 && !done; tries++) {
        const b = waiting[tries % waiting.length], a = from[Math.floor(R() * from.length)];
        if (train(a, b, 1)) done = b;
      }
    }
    if (!done) break;                          // what is left turns on its own
    driven.push(done);
    waiting.splice(waiting.indexOf(done), 1);
  }

  // Spare cogs hang off the train, large ones first, near the nodes
  const RG = fillRegion();
  const reach = base * 2.4;
  const spare = Math.round(o.spare / 100 * (14 + density * 7) * (RG ? RG.scale(nn + reach) : 1));
  const linked = gears.filter(g => g === usable[0] || g.from >= 0);
  const inside = (x, y, r) => RG
    ? [0, 1, 2, 3, 4, 5, 6, 7].every(k => RG.has({ x: x + Math.cos(k * Math.PI / 4) * r, y: y + Math.sin(k * Math.PI / 4) * r }))
    : usable.some(g => Math.hypot(x - g.x, y - g.y) <= g.r + reach);
  for (let i = 0, made = 0; made < spare && i < spare * 40 && gears.length < COG_MAX; i++) {
    const p = linked[Math.floor(R() * linked.length)];
    const shrink = Math.min(1, i / (spare * 20));
    const n = Math.round(COG_MIN + (idlerMax + 6 - COG_MIN) * Math.pow(R(), 1 + 2 * shrink) * (1 - 0.5 * shrink));
    const r = m * n / 2, a = R() * 2 * Math.PI;
    const x = p.x + Math.cos(a) * (p.r + r), y = p.y + Math.sin(a) * (p.r + r);
    if (!inside(x, y, r) || !clear(x, y, r, p)) continue;
    linked.push(add(mk(x, y, n, { kind: 'spare' }), p));
    made++;
  }
  return { gears, m };
}

// The toothed outline of cog g (teeth m), as points round the whole cog.
// play: how much thinner than half a pitch each tooth is; steps: points a flank
function cogOutline(g, m, play = COG_PLAY * m, steps = 4) {
  const rp = g.r, rb = rp * Math.cos(COG_PA);
  const ra = rp + COG_ADD * m, rf = rp - COG_DED * m;
  const inv = a => Math.tan(a) - a;
  const half = (Math.PI * m / 2 - play) / (2 * rp);       // half the tooth's angle at the pitch circle
  const psi = r => half + inv(COG_PA) - inv(Math.acos(Math.min(1, rb / r)));
  const r0 = Math.max(rb, rf);
  const flank = [];
  for (let i = 0; i <= steps; i++) { const r = r0 + (ra - r0) * i / steps; flank.push([r, Math.max(0.004, psi(r))]); }
  if (rf < r0) flank.unshift([rf, flank[0][1]]);
  const pts = [], pitch = 2 * Math.PI / g.n;
  const at = (r, a) => pts.push([g.x + r * Math.cos(a), g.y + r * Math.sin(a)]);
  for (let k = 0; k < g.n; k++) {
    const c = g.a + k * pitch;
    flank.forEach(([r, h]) => at(r, c - h));
    const tip = flank[flank.length - 1][1];
    at(ra, c);
    for (let i = flank.length - 1; i >= 0; i--) at(flank[i][0], c + flank[i][1]);
    const gap0 = c + Math.min(flank[0][1], pitch / 2), gap1 = c + pitch - Math.min(flank[0][1], pitch / 2);
    if (tip && gap1 > gap0) at(flank[0][0], (gap0 + gap1) / 2);
  }
  return pts;
}

// One cog: teeth, rim, spokes or holes, hub and axle hole. fill: one solid
// shape (windows and axle cut out, evenodd) with a pin in the axle, instead of
// lines; the decorative rings are left out
function drawCog(c, g, m, weight, style, h, fill) {
  const poly = pts => {
    if (!fill) c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
    if (!fill) c.stroke();
  };
  const circle = (x, y, r) => {
    if (!fill) { c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.stroke(); return; }
    c.moveTo(x + r, y); c.arc(x, y, r, 0, 2 * Math.PI); c.closePath();
  };
  const ring = r => { if (!fill) circle(g.x, g.y, r); };
  if (fill) c.beginPath();
  cogBody(c, g, m, weight, style, h, poly, circle, ring);
  if (!fill) return;
  c.fill('evenodd');
  c.beginPath(); c.arc(g.x, g.y, Math.max(0.4 * m, Math.min(g.r * 0.05, 0.6 * m)), 0, 2 * Math.PI); c.fill();
}

function cogBody(c, g, m, weight, style, h, poly, circle, ring) {
  const lw = weight * (g.kind === 'node' ? 1.7 : 1.25);
  c.lineWidth = lw;
  poly(cogOutline(g, m));

  const rim = g.r - COG_DED * m - Math.max(0.8 * m, g.r * 0.07);   // inside of the toothed rim
  const hub = Math.max(COG_AXLE * m * 1.8, g.r * 0.17);
  c.lineWidth = lw * 0.7;
  circle(g.x, g.y, COG_AXLE * m);
  if (rim - hub < 1.1 * m) return;                                 // too small for more
  ring(rim);
  ring(hub);
  if (g.kind === 'node') ring(rim + (g.r - COG_DED * m - rim) * 0.5);
  const k = rim > 9 * m ? 6 : rim > 5 * m ? 5 : h < 0.5 ? 3 : 4;
  const p = (r, a) => [g.x + r * Math.cos(a), g.y + r * Math.sin(a)];
  if (style === 'holes') {
    const mid = (rim + hub) / 2, rr = Math.min((rim - hub) * 0.36, mid * Math.sin(Math.PI / k) * 0.8);
    for (let i = 0; i < k; i++) { const q = p(mid, g.a + i * 2 * Math.PI / k); circle(q[0], q[1], rr); }
    return;
  }
  // Windows between the spokes, each a closed outline (a cut-out)
  const gapR = Math.max(0.5 * m, (rim - hub) * 0.14);
  const ro = rim - gapR, ri = hub + gapR;
  if (ro - ri < 0.6 * m) return;
  const bend = style === 'curved' ? 0.75 : 0;
  const spoke = Math.max(0.55 * m, g.r * 0.075);                   // half a spoke's width
  for (let i = 0; i < k; i++) {
    const a0 = g.a + i * 2 * Math.PI / k, a1 = a0 + 2 * Math.PI / k;
    const edge = (r, a, side) => p(r, a + side * Math.asin(Math.min(0.9, spoke / r)) + bend * ((r - ri) / (ro - ri) - 0.5));
    const pts = [];
    const arc = (r, from, to) => {
      const x = edge(r, from, 1), y = edge(r, to, -1);
      let b0 = Math.atan2(x[1] - g.y, x[0] - g.x), b1 = Math.atan2(y[1] - g.y, y[0] - g.x);
      if (b1 < b0) b1 += 2 * Math.PI;
      if (b1 - b0 > 2 * Math.PI / k) return null;                  // the spokes meet: no window here
      const N = Math.max(2, Math.ceil((b1 - b0) / 0.15)), out = [];
      for (let j = 0; j <= N; j++) out.push(p(r, b0 + (b1 - b0) * j / N));
      return out;
    };
    const outer = arc(ro, a0, a1), inner = arc(ri, a0, a1);
    if (!outer) continue;
    pts.push(...outer);
    for (let j = 1; j < 6; j++) pts.push(edge(ro - (ro - ri) * j / 6, a1, -1));
    if (inner) pts.push(...inner.reverse()); else pts.push(edge(ri, a0, 1));
    for (let j = 1; j < 6; j++) pts.push(edge(ri + (ro - ri) * j / 6, a0, 1));
    poly(pts);
  }
}

function renderCogs(c, nodes, density, sigma, weight, seed) {
  renderCogs.last = null;
  if (!nodes.length) return;
  const o = sanCogs(S.cogs);
  const { gears, m } = cogLayout(nodes, density, sigma, seed, o);
  renderCogs.last = { gears, m };
  const sd = Math.floor(seed * 1e6) * 31 + 7;
  c.lineJoin = 'round';
  const set = o.style === 'flat' ? COG_SETS[o.set] : null, tone = [];
  gears.forEach((g, i) => {
    const h = sr(sd + i * 5), h2 = sr(sd + i * 5 + 1);
    const style = o.spokes !== 'mixed' ? o.spokes : h2 < 0.5 ? 'straight' : h2 < 0.78 ? 'curved' : 'holes';
    if (set) {
      const d = g.from >= 0 ? tone[g.from] : undefined;
      tone[i] = d === undefined ? Math.floor(h * 3) % 3 : (d + (h < 0.5 ? 1 : 2)) % 3;
      c.fillStyle = g.node >= 0 ? set.node : set.rest[tone[i]];
      if (g.node >= 0) tone[i] = undefined;
    } else {
      c.strokeStyle = COG_COL[g.kind];
      c.globalAlpha = g.kind === 'spare' ? 0.8 : 1;
    }
    if (g.node >= 0 && c.own) c.own(g.node);
    // rad/s: COG_RATE teeth a second at every mesh, whatever the size
    if (c.turn) c.turn(g.x, g.y, g.dir * COG_RATE * 2 * Math.PI / g.n, i, g.n);
    drawCog(c, g, m, weight, style, h, !!set);
    if (c.turn) c.turn(null);
    if (g.node >= 0 && c.own) c.own(-1);
  });
  c.globalAlpha = 1;
}
