// ── COG ESCAPEMENT ─────────────────────────────────────────────────────────
// The clock part of Cogs (S.cogs.escape): a lever escapement hung off the
// train. A carrier cog (ESC.carrier teeth) meshes with the train; on the same
// axle sits an escape wheel (ESC.teeth), then in a line the pallet fork and the
// balance with its hairspring.
// Everything moves as a function of tau, the train teeth gone by since Play:
// one beat every ESC.beat teeth (the escape wheel moves half of one of its
// teeth), the balance swings once there and back every two beats. S.cogs.beat
// 'tick': the whole front train holds and jumps with the beat; 'smooth': it
// glides, fork and balance move all the same. The depth layer ticks with it. The
// still picture is tau = 0.
// A loop video moves a multiple of ESC.loop teeth (ringSpeed), which brings
// every part (4-spoked wheels) back to exactly where it started.
// The hairspring is redrawn live; it, its stud and the impulse pin are left out
// of cut files (Rec.nocut).
// Lengths are in m (the cogs' tooth size).
// Used by: cogLayout / renderCogs (cogs.js), replayAnim (display-list.js).
const ESC = {
  carrier: 16, teeth: 12, loop: 4,
  beat: 2 / 3,                        // train teeth: 16 carrier = 24 beats = 12 escape teeth
  r: 5.6,                             // escape wheel tip radius
  half: 37.5 * Math.PI / 180,         // the pallets' angle either side of the fork's pivot (2.5 teeth apart)
  dist: 18, bal: 8.5, pin: 2.4,       // axle → balance, balance radius, impulse pin from its centre
  fork: 0.135, swing: 2.6             // fork and balance: swing either side, rad
};
const escEase = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
// Where tau falls: beat number k and the fraction f of it
const escBeat = tau => { const p = tau / ESC.beat, k = Math.floor(p + 1e-9); return { p, k, f: Math.max(0, p - k) }; };
// The ticking train: held, then one beat's worth in a quick step (just after
// the fork has let the tooth go)
function escTickTau(tau) { const { k, f } = escBeat(tau); return ESC.beat * (k + escEase((f - 0.09) / 0.13)); }
function escForkAt(tau) { const { k, f } = escBeat(tau); return ESC.fork * (k % 2 ? -1 : 1) * (1 - 2 * escEase(f / 0.12)); }
function escBalanceAt(tau) { return ESC.swing * Math.sin(Math.PI * (tau / ESC.beat - 0.06)); }
// The angle a turn group stands at when plain turning would have it at a
function cogBeatAngle(T, a) {
  const tau = Math.abs(a) * T.teeth / (2 * Math.PI);
  if (T.part === 'fork') return escForkAt(tau) - escForkAt(0);
  if (T.part === 'balance' || T.part === 'spring') return escBalanceAt(tau) - escBalanceAt(0);
  const r = T.rate || 1;                  // the depth layer: same beats, r × the step
  return Math.sign(a) * r * escTickTau(tau / r) * 2 * Math.PI / T.teeth;
}

// Points of the escapement on the carrier g: axle O, fork pivot P, balance B
function escPoints(g, m) {
  const at = d => ({ x: g.x + Math.cos(g.esc) * d * m, y: g.y + Math.sin(g.esc) * d * m });
  return { O: at(0), P: at(ESC.r / Math.cos(ESC.half)), B: at(ESC.dist) };
}

// Up to want escapements on the driven cogs. Adds each carrier to gears
// (g.esc = the direction of its fork and balance) and the room its balance
// needs to blocks. Draws from its own random stream.
function escPlace(o) {
  const { gears, blocks, hosts, m, want, seed, mesh, mk, clear, RG, centre } = o;
  let s = Math.floor(seed * 1e6) * 53 + 29;
  const R = () => sr(s++);
  const rc = ESC.carrier * m / 2, rb = ESC.bal * m, tips = (COG_ADD + COG_CLEAR) * m, placed = [];
  const inside = (x, y, r) => !RG || [0, 1, 2, 3, 4, 5, 6, 7].every(k => RG.has({ x: x + Math.cos(k * Math.PI / 4) * r, y: y + Math.sin(k * Math.PI / 4) * r }));
  for (let made = 0; made < want; made++) {
    let best = null, bestV = -Infinity;
    for (let i = 0; i < 500; i++) {
      const p = hosts[Math.floor(R() * hosts.length)];
      const a = R() * 2 * Math.PI;
      const g = mk(p.x + Math.cos(a) * (p.r + rc), p.y + Math.sin(a) * (p.r + rc), ESC.carrier, { kind: 'esc' });
      g.esc = a + (R() - 0.5) * 2.4;
      if (!clear(g.x, g.y, rc, p) || !inside(g.x, g.y, rc)) continue;
      const { B } = escPoints(g, m);
      if (!inside(B.x, B.y, rb) || !gears.every(h => Math.hypot(B.x - h.x, B.y - h.y) >= rb + h.r + tips)
        || !blocks.every(h => Math.hypot(B.x - h.x, B.y - h.y) >= rb + h.r + COG_CLEAR * m)) continue;
      // near the middle of the design, and well away from another escapement
      const apart = placed.length ? Math.min(...placed.map(q => Math.hypot(g.x - q.x, g.y - q.y))) : 0;
      const v = Math.min(apart, 40 * m) - 0.5 * Math.hypot(B.x - centre.x, B.y - centre.y) + 6 * m * R();
      if (v > bestV) { bestV = v; best = { g, p, B }; }
    }
    if (!best) break;
    mesh(best.g, best.p);
    gears.push(best.g);
    blocks.push({ x: best.B.x, y: best.B.y, r: rb });
    placed.push(best.g);
  }
  return placed;
}

// ── shapes, in the still pose ──
const escPolar = (c, r, a) => [c.x + r * Math.cos(a), c.y + r * Math.sin(a)];
// Escape wheel angle (of tooth 0) at tau = 0: a tooth resting just short of the
// pallet the fork has in (the one at esc + half)
function escWheelAngle(g) { return g.esc + ESC.half - g.dir * 0.055; }
// The escape wheel's toothed outline: teeth leaning the way it turns
function escWheelOutline(g, m, a = escWheelAngle(g)) {
  const ra = ESC.r * m, rf = ra - 1.4 * m, d = g.dir, pts = [], D = Math.PI / 180;
  for (let k = 0; k < ESC.teeth; k++) {
    // in turning order, so the outline never doubles back
    const c = a + d * k * 2 * Math.PI / ESC.teeth;
    pts.push(escPolar(g, rf, c - d * 18 * D), escPolar(g, ra, c), escPolar(g, rf, c - d * 3 * D), escPolar(g, rf, c + d * 4.5 * D));
  }
  return pts;
}
// The fork's pieces (polygons) at fork angle phi; jewels: the two pallets
function escForkShapes(g, m, phi = escForkAt(0)) {
  const { O, P } = escPoints(g, m), b = g.esc, ra = ESC.r * m;
  const turn = ([x, y]) => [P.x + (x - P.x) * Math.cos(phi) - (y - P.y) * Math.sin(phi), P.y + (x - P.x) * Math.sin(phi) + (y - P.y) * Math.cos(phi)];
  const bar = (p, q, w0, w1) => {
    const dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy) || 1, ux = -dy / n / 2, uy = dx / n / 2;
    return [[p[0] + ux * w0, p[1] + uy * w0], [q[0] + ux * w1, q[1] + uy * w1], [q[0] - ux * w1, q[1] - uy * w1], [p[0] - ux * w0, p[1] - uy * w0]];
  };
  const pivot = [P.x, P.y], arms = [], jewels = [];
  [1, -1].forEach(s => {
    const a = b + s * ESC.half, top = escPolar(O, ra + 1.25 * m, a);
    arms.push(bar(pivot, top, 1.8 * m, 1.1 * m));
    jewels.push(bar(escPolar(O, ra - 0.33 * m, a), escPolar(O, ra + 1.5 * m, a), 0.5 * m, 0.7 * m));
  });
  // the lever, ending in two horns round the impulse pin
  const L = ESC.dist * m - ra / Math.cos(ESC.half) - ESC.pin * m;
  const ux = Math.cos(b), uy = Math.sin(b);
  const along = (d, side) => [P.x + ux * d - uy * side, P.y + uy * d + ux * side];
  arms.push(bar(pivot, along(L - 0.7 * m, 0), 1.7 * m, 1.1 * m));
  arms.push(bar(along(L - 1.1 * m, 0), along(L - 0.4 * m, 0), 2.2 * m, 2.2 * m));
  [1, -1].forEach(s => arms.push(bar(along(L - 0.6 * m, s * 0.8 * m), along(L + 0.8 * m, s * 0.9 * m), 0.6 * m, 0.4 * m)));
  return { arms: arms.map(p => p.map(turn)), jewels: jewels.map(p => p.map(turn)), pivot };
}
// The hairspring with the balance swung th from its still pose: from the
// collet (turns with the balance) out to a stud that stays
function escSpringPoints(S0, th) {
  const pts = [], N = 160, turns = 4;
  const th1 = th + escBalanceAt(0);
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    pts.push(escPolar(S0, S0.m * (1.3 + 4.4 * u), S0.a - (2 * Math.PI * turns - th1) * (1 - u)));
  }
  return pts;
}
function escSpringDraw(c, S0, th) {
  const pts = escSpringPoints(S0, th);
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.stroke();
}

// Draws the escapement on carrier g. set: the flat colour set, or null for
// line work; tone: the carrier's colour among set.rest
function drawEscapement(c, g, m, weight, set, tone, tick, id) {
  const fill = !!set, { O, P, B } = escPoints(g, m), w = g.dir * COG_RATE * 2 * Math.PI / g.n;
  const col = (flat, line) => { if (fill) c.fillStyle = flat; else c.strokeStyle = line; };
  const t = tone || 0, rest = fill ? set.rest : [];
  const wheelCol = rest[(t + 1) % 3], forkCol = rest[(t + 2) % 3];
  const move = (part, x, y, fn, extra) => {
    if (c.turn) c.turn(x, y, w, id + '-' + part, g.n, { part, tick: tick && part === 'wheel', step: ESC.loop, ...extra });
    fn();
    if (c.turn) c.turn(null);
  };
  const path = pts => {
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
  };
  const disc = (x, y, r) => { c.moveTo(x + r, y); c.arc(x, y, r, 0, 2 * Math.PI); c.closePath(); };
  // one shape: filled (holes by evenodd) or outlined
  const shape = fn => { c.beginPath(); fn(); if (fill) c.fill('evenodd'); else c.stroke(); };
  c.lineWidth = weight * 0.9;

  // Escape wheel: toothed ring, four spokes, hub
  move('wheel', O.x, O.y, () => {
    const a = escWheelAngle(g);
    col(wheelCol, COG_COL.node);
    shape(() => { path(escWheelOutline(g, m, a)); disc(O.x, O.y, (ESC.r - 2.4) * m); });
    for (let k = 0; k < 4; k++) {
      const q = a + k * Math.PI / 2, s = [-Math.sin(q) * 0.35 * m, Math.cos(q) * 0.35 * m];
      const p0 = escPolar(O, 0.8 * m, q), p1 = escPolar(O, (ESC.r - 2.2) * m, q);
      shape(() => path([[p0[0] + s[0], p0[1] + s[1]], [p1[0] + s[0], p1[1] + s[1]], [p1[0] - s[0], p1[1] - s[1]], [p0[0] - s[0], p0[1] - s[1]]]));
    }
    shape(() => { disc(O.x, O.y, 1.35 * m); disc(O.x, O.y, 0.5 * m); });
  });

  // Pallet fork, its pallets and pivot
  move('fork', P.x, P.y, () => {
    const F = escForkShapes(g, m);
    col(forkCol, COG_COL.train);
    F.arms.forEach(p => shape(() => path(p)));
    shape(() => { disc(P.x, P.y, 1.05 * m); disc(P.x, P.y, 0.4 * m); });
    col(set && set.node, COG_COL.node);
    F.jewels.forEach(p => shape(() => path(p)));
  });

  // Balance: rim with timing screws, three arms, impulse pin
  const th = escBalanceAt(0), rb = ESC.bal * m, ri = rb - 1.35 * m;
  move('balance', B.x, B.y, () => {
    col(set && set.node, COG_COL.node);
    shape(() => { disc(B.x, B.y, rb - 0.3 * m); disc(B.x, B.y, ri); });
    for (let k = 0; k < 9; k++) {
      const q = escPolar(B, rb - 0.4 * m, g.esc + th + (k + 0.5) * 2 * Math.PI / 9);
      shape(() => disc(q[0], q[1], 0.5 * m));
    }
    for (let k = 0; k < 3; k++) {
      const q = g.esc + th + Math.PI / 3 + k * 2 * Math.PI / 3, s = [-Math.sin(q) * 0.5 * m, Math.cos(q) * 0.5 * m];
      const p0 = escPolar(B, 0.9 * m, q), p1 = escPolar(B, ri + 0.2 * m, q);
      shape(() => path([[p0[0] + s[0], p0[1] + s[1]], [p1[0] + s[0], p1[1] + s[1]], [p1[0] - s[0], p1[1] - s[1]], [p0[0] - s[0], p0[1] - s[1]]]));
    }
    const pin = escPolar(B, ESC.pin * m, g.esc + Math.PI + th);
    if (c.nocut) c.nocut();                       // would drop out of a cut as a loose dot
    shape(() => disc(pin[0], pin[1], 0.45 * m));
    if (c.nocut) c.nocut();
  });

  // Hairspring (a line in both styles), stud and collet
  const S0 = { x: B.x, y: B.y, m, a: g.esc + Math.PI / 2 };
  c.strokeStyle = fill ? rest[0] : COG_COL.train;
  c.lineWidth = fill ? Math.max(0.6, 0.26 * m) : weight * 0.8;
  if (c.nocut) c.nocut();
  move('spring', B.x, B.y, () => escSpringDraw(c, S0, 0), { spring: S0 });
  if (c.nocut) c.nocut();
  c.lineWidth = weight * 0.9;
  const stud = escPolar(B, 5.7 * m, S0.a);
  col(forkCol, COG_COL.train);
  if (c.nocut) c.nocut();
  shape(() => disc(stud[0], stud[1], 0.5 * m));
  if (c.nocut) c.nocut();
  move('balance', B.x, B.y, () => {
    col(set && set.node, COG_COL.node);
    shape(() => { disc(B.x, B.y, 1.35 * m); disc(B.x, B.y, 0.45 * m); });
  });
}

// The carrier cog: teeth, an open rim and four thin spokes, so the escape wheel
// in front of it reads clearly and a quarter turn looks like none
function drawCarrier(c, g, m, weight, fill) {
  const path = pts => {
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
  };
  const disc = r => { c.moveTo(g.x + r, g.y); c.arc(g.x, g.y, r, 0, 2 * Math.PI); c.closePath(); };
  const shape = fn => { c.beginPath(); fn(); if (fill) c.fill('evenodd'); else c.stroke(); };
  const rim = g.r - COG_DED * m - 0.7 * m;
  c.lineWidth = weight * 1.1;
  shape(() => { path(cogOutline(g, m)); disc(rim); });
  for (let k = 0; k < 4; k++) {
    const q = g.a + k * Math.PI / 2, s = [-Math.sin(q) * 0.3 * m, Math.cos(q) * 0.3 * m];
    const p0 = escPolar(g, 0.8 * m, q), p1 = escPolar(g, rim + 0.15 * m, q);
    shape(() => path([[p0[0] + s[0], p0[1] + s[1]], [p1[0] + s[0], p1[1] + s[1]], [p1[0] - s[0], p1[1] - s[1]], [p0[0] - s[0], p0[1] - s[1]]]));
  }
}
