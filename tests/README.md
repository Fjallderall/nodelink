# NodeLink tests

Playwright (Python) with Chrome. Each script takes the HTML file to test as its first argument.

| Script | What it checks |
| --- | --- |
| `baseline.py FILE OUT.json` | Pixel baseline: every mode × boundary, symmetry, PCB in depth, Layer 2 combinations, strokes SVG. Hashes per render; compare with `reference/baseline-phase74.json` (all keys must match after a refactor). |
| `events.py FILE OUT.json` | Drives ~106 controls in order with a fixed Math.random and snapshots the design, export settings, view and history after each step. Compare with `reference/events-phase75.json`. |
| `frames.py FILE OUT.json` | Animation frames on a fake clock (rAF run by hand, fixed Math.random): one scenario per effect (Seasons, Bloom, dew, Symbol swap, PCB on PCB, Blink with a Layer 2 palette, Sunlight, Twinkle, Strikes), canvas hashes every 12 frames plus the paused PNG, strokes SVG and cut input. Compare with `reference/frames-phase71.json`. |
| `frames.py FILE OUT.json extra` | Eighteen more scenarios for Cathedral Glass (Tiffany, Rose windows, Mosaic as Layer 2, with Sunlight), Vines (each season start, Draw on, Morph, Wind, Petals) and Microscope (Life, Blink, Drift, Draw on; symmetry, a boundary, options off; Blood cells and Hyphae with Life and Blink, Phase 44; four per-layer scenarios, Phase 51: Current on Layer 1 only with Twinkle on Layer 2 only, both layers, neither, and a faster Twinkle on Layer 2; Phase 52: Draw on on Layer 1 only / Layer 2 only, Pulse on Layer 2 only, and both alike). The scenarios share one Math.random stream, so their order matters: the 'both alike' one runs before the per-layer ones to stay comparable with older files. No reference file: run on the old and the new file and compare. |
| `modes.py FILE OUT.json MODE…` | One mode's options in depth (glass, vine, spiderweb, lightning, constellation, arcane, microscope, nebula, stained, water so far); its last Microscope sets (Blood cells, Hyphae, Phase 43) have no old reference: every option set, then seeds, density, jitter, boundaries, symmetry, weight, node sizes, stencil, transform and Layer 2, with strokes SVG for some. Run on the old and the new file and compare; add an OPTS entry before refactoring another mode. |
| `loop.py FILE OUTDIR [scenario…]` | Loop video: renders 5 s loops (and a 15 s Spin + Colour cycle loop) through Export → Video (cogs-esc, Phase 70: escapement through the seam; rings-whole, Phase 64: whole ring turns and no crossfade, so its seam step must be an ordinary one), saves the MP4s and checks them with ffprobe / ffmpeg: codec, size, frame count, duration, and the seam step (last → first frame) against ordinary frame steps. Needs ffmpeg and numpy. |
| `merge.py FILE [case…]` | Strokes SVG with "Merge lines of the same colour" (Phase 54): exports with merge off and on for pcb, pcbhex, pcbnebula6, lightning, microscope, glass, vine and foam; prints time, bytes, path count and merge stats, and the pixel difference between the two renders in Chrome (expect 0 big differences). Saves the SVGs to /tmp/out/. |
| `nodemarks.py FILE` | Node marks (Phase 55): with the checkbox off the picture changes in Lightning, PCB, Web, Constellation and Nebula and in no other mode; a design without the key equals marks on; save / load round trip; the checkbox shows only for those modes; Layer 2 keeps its own value. |
| `cogs.py FILE [SHOTDIR]` | Cogs (Phase 65): over several designs, driven pairs sit a pitch distance apart, tooth outlines never overlap through a turn and stay within the play, and other cogs stay clear. Phase 69: every tooth shape meshes without overlap. Phase 68: the depth layer meshes, never reaches the cut, moves whole teeth per loop, is off for a saved design without it; the stencil render of flat cogs is not solid. Phase 70: escapements are placed clear of the cogs, the pallets don't cut into the escape wheel, a loop step brings them back to the start, the hairspring is left out of the cut, off for a saved design without it. Phase 72: the ticking depth layer moves on the same beats as the train, whole teeth per loop. Needs shapely. |
| `cogcoupon.py FILE [SHOTDIR]` | Cog test sheet (Phase 66): both machines and extreme sizes: parts on the sheet and clear of each other, holes inside their part, each pair meshes at the pitch distance through a tooth without overlap, and the button saves the file. Needs shapely. |
| `tiling.py FILE [SHOTDIR]` | Tiling (Phase 73): every single, pair and triple mix of the tile shapes stays inside its diamond and does not cross itself; the grid runs past every boundary (Phase 74); the triangle grid and alternate edges render, and the circle boundary comes and goes with the mode (Phase 75); node shapes change the picture and survive save / load; recording time and the tile cap; the cut render holds lines only. |
| `qa.py FILE` | Phase 55b fixes: node coordinates clamped on load (1e308, text), every mode renders with a node at the limit, and a capped PNG writes the effective DPI (physical size right). |
| `cutoff.py FILE [SHOTDIR]` | Fit nodes button (Phase 62): the "· N cut off" count with and without a boundary, for node parts (Arcane, Microscope; Chaosgate draws inwards), after Fit, while playing / paused / stopped, and no false alarm over 60 randomisations. |
| `randomise.py FILE` | Randomise's animation effects (Phase 57 rules): 2–3 effects, both layers moving, none a mode does not suggest, no Flow with Drift or Glitch, Layer 2 keeps its speeds, no leftovers without a Layer 2. |
| `touch.py FILE…` | Touch pan, pinch and move-design on a phone-sized screen; prints the results per file to compare. |
| `about.py FILE` | About dialog: entry points, Esc / × / backdrop, shortcuts blocked while open. |
| `anim.py FILE…` | Plays PCB setups with Draw on, Drift and Current; reports page errors. |
| `bench.py FILE…` | renderPCB timing. |
| `lint.sh FILE` | ESLint (no-undef, no-unused-vars, no-unreachable, no-redeclare) on all scripts, concatenated in load order; reports file:line. Phase 28: 0 errors, 15 unused-variable warnings (WebCodecs names added to the browser globals). |
| `loadcheck.js DIR` | Node + espree. Finds top-level code (and the functions it calls) that uses a name declared in a later script file, which would fail while loading. Must report 0. |

The files in `reference/` were recorded at Phase 71 (frames), Phase 74 (baseline) and Phase 75 (events), 03-12-2026, with the session's Chrome; pixel hashes can differ on another browser or machine. After a change that is meant to alter output, record them again.

Compare two results:

```
python3 -c "import json,sys;a,b=(json.load(open(f)) for f in sys.argv[1:]);print([k for k in a if a[k]!=b.get(k)])" A.json B.json
```
