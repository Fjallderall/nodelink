// ── COG CUT: TEST COUPON ───────────────────────────────────────────────────
// Before whole cog layouts are cut: a small sheet, in mm, that finds the two
// numbers that depend on the machine and material.
//   · three pairs of 10-tooth cogs (marked with 1, 2, 3 square holes), each
//     pair with a different gap between the teeth,
//   · a base board with three pairs of peg holes at exactly the pitch distance,
//   · a gauge strip of eight holes around the peg size (counted from the
//     clipped corner): which one grips the peg, which one lets it spin.
// Cut lines only (no engraving), so it reads the same in laser software and
// Cricut Design Space. Gaps and hole sizes are as drawn: the laser's cut width
// comes on top, which is what the coupon measures.
// Settings E.cogMachine / cogM / cogPeg are stored only once changed.
const COG_MACHINES = {
  laser:  { m: 4, minM: 3, gaps: [0, 0.15, 0.3], gauge: [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.4], spin: 0.2, grip: -0.1 },
  cricut: { m: 6, minM: 5, gaps: [0.3, 0.6, 0.9], gauge: [-0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1], spin: 0.4, grip: 0 }
};
const COG_TEST_N = 10;                  // teeth: the smallest cog, the hardest to cut
const COG_M_MAX = 10, COG_PEG_MIN = 2, COG_PEG_MAX = 12;
const COG_SHEET_GAP = 3;                // mm between parts

function cogCutSettings() {
  const machine = E.cogMachine === 'cricut' ? 'cricut' : 'laser', p = COG_MACHINES[machine];
  const clamp = (v, lo, hi, d) => Number.isFinite(+v) && +v > 0 ? Math.max(lo, Math.min(hi, +v)) : d;
  const peg = clamp(E.cogPeg, COG_PEG_MIN, COG_PEG_MAX, 4);
  // A big peg needs big teeth, or the axle hole eats the cog
  const m = clamp(E.cogM, Math.max(p.minM, Math.ceil(peg / 3 * 2) / 2), COG_M_MAX, Math.max(p.m, Math.ceil(peg / 3 * 2) / 2));
  return { machine, m, peg };
}

const cogCircle = (x, y, r) => {
  const N = Math.max(48, Math.ceil(r * 12)), pts = [];
  for (let i = 0; i < N; i++) { const a = i * 2 * Math.PI / N; pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]); }
  return pts;
};
const cogRect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

// The coupon as parts { name, outline, holes: [] }, in mm. Pure geometry.
function cogCoupon({ machine, m, peg }) {
  const p = COG_MACHINES[machine], G = COG_SHEET_GAP, parts = [];
  const centre = COG_TEST_N * m;                     // pitch distance of a pair
  const tip = (COG_TEST_N / 2 + COG_ADD) * m;
  // Base board: three rows of two peg holes
  const pad = peg / 2 + 6, rowH = 2 * tip + 5;
  const bw = centre + 2 * pad, bh = 2 * rowH + 2 * pad;
  const baseHoles = [];
  for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) baseHoles.push(cogCircle(G + pad + k * centre, G + pad + i * rowH, (peg + p.grip) / 2));
  parts.push({ name: 'base', outline: cogRect(G, G, bw, bh), holes: baseHoles });
  // Cogs: one pair per row. Each cog gives up half of the pair's gap
  const cell = 2 * tip + G, x0 = 2 * G + bw, side = Math.max(1.5, 0.55 * m);
  p.gaps.forEach((gap, i) => {
    for (let k = 0; k < 2; k++) {
      const x = x0 + tip + k * cell, y = G + tip + i * cell;
      const holes = [cogCircle(x, y, (peg + p.spin) / 2)];
      for (let j = 0; j <= i; j++) {
        const a = Math.PI / 2 + (j - i / 2) * 0.7;
        holes.push(cogRect(x + 2.6 * m * Math.cos(a) - side / 2, y + 2.6 * m * Math.sin(a) - side / 2, side, side));
      }
      const g = { x, y, n: COG_TEST_N, r: COG_TEST_N * m / 2, a: 0 };
      parts.push({ name: `cog-${i + 1}${'ab'[k]}`, outline: cogOutline(g, m, gap / 2, 12), holes });
    }
  });
  // Gauge strip, with the first end's corner clipped
  const step = peg + 5, gw = 8 * step + 6, gh = peg + 8, gy = G + Math.max(bh, 3 * cell - G) + G, c = 4;
  parts.push({ name: 'gauge', outline: [[G + c, gy], [G + gw, gy], [G + gw, gy + gh], [G, gy + gh], [G, gy + c]],
    holes: p.gauge.map((d, i) => cogCircle(G + 3 + step / 2 + i * step, gy + gh / 2, (peg + d) / 2)) });
  const w = Math.max(x0 + 2 * cell, 2 * G + gw), h = gy + gh + G;
  return { parts, w: +w.toFixed(2), h: +h.toFixed(2), centre };
}

function cogCouponSVG(set) {
  const cp = cogCoupon(set);
  const d = pts => 'M' + pts.map(([x, y]) => `${+x.toFixed(3)} ${+y.toFixed(3)}`).join('L') + 'Z';
  let body;
  if (set.machine === 'laser') {
    // Holes first, so a part is still held by the sheet while they are cut
    const line = (id, paths) => `<g id="${id}" fill="none" stroke="#ff0000" stroke-width="0.02">\n` +
      paths.map(s => `<path d="${s}"/>`).join('\n') + '\n</g>';
    body = line('holes', cp.parts.map(q => q.holes.map(d).join(''))) + '\n' + line('outlines', cp.parts.map(q => d(q.outline)));
  } else {
    // One filled shape per part, holes included: Design Space cuts it whole
    body = cp.parts.map(q => `<path id="${q.name}" fill="#000000" fill-rule="evenodd" d="${d(q.outline) + q.holes.map(d).join('')}"/>`).join('\n');
  }
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${cp.w}mm" height="${cp.h}mm" viewBox="0 0 ${cp.w} ${cp.h}">\n${body}\n</svg>`;
  return { svg, w: cp.w, h: cp.h, centre: cp.centre };
}

async function exportCogCoupon() {
  const set = cogCutSettings(), r = cogCouponSVG(set);
  const name = `nodelink-cog-test-${set.machine}-m${set.m}-peg${set.peg}.svg`;
  if (!(await download(new Blob([r.svg], { type: 'image/svg+xml;charset=utf-8' }), name))) return;
  setStatus(`Cog test sheet saved · ${r.w} × ${r.h} mm. Check that size in your cutting software before cutting.`, 12000);
}

function syncCogCut() {
  const $ = id => document.getElementById(id), set = cogCutSettings();
  $('ex-cog').hidden = !(S.mode === 'cogs' || S.layer.mode === 'cogs');
  $('ex-cog-machine').value = set.machine;
  $('ex-cog-m').value = set.m;
  $('ex-cog-peg').value = set.peg;
}

function bindCogCut() {
  const $ = id => document.getElementById(id);
  $('ex-cog-machine').addEventListener('change', e => { E.cogMachine = e.target.value; delete E.cogM; syncExportControls(); });
  $('ex-cog-m').addEventListener('change', e => { E.cogM = parseFloat(e.target.value); syncExportControls(); });
  $('ex-cog-peg').addEventListener('change', e => { E.cogPeg = parseFloat(e.target.value); syncExportControls(); });
  $('ex-cog-go').addEventListener('click', exportCogCoupon);
}
