# Architecture

Pixel Shader Studio is a static web app: `index.html` plus ES modules
(plain scripts, no bundler), CSS, and JSON data files. Everything runs
client-side; no server, no build step.

## Module map

```
index.html
  └─ scripts (in order)
     state.js            graph model + events + undo
     canvas.js           viewport: pan/zoom/fit/grid
     nodeFactory.js      node DOM from schema + inline widgets
     connectionManager.js sockets, link validation, SVG wires
     inspector.js        right panel property editor
     glslGen.js          graph evaluator → GLSL (Blender mode)
     unityGen.js         graph evaluator → ShaderLab (Unity mode)
     converter.js        cross-engine conversion + report
     preview.js          WebGL viewer (sphere/cube/torus/plane), 2D map + histogram
     thumbs.js           per-node live output thumbnails + subgraph dirty tracking
     project.js          save/load/export/import/autosave
     examples.js         bundled graphs
     app.js              boot, header wiring, shortcuts
```

## Core concepts

### Graph model (`state.js`)

```js
graph = {
  meta:  { mode: 'blender' | 'unity', name: 'My Shader', version: 1 },
  nodes: [ { id, type, x, y, props: { ... } } ],
  links: [ { id, from: {node, port}, to: {node, port} } ]
}
```

- `state.js` owns this object and emits granular events
  (`node:added`, `node:removed`, `link:added`, `graph:changed`, …).
- Everything else subscribes. No module reaches into another's DOM.
- Undo/redo: command pattern — every mutation pushes an inverse command.
- Selection is a `Set<nodeId>`; `Shift+click` adds, drag-rectangle box-selects.

### Schema as source of truth

`data/blender-nodes.json` and `data/unity-nodes.json` define every node type:
title, category, category color, sockets (name + type), inline widget
defaults, description, and an `emit` rule used by the compiler. The palette,
node rendering, inspector, validator and evaluator are all driven by these
files. See `NODE_SCHEMA.md`.

`data/mapping.json` drives conversion only. It never changes runtime
behavior of a single-mode graph.

### Rendering the canvas

One `position:absolute` world layer inside a viewport div. Pan/zoom is
applied as a CSS transform on the layer (`translate(px,py) scale(s)`), so the
browser handles compositing. Screen↔world conversion:

```
world = (screen - pan) / scale
```

Wires live in a single SVG also inside the world layer, so they inherit the
same transform. Each wire is a cubic bezier whose control points extend
horizontally from the socket positions — the classic Blender/Unity look.

Sockets are positioned by DOM measurement (`getBoundingClientRect` relative
to the world layer) after every node move, so widget-induced height changes
never desync wires.

### Evaluation pipeline

`glslGen.js` walks the graph backwards from the output node:

1. Topologically sort reachable nodes (cycle-safe: report and cut).
2. For each node, call its schema `emit` rule — a small template like
   `{ kind: 'expr', glsl: 'vec3({a} * {b})' }` or a builtin function name —
   substituting already-evaluated input expressions and property values.
3. Wrap in a fragment shader with uniforms (time, textures) and varyings
   (UV, normal, world position).
4. The result is a single GLSL string → `preview.js` compiles it into a
   WebGL program on the preview mesh.

### Live preview and the 2D map view (`preview.js`)

The main preview renders the compiled shader on a sphere / cube / torus /
plane. A **3D / 2D map** toggle re-links the same fragment program onto a
full-screen quad with a planar vertex shader — the flat view you get in
Blender's Image Editor or a Unity graph preview. The quad is cropped by a
`uRange` uniform so the map stays aspect-correct whatever the panel
proportions.

Below-left of the map, a stacked **RGB histogram** (64 bins) is rebuilt at
most every 150 ms by `readPixels`-sampling the frame — the title shows mean
luminance and observed range. When a node is being inspected, the
histogram follows that node's output instead.

**Node inspection** — with a non-output node selected in 2D mode, its
output is rendered full-size over the final map (`Thumbs.renderNodeImageData`,
same evaluator), labelled "Back to final — monitoring <name>". Edits keep
it live. Selecting the output node or pressing the chip returns to the
final map.

### Per-node thumbnails (`thumbs.js`)

Every non-output node embeds a small canvas strip rendering its actual
output through the same evaluator as the main preview (a planar band of the
shader, shader-typed outputs
tone-mapped with `spx_filmic`). Each node carries a recursive
**subgraph signature** — engine mode, type, props, connected inputs'
signatures — hashed per graph change. Only nodes whose signature changed
(the edited node plus its transitive downstream) re-render, at a budget of
two renders per animation frame. Rendered pixels are cached per node id and
repainted instantly when the app rebuilds node DOM (undo, link removal,
mode switch).

`unityGen.js` uses the same evaluator but wraps the result in a ShaderLab
skeleton with an HLSL include block, so Unity mode shows realistic
`.shader` output.

Type discipline: every value is a GLSL expression string tagged with a
scalar/vector type. The evaluator auto-wraps scalars with `vec3(...)` /
casts where the schema's socket type demands it — same rule the connection
validator uses at edit time, so "what you may connect" and "what compiles"
agree.

### Multi-graph packages (`state.js` + `project.js`)

A project file (v2) is a **package**: `{ format, version: 2, active,
graphs: [...] }`. `State.package` holds the graph list and the active
index; `State.graph` is always the *same object* as the active member —
the package is a tab layer on top of the single-graph model every other
module already knows. `loadGraph` therefore loads **into the active
tab** (examples, conversion), `switchGraph(i)` adopts another member
(resetting selection and undo per graph), `addGraph`/`addGraphFromData`
push and switch (imports open as a new tab), `removeGraph` splices and
re-adopts a neighbour, and `renameGraph` renames a member. Loading a v1
single-graph file or an old autosave wraps it as a one-tab package.

The tab strip (`#graph-tabs`, rendered by `app.js`) shows each graph's
name, a close button and a `+` button. The active tab's thumbnail is
the graph's final map — re-baked at most every 400 ms from the preview's
last fragment — while inactive tabs keep dim placeholders (evaluating
them would mean re-pointing the shared evaluator at another graph).

### Command palette (`app.js`)

`Space` or `⌘/Ctrl-K` opens a fuzzy-search modal over every node in the
current engine's schema (title, internal type, category and description
are all matched — plain substrings outrank subsequence hits). Arrow keys
navigate, `Enter` or a click inserts the node through the same
`addNodeFromPalette` path the sidebar palette uses, so placement,
selection and the toast are identical. `Escape`, the ✕ button or a
click on the backdrop closes it; re-triggering while open just
refocuses the search box.

### Conversion engine (`converter.js`)

Pure functions, no DOM:

```
convertGraph(graph, targetMode) → { graph, report }
```

- Node type → node type via `mapping.json` (strategy: `direct`,
  `equivalent`, `approximate`, `unsupported`).
- Socket name → socket name via the mapping's `socketMap`.
- Property key/value → via `propMap` (e.g. Blender Math `operation` enum →
  Unity op name).
- Structure-only nodes (Mix Shader into Fragment master) are re-expressed by
  the target's output convention; the report lists every decision.
- The report is rendered in a modal: counts per strategy + a per-node table.

### Preview (`preview.js`)

Raw WebGL 1 (max compatibility), one VBO per mesh (sphere / cube / torus /
plane generated in JS), per-frame uniforms `{uTime}`. The vertex stage is
fixed; only the fragment body from the evaluator is swapped, so graph edits
recompile in a few ms. Compile errors surface in the status pill and code
drawer with the GLSL line number.

### Persistence (`project.js`)

- Save/Open: project JSON (graph + app metadata), `Cmd/Ctrl+S` / `O`.
- Export: project JSON · Unity Shader Graph JSON (Unity-flavored structure,
  documented in `CONVERSION.md`) · GLSL · ShaderLab.
- Import: project JSON or Unity Shader Graph JSON (mapped back into the
  internal graph).
- Autosave: debounced 5 s to `localStorage`, restored on load with a toast.

## Conventions

- No frameworks, no transpile: ES2020, `const`/`let`, template literals.
- All colors/sizes from CSS custom properties in `styles.css :root`.
- JSON schema files are validated at boot (`schema.js` issues list mirrors
  pixelMusic's approach): unknown emit rule, missing socket type, duplicate
  id → shown in console and status pill.
