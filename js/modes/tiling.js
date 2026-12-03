// ── TILING ─────────────────────────────────────────────────────────────────
// A square or triangle lattice of tiles whose edges change shape across the design. Every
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
// grid ('square', 'tri'), alt (every other edge flipped), style ('flat' two
// colours, 'line' outlines), set (TILE_SETS). On the triangle grid the curves
// are scaled to TILE_TRI_SLOPE.
// Cut files hold the lines only. Used by: RENDERERS, NODE DOM.
const TILE_SHAPES = ['square', 'waves', 'leaf', 'fin', 'tendril', 'scallop', 'zigzag', 'step', 'knob', 'thorn'];
const TILE_NAMES = { square: 'Straight', waves: 'Waves', leaf: 'Leaf', fin: 'Fin', tendril: 'Tendril', scallop: 'Scallop', zigzag: 'Zigzag', step: 'Step', knob: 'Knob', thorn: 'Thorn' };
const TILE_CYCLE = 5;                       // nodes without a shape go round the first five
const TILE_SHARP = ['zigzag', 'step', 'thorn'];   // straight segments, no spline
const TILE_SLOPE = 0.75;
const TILE_TRI_SLOPE = 0.55;  // triangle grid: edges meet at 60°, so below tan 30°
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
    tendril: { h: tendril, v: flip(tendril) },
    scallop: { h: [[.15, .1], [.3, .2], [.5, .26], [.7, .2], [.85, .1]], v: [[.15, .1], [.3, .2], [.5, .26], [.7, .2], [.85, .1]] },
    zigzag: { h: [[.25, .17], [.5, 0], [.75, -.17]], v: [[.25, -.17], [.5, 0], [.75, .17]] },
    step: { h: [[.22, 0], [.35, .2], [.65, .2], [.78, 0]], v: [[.22, 0], [.35, .2], [.65, .2], [.78, 0]] },
    knob: { h: [[.32, .03], [.39, .16], [.37, .24], [.43, .3], [.5, .32], [.57, .3], [.63, .24], [.61, .16], [.68, .03]],
      v: [[.32, -.03], [.39, -.16], [.37, -.24], [.43, -.3], [.5, -.32], [.57, -.3], [.63, -.24], [.61, -.16], [.68, -.03]] },
    thorn: { h: [[.3, -.02], [.62, .28], [.56, 0]], v: [[.3, .02], [.62, -.28], [.56, 0]] }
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
  return { blend, grid: v.grid === 'tri' ? 'tri' : 'square', alt: v.alt === true, style: v.style === 'line' ? 'line' : 'flat', set: Object.prototype.hasOwnProperty.call(TILE_SETS, v.set) ? v.set : 'ink' };
}
// The shape a node holds (i: its index)
function tileShapeOf(node, i) { return TILE_CURVES[node.shape] && TILE_SHAPES.includes(node.shape) ? node.shape : TILE_SHAPES[i % TILE_CYCLE]; }

// Centripetal Catmull-Rom through (0,0), the control points and (1,0),
// resampled to TILE_N points evenly spaced by length, then scaled in depth
// until it fits inside the limit. Returns [x0, y0, x1, y1, …].
function tileSpline(ctrl, sharp) {
  const P = [[0, 0], ...ctrl, [1, 0]], n = P.length;
  const ext = [[2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]], ...P, [2 * P[n - 1][0] - P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1]]];
  const C = sharp ? P.slice(0, -1) : [];
  for (let i = 1; !sharp && i < ext.length - 2; i++) {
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
  return TILE_POLY[name] || (TILE_POLY[name] = { h: tileSpline(TILE_CURVES[name].h, TILE_SHARP.includes(name)), v: tileSpline(TILE_CURVES[name].v, TILE_SHARP.includes(name)) });
}

// The lattice: tile size and the range of tiles to draw
function tileGrid(nodes, density, tri) {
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
  // Triangle grid: rows h apart, each shifted half a side; a row's i range
  // is i0 - j/2 … i1 - j/2 (see tileTriRow)
  const range = tri ? t => ({ T: t, j0: Math.floor(y0 / (t * TILE_H) - pad), j1: Math.ceil(y1 / (t * TILE_H) + pad), i0: x0 / t - pad - 1, i1: x1 / t + pad })
    : t => ({ T: t, i0: Math.floor(x0 / t - pad), j0: Math.floor(y0 / t - pad), i1: Math.ceil(x1 / t + pad), j1: Math.ceil(y1 / t + pad) });
  let g = range(T);
  while ((g.i1 - g.i0) * (g.j1 - g.j0) * (tri ? 2 : 1) > TILE_MAX) g = range(g.T * 1.1);
  return g;
}

const TILE_H = Math.sqrt(3) / 2;
// The mixed curve of an edge with its middle at (mx, my); dir picks the curve set
function tileMix(mx, my, dir, T, nodes, shapes, tau) {
  const d = nodes.map(n => Math.hypot(mx - n.x, my - n.y) / T - ((n.size || 1) - 1) * 1.5);
  const min = Math.min(...d), mix = {};
  let sum = 0;
  d.forEach((v, k) => { const w = Math.exp(-(v - min) / tau); mix[shapes[k]] = (mix[shapes[k]] || 0) + w; sum += w; });
  const xy = new Float64Array(TILE_N * 2);
  for (const name in mix) {
    const w = mix[name] / sum, P = tilePoly(name)[dir];
    for (let k = 0; k < xy.length; k++) xy[k] += w * P[k];
  }
  return xy;
}

// One edge from lattice point (i, j), going right (dir 'h') or down ('v').
// alt: every other edge bulges the opposite way
function tileEdge(i, j, dir, T, nodes, shapes, tau, jitter, base, alt) {
  const mx = (i + (dir === 'h' ? 0.5 : 0)) * T, my = (j + (dir === 'v' ? 0.5 : 0)) * T;
  const xy = tileMix(mx, my, dir, T, nodes, shapes, tau);
  const depth = (alt && (i + j) & 1 ? -1 : 1) * (1 - jitter * 0.2 * sr(base + i * 7919 + j * 131 + (dir === 'h' ? 0 : 1)));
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

// Triangle grid. Vertex (i, j); edges from it: 'a' to (i+1, j), 'b' to
// (i, j+1), and 'c' from (i+1, j) to (i, j+1)
function tileTriVertex(i, j, T) { return { x: (i + j / 2) * T, y: j * TILE_H * T }; }
function tileTriEdge(i, j, fam, T, nodes, shapes, tau, jitter, base, alt) {
  const p = tileTriVertex(fam === 'c' ? i + 1 : i, j, T);
  const q = fam === 'a' ? tileTriVertex(i + 1, j, T) : tileTriVertex(i, j + 1, T);
  const dx = q.x - p.x, dy = q.y - p.y, f = fam === 'a' ? 0 : fam === 'b' ? 1 : 2;
  const xy = tileMix((p.x + q.x) / 2, (p.y + q.y) / 2, f === 1 ? 'v' : 'h', T, nodes, shapes, tau);
  const depth = TILE_TRI_SLOPE / TILE_SLOPE * (f === 2 ? -1 : 1) * (alt && (i - j) & 1 ? -1 : 1) * (1 - jitter * 0.2 * sr(base + i * 7919 + j * 131 + f));
  const pts = [p];
  for (let k = 1; k < TILE_N - 1; k++) {
    const x = xy[2 * k], y = xy[2 * k + 1] * depth;
    pts.push({ x: p.x + x * dx - y * dy, y: p.y + x * dy + y * dx });
  }
  pts.push(q);
  return waterSimplify(pts, TILE_SIMPLIFY);
}

function renderTiling(c, nodes, density, sigma, weight, seed) {
  if (!nodes.length) return;
  const o = sanTiling(S.tiling), set = TILE_SETS[o.set];
  const tri = o.grid === 'tri';
  const { T, i0, j0, i1, j1 } = tileGrid(nodes, density, tri);
  const shapes = nodes.map(tileShapeOf), tau = 0.4 + 2.6 * o.blend / 100;
  const base = Math.floor(seed * 1e6) * 47 + 11;
  const H = new Map(), V = new Map();
  const edge = (map, dir, i, j) => {
    const key = i + ',' + j;
    let e = map.get(key);
    if (!e) map.set(key, e = (tri ? tileTriEdge : tileEdge)(i, j, dir, T, nodes, shapes, tau, sigma / 100, base, o.alt));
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
  if (tri) { renderTilingTri(c, o, set, weight, { i0, j0, i1, j1 }, edge, path); return; }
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

// Triangle grid: up and down triangles take the two colours
function renderTilingTri(c, o, set, weight, g, edge, path) {
  const A = new Map(), B = new Map(), C = new Map(), cells = [];
  for (let j = g.j0; j < g.j1; j++) for (let i = Math.floor(g.i0 - j / 2); i < Math.ceil(g.i1 - j / 2); i++) cells.push([i, j]);
  if (o.style === 'flat') {
    if (c.nocut) c.nocut();
    [set.a, set.b].forEach((col, tone) => {
      c.fillStyle = col;
      cells.forEach(([i, j]) => {
        c.beginPath();
        if (tone === 0) {
          path(edge(A, 'a', i, j), false, true);
          path(edge(C, 'c', i, j), false);
          path(edge(B, 'b', i, j), true);
        } else {
          path(edge(B, 'b', i + 1, j), false, true);
          path(edge(A, 'a', i, j + 1), true);
          path(edge(C, 'c', i, j), true);
        }
        c.closePath();
        c.fill();
      });
    });
    if (c.nocut) c.nocut();
  }
  c.strokeStyle = set.line;
  c.lineWidth = weight * (o.style === 'flat' ? 1.8 : 2.2);
  // Every edge of every triangle once, joined into one path per lattice line
  const lines = new Map();
  const add = (map, fam, i, j, line, at) => {
    const k = fam + line;
    if (!lines.has(k)) lines.set(k, new Map());
    lines.get(k).set(at, edge(map, fam, i, j));
  };
  cells.forEach(([i, j]) => {
    add(A, 'a', i, j, j, i); add(A, 'a', i, j + 1, j + 1, i);
    add(B, 'b', i, j, i, j); add(B, 'b', i + 1, j, i + 1, j);
    add(C, 'c', i, j, i + j, j);
  });
  lines.forEach(run => {
    c.beginPath();
    let last = null;
    [...run.keys()].sort((a, b) => a - b).forEach(at => {
      path(run.get(at), false, last === null || at !== last + 1);
      last = at;
    });
    c.stroke();
  });
}
