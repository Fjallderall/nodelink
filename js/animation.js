// ── ANIMATION (live only, never exported) ──────────────────────────────────
// Motions combine freely:
//  draw   lines draw themselves in (op-prefix replay), hold, fade, repeat
//  drift  nodes wander on slow Lissajous paths around where you put them;
//         the pattern is re-recorded live (renderers take ≤15 ms)
//  morph  every few seconds a new seed crossfades (and draws on, with draw)
//  spin   turns the design
//  pulse  line width and brightness breathe
//  hue    colour cycle (CSS hue-rotate on the canvas: free)
// Nothing here touches S except zoom/pan in ambient mode (restored on exit).
// Used by: draw()/renderDesign (ANIM.frame), the Animate controls, Ambient.
const ANIM = {
  playing: false, ambient: false, live: false, frame: null,
  opts: { draw: true, drift: true, glitch: false, flow: false, dewroll: true, blink: false, wind: false, bloom: false, rings: false, current: false, twinkle: false, strikes: false, radar: true, life: false, sun: false, ripples: false, rpDrip: false, fuse: false, breathe: false, petals: false, seasons: false, morph: false, spin: false, pulse: false, hue: false, speed: 1, driftAmt: 1, glyphP: 3.5, dewSpd: 1, curSpd: 1, curRate: 1, twRate: 1, shoot: 1, skRate: 1, skSpd: 1, lfSpd: 1, sunSpd: 1, rpSpd: 1, brSpd: 1, fuSpd: 1, ptRate: 1, ssSpd: 1, spSpd: 1 },
  opts2: {},                      // Layer 2's own values for the per-layer options (ANIM_L_KEYS); a key missing here follows opts (Both)
  clk2: { tw: 0, lf: 0, sun: 0, rp: 0, br: 0, fu: 0 }, brAmp2: 0,   // Layer 2's effect clocks and Breathing fade (Layer 1's are the fields above)
  frozen: false, frozenKey: '',   // paused: the last frame stays on screen until the design changes
  exporting: false,               // rendering the paused frame for an export (no blit cache)
  twTime: 0,                      // Twinkle clock (animation time × twinkle rate)
  lfTime: 0,                      // Life clock (animation time × life speed)
  sunTime: 0,                     // Sunlight clock (animation time × sun speed)
  fuTime: 0,                      // Fuse clock (animation time × fuse speed), 0 at every fresh start
  rpTime: 0,                      // Ripples clock (animation time × ripple speed), 0 at every fresh start
  spTime: 0,                      // Spin clock (animation time × spin speed)
  ssTime: 0,                      // Seasons clock (animation time × season speed; restarts at Play)
  brTime: 0, brAmp: 0,            // Breathing clock (× breath speed) and its fade in/out (0–1, BR_FADE s)
  dewTime: 0,                     // rolling dew clock (animation time × dew speed)
  blinkTime: 0,                   // blink clock: real seconds while playing (not scaled by Speed)
  pointer: null, gazeTarget: null, gaze: null,   // Blink: pointer over the canvas (fractions), in page coordinates, smoothed
  fpsN: 0, fpsAt: 0, fpsLow: 0, fpsOk: 0, tipsOff: false,   // frame rate per second; tips after 2 s under FPS_LOW
  time: 0, last: 0, raf: 0,
  keyRecAt: 0, keyMs: 0, keyMeasure: 0, keyWorst: 0,   // design-change re-records: when, their smoothed cost (ms), frames left to measure; see animTick
  cur: null, curKey: '', prev: null, fadeAt: 0, fadeDur: 1, prevKey: false, prevMorph: false, keyAt: 0, seedOff: 0, cycleAt: 0, nextMorph: 0, recAt: 0,
  snapshot: null, ambView: null, uiTimer: 0,
  trail: [], curBase: null, prevBase: null, curBase2: null, prevBase2: null, recMs: 0,
  dw: []   // per-node drift weight: 0 while dragged, eases back to 1 after
  , recEMA: 0, recMode: '',   // how long a recording takes (ms, smoothed) for the current mode
  res: 1, frameEMA: 0, resAt: 0, resTry: null, resFloor: 0  // render scale while playing, smoothed real frame interval; last drop being judged; lowest scale that still helped
  , drawHeavy: false, warpSlow: 0, warpWarm: 0  // bent (warp) frames take too long to draw: drift uses keyframes
  , symKey: ''   // symmetry settings last seen by animStep: a change judges live drift afresh (driftRetry)
  , driftNote: ''   // text of the panel note that says Drift fell back to keyframes (driftNoteUpdate)
  , clock: null, hueFilter: '', hueK: 1, ringLoop: null, rdPeriod: null   // fixed time (ms) while a loop video renders (animNow); Colour cycle's CSS filter for this frame and its rate factor (loop video); ringLoop: whole ring turns while a loop renders (ringSpeed)
};
// The animation's own clock: real time, or the frame time while a loop video
// renders, so every measured cost is 0 there and no slow-device fallback starts
function animNow() { return ANIM.clock != null ? ANIM.clock : performance.now(); }
// Drift on a jumpy mode bends every recording point by point, per symmetry
// copy, every frame. A dense design (foam at density 7, 8-fold mirrored = 16
// copies) took ~250 ms+ per frame that way, while recording it took ~35 ms, so
// the recording-based checks never noticed. When two bent frames in a row
// take over WARP_DRAW_MAX ms to draw (or one over twice that), drift switches
// to keyframes that are rasterised once and blitted (as ANIM.heavy does).
const WARP_DRAW_MAX = 45;
const WARP_WARM = 4;   // frames at the start of a run, and after a design change, left out of that measurement
// Adaptive cost (phones): a smooth mode whose recordings take over REC_SLOW ms
// is bent between recordings like the jumpy modes; over REC_HEAVY ms, drift
// takes rare keyframes instead of re-routing live (a recording blocks a frame)
const REC_SLOW = 18, REC_HEAVY = 70;
// Render scale while playing: drops when frames come slower than RES_LOW ms
// apart (fill-rate bound on HiDPI phones), comes back below RES_HIGH ms
const RES_LOW = 40, RES_HIGH = 22, RES_MIN = 0.5, RES_GAIN = 0.88;   // ms per frame: lower / raise resolution; lowest scale; a drop must cut frame time to 88% to stay
const ANIM_DRAW = 4, ANIM_HOLD = 3, ANIM_MORPH = 9, ANIM_XFADE = 1.6;
// Draw on, looping (no Morph, no Flow): per node. Each node's part draws out
// from it (NODE_DRAW s), holds, draws back into the node, rests, and again.
// The order is random: the nodes start in a shuffled order, and every phase
// of every cycle takes its own time (NODE_VAR: × min–max of the base), so the
// nodes drift apart and the sequence never settles into a round. A node only
// draws back while another node is fully drawn (holding), so the picture is
// never empty (with 2+ nodes). nodeDrawStep keeps the state (ANIM.nd).
const NODE_DRAW = 3, NODE_HOLD = 2.5, NODE_BACK = 2.5, NODE_REST = 0.5;
const NODE_VAR = { draw: [0.6, 1.5], hold: [0.2, 3], back: [0.6, 1.5], rest: [0.4, 6] };
const NODE_PH = ['draw', 'hold', 'back', 'rest'], NODE_BASE = { draw: NODE_DRAW, hold: NODE_HOLD, back: NODE_BACK, rest: NODE_REST };
const nodeDur = ph => NODE_BASE[ph] * (NODE_VAR[ph][0] + Math.random() * (NODE_VAR[ph][1] - NODE_VAR[ph][0]));
// Progress per node (0–1) at draw-on time ct. Restarts (new shuffle) when
// the loop restarts (cycleAt), the node count changes or time runs back.
function nodeDrawStep(n, ct) {
  let D = ANIM.nd;
  if (!D || D.at !== ANIM.cycleAt || D.n !== n || ct < D.ct) {
    const cyc = NODE_DRAW + NODE_HOLD + NODE_BACK + NODE_REST, st = cyc / Math.max(1, n);
    const order = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const N = new Array(n);
    // the first starts at once, the others staggered (each gap 0.5–1.5 × cycle / n)
    let w = 0;
    order.forEach((i, k) => { if (k) w += st * (0.5 + Math.random()); N[i] = { ph: 'wait', e: 0, d: w }; });
    D = ANIM.nd = { at: ANIM.cycleAt, n, ct: 0, N };
  }
  let dt = Math.max(0, ct - D.ct);
  D.ct = ct;
  const N = D.N;
  let holding = N.filter(q => q.ph === 'hold').length;
  for (let guard = 0; dt > 0 && guard < 1000; guard++) {
    // advance to the next phase end (all nodes), so long frames stay in order
    let step = dt;
    N.forEach(q => { if (!(q.ph === 'hold' && q.stuck)) step = Math.min(step, Math.max(0, q.d - q.e)); });
    step = Math.max(step, 1e-6);
    N.forEach(q => { q.e += step; });
    dt -= step;
    N.forEach(q => {
      if (q.e < q.d - 1e-9) return;
      if (q.ph === 'hold' && n > 1 && holding <= 1) { q.stuck = true; return; }   // the last one fully drawn waits
      if (q.ph === 'hold') holding--;
      q.stuck = false;
      const ph = q.ph === 'wait' ? 'draw' : NODE_PH[(NODE_PH.indexOf(q.ph) + 1) % 4];
      if (ph === 'hold') holding++;
      q.ph = ph; q.e = 0; q.d = nodeDur(ph);
    });
    // a stuck node goes as soon as another is holding again
    N.forEach(q => { if (q.stuck && holding > 1) { q.stuck = false; q.ph = 'back'; q.e = 0; q.d = nodeDur('back'); holding--; } });
    if (N.every(q => q.ph === 'hold' && q.stuck)) break;
  }
  const ease = u => u * u * (3 - 2 * u), np = new Float64Array(n);
  N.forEach((q, i) => {
    const u = Math.min(1, q.e / q.d);
    np[i] = q.ph === 'draw' ? ease(u) : q.ph === 'hold' ? 1 : q.ph === 'back' ? 1 - ease(u) : 0;
  });
  return np;
}
// Keyframe crossfade: old 1 − e, new e. The two are added together before they
// go on the picture (drawDissolve, compose.js), so where both have ink it stays
// solid. Measured on PCB/foam Flow: a 1.6 overlap made the brightness pulse
// ~11× more than this.
const XF_K = 1;
// Modes whose layout jumps when a node moves a little (PCB re-routes, foam
// re-packs): drift doesn't redraw every frame for these, it takes a new
// keyframe every DRIFT_KEY seconds and crossfades to it over DRIFT_XFADE
const DRIFT_JUMPY = ['pcb', 'foam', 'lightning', 'vine'], DRIFT_KEY = 7, DRIFT_XFADE = 3.5;
// Jumpy modes whose re-routing reads as noise rather than life (Vines: shoots,
// leaves and flowers would jump about): Drift records them once and only bends
// that recording with the nodes, so the plant sways instead of regrowing
const DRIFT_BEND = ['vine'];
const WIND_MODES = ['vine', 'spiderweb'];   // modes the Wind option bends
function driftBendOnly() {
  const js = [animDrifts(0) && S.mode, animDrifts(1) && S.layer && S.layer.mode].filter(m => m && DRIFT_JUMPY.includes(m));
  return js.length > 0 && js.every(m => DRIFT_BEND.includes(m));
}
// Slow smooth modes: a keyframe every recording-ms × SLOW_KEY_K seconds
// (a 60 ms recording → 1.8 s), within these bounds; each crossfades over the whole gap
const SLOW_KEY_K = 0.03, SLOW_KEY_MIN = 1.6, SLOW_KEY_MAX = 5;
// Drift on a jumpy mode re-routes live like dragging: a fresh recording every
// DRIFT_REC ms, bent along with the nodes in between; older recordings fade
// out over DRIFT_TRAIL s so the re-routing shimmers instead of flickering
// The interval stretches with how long a recording takes (PCB ~40 ms → ~5×/s),
// and the trail with it (~2.5 recordings deep).
const DRIFT_REC = 83, DRIFT_TRAIL = 2.5;
// Flow: jumpy modes take a keyframe every FLOW_KEY s and crossfade over the
// whole interval (always dissolving); a morph fades the new seed in over FLOW_MORPH
const FLOW_KEY = 3.2, FLOW_MORPH = 5;
// Live drift re-records come at least DRIFT_REC ms apart, stretched to
// DRIFT_REC_K × the smoothed recording time, at most DRIFT_REC_MAX ms
const DRIFT_REC_K = 5, DRIFT_REC_MAX = 400;
function driftRecGap() { return Math.max(DRIFT_REC, Math.min(DRIFT_REC_MAX, ANIM.recMs * DRIFT_REC_K)); }
const TRAIL_ALPHA = 0.55;       // older drift recordings start this faint and fade out
// Smooth modes (and Glitch, rolling dew) re-record live at most every
// LIVE_REC_MIN ms (~30×/s), or LIVE_REC_K × a recording on slower devices
const LIVE_REC_MIN = 33, LIVE_REC_K = 3;
const KEY_HOLD_K = 3;           // a design-change re-record waits this × its cost (≤ KEY_HOLD_MAX)
const DT_MAX = 0.1;             // s: longest step per frame (a stalled tab doesn't jump ahead)
const FRAME_MS = 1000 / 60;     // a normal frame, subtracted from re-record costs
const GAZE_LAG = 0.12;          // s: how far the eyes lag behind the pointer
const DRAG_EASE = 1.5;          // s: a let-go node eases back into its drift
const MORPH_SEED_STEP = 7717;   // seed step per Morph (a prime, so seeds don't repeat soon)
const DRIFT_AMP = 46;           // world units: drift swing at Drift amount 1
const DRIFT_FREQ = 1.6;         // speeds up every node's two drift sines
const DRIFT_PULL = 1.2;         // Tiling: how strongly a drifting node's shape reach swells and shrinks (log weight)
const PULSE_RATE = 1.6, PULSE_WIDTH = 0.9;   // rad/s; extra line width at the pulse peak
const SPIN_RATE = 0.12;         // rad/s
const HUE_RATE = 24;            // degrees/s of Colour cycle

// Where the node markers are drawn: drifting along while playing
function shownNodes() { return ((ANIM.playing || ANIM.frozen) && ANIM.hpos && ANIM.hpos.length === S.nodes.length) ? ANIM.hpos : S.nodes; }

// Whether a layer's nodes wander: its own Drift, Glitch or Flow
// (never Cogs: moving a node would rearrange the whole train instead of bending it)
function animDrifts(li) { const o = li ? animO2() : ANIM.opts; return !!(o.drift || o.glitch || o.flow) && (li ? S.layer.mode : S.mode) !== 'cogs'; }
// Choosing Cogs ticks Turning rings / cogs, so Animate turns them straight away
function cogsTurnOn(mode, li) {
  if (mode !== 'cogs') return;
  ANIM.opts.rings = true;
  if (li && 'rings' in ANIM.opts2) ANIM.opts2.rings = true;
}
// Glitch / Flow on either layer: the live re-record and the keyframes are shared (the two exclude each other)
function animGlitch() { return !!(ANIM.opts.glitch || animO2().glitch); }
function animFlow() { return !!(ANIM.opts.flow || animO2().flow); }
// Rolling dew runs on a layer that is a Spiderweb with dew
function dewOn(li) {
  const ol = li ? animO2() : ANIM.opts;
  return !!(ol.dewroll && (li ? S.layer.mode === 'spiderweb' && (S.layer.dew !== undefined ? S.layer.dew : S.dew) > 0 : S.mode === 'spiderweb' && S.dew > 0));
}
// Layer 2's nodes: the same array as Layer 1's unless only one of them drifts
function animNodes2(t, n1) { return animDrifts(1) === animDrifts(0) ? n1 : animNodes(t, 1); }
function animNodes(t, li = 0) {
  if (!animDrifts(li)) return S.nodes;
  const amp = DRIFT_AMP * ANIM.opts.driftAmt;
  const swell = ANIM.opts.drift || animO2().drift ? DRIFT_PULL * ANIM.opts.driftAmt : 0;
  return S.nodes.map((n, i) => {
    const w = ANIM.dw[i] ?? 1;
    if (w <= 0) return n;
    const ws = w * w * (3 - 2 * w);
    const a = (0.23 + 0.11 * Math.sin(i * 2.1)) * DRIFT_FREQ, b = (0.19 + 0.09 * Math.cos(i * 1.7)) * DRIFT_FREQ;
    const pull = swell && ws * swell * Math.sin(t * (0.31 + 0.07 * Math.cos(i * 2.3)) * DRIFT_FREQ + i * 2.4);
    return { ...n, pull, x: n.x + ws * amp * Math.sin(t * a + i * 1.3), y: n.y + ws * amp * Math.sin(t * b + i * 2.9 + 1) };
  });
}

// Records a design variant without touching the user's state
function animRecord(nodes, seed, t = null, nodes2 = nodes) {
  const keep = [S.nodes, S.seed, S.layer.seed];
  S.nodes = nodes; S.seed = seed;
  // A Layer 2 with its own seed moves on by the same step (morph)
  if (keep[2] !== undefined) S.layer.seed = (keep[2] + (seed - keep[1] + 1000000) % 1000000) % 1000000;
  const o = ANIM.opts, o2 = animO2(), moving = ANIM.playing && (animDrifts(0) || animDrifts(1));
  const live = {
    ...REC_STILL, dewT: dewOn(0) ? t : null, dewT2: dewOn(1) ? t : null, nodesL: nodes2 !== nodes ? nodes2 : null,   // Layer 2's own node positions (Drift on one layer only)
    bloomT: ANIM.playing && o.bloom ? ANIM.time : null, bloomT2: ANIM.playing && o2.bloom ? ANIM.time : null,
    oilT: ANIM.playing && o.fuse && modeOn(['oil'], 0) ? ANIM.fuTime : null,
    oilT2: ANIM.playing && o2.fuse && modeOn(['oil'], 1) ? ANIM.clk2.fu : null,
    seasonT: ANIM.playing && o.seasons ? ANIM.ssTime / SEASON_S : null, seasonT2: ANIM.playing && o2.seasons ? ANIM.ssTime / SEASON_S : null,
    glyphP: o.glyphP, glyphT: moving && o.glyphP > 0 ? ANIM.time : null,
    chaosBase: moving && nodes !== keep[0] ? keep[0] : null
  };
  const r0 = animNow();
  try { return recordDL(live); } finally {
    // Smoothed recording cost for the current mode (both layers)
    const rm = animNow() - r0, mk = S.mode + '|' + (S.layer && S.layer.mode);
    // (the first recording includes warm-up, so it counts for less)
    if (ANIM.recMode !== mk) { ANIM.recMode = mk; ANIM.recEMA = Math.min(rm, REC_HEAVY / 2); ANIM.drawHeavy = false; ANIM.warpSlow = 0; }
    else ANIM.recEMA = ANIM.recEMA * 0.7 + rm * 0.3;
    // With some hysteresis, so a mode near a threshold doesn't flip back and forth
    const e = ANIM.recEMA;
    ANIM.slow = e > REC_SLOW || (ANIM.slow && e > REC_SLOW * 0.6);
    ANIM.heavy = e > REC_HEAVY || (ANIM.heavy && e > REC_HEAVY * 0.6);
    [S.nodes, S.seed] = keep; if (keep[2] !== undefined) S.layer.seed = keep[2]; }
}

// One animation frame (requestAnimationFrame; now in ms): measures the
// device, steps the animation (animStep), then draws.
function animTick(now) {
  ANIM.raf = 0;
  if (!ANIM.playing) return;
  const gap = now - (ANIM.last || now);
  adaptRes(gap, now);
  countFps(now);
  // Cost of a design-change re-record: the slower of the two frame gaps after
  // it, less a normal frame. Most of it is the browser rasterising the new
  // recording into the item cache, which happens on the second frame (see
  // ITEM_SEEN) and which our own timers don't see.
  if (ANIM.keyMeasure > 0 && gap > 0) {
    ANIM.keyWorst = Math.max(ANIM.keyWorst, gap);
    if (--ANIM.keyMeasure === 0) {
      const cost = Math.max(0, ANIM.keyWorst - FRAME_MS);
      ANIM.keyMs = ANIM.keyMs ? ANIM.keyMs * 0.6 + cost * 0.4 : cost;
    }
  }
  const { warp, windOn, br } = animStep(now);
  itemCacheFrame();
  const d0 = performance.now();
  draw();
  if (ANIM.warpWarm > 0) ANIM.warpWarm--;        // the first frames of a run are slow anyway (cold caches)
  else if (warp || windOn || br != null) {
    const dm = performance.now() - d0;
    ANIM.warpSlow = dm > WARP_DRAW_MAX ? ANIM.warpSlow + (dm > WARP_DRAW_MAX * 2 ? 2 : 1) : 0;
    // Switch, and record afresh at the current drift position (the bent
    // recording would otherwise snap back to where it was recorded)
    if (ANIM.warpSlow >= 2) { ANIM.drawHeavy = true; ANIM.trail = []; ANIM.curKey = ''; }
  }
  driftNoteUpdate();
  if (!ANIM.ambient) renderNodeDOM(ANIM.hpos);
  ANIM.raf = requestAnimationFrame(animTick);
}
// Drift on a jumpy mode that has given up re-routing live (the design is too
// heavy to bend or record every frame: drawHeavy / heavy) falls back to a new
// keyframe every DRIFT_KEY s. The panel says so for as long as that lasts,
// whatever the frame rate, and says what would bring live drift back.
function driftNoteText() {
  const o = ANIM.opts, o2 = animO2();
  if (!(o.drift || o2.drift) || animFlow() || animGlitch() || !(ANIM.drawHeavy || ANIM.heavy)) return '';
  const modes = [o.drift && S.mode, o2.drift && S.layer && S.layer.mode].filter(m => m && DRIFT_JUMPY.includes(m) && !DRIFT_BEND.includes(m));
  if (!modes.length) return '';
  const n = symCopies().length, l2 = S.layer && S.layer.mode && S.layer.mode !== 'none';
  const help = n >= 6 ? `<b>Symmetry</b> draws the design ${n} times${S.sym.mirror ? ' (Mirror doubles it)' : ''}: fewer copies is the biggest saving.`
    : l2 ? 'Turning off Layer 2 or a lower Density helps.' : 'A lower Density helps.';
  return `<b>Drift</b> can't re-route ${[...new Set(modes)].map(MODE_NAME).join(' and ')} live: this design is too heavy to redraw every frame, so it only dissolves into a new layout every ${DRIFT_KEY} s. ${help} <b>Flow</b> is the calmer choice here. <button type="button" class="an-retry" id="an-retry">Try live Drift again</button>`;
}
// Live drift is judged afresh: after a change of symmetry (it is not in the
// display-list key, so the design-change reset in animStep never sees it) and
// on the panel's button. A design that is still too heavy falls back again
// after two slow frames and the note comes back.
function driftRetry() {
  ANIM.drawHeavy = false; ANIM.warpSlow = 0; ANIM.warpWarm = Math.max(ANIM.warpWarm, WARP_WARM);
  ANIM.heavy = false; ANIM.recEMA = Math.min(ANIM.recEMA, REC_HEAVY / 2);
  ANIM.curKey = '';                              // record afresh at the current drift position
}
function driftNoteUpdate() {
  const t = driftNoteText();
  if (t === ANIM.driftNote) return;
  ANIM.driftNote = t;
  const el = document.getElementById('an-drift-note');
  el.innerHTML = t;
  el.classList.toggle('hidden', !t);
}

// The animation itself, one frame at time now (ms): moves the clocks and the
// nodes, re-records what changed and builds ANIM.frame and ANIM.hueFilter.
// Draws nothing, so the loop video (js/loop-video.js) steps it on its own
// fixed clock. Returns what animTick needs to judge the draw cost.
function animStep(now) {
  const o = ANIM.opts;
  const gap = now - (ANIM.last || now);
  const dt = Math.min(DT_MAX, gap / 1000) * o.speed;
  ANIM.last = now;
  const t = (ANIM.time += dt);
  animClocks(o, gap, dt);
  animMorph(o, t);
  const rec = animRerecord(o, t, now);
  const its = animItems(o, t, now, rec.warp);
  const wind = animWind(o, t, its.items);
  const br = animFrame(o, t, its, wind);
  return { warp: rec.warp, windOn: wind.m || wind.l, br };
}

// The effect clocks, Breathing's fade, the blink clock, the gaze, the eased
// drag weights
function animClocks(o, gap, dt) {
  ANIM.dewTime += dt * o.dewSpd;
  ANIM.twTime += dt * o.twRate;
  ANIM.lfTime += dt * o.lfSpd;
  ANIM.sunTime += dt * o.sunSpd;
  ANIM.rpTime += dt * o.rpSpd;
  ANIM.fuTime += dt * o.fuSpd;
  ANIM.spTime += dt * o.spSpd;
  if (o.seasons || animO2().seasons) ANIM.ssTime += dt * o.ssSpd;
  ANIM.brTime += dt * o.brSpd;
  const on = o.breathe && modeOn(BREATHE_MODES, 0) && !ANIM.drawHeavy;
  ANIM.brAmp = Math.max(0, Math.min(1, ANIM.brAmp + (on ? 1 : -1) * dt / BR_FADE));
  // Layer 2's clocks run at its own speeds (the same as Layer 1's unless they differ)
  const o2 = animO2(), c2 = ANIM.clk2;
  c2.tw += dt * o2.twRate; c2.lf += dt * o2.lfSpd; c2.sun += dt * o2.sunSpd; c2.rp += dt * o2.rpSpd; c2.br += dt * o2.brSpd; c2.fu += dt * o2.fuSpd;
  const on2 = o2.breathe && modeOn(BREATHE_MODES, 1) && !ANIM.drawHeavy;
  ANIM.brAmp2 = Math.max(0, Math.min(1, ANIM.brAmp2 + (on2 ? 1 : -1) * dt / BR_FADE));
  if (gap > 0) ANIM.blinkTime += Math.min(DT_MAX, gap / 1000);
  // The eyes follow the pointer with a little lag (GAZE_LAG)
  if (ANIM.gazeTarget) {
    const g = ANIM.gaze, f = 1 - Math.exp(-Math.min(DT_MAX, gap / 1000) / GAZE_LAG);
    ANIM.gaze = g ? { x: g.x + (ANIM.gazeTarget.x - g.x) * f, y: g.y + (ANIM.gazeTarget.y - g.y) * f } : { ...ANIM.gazeTarget };
  }
  // A dragged node holds still under the pointer; afterwards its drift eases
  // back in over DRAG_EASE s (real time), so it doesn't jump away when let go
  if (ANIM.dw.length !== S.nodes.length) ANIM.dw = S.nodes.map(() => 1);
  ANIM.dw.forEach((w, i) => { if (S.draggingNode !== i && w < 1) ANIM.dw[i] = Math.min(1, w + dt / o.speed / DRAG_EASE); });
}

// True when the main mode or Layer 2's mode is in the list (li 0: only the
// main mode, 1: only Layer 2's)
function modeOn(list, li) {
  return (li !== 1 && list.includes(S.mode)) || (li !== 0 && list.includes(S.layer.mode));
}
// Layer 2's options: Layer 1's (ANIM.opts) with its own values over them
function animO2() { return { ...ANIM.opts, ...ANIM.opts2 }; }
// Draw on is on for at least one layer (the draw-on clock and its timing are shared)
function animAnyDraw() { return ANIM.opts.draw || animO2().draw; }

// Morph: next seed, old design fades out under the new one
// With Flow the new seed fades in softly instead (draw-on progress kept)
// With Flow a keyframe crossfade is nearly always running; a morph waits for
// it to finish (≤ FLOW_KEY s), else the half-faded keyframe drops out (pop)
function animMorph(o, t) {
  if (!o.morph || t < ANIM.nextMorph || (animFlow() && ANIM.prev && t - ANIM.fadeAt < ANIM.fadeDur)) return;
  if (ANIM.cur) {
    ANIM.prev = ANIM.cur; ANIM.prevBase = ANIM.curBase; ANIM.prevBase2 = ANIM.curBase2; ANIM.fadeAt = t; ANIM.prevMorph = true;
    if (animFlow()) { ANIM.fadeDur = FLOW_MORPH; ANIM.prevKey = true; }
    else { ANIM.fadeDur = animAnyDraw() ? ANIM_DRAW : ANIM_XFADE; ANIM.prevKey = false; }
  }
  ANIM.seedOff++;
  if (!animFlow()) ANIM.cycleAt = t;
  ANIM.nextMorph = t + ANIM_MORPH;
  ANIM.curKey = '';
}

// Whether every drifting layer changes shape continuously (Tiling): a keyframe
// dissolve then shows doubled edges, so being merely slow keeps it live and
// only ANIM.heavy takes keyframes
function driftContinuous() {
  const m = [animDrifts(0) && S.mode, animDrifts(1) && S.layer && S.layer.mode].filter(x => x && x !== 'none');
  return m.length > 0 && m.every(x => x === 'tiling');
}

// (Re)record when the design or the drift moved: smooth modes at most
// ~30×/s, jumpy modes as slow keyframes that crossfade. Returns { warp }.
function animRerecord(o, t, now) {
  const seed = (S.seed + ANIM.seedOff * MORPH_SEED_STEP) % 1000000;
  const key = getDisplayList() && DL.key + '|' + seed;
  // Flow never redraws live: every mode takes keyframes and dissolves between
  // them (live re-layout shimmers in arcane, stained, spiderweb, nebula, and
  // constellation links pop). Rolling dew still moves on the keyframe's nodes.
  const aFlow = animFlow(), aGlitch = animGlitch();
  const flowKF = aFlow && !aGlitch;
  // Drift per layer: a layer that does not drift stays at the base nodes and is not bent
  const dr1 = animDrifts(0), dr2 = animDrifts(1), anyDrift = !!(o.drift || animO2().drift);
  const jumpyMode = (dr1 && modeOn(DRIFT_JUMPY, 0)) || (dr2 && modeOn(DRIFT_JUMPY, 1));
  const recNodes = () => { const n1 = animNodes(t); return [n1, animNodes2(t, n1)]; };
  const slow = ANIM.slow && (ANIM.heavy || !driftContinuous());
  const jumpy = flowKF || jumpyMode || slow;
  // Bloom: the vine's flowers move, so the recording is redone live (its layout stays)
  const o2 = animO2();
  const bloomLive = ((o.bloom || o.seasons) && modeOn(['vine'], 0)) || ((o2.bloom || o2.seasons) && modeOn(['vine'], 1)) || (o.fuse && modeOn(['oil'], 0)) || (o2.fuse && modeOn(['oil'], 1));
  const dewT = dewOn(0) || dewOn(1) ? ANIM.dewTime : null;
  // Drift on a jumpy mode (no Flow, no Glitch): re-routed live, bent by the warp
  // (a mode that is only slow, not jumpy, takes cheap cached keyframes instead:
  // bending its many recordings every frame costs more than it saves)
  const symKey = JSON.stringify(S.sym);
  if (ANIM.symKey !== symKey) { if (ANIM.symKey !== '') driftRetry(); ANIM.symKey = symKey; }
  const warp = jumpyMode && anyDrift && !aFlow && !aGlitch && !ANIM.heavy && !ANIM.drawHeavy;
  if (!warp) ANIM.trail = [];
  // A smooth mode that is only slow on this device (nebula, microscope on a
  // phone): drift takes keyframes as often as the device allows and is always
  // dissolving into the next one, so it reads as slow movement rather than a
  // still that changes every few seconds
  const slowOnly = slow && !jumpyMode && !flowKF && anyDrift;
  const slowKey = Math.max(SLOW_KEY_MIN, Math.min(SLOW_KEY_MAX, ANIM.recEMA * SLOW_KEY_K));
  // A design change (a slider being dragged) re-records the whole design, and
  // the new recording has no cached copies yet. On a dense design that is a
  // long frame per slider step. So after one such re-record the next waits
  // KEY_HOLD_K × as long as one costs (≤ KEY_HOLD_MAX ms), keeping re-records to about
  // a quarter of the time; meanwhile the old recording keeps playing.
  // A forced re-record (curKey '') never waits.
  const hold = key !== ANIM.curKey && ANIM.curKey !== '' && ANIM.cur &&
    now - ANIM.keyRecAt < Math.min(KEY_HOLD_MAX, ANIM.keyMs * KEY_HOLD_K);
  if (hold) { /* keep the current recording this frame */ }
  else if (key !== ANIM.curKey) {
    // A real design change (not a forced re-record: curKey '' after a morph or
    // after drift gave up): the cost is judged afresh. The new recording's
    // first frames are slow anyway (nothing cached yet), so they don't count,
    // and a design that got lighter gets live drift back (drawHeavy would
    // otherwise stay on until the mode changed)
    if (ANIM.curKey !== '') {
      ANIM.drawHeavy = false; ANIM.warpSlow = 0; ANIM.warpWarm = Math.max(ANIM.warpWarm, WARP_WARM);
      // Recording cost too: while heavy, records are too rare to bring the
      // average down, so Drift would stay on keyframes long after the change
      ANIM.slow = false; ANIM.heavy = false; ANIM.recMode = '';
    }
    [ANIM.curBase, ANIM.curBase2] = recNodes();
    ANIM.cur = animRecord(ANIM.curBase, seed, dewT, ANIM.curBase2);
    ANIM.keyRecAt = now; ANIM.keyMeasure = 2; ANIM.keyWorst = 0;   // measure the next 2 frame gaps
    ANIM.curKey = key; ANIM.recAt = now; ANIM.keyAt = t; ANIM.trail = [];
    ANIM.recMs = 0;
  } else if (warp && !driftBendOnly() && now - ANIM.recAt > driftRecGap()) {
    ANIM.trail.push({ dl: ANIM.cur, base: ANIM.curBase, base2: ANIM.curBase2, at: now });
    [ANIM.curBase, ANIM.curBase2] = recNodes();
    const r0 = animNow();
    ANIM.cur = animRecord(ANIM.curBase, seed, dewT, ANIM.curBase2);
    const rm = animNow() - r0;
    ANIM.recMs = ANIM.recMs ? ANIM.recMs * 0.7 + rm * 0.3 : rm;
    ANIM.recAt = animNow();
  } else if ((aGlitch || ((anyDrift || aFlow) && !jumpy) || dewT !== null || bloomLive) && now - ANIM.recAt > Math.max(LIVE_REC_MIN, ANIM.recEMA * LIVE_REC_K) &&
             !(flowKF && t - ANIM.keyAt > FLOW_KEY)) {
    // (a bent-only drift re-records at its base: the warp moves it)
    const [n1, n2] = flowKF || (jumpy && !aGlitch && (!warp || driftBendOnly())) ? [ANIM.curBase, ANIM.curBase2] : recNodes();
    ANIM.cur = animRecord(n1, seed, dewT, n2);
    ANIM.recAt = now;
  } else if (jumpy && !aGlitch && !warp && (aFlow || anyDrift) &&
             (aFlow ? t - ANIM.keyAt > FLOW_KEY && !(ANIM.prev && ANIM.prevMorph)
              : slowOnly ? t - ANIM.keyAt > slowKey && !(ANIM.prev && ANIM.prevMorph)
              : !ANIM.prev && t - ANIM.keyAt > DRIFT_KEY)) {
    // Flow: a keyframe may replace a finished or keyframe crossfade, never a running morph fade
    ANIM.prev = ANIM.cur; ANIM.prevBase = ANIM.curBase; ANIM.prevBase2 = ANIM.curBase2; ANIM.fadeAt = t; ANIM.prevKey = true; ANIM.prevMorph = false;
    ANIM.fadeDur = aFlow ? FLOW_KEY : slowOnly ? slowKey : DRIFT_XFADE;
    [ANIM.curBase, ANIM.curBase2] = recNodes();
    ANIM.cur = animRecord(ANIM.curBase, seed, dewT, ANIM.curBase2);
    ANIM.recAt = now; ANIM.keyAt = t;
  }
  return { warp };
}

// The recordings to draw this frame, back to front: the fading previous one,
// the drift trail (bent from where each was recorded) and the current one.
// Draw on: with Morph (restarted per seed) or Flow the whole design draws in
// once; otherwise it loops per node (np: progress per node, NODE_DRAW).
// Returns { items, np, pulse }.
function animItems(o, t, now, warp) {
  const o2 = animO2();
  let prog = 1, np = null;
  if (o.draw || o2.draw) {
    const ct = t - ANIM.cycleAt;
    if (o.morph || animFlow()) { const u = Math.min(1, ct / ANIM_DRAW); prog = u * u * (3 - 2 * u); }
    else {
      np = nodeDrawStep(S.nodes.length, ct);
      prog = 0;                                              // drawing (per node)
    }
  }
  const items = [];
  // One item per recording; each layer reads its own alpha and draw-on progress
  // (a layer without Draw on shows the design complete, one without Pulse does not dim)
  const mk = (dl, a1, a2, p, extra) => ({ dl, alpha: a1, alpha2: a2, prog: o.draw ? p : 1, prog2: o2.draw ? p : 1, ...extra });
  // Crossfade out the previous design (morph, or a drift keyframe). A drift
  // keyframe also fades the new one in and keeps the draw-on progress.
  let curIn = 1, curIn2 = 1, keyFade = false;
  // A keyframe crossfade only dissolves the layers that move; one that stays still is drawn from the new recording
  const dr1k = animDrifts(0), dr2k = animDrifts(1);
  if (ANIM.prev) {
    const f = (t - ANIM.fadeAt) / ANIM.fadeDur;
    if (f >= 1) { ANIM.prev = null; ANIM.prevMorph = false; }
    else if (ANIM.prevKey) {
      const e = f * f * (3 - 2 * f);
      keyFade = true;
      curIn = Math.min(1, e * XF_K);
      const pa = Math.min(1, (1 - e) * XF_K), still = !ANIM.prevMorph;
      curIn2 = still && !dr2k ? 1 : curIn;
      if (still && !dr1k) curIn = 1;
      items.push(mk(ANIM.prev, still && !dr1k ? 0 : pa, still && !dr2k ? 0 : pa, prog, { key: true }));
    } else items.push(mk(ANIM.prev, 1 - f, 1 - f, 1));
  }
  const pulse = o.pulse || o2.pulse ? 0.5 + 0.5 * Math.sin(t * PULSE_RATE) : 0;
  const curA = curIn * (o.pulse ? 0.7 + 0.3 * pulse : 1);   // dims to 70% at the trough
  const curA2 = curIn2 * (o2.pulse ? 0.7 + 0.3 * pulse : 1);
  if (!warp) { items.push(mk(ANIM.cur, curA, curA2, prog, { key: keyFade })); return { items, np, pulse }; }
  // Older recordings dissolve away underneath, each bent from where it was recorded
  const nowN = animNodes(t), nowN2 = animNodes2(t, nowN), dr1 = animDrifts(0), dr2 = animDrifts(1);
  // Each layer is bent only if it drifts; alike layers share one warp
  const wps = (b, b2) => { const a = dr1 ? warpOffset(b || S.nodes, nowN) : null; return { warp: a, warp2: !dr2 ? null : dr1 && b2 === b && nowN2 === nowN ? a : warpOffset(b2 || S.nodes, nowN2) }; };
  if (items.length) Object.assign(items[0], wps(ANIM.prevBase, ANIM.prevBase2));
  const life = DRIFT_TRAIL * driftRecGap();
  ANIM.trail = ANIM.trail.filter(tr => now - tr.at < life);
  ANIM.trail.forEach(tr => {
    const f = 1 - (now - tr.at) / life;
    items.push(mk(tr.dl, dr1 ? curA * TRAIL_ALPHA * f * f : 0, dr2 ? curA2 * TRAIL_ALPHA * f * f : 0, prog, wps(tr.base, tr.base2)));
  });
  items.push(mk(ANIM.cur, curA, curA2, prog, wps(ANIM.curBase, ANIM.curBase2)));
  return { items, np, pulse };
}

// Wind: bends the vine and web layers of every item (each from the nodes it
// was recorded at), per layer. Returns { m, l }: whether Wind is on for the
// main design and for Layer 2.
function animWind(o, t, items) {
  const o2 = animO2(), m = !!(o.wind && modeOn(WIND_MODES, 0) && !ANIM.drawHeavy), l = !!(o2.wind && modeOn(WIND_MODES, 1) && !ANIM.drawHeavy);
  if (m || l) items.forEach(it => {
    const bs = it.dl === ANIM.cur ? [ANIM.curBase, ANIM.curBase2] : it.dl === ANIM.prev ? [ANIM.prevBase, ANIM.prevBase2] : (tr => tr ? [tr.base, tr.base2] : [])(ANIM.trail.find(tr => tr.dl === it.dl));
    const base = bs[0] || S.nodes, base2 = bs[1] || base;      // Layer 2's own nodes when only it drifts
    const memo = {}, wf = (md, b) => { const x = b === base ? 0 : 1; return md === 'vine' ? (memo['v' + x] = memo['v' + x] || windOffset(b, t)) : md === 'spiderweb' ? (memo['s' + x] = memo['s' + x] || webWindOffset(b, t)) : null; };
    it.windM = m ? wf(S.mode, base) : null;
    it.windL = l ? wf(S.layer.mode, base2) : null;
  });
  return { m, l };
}

// One layer's frame: the shared items and the effect clocks of that layer.
// li 0: the main design (o: ANIM.opts), 1: Layer 2 (o: animO2()); clk: its
// clocks; w: whether Wind blows on it; brA: its Breathing fade.
function layerFrame(base, o, li, t, clk, w, brA) {
  const twOn = o.twinkle && modeOn(TWINKLE_MODES, li);
  return { ...base, o, lw: o.pulse ? 1 + PULSE_WIDTH * base.pulse : 1, np: o.draw ? base.np : null,
    rt: o.rings && modeOn(TURN_MODES, li) ? t : 0, rl: ANIM.ringLoop,
    ct: o.current && modeOn(CURRENT_MODES, li) ? t : null,
    tt: twOn ? clk.tw : null, st: twOn ? t : null,
    sk: o.strikes && modeOn(STRIKE_MODES, li) ? t : null,
    rd: o.radar && modeOn(RADAR_MODES, li) ? t : null,
    lt: o.life && modeOn(LIFE_MODES, li) ? clk.lf : null,
    su: o.sun && modeOn(SUN_MODES, li) ? clk.sun : null,
    rp: o.ripples && modeOn(['water'], li) ? clk.rp : null, rpDrip: o.rpDrip,
    br: brA > 0 ? clk.br : null, brA: smooth01(brA),
    pt: o.petals && modeOn(PETAL_MODES, li) ? t : null, ptWind: w,
    ys: o.seasons && modeOn(['vine'], li) ? ANIM.ssTime / SEASON_S : null };
}
// ANIM.frame (what replayAnim draws: the items and each effect's clock, null
// when off; ANIM.frame.l2 is Layer 2's own copy of the effect fields),
// ANIM.hueFilter and ANIM.hpos. Returns Breathing's clock.
function animFrame(o, t, { items, np, pulse }, wind) {
  const base = { items, pulse, spin: o.spin ? ANIM.spTime * SPIN_RATE : 0, np };
  const c1 = { tw: ANIM.twTime, lf: ANIM.lfTime, sun: ANIM.sunTime, rp: ANIM.rpTime, br: ANIM.brTime, fu: ANIM.fuTime };
  const F = layerFrame(base, o, 0, t, c1, wind.m, ANIM.brAmp);
  F.l2 = layerFrame(base, animO2(), 1, t, ANIM.clk2, wind.l, ANIM.brAmp2);
  ANIM.frame = F;
  // sepia first so white lines take a colour too; then the hue turns
  ANIM.hueFilter = o.hue ? `sepia(0.8) saturate(3.5) hue-rotate(${(t * HUE_RATE * ANIM.hueK) % 360}deg)` : '';
  // Handles and markers follow the drifting nodes (spin is left out, as before)
  ANIM.hpos = animDrifts(0) ? animNodes(t) : animDrifts(1) ? animNodes(t, 1) : null;
  return F.br ?? F.l2.br;
}

// Frame rate: frames counted over ~1 s windows. Two windows in a row under
// FPS_LOW show tips (what costs most in this design, most helpful first);
// two at or above it hide them again. ✕ hides them until the next Animate.
const FPS_LOW = 24;
const KEY_HOLD_MAX = 250;   // ms: longest wait between re-records while the design is being changed (animTick)
function countFps(now) {
  if (!ANIM.fpsAt) { ANIM.fpsAt = now; ANIM.fpsN = 0; return; }
  ANIM.fpsN++;
  const span = now - ANIM.fpsAt;
  if (span < 1000) return;
  ANIM.fpsAt = now;
  const n = ANIM.fpsN; ANIM.fpsN = 0;
  if (span > 2500) return;                         // back from a hidden tab
  const fps = n * 1000 / span, low = fps < FPS_LOW;
  ANIM.fpsLow = low ? ANIM.fpsLow + 1 : 0;
  ANIM.fpsOk = low ? 0 : ANIM.fpsOk + 1;
  const $ = id => document.getElementById(id);
  $('an-fps-v').textContent = Math.round(fps);
  $('an-fps').classList.toggle('low', low);
  const box = $('an-tips');
  if (ANIM.tipsOff || ANIM.ambient) { box.classList.add('hidden'); return; }
  if (ANIM.fpsLow >= 2) {
    const tips = fpsTips();
    $('an-tips-list').innerHTML = tips.map(t => `<li>${t}</li>`).join('');
    box.classList.toggle('hidden', !tips.length);
  } else if (ANIM.fpsOk >= 2) box.classList.add('hidden');
}
// What slows this design down, roughly most costly first (at most 4)
function fpsTips() {
  const o = ANIM.opts, o2 = animO2(), out = [], n = symCopies().length;
  const modes = [S.mode, S.layer.mode].filter(m => m && m !== 'none');
  const jumpy = [o.drift && S.mode, o2.drift && S.layer.mode].some(m => m && DRIFT_JUMPY.includes(m) && !DRIFT_BEND.includes(m));
  if (animGlitch()) out.push('<b>Glitch</b> redraws the whole design every frame: turn it off, or use Drift.');
  if (n >= 6) out.push(`<b>Symmetry</b> draws the design ${n} times${S.sym.mirror ? ' (Mirror doubles it)' : ''}: fewer copies is the biggest saving.`);
  if ((o.drift || o2.drift) && !animFlow() && !animGlitch() && jumpy && !ANIM.drawHeavy && !ANIM.heavy)
    out.push(`<b>Drift</b> re-routes ${[o.drift && S.mode, o2.drift && S.layer.mode].filter(m => DRIFT_JUMPY.includes(m) && !DRIFT_BEND.includes(m)).map(MODE_NAME).join(' and ')} live: <b>Flow</b> crossfades between still layouts instead.`);
  if (o.pulse || o2.pulse) out.push('<b>Pulse</b> changes the line width every frame, so nothing can be reused: turn it off.');
  if (o.draw || o2.draw) out.push('<b>Draw on</b> draws the design afresh every frame: always while it loops per node, until complete with Flow or Morph.');
  if (S.layer.mode && S.layer.mode !== 'none') out.push(`<b>Layer 2</b> (${MODE_NAME(S.layer.mode)}) adds a second design: turn it off or lower its density.`);
  if (S.density >= 7) out.push(`<b>Density</b> ${S.density}: one or two steps lower thins the pattern out.`);
  if (modes.includes('microscope') && S.micro && S.micro.specimen === 'organisms' && S.micro.orgs > 100) out.push('<b>Microorganisms</b> (Microscope) above 100%: fewer is lighter.');
  if (o.hue) out.push('<b>Colour cycle</b> filters the whole canvas every frame; it costs most on large screens.');
  if (!out.length) out.push('A smaller browser window has fewer pixels to fill (the resolution already drops by itself while frames are slow).');
  return out.slice(0, 4);
}

// Lowers the canvas resolution while playing when frames come in slowly, and
// raises it again when there is room. At most one step a second.
function adaptRes(gap, now) {
  if (gap <= 0 || gap > 250) return;              // first frame, or a hidden tab
  // One long frame (a keyframe being recorded) counts as at most 1.5 × RES_LOW,
  // so it can't drop the resolution on its own: each change resizes the canvas
  // and re-rasterises every cached frame, which is a long frame again
  const g = Math.min(gap, RES_LOW * 1.5);
  ANIM.frameEMA = ANIM.frameEMA ? ANIM.frameEMA * 0.9 + g * 0.1 : g;
  if (now - ANIM.resAt < 1000) return;
  // Judge the last drop: frames no faster (by RES_GAIN) means the time goes
  // elsewhere (re-recording, script), so blurring the picture buys nothing:
  // back to the resolution before it, and no lower for the rest of the run
  if (ANIM.resTry) {
    const T = ANIM.resTry; ANIM.resTry = null;
    if (ANIM.frameEMA > T.ema * RES_GAIN) { ANIM.resFloor = T.r; ANIM.res = T.r; ANIM.resAt = now; ANIM.frameEMA = T.ema; layoutCanvas(); return; }
  }
  let r = ANIM.res;
  if (ANIM.frameEMA > RES_LOW && r > Math.max(RES_MIN, ANIM.resFloor)) { ANIM.resTry = { r, ema: ANIM.frameEMA }; r = Math.max(RES_MIN, ANIM.resFloor, r * 0.8); }
  else if (ANIM.frameEMA < RES_HIGH && r < 1) r = Math.min(1, r * 1.25);
  if (r !== ANIM.res) { ANIM.res = r; ANIM.resAt = now; layoutCanvas(); }
}

// Pause keeps the last frame on screen (ANIM.frozen) and Play resumes from it.
// The frame is dropped, and the plain design shown, as soon as anything it
// was recorded from changes (an edit, Undo, a node drag, a new seed) or Stop
// is pressed. Exports and the cut use the paused frame (frozenFrame()). Colours, symmetry, zoom and design position apply to the
// paused frame like to the design.
function syncAnimButton() {
  const on = ANIM.playing, tbA = document.getElementById('tb-anim');
  tbA.setAttribute('aria-pressed', on);
  tbA.querySelector('.ti').textContent = on ? '❚❚' : '▶';
  tbA.querySelector('.tl').textContent = on ? 'Pause' : ANIM.frozen ? 'Resume' : 'Animate';
  document.getElementById('tb-anim-reset').classList.toggle('hidden', !on && !ANIM.frozen);
  document.body.classList.toggle('anim-active', on || ANIM.frozen);
  scheduleCutOff();
  tbA.title = on ? 'Pause the animation (A)'
    : ANIM.frozen ? 'Resume the animation from where it paused (A). Editing the design shows it still again.' : 'Play the animation (A)';
}
function clearAnimFrame() {
  ANIM.frozen = false;
  ANIM.frame = null; ANIM.prev = null; ANIM.cur = null; ANIM.seedOff = 0; ANIM.hpos = null;
  ITEM_CACHE.clear(); ITEM_SEEN.clear();
  REC_MEMO.main = REC_MEMO.layer = null;
  canvas.style.filter = '';
}
// The paused frame no longer matches the design: show the design still
function dropFrozen() {
  if (!ANIM.frozen) return;
  clearAnimFrame();
  syncAnimButton();
}
// A run from the start (Play after Stop, or a loop video)
function animFresh() {
  ANIM.cycleAt = ANIM.time; ANIM.nextMorph = ANIM.time + (animAnyDraw() ? ANIM_DRAW + ANIM_HOLD : ANIM_MORPH);
  ANIM.curKey = ''; ANIM.prev = null;
  ANIM.drawHeavy = false; ANIM.warpSlow = 0;    // measured again for this run
  ANIM.brAmp = 0; ANIM.brAmp2 = 0;              // Breathing fades in from the still
  ANIM.tipsOff = false;
  ANIM.resFloor = 0; ANIM.resTry = null;        // whether lowering the resolution helps: judged afresh
  ANIM.ssTime = 0;                              // Seasons start from the design's own season
  ANIM.rpTime = 0; ANIM.clk2.rp = 0;            // Ripples start from the still's rings
  ANIM.fuTime = 0; ANIM.clk2.fu = 0;            // Fuse starts from the still's drops
}
function setPlaying(on, freeze = true) {
  if (on) animHintDone();                      // the tour's note pointing at Animate: on to its next step
  // Resume where it paused, when the design is still the one it paused on
  const resume = on && ANIM.frozen && ANIM.frame && dlKey() === ANIM.frozenKey;
  if (on && !resume) clearAnimFrame();
  ANIM.frozen = false;
  ANIM.playing = on;
  document.getElementById('anim-panel').classList.toggle('hidden', !on || ANIM.ambient);
  document.getElementById('tb-anim-set').classList.toggle('hidden', !on);
  document.body.classList.toggle('playing', on);
  if (on) {
    if (CUT.on) setCutPreview(false);
    ANIM.last = 0; ANIM.frameEMA = 0;
    ANIM.fpsAt = 0; ANIM.fpsLow = 0; ANIM.fpsOk = 0;
    document.getElementById('an-fps-v').textContent = '–';
    document.getElementById('an-fps').classList.remove('low');
    document.getElementById('an-tips').classList.add('hidden');
    ANIM.driftNote = ''; ANIM.symKey = ''; { const dn = document.getElementById('an-drift-note'); dn.innerHTML = ''; dn.classList.add('hidden'); }
    ANIM.resAt = performance.now();               // let the frame average settle (≥ 1 s) before changing resolution
    ANIM.warpWarm = WARP_WARM;                    // and don't judge the bent frames by the first few
    if (!resume) animFresh();
    if (ANIM.res !== 1) layoutCanvas();
    if (!ANIM.raf) ANIM.raf = requestAnimationFrame(animTick);
  } else {
    cancelAnimationFrame(ANIM.raf);
    ANIM.raf = 0;
    if (freeze && ANIM.frame) { ANIM.frozen = true; ANIM.frozenKey = dlKey(); }
    else clearAnimFrame();
    if (ANIM.res !== 1) layoutCanvas();          // full resolution again while editing
    update();
  }
  syncAnimButton();
}

// What each mode is, and which animations suit it (shown under the mode
// picker; the suggested options are highlighted in the animation panel)
const MODE_INFO = {
  pcb: ['Circuit-board traces routed between the nodes, with pads, vias and copper pour.', ['current', 'draw', 'flow']],
  foam: ['Lace-like foam: packed bubbles that grow around the nodes.', ['breathe', 'flow', 'morph']],
  web: ['Soft, curving links between the nodes, like neurons.', ['current', 'drift', 'flow']],
  constellation: ['A star map: the nodes become stars, joined by constellation lines.', ['twinkle', 'current', 'draw']],
  chaosgate: ['Geometric symbols on the nodes, joined by schematic lines.', ['current', 'draw', 'swap']],
  arcane: ['Magic circles: rings of script, figures and sigils, overlapping by size.', ['rings', 'draw', 'swap']],
  stained: ['Leaded stained glass: cells of glass between dark lead lines.', ['sun', 'flow', 'hue']],
  spiderweb: ['An orb web or a tangle anchored on the nodes, with dew drops.', ['dewroll', 'wind', 'draw']],
  nebula: ['Glowing gas clouds and swirls around the nodes.', ['twinkle', 'flow', 'spin']],
  lightning: ['Branching Lichtenberg discharges between the nodes.', ['strikes', 'draw', 'glitch']],
  microscope: ['Microorganisms under a darkfield microscope: the nodes are large cells joined by slime-mould veins, with bacteria, diatoms and amoebae around them.', ['life', 'blink', 'drift']],
  vine: ['Climbing vines: stems wave between the nodes, shoots curl off them with leaves, buds, tendrils and flowers, and every node blooms.', ['wind', 'bloom', 'draw']],
  glass: ['Coloured cathedral glass in dark lead: a jewel mosaic, Tiffany flowers and leaves, or a rose window on every node.', ['sun', 'draw', 'drift']],
  water: ['Ripples on water: rings spread from every node and from raindrops between them, and bend, stop or cross where they meet.', ['ripples', 'draw', 'hue']],
  oil: ['Drops of oil floating on water: every node is a big drop, smaller drops crowd in between and fuse into blobs where they meet.', ['fuse', 'draw', 'pulse', 'hue']],
  tiling: ['A grid of tiles that change shape from node to node: every node holds a shape, and the tiles between them mix.', ['draw', 'drift', 'hue']],
  radar: ['A round radar scope: range rings, bearing ticks and readouts, with every node a fixed contact carrying a designation, bearing and range. Animated: a sweep arm with afterglow, generated traffic with tails, interference and alerts (the Activity slider sets how busy it is).', ['radar', 'draw', 'hue']],
  cogs: ['Clockwork: a cog on every node, linked by trains of cogs whose teeth mesh, so they can all turn.', ['rings', 'draw', 'hue']]
};
// Sliders for one effect each: [key, element id, min, max]; shown only while
// their effect is on (syncAnimRelevance)
const ANIM_FX_SLIDERS = [['curSpd', 'curspd', 0.25, 3], ['curRate', 'currate', 0.25, 3], ['twRate', 'twrate', 0.25, 3],
  ['shoot', 'shoot', 0, 3], ['skRate', 'skrate', 0.25, 3], ['skSpd', 'skspd', 0.25, 3], ['lfSpd', 'lfspd', 0.25, 3], ['sunSpd', 'sunspd', 0.25, 3], ['rpSpd', 'rpspd', 0.25, 3], ['fuSpd', 'fuspd', 0.25, 3], ['brSpd', 'brspd', 0.25, 3], ['ptRate', 'ptrate', 0.25, 3], ['ssSpd', 'ssspd', 0.25, 3], ['spSpd', 'spspd', 0.25, 4]];
const TURN_MODES = ['arcane', 'cogs'];   // Turning rings / cogs (Rec.turn)
const ANIM_BOOLS = ['draw', 'drift', 'glitch', 'flow', 'dewroll', 'blink', 'wind', 'bloom', 'rings', 'current', 'twinkle', 'strikes', 'radar', 'life', 'sun', 'ripples', 'fuse', 'breathe', 'petals', 'seasons', 'morph', 'spin', 'pulse', 'hue'];
const ANIM_NAMES = { draw: 'Draw on', drift: 'Drift', glitch: 'Glitch', flow: 'Flow', dewroll: 'Rolling dew', blink: 'Blink', wind: 'Wind', bloom: 'Bloom', rings: 'Turning rings / cogs', current: 'Current', twinkle: 'Twinkle', strikes: 'Strikes', radar: 'Radar sweep', life: 'Life', sun: 'Sunlight', ripples: 'Ripples', fuse: 'Fuse', breathe: 'Breathing', petals: 'Falling petals', seasons: 'Seasons', morph: 'Morph seeds',
  spin: 'Spin', pulse: 'Pulse', hue: 'Colour cycle', swap: 'Symbol swap (with Flow)' };
const MODE_NAME = m => { const o = document.querySelector(`#mode option[value="${m}"]`); return o ? o.textContent : m; };
// The Microscope's text depends on the specimen of the layer it is on
const MICRO_INFO = {
  organisms: MODE_INFO.microscope,
  blood: ['A blood smear under the microscope: a dense layer of drifting red blood cells and a few platelets.', ['life', 'draw', 'drift']],
  hyphae: ['Fungal hyphae under the microscope: branching, septate threads grow from the nodes and cross in layers, with soft out-of-focus threads behind.', ['life', 'draw', 'drift']]
};
const modeInfo = (m, layer) => m === 'microscope' ? MICRO_INFO[((layer === 2 && S.layer.micro) || S.micro || {}).specimen] || MODE_INFO.microscope : MODE_INFO[m];
function syncModeInfo() {
  const m = editMode(), info = modeInfo(m, EDIT_L), el = document.getElementById('mode-info');
  el.classList.toggle('hidden', !info);
  if (info) el.innerHTML = `${info[0]} <b>Suits:</b> ${info[1].map(k => ANIM_NAMES[k]).join(', ')}.`;
  const modes = [S.mode, S.layer.mode].filter(x => MODE_INFO[x]);
  const rec = new Set([[S.mode, 1], [S.layer.mode, 2]].filter(([x]) => MODE_INFO[x]).flatMap(([x, l]) => modeInfo(x, l)[1]));
  // the dot: global controls by both layers' modes, a layer's own controls by its mode
  const recOf = (x, l) => new Set(MODE_INFO[x] ? modeInfo(x, l)[1] : []);
  ANIM_BOOLS.filter(k => !ANIM_L_BOOLS.includes(k)).forEach(k =>
    document.getElementById('an-' + k).closest('label').classList.toggle('rec', rec.has(k)));
  [[1, S.mode], [2, S.layer.mode]].forEach(([li, x]) => ANIM_L_BOOLS.forEach(k =>
    document.getElementById(anId(k, li)).closest('label').classList.toggle('rec', recOf(x, li).has(k))));
  document.getElementById('an-rec').textContent = 'Suggested for ' + modes.map(MODE_NAME).join(' + ') + ' (highlighted)'
    + (rec.has('swap') ? '; Symbol swap shows with Flow' : '') + '.';
}

// The panel's sections. Layer 1's per-layer controls keep their ids, Layer 2's
// copies end in -2 (buildAnimSections). The global controls stay where they were.
function buildAnimSections() {
  const $ = id => document.getElementById(id);
  const panel = $('anim-panel');
  const mk = li => {
    const d = document.createElement('details');
    d.className = 'group an-layer'; d.id = 'an-sec' + li; d.open = true;
    d.innerHTML = `<summary id="an-sec${li}-t"></summary><div class="anim-grid" id="an-sec${li}-grid"></div><div id="an-sec${li}-sl"></div>`;
    panel.appendChild(d);
    return d;
  };
  mk(1); mk(2);
  const copy = (el, to1, to2) => {
    const c = el.cloneNode(true);
    [c, ...c.querySelectorAll('[id]')].forEach(n => { if (n.id) n.id += '-2'; });
    c.querySelectorAll('label[for]').forEach(n => n.htmlFor += '-2');
    $(to1).appendChild(el); $(to2).appendChild(c);
  };
  ANIM_L_BOOLS.forEach(k => copy($('an-' + k).closest('label'), 'an-sec1-grid', 'an-sec2-grid'));
  ANIM_L_SLIDERS.forEach(f => copy($('an-' + f[1] + '-row'), 'an-sec1-sl', 'an-sec2-sl'));
  copy($('an-rpstyle-row'), 'an-sec1-sl', 'an-sec2-sl');
}

// Animation options show only when they would do something for this design
// (hidden options keep their values)
function syncAnimRelevance() {
  const $ = id => document.getElementById(id);
  if (!$('an-sec1')) return;                 // the sections are built in setupAnim
  const hasL2 = hasLayer2();
  const o = ANIM.opts, o2 = animO2();
  const modesAll = [S.mode, S.layer.mode];
  const moving = animDrifts(0) || animDrifts(1);
  $('an-global-h').classList.toggle('hidden', !hasL2);
  // one section per layer; with a single layer it has no heading
  const dewOf = li => li === 1 ? S.mode === 'spiderweb' && S.dew > 0 : S.layer.mode === 'spiderweb' && (S.layer.dew !== undefined ? S.layer.dew : S.dew) > 0;
  const eyesOf = li => li === 1 ? S.mode === 'microscope' && (S.micro || {}).specimen === 'organisms'
    : S.layer.mode === 'microscope' && ((S.layer.micro || S.micro || {}).specimen === 'organisms');
  [1, 2].forEach(li => {
    const sec = $('an-sec' + li), m = li === 1 ? S.mode : S.layer.mode, ol = li === 1 ? o : o2;
    sec.classList.toggle('hidden', li === 2 && !hasL2);
    sec.classList.toggle('single', !hasL2);
    if (!hasL2) sec.open = true;
    $('an-sec' + li + '-t').textContent = `Layer ${li} · ${MODE_NAME(m)}`;
    const show = (id, on, row) => { const el = $(anId(id, li)); (row ? el : el.closest('label')).classList.toggle('hidden', !on); };
    ['drift', 'glitch', 'flow'].forEach(id => show(id, m !== 'cogs'));
    show('blink', eyesOf(li)); show('wind', WIND_MODES.includes(m)); show('rings', TURN_MODES.includes(m));
    show('current', CURRENT_MODES.includes(m)); show('twinkle', TWINKLE_MODES.includes(m));
    show('strikes', STRIKE_MODES.includes(m)); show('radar', RADAR_MODES.includes(m)); show('life', LIFE_MODES.includes(m)); show('sun', SUN_MODES.includes(m));
    // (flat print cogs are solid shapes: no lines for Pulse to swell)
    show('pulse', !(m === 'cogs' && sanCogs(li === 1 ? S.cogs : S.layer.cogs || S.cogs).style === 'flat'));
    show('dewroll', dewOf(li)); show('bloom', m === 'vine'); show('seasons', m === 'vine');
    show('breathe', BREATHE_MODES.includes(m)); show('ripples', m === 'water'); show('fuse', m === 'oil'); show('petals', PETAL_MODES.includes(m));
    const fxOn = { cur: ol.current && CURRENT_MODES.includes(m), tw: ol.twinkle && TWINKLE_MODES.includes(m),
      sk: ol.strikes && STRIKE_MODES.includes(m), lf: ol.life && LIFE_MODES.includes(m), su: ol.sun && SUN_MODES.includes(m),
      rp: ol.ripples && m === 'water', fu: ol.fuse && m === 'oil', br: ol.breathe && BREATHE_MODES.includes(m), pt: ol.petals && PETAL_MODES.includes(m) };
    [['curspd', 'cur'], ['currate', 'cur'], ['twrate', 'tw'], ['shoot', 'tw'], ['skrate', 'sk'], ['skspd', 'sk'], ['lfspd', 'lf'], ['sunspd', 'su'], ['rpspd', 'rp'], ['rpstyle', 'rp'], ['fuspd', 'fu'], ['brspd', 'br'], ['ptrate', 'pt']]
      .forEach(([id, fx]) => $(anId(id + '-row', li)).classList.toggle('hidden', !fxOn[fx]));
  });
  // the whole-design block (the effects' own speeds)
  $('an-dewspd-row').classList.toggle('hidden', !((dewOf(1) && o.dewroll) || (dewOf(2) && o2.dewroll)));
  const vineSeas = (S.mode === 'vine' && o.seasons) || (S.layer.mode === 'vine' && o2.seasons);
  $('an-ssspd-row').classList.toggle('hidden', !vineSeas);
  $('an-spspd-row').classList.toggle('hidden', !o.spin);
  $('an-driftamt-row').classList.toggle('hidden', !moving);
  // Flow keyframes replace live drift; Cogs never drift
  [1, 2].forEach(li => $(anId('drift', li)).closest('label').classList.toggle('hidden', (li === 1 ? S.mode : S.layer.mode) === 'cogs' || (animFlow() && !animGlitch())));
  $('an-glyphp-row').classList.toggle('hidden', !moving || !modesAll.some(m => m === 'chaosgate' || m === 'arcane'));
  syncModeInfo();
}

function syncAnimControls() {
  syncLoopRings();
  const $ = id => document.getElementById(id);
  if (!$('an-sec1')) return;
  syncAnimRelevance();
  const o = ANIM.opts, o2 = animO2();
  const fmt = (k, v) => k === 'shoot' && v === 0 ? 'off' : v.toFixed(2).replace(/0$/, '') + '×';
  ANIM_BOOLS.filter(k => !ANIM_L_BOOLS.includes(k)).forEach(k => { $('an-' + k).checked = o[k]; });
  [1, 2].forEach(li => {
    const ol = li === 1 ? o : o2;
    ANIM_L_BOOLS.forEach(k => { $(anId(k, li)).checked = ol[k]; });
    ANIM_L_SLIDERS.forEach(([k, id]) => { $(anId(id, li)).value = ol[k]; $(anId(id + '-v', li)).textContent = fmt(k, ol[k]); });
    $(anId('rpstyle', li)).value = ol.rpDrip ? 'drip' : 'steady';
  });
  ANIM_FX_SLIDERS.filter(f => !ANIM_L_KEYS.includes(f[0])).forEach(([k, id]) => {
    $('an-' + id).value = o[k]; $('an-' + id + '-v').textContent = fmt(k, o[k]);
  });
  $('an-speed').value = o.speed;
  $('an-speed-v').textContent = o.speed.toFixed(2).replace(/0$/, '') + '×';
  $('an-driftamt').value = o.driftAmt;
  $('an-driftamt-v').textContent = o.driftAmt.toFixed(2).replace(/0$/, '') + '×';
  $('an-glyphp').value = o.glyphP;
  $('an-glyphp-v').textContent = o.glyphP > 0 ? o.glyphP.toFixed(1).replace(/\.0$/, '') + ' s' : 'off';
  $('an-dewspd').value = o.dewSpd;
  $('an-dewspd-v').textContent = o.dewSpd.toFixed(2).replace(/0$/, '') + '×';
}

// ── Ambient: your design and animation settings, full screen, no UI.
// Only zoom and pan change (to fill the screen, or by hand); the editor's are
// restored on exit. A framing set by hand is kept for the next time (ANIM.ambView,
// not saved), until the editor's view changes or is fitted again (fitView).

// The editor's square view, scaled so it fills the shorter side of the
// screen (the canvas width always spans CC world units)
// Rescales the current view (not the editor's), so zoom and pan set in Ambient
// survive a window change (Alt+Tab, another screen). ANIM.ambF: the factor
// now applied, 1 on entering. A window without a size is ignored.
function ambientZoom() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!ANIM.snapshot || !w || !h) return;
  const f = Math.min(w, h) / w, r = f / ANIM.ambF;
  S.zoom *= r;
  S.pan = { x: S.pan.x * r, y: S.pan.y * r };
  ANIM.ambF = f;
}

// A random element of a (not seeded: for Randomise only)
const pickRandom = a => a[Math.floor(Math.random() * a.length)];
// Randomise everything that makes up a design, and which animation effects
// play (2–3 of those suggested for the new design; speeds stay). Page and
// export settings stay. Weighted so most results are usable: plain settings are
// more likely than extremes.
function randomizeAnim() {
  const two = hasLayer2();
  const picks = pickEffects(two ? [suggestedFor(S.mode, 1), suggestedFor(S.layer.mode, 2)]
    : [suggestedFor(S.mode, 1)], [S.mode === 'cogs', S.layer.mode === 'cogs']);
  // A whole-design effect (Morph, Spin, Colour cycle) counts for either layer
  const on = li => new Set(picks.filter(p => p.li === li || !ANIM_L_BOOLS.includes(p.k)).map(p => p.k));
  const on1 = on(0), on2 = two ? on(1) : on1;
  // With two layers Layer 2 keeps its own speeds; without, its leftovers go
  if (!two) Object.keys(ANIM.opts2).forEach(k => delete ANIM.opts2[k]);
  ANIM_BOOLS.forEach(k => {
    ANIM.opts[k] = on1.has(k);
    if (on2.has(k) === on1.has(k)) delete ANIM.opts2[k]; else ANIM.opts2[k] = on2.has(k);
  });
  ANIM.cycleAt = ANIM.time; ANIM.nextMorph = ANIM.time + (animAnyDraw() ? ANIM_DRAW + ANIM_HOLD : ANIM_MORPH);
  syncAnimControls();
  saveUi({ anim: animSave() });
}
// The effects Randomise may switch on for a mode (Seasons stays out: it could
// give a bare winter by surprise)
function suggestedFor(m, li) {
  return MODE_INFO[m] ? modeInfo(m, li)[1].filter(k => ANIM_BOOLS.includes(k) && k !== 'seasons') : [];
}
// Effects that can't play together, on either layer: Flow keyframes replace
// live Drift, and Glitch excludes Flow
const ANIM_CLASH = { flow: ['glitch', 'drift'], glitch: ['flow'], drift: ['flow'] };
// 2–3 effects as { k, li } pairs, from one list of suggestions per layer. Every
// layer gets one first; the rest come from whatever is left.
// cogsAt: per layer, whether it is Cogs (those always turn)
function pickEffects(lists, cogsAt) {
  const shuffle = a => {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const pool = shuffle(lists.flatMap((l, li) => l.map(k => ({ k, li }))));
  const want = 2 + Math.floor(Math.random() * 2), out = [];
  const cogs = pool.filter(p => cogsAt && cogsAt[p.li] && p.k === 'rings');
  const same = (a, b) => a.k === b.k && (a.li === b.li || !ANIM_L_BOOLS.includes(a.k));
  const fits = p => !out.some(q => same(p, q) || (ANIM_CLASH[q.k] || []).includes(p.k));
  const take = p => { if (p && fits(p)) out.push(p); };
  cogs.forEach(take);
  if (lists.length > 1) lists.forEach((l, li) => take(pool.find(p => p.li === li && fits(p))));
  pool.forEach(p => { if (out.length < want) take(p); });
  return out;
}
function randomizeAll() {
  const chance = p => Math.random() < p;
  const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const d = getDesign();
  d.mode = pickRandom(MODES);
  d.density = ri(3, 9);
  d.sigma = ri(0, 95);
  d.weight = +(0.5 + Math.random() * 1.4).toFixed(1);
  d.seed = randomSeed();
  d.dew = ri(20, 90);
  d.curve = ri(20, 90);
  d.curved = chance(0.8);
  d.pcb = { pour: pickRandom([0, 20, 40, 60, 80]), meander: chance(0.7), silk: chance(0.3) };
  d.web = { ring: chance(0.8) };
  d.nebula = { glow: chance(0.85) };
  d.lightning = { glow: chance(0.85), fill: chance(0.6) };
  d.arcane = { snap: chance(0.4), wobble: chance(0.3) ? ri(2, 7) * 10 : 0, links: chance(0.85), sats: chance(0.85) };
  d.micro = { specimen: pickRandom(['organisms', 'blood', 'hyphae']), veins: chance(0.85), orgs: pickRandom([50, 100, 100, 150]), cilia: pickRandom(['auto', 'auto', 'on', 'off']), detail: chance(0.85) };
  d.chaos = { style: pickRandom(['mixed', 'pillar', 'classic']), frames: chance(0.4), links: chance(0.8) };
  d.stained = { ring: chance(0.7), ragged: chance(0.5) };
  d.vine = { leaves: pickRandom([60, 100, 100, 150]), flowers: pickRandom([30, 60, 60, 90]), leaf: pickRandom(['almond', 'almond', 'round', 'ivy', 'mixed']),
    bloom: pickRandom(['mixed', 'blossom', 'daisy', 'rose']), tendrils: chance(0.8), veins: chance(0.85) };
  d.glass = { style: pickRandom(GLASS_STYLES), set: pickRandom(['jewel', 'jewel', 'pastel', 'amber', 'sea', 'clear']), light: chance(0.9) };
  d.radar = { labels: chance(0.85), activity: pickRandom([20, 35, 50, 50, 70, 90]) };
  d.tiling = { blend: pickRandom([10, 25, 40, 40, 60]), grid: pickRandom(['square', 'square', 'tri', 'hex']), alt: chance(0.3), style: pickRandom(['flat', 'flat', 'flat', 'line']), set: pickRandom(Object.keys(TILE_SETS)) };
  d.oil = { merge: pickRandom([20, 40, 50, 60, 80]), rings: chance(0.8) };
  d.cogs = { spare: pickRandom([0, 30, 60, 60, 100]), spokes: pickRandom(['mixed', 'mixed', 'mixed', 'straight', 'curved', 'holes']), style: pickRandom(['flat', 'flat', 'flat', 'line']), set: pickRandom(Object.keys(COG_SETS)), depth: chance(0.75), escape: chance(0.75), beat: pickRandom(['tick', 'tick', 'smooth']), tooth: pickRandom(['standard', 'standard', 'square', 'pointed']) };
  d.water = { meet: pickRandom(['wave', 'wave', 'stop', 'cross']), spacing: pickRandom([16, 20, 24, 24, 30, 36]), drops: pickRandom([0, 20, 40, 40, 70]) };
  // Colours: a third keep the mode's own, the rest a random scheme
  if (chance(0.35)) d.palette = { mode: 'original', ink: '#000000', paper: '#ffffff', glow: '#ffffff', preset: 'custom', l2: null };
  else { const p = pickRandom(PALETTES); d.palette = { mode: 'tint', paper: p.bg, ink: p.ink, glow: p.glow, preset: p.id, l2: null }; }
  // Symmetry: off half the time
  const sr2 = Math.random();
  d.sym = sr2 < 0.5 ? { n: 1, mirror: false } : sr2 < 0.65 ? { n: 1, mirror: true } : { n: pickRandom([3, 4, 5, 6, 6, 8]), mirror: chance(0.5) };
  // Boundary (none 40%), and now and then a turned or enlarged design inside it
  d.boundary = { shape: chance(0.4) ? 'none' : pickRandom(['circle', 'square', 'pentagon', 'hexagon']), size: ri(26, 42) * 10, border: pickRandom(['single', 'single', 'double', 'none']), outside: null, lw: S.boundary.lw, color: null };   // background outside and a scheme-coloured border every time; the border's thickness is kept
  d.xf = (d.boundary.shape !== 'none' || pageActive()) && chance(0.3)
    ? { scale: pickRandom([1, 1.2, 1.4, 1.6]), rot: pickRandom([0, 15, 30, 45, -15, -30]), x: 0, y: 0 } : { scale: 1, rot: 0, x: 0, y: 0 };
  // Layer 2 a quarter of the time, a different mode
  d.layer = chance(0.25)
    ? { mode: pickRandom(MODES.filter(m => m !== d.mode)), density: ri(2, 6), weight: +(0.4 + Math.random() * 0.6).toFixed(1), strength: ri(35, 75) }
    : { mode: 'none', density: 4, weight: 0.6, strength: 60 };
  if (d.mode === 'tiling' && d.boundary.shape === 'none') d.boundary.shape = 'circle';
  applyDesign(d);
  randomizeAnim();
  // Nodes last: they fill the region the new boundary and symmetry leave
  S.nodes = varyNodeSizes(randomNodes(ri(3, 8)));
  if (S.mode === 'tiling' || S.layer.mode === 'tiling') S.nodes.forEach(n => { n.shape = pickRandom(TILE_SHAPES); });
  fitNodes();
  openNode = -1;
  fitView();
  syncControls();
  renderNodeRoster();
  update();
}

const viewKey = v => JSON.stringify([v.zoom, v.pan.x, v.pan.y]);
// Ambient's view in editor terms (without the screen factor), if it differs
// from the editor's
function keepAmbientView(snap) {
  const f = ANIM.ambF, v = { zoom: S.zoom / f, pan: { x: S.pan.x / f, y: S.pan.y / f }, from: viewKey(snap) };
  const same = Math.abs(v.zoom - snap.zoom) < 1e-6 && Math.abs(v.pan.x - snap.pan.x) < 1e-6 && Math.abs(v.pan.y - snap.pan.y) < 1e-6;
  ANIM.ambView = same ? null : v;
}
function enterAmbient() {
  if (ANIM.ambient) return;
  ANIM.snapshot = { zoom: S.zoom, pan: { ...S.pan }, playing: ANIM.playing, frozen: ANIM.frozen, showNodes: S.showNodes };
  ANIM.ambient = true;
  ANIM.ambF = 1;
  const own = ANIM.ambView;
  if (own && own.from === viewKey(ANIM.snapshot)) { S.zoom = own.zoom; S.pan = { ...own.pan }; }
  if (CUT.on) setCutPreview(false);
  setDrawer(false);
  document.body.classList.add('ambient');
  S.showNodes = false;
  const el = document.documentElement;
  if (el.requestFullscreen) el.requestFullscreen().catch(() => { /* blocked in a frame: fill the window instead */ });
  layoutCanvas();
  ambientZoom();
  if (!ANIM.playing) setPlaying(true); else ANIM.curKey = '';
  ambientCursor();
}

function exitAmbient() {
  if (!ANIM.ambient) return;
  const snap = ANIM.snapshot;
  keepAmbientView(snap);
  ANIM.ambient = false;
  document.body.classList.remove('ambient', 'hide-cursor');
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  S.zoom = snap.zoom; S.pan = snap.pan; S.showNodes = snap.showNodes;
  ANIM.snapshot = null;
  // Back to how it was: paused on a frame, or still
  if (!snap.playing) setPlaying(false, !!snap.frozen);
  else document.getElementById('anim-panel').classList.remove('hidden');
  layoutCanvas();
  syncControls();
  update();
}

// Hide the pointer after a moment of stillness
function ambientCursor() {
  document.body.classList.remove('hide-cursor');
  clearTimeout(ANIM.uiTimer);
  if (ANIM.ambient) ANIM.uiTimer = setTimeout(() => document.body.classList.add('hide-cursor'), 2000);
}

// Panels sit under the toolbar, which can wrap: keep --tb-h current, and
// --anim-r so the animation panel's right edge lines up with its button group
function trackToolbar() {
  const tb = document.querySelector('.toolbar'), vp = document.getElementById('viewport');
  const grp = document.getElementById('tb-anim-group');
  let h = -1;
  const setR = () => {
    const r = Math.max(12, Math.round(vp.getBoundingClientRect().right - grp.getBoundingClientRect().right));
    vp.style.setProperty('--anim-r', r + 'px');
  };
  const set = () => {
    setR();
    if (tb.offsetHeight === h) return;
    const first = h < 0;
    h = tb.offsetHeight;
    vp.style.setProperty('--tb-h', h + 'px');
    // The toolbar height decides the canvas room on a phone
    if (ANIM.ambient) return;
    layoutCanvas();
    if (!first) update();
  };
  set();
  if (window.ResizeObserver) { const ro = new ResizeObserver(set); ro.observe(tb); ro.observe(grp); }
}

// Animation settings from saved UI state or a preset; unknown keys ignored,
// missing ones keep their current value
function animConv(k, v) {
  return k === 'speed' ? clampNum(v, 0.25, 3, 1) : k === 'driftAmt' ? clampNum(v, 0.25, 2.5, 1)
    : k === 'glyphP' ? clampNum(v, 0, 10, 3.5) : k === 'dewSpd' ? clampNum(v, 0.25, 3, 1)
    : ANIM_FX_SLIDERS.some(f => f[0] === k) ? (f => clampNum(v, f[2], f[3], 1))(ANIM_FX_SLIDERS.find(f => f[0] === k)) : !!v;
}
function setAnimOpts(a) {
  if (!a || typeof a !== 'object') return;
  Object.keys(ANIM.opts).forEach(k => { if (k in a) ANIM.opts[k] = animConv(k, a[k]); });
  // Layer 2's own values (older files have none: both layers follow)
  Object.keys(ANIM.opts2).forEach(k => delete ANIM.opts2[k]);
  const l2 = a.layer2 && typeof a.layer2 === 'object' ? a.layer2 : {};
  ANIM_L_KEYS.forEach(k => { if (k in l2) { const v = animConv(k, l2[k]); if (v !== ANIM.opts[k]) ANIM.opts2[k] = v; } });
  if (animFlow() && animGlitch()) { ANIM.opts.glitch = false; delete ANIM.opts2.glitch; }   // they exclude each other
}
// What is saved: the options plus Layer 2's own values
function animSave() { return { ...ANIM.opts, layer2: { ...ANIM.opts2 } }; }

// ── Per-layer animation settings. The panel has a 'Whole design' block (the
// global controls) and one section per layer; Layer 2's values sit in
// ANIM.opts2 only where they differ from ANIM.opts.
// (Morph, Spin and Colour cycle stay in the Whole design block.)
const ANIM_L_KEYS = ['draw', 'drift', 'glitch', 'flow', 'dewroll', 'bloom', 'seasons', 'pulse', 'blink', 'wind', 'rings', 'current', 'twinkle', 'strikes', 'radar', 'life', 'sun', 'ripples', 'fuse', 'breathe', 'petals', 'rpDrip',
  'curSpd', 'curRate', 'twRate', 'shoot', 'skRate', 'skSpd', 'lfSpd', 'sunSpd', 'rpSpd', 'fuSpd', 'brSpd', 'ptRate'];
const ANIM_L_BOOLS = ANIM_BOOLS.filter(k => ANIM_L_KEYS.includes(k));
const ANIM_L_SLIDERS = ANIM_FX_SLIDERS.filter(f => ANIM_L_KEYS.includes(f[0]));
// sc: 'both' (a global control, or a design without Layer 2), 'l1' or 'l2'
function animSet(k, v, sc = 'both') {
  const o = ANIM.opts, o2 = ANIM.opts2;
  if (!ANIM_L_KEYS.includes(k) || sc === 'both') { o[k] = v; delete o2[k]; return; }
  if (sc === 'l2') o2[k] = v;
  else { if (!(k in o2)) o2[k] = o[k]; o[k] = v; }     // Layer 2 keeps what it had
  if (o2[k] === o[k]) delete o2[k];
}
// Swap Layer 1's and Layer 2's own animation options (and their effect clocks), so every effect stays
// with its design when the layers are swapped. The global options stay as they are.
function swapLayerAnim() {
  const o = ANIM.opts, b = animO2(), o2 = {};
  ANIM_L_KEYS.forEach(k => { const a = o[k]; o[k] = b[k]; if (a !== b[k]) o2[k] = a; });
  ANIM.opts2 = o2;
  const c = ANIM.clk2, t = { tw: ANIM.twTime, lf: ANIM.lfTime, sun: ANIM.sunTime, rp: ANIM.rpTime, br: ANIM.brTime, fu: ANIM.fuTime };
  ANIM.twTime = c.tw; ANIM.lfTime = c.lf; ANIM.sunTime = c.sun; ANIM.rpTime = c.rp; ANIM.brTime = c.br; ANIM.fuTime = c.fu;
  Object.assign(c, t);
  [ANIM.brAmp, ANIM.brAmp2] = [ANIM.brAmp2, ANIM.brAmp];
  syncAnimControls();
  saveUi({ anim: animSave() });
}
// Which layer a section's controls edit: li 1 / 2
const hasLayer2 = () => !!S.layer.mode && S.layer.mode !== 'none';
const layerScope = li => !hasLayer2() ? 'both' : li === 2 ? 'l2' : 'l1';
// Element id of a per-layer control: Layer 2's copy has -2
const anId = (id, li) => 'an-' + id + (li === 2 ? '-2' : '');

// A preset (Save .json, favourites) is the design plus its animation settings.
// The animation settings stay out of getDesign(), so Undo does not touch them.
function getPreset() { return { ...getDesign(), anim: animSave() }; }
function applyPresetFile(d) {
  applyDesign(d);
  if (d && d.anim) {
    setAnimOpts(d.anim);
    syncAnimControls();
    ANIM.cycleAt = ANIM.time; ANIM.nextMorph = ANIM.time + (animAnyDraw() ? ANIM_DRAW + ANIM_HOLD : ANIM_MORPH);
    saveUi({ anim: animSave() });
  }
}

function setupAnim() {
  const $ = id => document.getElementById(id);
  buildAnimSections();
  // Fold / unfold the settings: Settings in the toolbar (desktop) or ▾ in the sheet (phone)
  const foldPanel = () => {
    const min = $('anim-panel').classList.toggle('min');
    $('an-min').setAttribute('aria-expanded', !min);
    $('tb-anim-set').setAttribute('aria-pressed', !min);
  };
  $('an-min').addEventListener('click', foldPanel);
  $('tb-anim-set').addEventListener('click', foldPanel);
  try {
    const ui = JSON.parse(localStorage.getItem(LS_UI) || 'null') || {};
    if (ui.anim) setAnimOpts(ui.anim);
  } catch (e) { /* ignore */ }
  syncAnimControls();
  $('tb-anim').addEventListener('click', () => setPlaying(!ANIM.playing));
  // Stop: back to the still design; the next Animate starts from the beginning
  $('tb-anim-reset').addEventListener('click', () => {
    if (ANIM.playing) setPlaying(false, false);
    else if (ANIM.frozen) { dropFrozen(); update(); }
  });
  $('btn-ambient').addEventListener('click', enterAmbient);
  $('an-drift-note').addEventListener('click', e => { if (e.target.closest('#an-retry')) driftRetry(); });
  $('an-tips-x').addEventListener('click', () => { ANIM.tipsOff = true; $('an-tips').classList.add('hidden'); });
  // Blink: the eyes look at the pointer, wherever it is in the window
  window.addEventListener('pointermove', e => {
    if (!ANIM.opts.blink && !animO2().blink) return;
    const r = canvas.getBoundingClientRect();
    if (r.width && r.height) ANIM.pointer = { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
  }, { passive: true });
  $('ambient-exit').addEventListener('click', exitAmbient);
  // li: 1 or 2 for a layer's own copy of a control, 0 for a global control
  const boolChange = (k, li) => e => {
    animSet(k, e.target.checked, li ? layerScope(li) : 'both');
    // Flow and Glitch exclude each other
    const other = { flow: 'glitch', glitch: 'flow' }[k];
    if (other && e.target.checked) { ANIM.opts[other] = false; delete ANIM.opts2[other]; }
    syncAnimControls();
    if (k === 'morph' || k === 'draw') { ANIM.cycleAt = ANIM.time; ANIM.nextMorph = ANIM.time + (animAnyDraw() ? ANIM_DRAW + ANIM_HOLD : ANIM_MORPH); }
    saveUi({ anim: animSave() });
  };
  ANIM_BOOLS.forEach(k => {
    if (ANIM_L_BOOLS.includes(k)) [1, 2].forEach(li => $(anId(k, li)).addEventListener('change', boolChange(k, li)));
    else $('an-' + k).addEventListener('change', boolChange(k, 0));
  });
  [1, 2].forEach(li => $(anId('rpstyle', li)).addEventListener('change', e => {
    animSet('rpDrip', e.target.value === 'drip', layerScope(li));
    saveUi({ anim: animSave() });
  }));
  $('an-driftamt').addEventListener('input', e => {
    ANIM.opts.driftAmt = parseFloat(e.target.value);
    syncAnimControls();
    saveUi({ anim: animSave() });
  });
  ANIM_FX_SLIDERS.forEach(([k, id]) => (ANIM_L_KEYS.includes(k) ? [1, 2] : [0]).forEach(li => $(li ? anId(id, li) : 'an-' + id).addEventListener('input', e => {
    animSet(k, parseFloat(e.target.value), li ? layerScope(li) : 'both');
    syncAnimControls();
    saveUi({ anim: animSave() });
  })));
  $('an-dewspd').addEventListener('input', e => {
    ANIM.opts.dewSpd = parseFloat(e.target.value);
    syncAnimControls();
    saveUi({ anim: animSave() });
  });
  $('an-glyphp').addEventListener('input', e => {
    ANIM.opts.glyphP = parseFloat(e.target.value);
    syncAnimControls();
    saveUi({ anim: animSave() });
  });
  $('an-speed').addEventListener('input', e => {
    ANIM.opts.speed = parseFloat(e.target.value);
    syncAnimControls();
    saveUi({ anim: animSave() });
  });
  ['mousemove', 'pointerdown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { if (ANIM.ambient) ambientCursor(); }, { passive: true }));
  // Leaving browser full screen (Esc) also leaves ambient mode
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && ANIM.ambient) exitAmbient(); });
  window.addEventListener('resize', () => { if (ANIM.ambient) { layoutCanvas(); ambientZoom(); } });
}
