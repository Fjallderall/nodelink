# NodeLink

A node-based pattern generator that runs in the browser. Place up to nine nodes, pick a mode, and NodeLink grows a design between them: circuit boards, synaptic webs, spiderwebs, meshing cogs, lightning, nebulae, constellations, foam, microscope slides, arcane circles, geometrical schematics, tilings that change shape, stained glass, cathedral glass, vines, water circles and oil in water.

## What it does

- **Modes and layers**: one mode per design, plus an optional second layer in another mode.
- **Composition**: symmetry (rotational and kaleidoscope), boundaries (circle, square, pentagon, hexagon), page formats, design scale, rotation and position.
- **Animation**: Draw on, Drift, Morph, Flow and per-mode effects (current, twinkle, strikes, wind, bloom, seasons, falling petals, sunlight, breathing, microscope life, turning rings).
- **Exports**:
  - PNG with transparency, at a chosen size and DPI (for Procreate and print)
  - SVG (editable vector strokes)
  - cut SVG for Cricut vinyl, iron-on, paint stencils and laser cutting, with minimum line width, gap and piece size per material (not yet tested on a cutter or laser)
  - loop video (MP4, 5–60 s, landscape, portrait or square in Full HD or 4K, or the screen's size) that plays on repeat for a TV or projector, with an adjustable crossfade at the seam (0–3 s) and an option to make turning rings join up
- **Library**: save and load designs as `.json`, favourites, undo / redo.

Everything runs in the browser; nothing is uploaded.

## Running it

Open `index.html` in a browser (double-click works). No build step, nothing to install.

## Code layout

- `index.html`: markup only
- `css/nodelink.css`: all styles
- `js/`: plain scripts, loaded in order by `index.html` and sharing one global scope (no modules, so it also runs from `file://`)
  - `core.js`, `svg-builder.js`: state, layers, RNG, geometry, the SVG builder
  - `modes/`: one file per generator mode
  - `display-list.js`, `compose.js`, `anim-effects.js`, `palette.js`: recording, symmetry and composition, animation effects, colour schemes
  - `clipper.js`: Clipper 6.4.2 by Angus Johnson (JavaScript port), vendored and minified, for the "Merge lines of the same colour" SVG option; Boost Software License 1.0, the notice is at the top of the file
  - `render-export.js`, `cog-cut.js`, `animation.js`, `loop-video.js`, `design-io.js`, `ui.js`, `help.js`: rendering and exports, the test sheet for cuttable cogs, the animation loop, the loop video export, history and favourites, the interface, the first-visit screen and help mode

The developer overview at the top of `js/core.js` explains how a picture is made. Tests are in `tests/`.

## Credits

Made by Fjallderall with Gemini and Claude. The About page in the app (menu title, or the bottom of the Library tab) tells how. Polygon union and offsetting: Clipper by Angus Johnson (Boost Software License 1.0).

## Licence

MIT, see [LICENSE](LICENSE).
