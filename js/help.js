// ── FIRST VISIT AND HELP ───────────────────────────────────────────────────
// First visit (no autosave yet): the canvas starts empty with "Hit Randomise"
// and an arrow to the Randomise button (body.empty-start). The first design
// change of any kind (Randomise, a control, Load .json) ends it, through
// commit() → endEmptyStart().
// Second step: when that first change is the Randomise button, a note
// points at Animate (startAnimHint). Pressing Animate (setPlaying) or
// clicking the note goes on to the third step; Esc ends the tour.
// Third step ('shape'): after a short look at the animation, labels point at
// the places that change the design, with a card saying so. The labels go at
// the first press elsewhere, the card stays until Next or Skip.
// Last step ('help'): a card on the ? button. The tour is not shown again
// after a reload (the design is saved by then); Help has a button that
// replays it over the current design (replayTour).
// Help (the ? button, or the ? key): while on, pointing at any control shows
// what it does next to the pointer (its title). On touch a first tap shows
// the help and a second tap on the same control uses it (a slider holds
// still on the first tap). ? again, Esc or a
// reload turns help off. Not saved.
// A control and its label share one help text (linkLabelHelp), so pointing
// at either explains it; the native tooltip shows on both too.
// Used by: INIT (initHelp), commit (endEmptyStart), the keydown handler.
const HELP = { on: false, el: null, tapped: null, block: false, hold: null };
// step: null, 'shape' or 'help' (the first two steps are body.empty-start and body.anim-hint)
const TOUR = { step: null, timer: 0, frame: 0, labels: [] };
const TOUR_LOOK = 2500;   // ms to watch the animation before the third step covers it
const helpEl = id => document.getElementById(id);

function initHelp(firstVisit) {
  linkLabelHelp();
  helpEl('help-btn').addEventListener('click', () => { endTour(); setHelp(!HELP.on); });
  helpEl('help-replay').addEventListener('click', replayTour);
  helpEl('empty-skip').addEventListener('click', endTour);
  window.addEventListener('keydown', tourKey);
  window.addEventListener('resize', pointAtRandomise);
  document.addEventListener('pointerover', helpOver, true);
  document.addEventListener('pointermove', helpMove, true);
  document.addEventListener('pointerdown', helpTap, true);
  document.addEventListener('click', helpClick, true);
  document.addEventListener('input', helpHold, true);
  document.addEventListener('change', helpHold, true);
  if (firstVisit) {
    document.body.classList.add('empty-start');
    pointAtRandomise();
  }
}

// The arrow from the hint to the Randomise button (redrawn on resize). It
// ends just below, beside or at a lower corner of the button, whichever is
// nearest below the middle without the curve or its head crossing another
// toolbar control (on narrow phones the rows stack, so straight up can run
// through Export or Animate). Nothing clear: straight up, as before.
const ARROW_GAP = 9, ARROW_CLEAR = 3, ARROW_HEAD = 11, ARROW_BEND = 28;
function pointAtRandomise() {
  const svg = helpEl('empty-arrow'), box = helpEl('empty-hint').getBoundingClientRect(), btn = helpEl('tb-randomize').getBoundingClientRect();
  if (!document.body.classList.contains('empty-start') || !box.width || !btn.width) return;
  const k = ARROW_CLEAR, walls = [...document.querySelectorAll('.toolbar button, .toolbar select, .toolbar input')]
    .filter(el => el.id !== 'tb-randomize').map(el => el.getBoundingClientRect()).filter(r => r.width && r.height);
  const hits = (x, y) => walls.some(r => x > r.left - k && x < r.right + k && y > r.top - k && y < r.bottom + k);
  const cx = btn.left + btn.width / 2, sy = box.top - 8;
  const best = arrowTips(btn).map(t => {
    const sx = Math.max(box.left + 16, Math.min(box.right - 16, t.x));
    const c2 = { x: t.x - t.dx * ARROW_BEND, y: t.y - t.dy * ARROW_BEND }, c1 = { x: sx, y: (sy + c2.y) / 2 };
    const pts = arrowCurve({ x: sx, y: sy }, c1, c2, t, 48).concat(arrowHead(t));
    return { t, sx, c1, c2, ok: t.y < sy - 20 && pts.every(p => !hits(p.x, p.y)), cost: Math.abs(t.x - cx) + t.side };
  }).filter(o => o.ok).sort((a, b) => a.cost - b.cost)[0];
  const t = best ? best.t : { x: cx, y: btn.bottom + 8, dx: 0, dy: -1 };
  const sx = best ? best.sx : Math.max(box.left + 16, Math.min(box.right - 16, cx));
  const c1 = best ? best.c1 : { x: sx, y: (sy + t.y) / 2 }, c2 = best ? best.c2 : c1;
  svg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
  const head = arrowHead(t).filter((p, i) => i !== 1).map(p => `${p.x},${p.y}`);
  svg.querySelector('path').setAttribute('d', `M${sx},${sy} C${c1.x},${c1.y} ${c2.x},${c2.y} ${t.x},${t.y} M${head[0]} L${t.x},${t.y} L${head[1]}`);
}

// Candidate tips around the button, each with the direction it points in
// (dx, dy) and an extra cost for not coming from straight below
function arrowTips(btn) {
  const g = ARROW_GAP, d = g * Math.SQRT1_2, tips = [];
  for (let x = btn.left + 6; x <= btn.right - 6; x += 4) tips.push({ x, y: btn.bottom + g, dx: 0, dy: -1, side: 0 });
  for (let y = btn.top + 8; y <= btn.bottom - 4; y += 4) {
    tips.push({ x: btn.left - g, y, dx: 1, dy: 0, side: 30 }, { x: btn.right + g, y, dx: -1, dy: 0, side: 30 });
  }
  tips.push({ x: btn.left - d, y: btn.bottom + d, dx: Math.SQRT1_2, dy: -Math.SQRT1_2, side: 15 });
  tips.push({ x: btn.right + d, y: btn.bottom + d, dx: -Math.SQRT1_2, dy: -Math.SQRT1_2, side: 15 });
  return tips;
}
// Points along a cubic curve, to test it against the other controls
function arrowCurve(p0, p1, p2, p3, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
    pts.push({ x: a * p0.x + b * p1.x + c * p2.x + e * p3.x, y: a * p0.y + b * p1.y + c * p2.y + e * p3.y });
  }
  return pts;
}
// The arrowhead's two barb ends with the tip between them
function arrowHead(t) {
  const a = Math.atan2(t.dy, t.dx), h = ARROW_HEAD;
  const [l, r] = [a - 0.45, a + 0.45].map(q => ({ x: t.x - h * Math.cos(q), y: t.y - h * Math.sin(q) }));
  return [l, t, r];
}

// label[for] ↔ its control: whichever has a title lends it to the other
function linkLabelHelp() {
  document.querySelectorAll('label[for]').forEach(lab => {
    const el = document.getElementById(lab.htmlFor);
    if (!el) return;
    if (el.title && !lab.title) lab.title = el.title;
    else if (lab.title && !el.title) el.title = lab.title;
  });
}

function startAnimHint() {
  const el = helpEl('anim-hint'), btn = helpEl('tb-anim');
  if (!btn.getBoundingClientRect().width) { startShapeStep(); return; }   // no Animate button in view: nothing to point at
  el.classList.remove('hidden');
  document.body.classList.add('anim-hint');
  placeAnimHint();
  window.addEventListener('resize', placeAnimHint);
  el.addEventListener('click', animHintDone);
}
// Below the Animate button (above it when there is no room), the caret on its centre
function placeAnimHint() {
  const el = helpEl('anim-hint'), btn = helpEl('tb-anim').getBoundingClientRect();
  if (el.classList.contains('hidden') || !btn.width) return;
  const w = el.offsetWidth, h = el.offsetHeight, below = btn.bottom + 12 + h < window.innerHeight - 8;
  const mid = btn.left + btn.width / 2, x = Math.max(8, Math.min(window.innerWidth - w - 8, mid - w / 2));
  el.style.left = x + 'px';
  el.style.top = (below ? btn.bottom + 12 : btn.top - 12 - h) + 'px';
  el.classList.toggle('above', !below);
  el.style.setProperty('--caret-x', (mid - x) + 'px');
}
// Takes the note away; false when it was not showing
function endAnimHint() {
  const el = helpEl('anim-hint');
  if (el.classList.contains('hidden')) return false;
  el.classList.add('hidden');
  document.body.classList.remove('anim-hint');
  window.removeEventListener('resize', placeAnimHint);
  el.removeEventListener('click', animHintDone);
  return true;
}
// Animate pressed (wait while it plays) or the note clicked (go on at once)
function animHintDone(e) {
  const clicked = !!(e && e.type === 'click');
  if (endAnimHint()) TOUR.timer = setTimeout(startShapeStep, clicked ? 0 : TOUR_LOOK);
}

function endEmptyStart() {
  document.body.classList.remove('empty-start', 'tour-replay');
}

// ── Third and last step ──
// What the labels point at: the elements to ring, the label, the sides to try
function shapeTargets() {
  const $ = helpEl, menuShut = document.body.classList.contains('menu-min');
  const nodes = [...document.querySelectorAll('#node-layer .node-el')];
  const mid = $('canvas-container').getBoundingClientRect();
  const off = n => { const r = n.getBoundingClientRect(); return Math.hypot(r.x - mid.x - mid.width / 2, r.y - mid.y - mid.height / 2); };
  nodes.sort((a, b) => off(a) - off(b));
  return [
    { els: [menuShut ? $('tb-menu') : document.querySelector('.tabs')], title: menuShut ? 'Menu' : 'Settings',
      text: 'mode, colours, layout, nodes', sides: ['right', 'above', 'below'] },
    { els: [$('tb-reseed').parentElement], title: 'New takes', text: 'seed, vary, shuffle', sides: ['below', 'above'] },
    { els: [$('tb-export')], title: 'Export', text: 'PNG, SVG, cut, video', sides: ['below', 'left', 'above'] },
    { els: nodes.slice(0, 1), title: 'Drag a node', text: 'the pattern follows', sides: ['below', 'above', 'right', 'left'] },
    { els: ['btn-zi', 'btn-zo', 'btn-zr', 'btn-move'].map($), title: 'View', text: 'zoom, fit, move', sides: ['above', 'left'] }
  ];
}

function tourCard(title, text, buttons) {
  const el = document.createElement('div');
  el.className = 'tour-card';
  el.innerHTML = `<b>${title}</b><span>${text}</span>`;
  if (buttons) {
    const row = document.createElement('div');
    row.className = 'tour-btns';
    buttons.forEach(([label, fn, main]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.className = main ? 'main' : '';
      b.addEventListener('click', fn);
      row.appendChild(b);
    });
    el.appendChild(row);
  }
  helpEl('tour').appendChild(el);
  return el;
}

function startShapeStep() {
  clearTour();
  if (ANIM.ambient) return;
  TOUR.step = 'shape';
  // The animation sheet on a phone lies over the settings: fold it for this step
  const panel = helpEl('anim-panel');
  if (window.matchMedia('(max-width: 768px), (max-height: 500px)').matches &&
      !panel.classList.contains('hidden') && !panel.classList.contains('min')) helpEl('an-min').click();
  const card = tourCard('Manipulate the design to your liking', 'Drag, tweak, try again. Undo steps back through design changes.',
    [['Skip', endTour], ['Next', startHelpStep, true]]);
  card.classList.add('tour-main');
  card.classList.toggle('compact', helpEl('viewport').clientHeight < 360);   // little canvas: the short card at once
  TOUR.labels = shapeTargets().filter(t => t.els.length && t.els[0].getBoundingClientRect().width).map(t => {
    const el = tourCard(t.title, t.text);
    el.classList.add('tour-label');
    t.els.forEach(x => x.classList.add('tour-target'));
    return { ...t, el };
  });
  // wait a frame: folding the sheet and the new cards need laying out first
  TOUR.frame = requestAnimationFrame(placeTour);
  window.addEventListener('resize', placeTour);
  document.addEventListener('pointerdown', dropLabels, true);
}

function startHelpStep() {
  clearTour();
  TOUR.step = 'help';
  const btn = helpEl('help-btn');
  const card = tourCard('Stuck? Press ?', 'Point at anything to see what it does. You can replay this tour from there.',
    [['Done', endTour, true]]);
  card.classList.add('tour-help');
  btn.classList.add('tour-target');
  TOUR.labels = [{ els: [btn], el: card, sides: ['above', 'left'] }];
  placeTour();
  window.addEventListener('resize', placeTour);
}

// The first press outside the card clears the labels out of the way and
// shrinks the card to its title and buttons, off the design being worked on
function dropLabels(e) {
  if (e.target.closest && e.target.closest('.tour-main')) return;
  document.removeEventListener('pointerdown', dropLabels, true);
  TOUR.labels.forEach(l => { l.el.remove(); l.els.forEach(x => x.classList.remove('tour-target')); });
  TOUR.labels = [];
  const main = helpEl('tour').querySelector('.tour-main');
  if (main) { main.classList.add('compact'); placeTour(); }
}

function boxOf(els) {
  const r = els.map(x => x.getBoundingClientRect());
  const left = Math.min(...r.map(q => q.left)), top = Math.min(...r.map(q => q.top));
  const right = Math.max(...r.map(q => q.right)), bottom = Math.max(...r.map(q => q.bottom));
  return { left, top, right, bottom };
}
const boxesMeet = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

// A spot for a w × h label beside box t, caret on t, clear of everything in
// walls; null when there is none
function labelSpot(t, w, h, sides, walls) {
  const gap = 12, m = 6, inset = 14, cx = (t.left + t.right) / 2, cy = (t.top + t.bottom) / 2;
  for (const side of sides) {
    const across = side === 'above' || side === 'below';
    const size = across ? w : h, c = across ? cx : cy, max = (across ? window.innerWidth : window.innerHeight) - size - m;
    // centred first, then slid either way as far as the caret still reaches c
    for (let d = 0; d <= size / 2 - inset; d += 8) {
      for (const k of d ? [-d, d] : [0]) {
        const p = Math.max(m, Math.min(max, c - size / 2 + k));
        if (c - p < inset || c - p > size - inset) continue;
        const left = across ? p : side === 'right' ? t.right + gap : t.left - gap - w;
        const top = !across ? p : side === 'below' ? t.bottom + gap : t.top - gap - h;
        const box = { left, top, right: left + w, bottom: top + h };
        if (left < m || top < m || box.right > window.innerWidth - m || box.bottom > window.innerHeight - m) continue;
        if (!walls.some(r => boxesMeet(box, r))) return { ...box, side, caret: c - p };
      }
    }
  }
  return null;
}

function placeTour() {
  const view = helpEl('viewport').getBoundingClientRect(), main = helpEl('tour').querySelector('.tour-main');
  // Walls: the controls, open panels, and each label once placed. The last
  // step's card may lie over a panel: it has to show
  const solid = TOUR.step === 'help' ? '.zoom-ctrl' : '.toolbar .tgroup, .tabs, .zoom-ctrl, #anim-panel, #export-drawer, #cut-panel';
  const walls = [...document.querySelectorAll(solid)]
    .map(el => el.getBoundingClientRect()).filter(r => r.width && r.height);
  if (main) {
    // low in the middle of the canvas; clear of the zoom buttons: above their
    // row, or beside their column on small screens
    const zoom = document.querySelector('.zoom-ctrl').getBoundingClientRect(), column = zoom.height > zoom.width;
    const room = column ? zoom.left - view.left : view.width;
    main.style.maxWidth = Math.min(300, room - 16) + 'px';
    const w = main.offsetWidth, h = main.offsetHeight;
    const left = Math.max(8, view.left + (room - w) / 2);
    let top = view.bottom - h - (column ? 8 : 36);
    if (!column && zoom.width && boxesMeet({ left, top, right: left + w, bottom: top + h }, zoom)) top = zoom.top - h - 10;
    main.style.left = left + 'px'; main.style.top = Math.max(8, top) + 'px';
    walls.push(main.getBoundingClientRect());
  }
  TOUR.labels.forEach(l => {
    const t = boxOf(l.els);
    l.el.hidden = false;
    const spot = labelSpot(t, l.el.offsetWidth, l.el.offsetHeight, l.sides, walls);
    l.el.hidden = !spot;                       // no room: the ring alone marks it
    if (!spot) return;
    l.el.style.left = spot.left + 'px'; l.el.style.top = spot.top + 'px';
    l.el.dataset.side = spot.side;
    l.el.style.setProperty('--caret', spot.caret + 'px');
    walls.push(spot);
  });
}

function clearTour() {
  clearTimeout(TOUR.timer);
  cancelAnimationFrame(TOUR.frame);
  window.removeEventListener('resize', placeTour);
  document.removeEventListener('pointerdown', dropLabels, true);
  document.querySelectorAll('.tour-target').forEach(x => x.classList.remove('tour-target'));
  helpEl('tour').textContent = '';
  TOUR.labels = []; TOUR.step = null;
}
// Ends the tour at whatever step it is on
function endTour() { clearTour(); endAnimHint(); endEmptyStart(); }
function tourKey(e) { if (e.key === 'Escape') endTour(); }

// From Help: the same steps again, with the current design still behind the first
function replayTour() {
  setHelp(false);
  endTour();
  if (ANIM.playing || ANIM.frozen) helpEl('tb-anim-reset').click();
  setDrawer(false);
  if (CUT.on) setCutPreview(false);
  if (document.body.classList.contains('tb-min')) setToolbar(true);
  document.body.classList.add('empty-start', 'tour-replay');
  pointAtRandomise();
}

function setHelp(on) {
  HELP.on = on;
  document.body.classList.toggle('help-on', on);
  helpEl('help-btn').setAttribute('aria-pressed', on);
  // Native tooltips would show over ours: park the titles while help is on
  document.querySelectorAll(on ? '[title]' : '[data-help]').forEach(el => {
    if (on) { el.dataset.help = el.title; el.removeAttribute('title'); }
    else { if (!el.title) el.title = el.dataset.help; delete el.dataset.help; }   // a title set meanwhile is newer
  });
  HELP.tapped = null; HELP.hold = null;
  showHelpTip(null);
}

// The control under the pointer that has help (null: none). A title added
// after help came on (a new favourite, a node) is parked here.
function helpTarget(t) {
  const el = t && t.closest ? t.closest('[data-help], [title]') : null;
  if (!el || el.id === 'help-btn') return null;
  if (el.title) { el.dataset.help = el.title; el.removeAttribute('title'); }
  return el;
}

function showHelpTip(el, x, y) {
  const tip = helpEl('help-tip');
  HELP.el = el;
  if (!el) { tip.hidden = true; return; }
  tip.textContent = el.dataset.help;
  tip.hidden = false;
  placeHelpTip(x, y);
}

// Beside the pointer (below right), flipped to stay on screen
function placeHelpTip(x, y) {
  const tip = helpEl('help-tip'), w = tip.offsetWidth, h = tip.offsetHeight, m = 8;
  let l = x + 16, t = y + 20;
  if (l + w > window.innerWidth - m) l = Math.max(m, x - 12 - w);
  if (t + h > window.innerHeight - m) t = Math.max(m, y - 12 - h);
  tip.style.left = l + 'px'; tip.style.top = t + 'px';
}

function helpOver(e) {
  if (!HELP.on || e.pointerType === 'touch') return;
  const el = helpTarget(e.target);
  if (el !== HELP.el) showHelpTip(el, e.clientX, e.clientY);
}
function helpMove(e) {
  if (HELP.on && HELP.el && e.pointerType !== 'touch') placeHelpTip(e.clientX, e.clientY);
}
// Touch: the first tap on a control shows its help, a second tap uses it
function helpTap(e) {
  if (!HELP.on || e.pointerType !== 'touch') return;
  const el = helpTarget(e.target);
  HELP.block = !!el && el !== HELP.tapped;
  HELP.tapped = el;
  const r = e.target.closest && e.target.closest('input[type=range]');
  HELP.hold = HELP.block && r ? { el: r, v: r.value } : null;
  showHelpTip(el, e.clientX, e.clientY);
}
// A slider moves on the touch itself, not on the click: during a first tap
// its value is put back and the app never hears of the change
function helpHold(e) {
  if (!HELP.hold || e.target !== HELP.hold.el) return;
  e.target.value = HELP.hold.v;
  e.stopImmediatePropagation();
}
function helpClick(e) {
  if (!HELP.on || !HELP.block) return;
  HELP.block = false;
  e.preventDefault(); e.stopPropagation();
}
