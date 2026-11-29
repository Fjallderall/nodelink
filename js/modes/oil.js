// ── OIL IN WATER ───────────────────────────────────────────────────────────
// Drops of oil floating on water. Every node is a big drop (its Size scales
// it); smaller drops crowd in between and get smaller and sparser towards the
// edges. Where drops come close they fuse into one blob with a smooth neck, as
// real oil does.
// How: every drop adds a soft round bump to a field on a grid (a "metaball":
// (1 − d²/R²)² inside its reach R); the outline of a blob is the contour of the
// summed field at the level where a lone drop has its own radius (marching
// squares, the chaining and simplifying are Water Circles' waterChains /
// waterSimplify). Merging sets how far a drop's bump reaches beyond its edge:
// the further, the earlier neighbours fuse. Inner rings are two more contours
// of the same field, so they follow the fused shape.
// Density = how many small drops, Jitter = how stretched and irregular the
// drops are, Stroke weight = line width. Options (S.oil): merge 0–100 (how
// readily drops fuse), rings (the two thin rings inside every drop).
// Fuse (animation only): liveOf(c).oilT is the animation time while recording.
// The drops are the same as in the still; the small ones wander on slow loops
// and swell a little, the node drops breathe, and Merging breathes with them,
// so blobs reach out, join and let go. Every motion repeats every OIL_PERIOD s
// (at 1×) so loop videos close. The grid is coarser and its origin snaps to
// whole cells, so the outlines don't shimmer from frame to frame.
// Used by: RENDERERS.
const OIL_COL = ['#f2c96b', '#7fd3c4', '#c9a4f2'];   // outline, inner ring, innermost ring
const OIL_LW = [2.0, 1.1, 0.8];                      // line width × Stroke weight
const OIL_ALPHA = [1, 0.85, 0.7];
const OIL_INNER = [0.64, 0.32];                      // inner rings at these fractions of a lone drop's radius
const OIL_CELLS = 250000;                            // grid cap: the cell grows above this
const OIL_CELLS_LIVE = 60000;                        // the same while animating
const OIL_PERIOD = 12;                               // s: every Fuse motion repeats after this (× Fuse speed)
const OIL_MAX_DROPS = 1200;
const OIL_MIN_R = 3.5;                               // smallest drop (world units)
const OIL_SIMPLIFY = 0.15;                           // polyline simplification tolerance (world units)
function sanOil(v) {
  v = v || {};
  const num = (x, a, b, d) => (typeof x === 'number' && isFinite(x)) ? Math.min(b, Math.max(a, x)) : d;
  return { merge: num(v.merge, 0, 100, 50), rings: v.rings !== false };
}

function renderOil(c, nodes, density, sigma, weight, seed) {
  if (!nodes.length) return;
  const o = sanOil(S.oil);
  const oilT = liveOf(c).oilT, live = typeof oilT === 'number';
  let s = Math.floor(seed * 1e6) * 19 + 5;
  const R = () => sr(s++);
  // Scale of the picture from the node spacing
  let nn = 0;
  if (nodes.length > 1) {
    nodes.forEach(a => { let d = Infinity; nodes.forEach(b => { if (a !== b) d = Math.min(d, Math.hypot(a.x - b.x, a.y - b.y)); }); nn += d; });
    nn /= nodes.length;
  } else nn = 160;
  const Rb = Math.min(90, Math.max(22, nn * 0.28));      // a node's drop (Size 1)
  const L = Math.max(60, nn * 0.75);                     // how far the small drops reach from a node
  let cx = 0, cy = 0;
  nodes.forEach(n => { cx += n.x; cy += n.y; });
  cx /= nodes.length; cy /= nodes.length;
  let spread = 0;
  nodes.forEach(n => { spread = Math.max(spread, Math.hypot(n.x - cx, n.y - cy)); });
  const stretch = sigma / 100 * 0.5;
  const drop = (x, y, r) => ({ x, y, r, e: 1 + stretch * R(), th: R() * Math.PI });
  const drops = nodes.map(n => drop(n.x, n.y, Rb * (n.size || 1) * (0.9 + 0.2 * R())));
  const nodeDist = (x, y) => { let d = Infinity; nodes.forEach(n => { d = Math.min(d, Math.hypot(x - n.x, y - n.y)); }); return d; };

  // Small drops: random spots, kept more often near a node and made smaller
  // away from one; they may overlap a neighbour a little (more with Merging)
  const RG = fillRegion();
  const want = Math.min(OIL_MAX_DROPS, Math.round(density * 18 * (RG ? RG.scale(spread + L) : 1)));
  const ov = 0.1 + 0.5 * o.merge / 100;
  const reach = spread + L * 0.8;
  for (let i = 0, tries = want * 14; i < tries && drops.length < want + nodes.length; i++) {
    let x, y;
    if (RG) { const q = regionSample(RG, R); x = q.x; y = q.y; }
    else { const a = R() * Math.PI * 2, rr = reach * Math.sqrt(R()); x = cx + Math.cos(a) * rr; y = cy + Math.sin(a) * rr; }
    const d = nodeDist(x, y), near = Math.exp(-d / L);
    if (R() > Math.exp(-(d / L) * (d / L) * 0.8)) continue;
    const rmax = Rb * 0.55 * (0.25 + 0.75 * near);
    const r = OIL_MIN_R + (rmax - OIL_MIN_R) * Math.pow(R(), 1.8);
    if (r < OIL_MIN_R) continue;
    let ok = true;
    for (let j = 0; j < drops.length; j++) {
      const q = drops[j];
      if (Math.hypot(x - q.x, y - q.y) < (r + q.r) - ov * Math.min(r, q.r)) { ok = false; break; }
    }
    if (ok) drops.push(drop(x, y, r));
  }

  // Fuse: where the drops are at this moment (the still's drops when not animating)
  const k0 = 1.25 + 0.9 * o.merge / 100;                 // a drop's bump reaches k × its radius
  let k = k0, D = drops;
  if (live) {
    const W = 2 * Math.PI * oilT / OIL_PERIOD, sd = Math.floor(seed * 1e6) * 7 + 3;
    const ph = (i, n) => sr(sd + i * 11 + n);
    D = drops.map((q, i) => {
      const isNode = i < nodes.length, a = isNode ? 0 : 4 + 12 * (1 - Math.min(1, q.r / (Rb * 0.55)));
      const f1 = 1 + Math.floor(ph(i, 0) * 2), f2 = 1 + Math.floor(ph(i, 1) * 2);
      return { ...q, x: q.x + a * Math.sin(W * f1 + ph(i, 2) * 6.2832), y: q.y + a * Math.sin(W * f2 + ph(i, 3) * 6.2832),
        r: q.r * (1 + (isNode ? 0.05 : 0.09) * Math.sin(W * (1 + Math.floor(ph(i, 4) * 2)) + ph(i, 5) * 6.2832)) };
    });
    k = k0 * (1 + 0.1 * Math.sin(W));
  }

  // The field on a grid
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  drops.forEach(q => {
    const e = q.r * k0 * 1.2 * q.e + 20;
    x0 = Math.min(x0, q.x - e); y0 = Math.min(y0, q.y - e); x1 = Math.max(x1, q.x + e); y1 = Math.max(y1, q.y + e);
  });
  const h = Math.max(1.5, Math.sqrt((x1 - x0) * (y1 - y0) / (live ? OIL_CELLS_LIVE : OIL_CELLS)));
  x0 = Math.floor(x0 / h) * h; y0 = Math.floor(y0 / h) * h;          // the grid sits on whole cells: still when the drops are
  const nx = Math.ceil((x1 - x0) / h) + 2, ny = Math.ceil((y1 - y0) / h) + 2;
  const F = new Float32Array(nx * ny);
  D.forEach(q => {
    const Rr = q.r * k, RR = Rr * Rr, ca = Math.cos(q.th), sa = Math.sin(q.th), ie = 1 / q.e, ext = Rr * q.e;
    const i0 = Math.max(0, Math.floor((q.x - ext - x0) / h)), i1 = Math.min(nx - 1, Math.ceil((q.x + ext - x0) / h));
    const j0 = Math.max(0, Math.floor((q.y - ext - y0) / h)), j1 = Math.min(ny - 1, Math.ceil((q.y + ext - y0) / h));
    for (let j = j0; j <= j1; j++) {
      const dy = y0 + j * h - q.y;
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + i * h - q.x;
        const u = (dx * ca + dy * sa) * ie, v = -dx * sa + dy * ca;
        const t = 1 - (u * u + v * v) / RR;
        if (t > 0) F[j * nx + i] += t * t;
      }
    }
  });

  // Contours: the outline, then the inner rings
  const lev = r => { const t = 1 - r * r / (k * k); return t * t; };
  const levels = [lev(1)];
  if (o.rings) OIL_INNER.forEach(r => levels.push(lev(r)));
  levels.forEach((lv, li) => {
    c.strokeStyle = OIL_COL[li];
    c.globalAlpha = OIL_ALPHA[li];
    c.lineWidth = weight * OIL_LW[li];
    waterChains(oilSegments(F, nx, ny, x0, y0, h, lv)).forEach(line => {
      const pts = waterSimplify(line, OIL_SIMPLIFY);
      if (pts.length < 3) return;
      let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
      pts.forEach(p => { a0 = Math.min(a0, p.x); a1 = Math.max(a1, p.x); b0 = Math.min(b0, p.y); b1 = Math.max(b1, p.y); });
      if (Math.max(a1 - a0, b1 - b0) < (li ? 3 : 2)) return;           // too small to read
      c.beginPath();
      c.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
      if (Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-6) c.closePath();
      c.stroke();
    });
  });
  c.globalAlpha = 1;
}

// Marching squares of the field F at level lv: one segment per crossed cell
// (two in a saddle); each end is a grid edge id (2 × corner index, + 1 for the
// vertical edge) with its point, as waterChains wants them
function oilSegments(F, nx, ny, x0, y0, h, lv) {
  const segs = [];
  const pt = (a, b, eid) => {
    const t = (lv - F[a]) / (F[b] - F[a]);
    const xa = x0 + (a % nx) * h, ya = y0 + Math.floor(a / nx) * h;
    const xb = x0 + (b % nx) * h, yb = y0 + Math.floor(b / nx) * h;
    return { id: eid, x: xa + (xb - xa) * t, y: ya + (yb - ya) * t };
  };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const A = j * nx + i, B = A + 1, D = A + nx, C = D + 1;
    const sa = F[A] >= lv, sb = F[B] >= lv, sc = F[C] >= lv, sd = F[D] >= lv;
    if (sa === sb && sb === sc && sc === sd) continue;
    // Edges: top A–B (2A), right B–C (2B+1), bottom D–C (2D), left A–D (2A+1)
    const ex = [];
    if (sa !== sb) ex.push(pt(A, B, 2 * A));
    if (sb !== sc) ex.push(pt(B, C, 2 * B + 1));
    if (sd !== sc) ex.push(pt(D, C, 2 * D));
    if (sa !== sd) ex.push(pt(A, D, 2 * A + 1));
    if (ex.length === 2) segs.push([ex[0], ex[1]]);
    else if (ex.length === 4) {
      // Saddle: pair by the centre's side
      const ctr = (F[A] + F[B] + F[C] + F[D]) / 4 >= lv;
      if (ctr === sa) { segs.push([ex[0], ex[1]]); segs.push([ex[2], ex[3]]); }
      else { segs.push([ex[0], ex[3]]); segs.push([ex[1], ex[2]]); }
    }
  }
  return segs;
}
