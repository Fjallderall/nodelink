// ── RADAR SCOPE ────────────────────────────────────────────────────────────
// A round radar scope (range rings, bearing ticks and readouts, crosshair,
// centre mark) with the nodes as fixed contacts: a marker, a designation
// (F-01 …) and a bearing / range readout. Static part only; the moving parts
// (sweep, traffic, tails, interference, alerts) are the per-frame effect Radar
// (anim-effects.js), which reads what renderRadar marks (Rec.markRadar).
// S.radar.activity (0–100) sets how busy the scope is while it plays.
// Used by: RENDERERS. Reads fillRegion / pageRect to size the scope.

const RADAR_COL = '#6dffa8';             // phosphor green (the palette maps it)
const RADAR_RANGE = 25;                  // the scope's rim reads this range in the readouts

function sanRadar(v) {
  v = v || {};
  return { labels: v.labels !== false, activity: v.activity === undefined ? 50 : Math.round(clampNum(v.activity, 0, 100, 50)) };
}

// The scope's centre and radius in design space: the boundary when there is
// one, else the page, else the nodes' spread
function radarGeom(nodes) {
  const RG = fillRegion();
  if (RG) return { cx: (RG.x0 + RG.x1) / 2, cy: (RG.y0 + RG.y1) / 2, R: Math.min(RG.x1 - RG.x0, RG.y1 - RG.y0) / 2 };
  if (pageActive()) {
    const pr = pageRect(false), c = ixf({ x: pr.x + pr.w / 2, y: pr.y + pr.h / 2 });
    return { cx: c.x, cy: c.y, R: Math.min(pr.w, pr.h) / 2 * 0.94 / (xfOn() ? S.xf.scale : 1) };
  }
  if (!nodes.length) return { cx: 0, cy: 0, R: 300 };
  let cx = 0, cy = 0;
  nodes.forEach(n => { cx += n.x; cy += n.y; });
  cx /= nodes.length; cy /= nodes.length;
  let maxR = 0;
  nodes.forEach(n => { maxR = Math.max(maxR, Math.hypot(n.x - cx, n.y - cy)); });
  return { cx, cy, R: Math.max(160, maxR * 1.3) };
}

// Bearing in degrees (north up, clockwise) and range readout of a point
function radarReadout(g, x, y) {
  const b = (Math.atan2(x - g.cx, -(y - g.cy)) * 180 / Math.PI + 360) % 360;
  return { bearing: Math.round(b) % 360, range: Math.hypot(x - g.cx, y - g.cy) / g.R * RADAR_RANGE };
}

function renderRadar(c, nodes, density, sigma, weight, seed) {
  const o = sanRadar(S.radar), g = radarGeom(nodes), { cx, cy, R } = g, TAU = Math.PI * 2;
  const rings = Math.max(3, Math.min(8, Math.round(density / 2) + 2));
  c.lineCap = 'round';
  c.strokeStyle = RADAR_COL; c.fillStyle = RADAR_COL;
  // range rings, then the rim
  c.lineWidth = weight * 0.8; c.globalAlpha = 0.4;
  for (let k = 1; k < rings; k++) { c.beginPath(); c.arc(cx, cy, R * k / rings, 0, TAU); c.stroke(); }
  c.lineWidth = weight * 1.5; c.globalAlpha = 0.9;
  c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke();
  // crosshair
  c.lineWidth = weight * 0.8; c.globalAlpha = 0.45;
  c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
  // bearing ticks inward from the rim: every 10°, longer every 30°
  c.lineWidth = weight; c.globalAlpha = 0.8;
  c.beginPath();
  for (let d = 0; d < 360; d += 10) {
    const a = d * Math.PI / 180 - Math.PI / 2, major = d % 30 === 0, L = R * (major ? 0.05 : 0.025);
    c.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    c.lineTo(cx + Math.cos(a) * (R - L), cy + Math.sin(a) * (R - L));
  }
  c.stroke();
  // bearing numbers
  if (o.labels) {
    c.font = `${(R * 0.04).toFixed(2)}px monospace`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.globalAlpha = 0.8;
    for (let d = 0; d < 360; d += 30) {
      const a = d * Math.PI / 180 - Math.PI / 2;
      c.fillText(String(d).padStart(3, '0'), cx + Math.cos(a) * R * 0.9, cy + Math.sin(a) * R * 0.9);
    }
  }
  // centre mark
  c.globalAlpha = 0.9; c.lineWidth = weight;
  c.beginPath(); c.arc(cx, cy, R * 0.03, 0, TAU); c.stroke();
  c.beginPath(); c.arc(cx, cy, R * 0.01, 0, TAU); c.fill();
  // fixed contacts
  const marks = [];
  nodes.forEach((n, i) => {
    const s = Math.max(weight * 3.2 * (n.size || 1) * Math.sqrt(n.w || 1), R * 0.014), shape = i % 4;
    c.globalAlpha = 1; c.lineWidth = weight * 1.2;
    c.beginPath();
    if (shape === 0) { c.moveTo(n.x, n.y - s); c.lineTo(n.x + s, n.y); c.lineTo(n.x, n.y + s); c.lineTo(n.x - s, n.y); c.closePath(); }
    else if (shape === 1) c.rect(n.x - s * 0.8, n.y - s * 0.8, s * 1.6, s * 1.6);
    else if (shape === 2) { c.moveTo(n.x, n.y - s); c.lineTo(n.x + s * 0.9, n.y + s * 0.7); c.lineTo(n.x - s * 0.9, n.y + s * 0.7); c.closePath(); }
    else c.arc(n.x, n.y, s * 0.85, 0, TAU);
    c.stroke();
    c.beginPath(); c.arc(n.x, n.y, Math.max(weight * 0.9, s * 0.2), 0, TAU); c.fill();
    marks.push({ x: n.x, y: n.y, s });
    if (!o.labels) return;
    const rd = radarReadout(g, n.x, n.y), fs = R * 0.032, left = n.x > cx + R * 0.45;
    c.font = `${fs.toFixed(2)}px monospace`; c.textAlign = left ? 'right' : 'left'; c.textBaseline = 'middle';
    const tx = n.x + (left ? -1 : 1) * (s + fs * 0.6);
    c.globalAlpha = 0.95; c.fillText('F-' + String(i + 1).padStart(2, '0'), tx, n.y - fs * 0.6);
    c.globalAlpha = 0.7; c.fillText(`${String(rd.bearing).padStart(3, '0')}° ${rd.range.toFixed(1)}`, tx, n.y + fs * 0.7);
  });
  c.globalAlpha = 1;
  if (c.markRadar) c.markRadar({ cx, cy, R, w: weight, labels: o.labels, act: o.activity, seed, nodes: marks });
}
