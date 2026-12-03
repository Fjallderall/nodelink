// ── TILING ─────────────────────────────────────────────────────────────────
// A square lattice of tiles whose edges change shape across the design. Every
// node holds one shape (node.shape; without one they go round TILE_SHAPES by
// node number), and each lattice edge is a weighted mix of the shapes of the
// nodes: weight exp(−(d − dmin) / τ), d in tiles from the middle of the edge,
// τ from the Blend slider. A node's Size lets its shape reach further.
// No crossings between edges: every curve point (x along the edge 0…1, y off
// it) keeps |y| ≤ TILE_SLOPE · min(x, 1 − x). That region is convex, so any
// mix stays inside it too, and the regions of different edges do not overlap
// (while TILE_SLOPE < 1). A mix crossing itself is not covered by that:
// tests/tiling.py checks it, so run it after changing a shape.
// The lattice is anchored at the design origin, so moving a node changes the
// shapes and never shifts the grid.
// Density = smaller tiles, Jitter = how much edges differ in depth, Stroke
// weight = line width. Options (S.tiling): blend 0–100 (patches … soft),
// style ('flat' two colours, 'line' outlines), set (TILE_SETS).
// Cut files hold the lines only. Used by: RENDERERS, NODE DOM.
const TILE_SHAPES = ['square', 'waves', 'leaf', 'fin', 'tendril'];
const TILE_NAMES = { square: 'Square', waves: 'Waves', leaf: 'Leaf', fin: 'Fin', tendril: 'Tendril' };
const TILE_SLOPE = 0.75;
const TILE_N = 81;            // points per edge
const TILE_MAX = 2500;        // tile cap: tiles grow above this
const TILE_SIMPLIFY = 0.12;   // world units
// Control points between (0, 0) and (1, 0): h = horizontal edges, v = vertical
const TILE_CURVES = (() => {
  const flip = p => p.map(q => [q[0], -q[1]]);
  const waves = [[.25, .15], [.5, 0], [.75, -.15]];
  const leaf = [[.18, .07], [.34, .22], [.5, .37], [.62, .27], [.74, .1], [.87, .015]];
  const tendril = [[.2, -.12], [.34, -.2], [.45, -.08], [.5, .08], [.58, .27], [.7, .2], [.68, .09], [.8, .04]];
  return {
    square: { h: [[.5, 0]], v: [[.5, 0]] },
    waves: { h: waves, v: flip(waves) },
    leaf: { h: leaf, v: leaf },
    fin: { h: [[.2, .01], [.4, .08], [.58, .2], [.72, .2], [.73, .08], [.77, 0], [.88, -.01]],
      v: [[.15, -.01], [.3, -.1], [.45, -.2], [.56, -.31], [.62, -.17], [.68, -.05], [.83, 0]] },
    tendril: { h: tendril, v: flip(tendril) }
  };
})();
// a, b: the two tile colours; line: the edges; bg: round the tiles
const TILE_SETS = {
  ink: { a: '#2f3b48', b: '#efe7d6', line: '#c07a3a', bg: '#141a20' },
  brass: { a: '#4a3418', b: '#d9a94f', line: '#f4e2b8', bg: '#140e06' },
  slate: { a: '#37424a', b: '#b9c6cc', line: '#e8eef0', bg: '#10151a' },
  moss: { a: '#23392b', b: '#a9bf86', line: '#e6ebc8', bg: '#0b130d' },
  clay: { a: '#6a2f22', b: '#e3b49a', line: '#f6e3d3', bg: '#1a0c08' }
};
function sanTiling(v) {
  v = v || {};
  const blend = (typeof v.blend === 'number' && isFinite(v.blend)) ? Math.min(100, Math.max(0, v.blend)) : 40;
  return { blend, style: v.style === 'line' ? 'line' : 'flat', set: Object.prototype.hasOwnProperty.call(TILE_SETS, v.set) ? v.set : 'ink' };
}
// The shape a node holds (i: its index)
function tileShapeOf(node, i) { return TILE_CURVES[node.shape] && TILE_SHAPES.includes(node.shape) ? node.shape : TILE_SHAPES[i % TILE_SHAPES.length]; }

// Centripetal Catmull-Rom through (0,0), the control points and (1,0),
// resampled to TILE_N points evenly spaced by length, then scaled in depth
// until it fits inside the limit. Returns [x0, y0, x1, y1, …].
function tileSpline(ctrl) {
  const P = [[0, 0], ...ctrl, [1, 0]], n = P.length;
  const ext = [[2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]], ...P, [2 * P[n - 1][0] - P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1]]];
  const C = [];
  for (let i = 1; i < ext.length - 2; i++) {
    const p = [ext[i - 1], ext[i], ext[i + 1], ext[i + 2]], t = [0];
    for (let k = 1; k < 4; k++) t.push(t[k - 1] + Math.sqrt(Math.max(Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]), 1e-6)));
    for (let s = 0; s < 40; s++) {
      const u = t[1] + (t[2] - t[1]) * s / 40;
      const L = (a, b, ta, tb) => [((tb - u) * a[0] + (u - ta) * b[0]) / (tb - ta), ((tb - u) * a[1] + (u - ta) * b[1]) / (tb - ta)];
      const a1 = L(p[0], p[1], t[0], t[1]), a2 = L(p[1], p[2], t[1], t[2]), a3 = L(p[2], p[3], t[2], t[3]);
      C.push(L(L(a1, a2, t[0], t[2]), L(a2, a3, t[1], t[3]), t[1], t[2]));
    }
  }
  C.push([1, 0]);
  const len = [0];
  for (let i = 1; i < C.length; i++) len.push(len[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]));
  const out = new Float64Array(TILE_N * 2);
  for (let k = 0, j = 1; k < TILE_N; k++) {
    const d = k / (TILE_N - 1) * len[len.length - 1];
    while (j < C.length - 1 && len[j] < d) j++;
    const f = (d - len[j - 1]) / (len[j] - len[j - 1] || 1);
    out[2 * k] = C[j - 1][0] + (C[j][0] - C[j - 1][0]) * f;
    out[2 * k + 1] = C[j - 1][1] + (C[j][1] - C[j - 1][1]) * f;
  }
  let fit = 1;
  for (let k = 1; k < TILE_N - 1; k++) {
    const y = Math.abs(out[2 * k + 1]);
    if (y > 1e-9) fit = Math.min(fit, Math.max(0, TILE_SLOPE * Math.min(out[2 * k], 1 - out[2 * k]) / y));
  }
  for (let k = 0; k < TILE_N; k++) out[2 * k + 1] *= fit;
  return out;
}
const TILE_POLY = {};
function tilePoly(name) {
  return TILE_POLY[name] || (TILE_POLY[name] = { h: tileSpline(TILE_CURVES[name].h), v: tileSpline(TILE_CURVES[name].v) });
}

// The lattice: tile size and the range of tiles to draw
function tileGrid(nodes, density) {
  let T = 120 - 9 * density;
  // The whole boundary, not fillRegion: that one is inset, and tiles must run
  // past the edge. pad (in tiles) keeps the wavy outer edges outside it.
  const BP = boundaryPoly();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, pad = 0;
  if (BP) {
    BP.map(ixf).forEach(q => { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); });
    pad = 0.5;
  } else {
    nodes.forEach(n => { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); });
    x0 -= 130; y0 -= 130; x1 += 130; y1 += 130;
  }
  const range = t => ({ T: t, i0: Math.floor(x0 / t - pad), j0: Math.floor(y0 / t - pad), i1: Math.ceil(x1 / t + pad), j1: Math.ceil(y1 / t + pad) });
  let g = range(T);
  while ((g.i1 - g.i0) * (g.j1 - g.j0) > TILE_MAX) g = range(g.T * 1.1);
  return g;
}

// One edge from lattice point (i, j), going right (dir 'h') or down ('v')
function tileEdge(i, j, dir, T, nodes, shapes, tau, jitter, base) {
  const mx = (i + (dir === 'h' ? 0.5 : 0)) * T, my = (j + (dir === 'v' ? 0.5 : 0)) * T;
  const d = nodes.map(n => Math.hypot(mx - n.x, my - n.y) / T - ((n.size || 1) - 1) * 1.5);
  const min = Math.min(...d), mix = {};
  let sum = 0;
  d.forEach((v, k) => { const w = Math.exp(-(v - min) / tau); mix[shapes[k]] = (mix[shapes[k]] || 0) + w; sum += w; });
  const xy = new Float64Array(TILE_N * 2);
  for (const name in mix) {
    const w = mix[name] / sum, P = tilePoly(name)[dir];
    for (let k = 0; k < xy.length; k++) xy[k] += w * P[k];
  }
  const depth = 1 - jitter * 0.2 * sr(base + i * 7919 + j * 131 + (dir === 'h' ? 0 : 1));
  const pts = [];
  for (let k = 0; k < TILE_N; k++) {
    const x = xy[2 * k], y = xy[2 * k + 1] * depth;
    pts.push(dir === 'h' ? { x: (i + x) * T, y: (j + y) * T } : { x: (i - y) * T, y: (j + x) * T });
  }
  // exact corners, so neighbouring edges meet
  pts[0] = { x: i * T, y: j * T };
  pts[TILE_N - 1] = dir === 'h' ? { x: (i + 1) * T, y: j * T } : { x: i * T, y: (j + 1) * T };
  return waterSimplify(pts, TILE_SIMPLIFY);
}

function renderTiling(c, nodes, density, sigma, weight, seed) {
  if (!nodes.length) return;
  const o = sanTiling(S.tiling), set = TILE_SETS[o.set];
  const { T, i0, j0, i1, j1 } = tileGrid(nodes, density);
  const shapes = nodes.map(tileShapeOf), tau = 0.4 + 2.6 * o.blend / 100;
  const base = Math.floor(seed * 1e6) * 47 + 11;
  const H = new Map(), V = new Map();
  const edge = (map, dir, i, j) => {
    const key = i + ',' + j;
    let e = map.get(key);
    if (!e) map.set(key, e = tileEdge(i, j, dir, T, nodes, shapes, tau, sigma / 100, base));
    return e;
  };
  const path = (pts, back, first) => {
    for (let k = first ? 0 : 1; k < pts.length; k++) {
      const p = pts[back ? pts.length - 1 - k : k];
      if (first && k === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y);
    }
  };
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (o.style === 'flat') {
    if (c.nocut) c.nocut();
    [set.a, set.b].forEach((col, tone) => {
      c.fillStyle = col;
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        if (((i + j) % 2 + 2) % 2 !== tone) continue;
        c.beginPath();
        path(edge(H, 'h', i, j), false, true);
        path(edge(V, 'v', i + 1, j), false);
        path(edge(H, 'h', i, j + 1), true);
        path(edge(V, 'v', i, j), true);
        c.closePath();
        c.fill();
      }
    });
    if (c.nocut) c.nocut();
  }
  c.strokeStyle = set.line;
  c.lineWidth = weight * (o.style === 'flat' ? 1.8 : 2.2);
  // Whole lattice lines, one path each
  for (let j = j0; j <= j1; j++) {
    c.beginPath();
    for (let i = i0; i < i1; i++) path(edge(H, 'h', i, j), false, i === i0);
    c.stroke();
  }
  for (let i = i0; i <= i1; i++) {
    c.beginPath();
    for (let j = j0; j < j1; j++) path(edge(V, 'v', i, j), false, j === j0);
    c.stroke();
  }
}
