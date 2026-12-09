# Pixel Shader Studio

A browser-based shader node editor for **Blender** and **Unity** shader graphs.
Patch shader nodes together on a canvas, see the result live on a 3D preview
mesh, convert the whole graph between Blender node-editor and Unity Shader Graph
representations with one click, and import/export graphs as JSON.

No build step: plain HTML, CSS and ES2020 JavaScript served as static files.

## Running locally

```bash
cd shader_studio
node server.js          # or: python3 -m http.server 8877
# then open http://localhost:8877/index.html
```

The app fetches node schemas from `data/*.json`, so it needs HTTP (not `file://`).

## Using it

| Action | How |
| --- | --- |
| Switch engine | Header segmented control: **Blender** ⇄ **Unity**. The palette, schemas and examples follow the mode. |
| Add a node | Click a category icon in the left rail to open its palette, then click an item (or drag it onto the canvas). |
| Quick add | Press `Space` or `⌘/Ctrl-K` anywhere to open a fuzzy search over every node in the current engine — arrow keys navigate, `Enter` inserts at the view center. |
| Connect nodes | Drag from a node's output socket to another node's input socket. Type-mismatched connections are refused. |
| Edit a node | Select it — inline widgets live on the node itself; full property editing is in the right-hand **Inspector**. |
| Live preview | The **Preview** panel renders the evaluated shader on a sphere / cube / torus / plane. Tweak a node and the preview updates instantly. Or switch to the flat **2D map**. |
| Node thumbnails | Every non-output node shows a live strip of its actual output (same GLSL pipeline as the preview). Edits re-render only the edited node and its downstream nodes. |
| 2D map view | The Preview has a **3D / 2D map** toggle: see the shader on a flat quad — like Blender's Image Editor / Unity's graph preview. Stacked RGB histogram shows the map's value distribution. Click a node to inspect its output full-size. |
| Delete a node | Right-click → **Delete Node** (also Disconnect, Duplicate) or select + `Delete`. |
| Frame the graph | The **fit** button in the canvas controls (or press `F`). |
| Convert | Header **Convert** button converts the current graph to the other engine and shows a conversion report (direct / approximated / unsupported). |
| See the code | The bottom drawer shows generated GLSL (Blender mode) or ShaderLab/HLSL (Unity mode) with a copy button. |
| Save / load | Header **Save** writes a `.shaderproj.json` **package** — every graph tab plus the active one; **Open** restores it (`Cmd/Ctrl+S` / `Cmd/Ctrl+O`). Old single-graph v1 files load as a one-tab package. |
| Multiple graphs | A `.shaderproj.json` can hold several graphs as tabs above the canvas. `+` adds a graph, double-click a tab name to rename, `×` closes (the last tab stays). Blender/Unity JSON imports open as a **new tab** so nothing is overwritten. |
| Import / export graphs | **Export** offers project JSON, Unity Shader Graph JSON, GLSL and ShaderLab. **Import** accepts a project JSON or Unity-flavored graph JSON. |
| Autosave | The graph is stored in `localStorage` every 5 seconds and restored on reload. |
| Examples | Header **Examples** dropdown loads ready-made graphs for the active engine. |

## What's in here

```
shader_studio/
├── index.html              markup + script order
├── css/
│   ├── styles.css          theme + layout (header, rail, palette, panels)
│   ├── node.css            node bodies, sockets, wires, widgets
│   ├── inspector.css       inspector + preview + code drawer
│   └── modal.css           dialogs and menus
├── js/
│   ├── app.js              bootstrap, header wiring, keyboard shortcuts
│   ├── state.js            graph model, undo/redo, selection, events
│   ├── nodeFactory.js      node DOM from schema, inline widgets
│   ├── connectionManager.js  sockets, validation, SVG bezier wires
│   ├── canvas.js           pan, zoom, fit, grid
│   ├── inspector.js        property panel + node rename
│   ├── preview.js          WebGL preview mesh + shader upload, 2D map view + histogram
│   ├── thumbs.js           per-node live output thumbnails + subgraph dirty tracking
│   ├── glslGen.js          graph → GLSL evaluator (Blender mode)
│   ├── unityGen.js         graph → ShaderLab/HLSL code (Unity mode)
│   ├── converter.js        Blender ⇄ Unity graph conversion + report
│   ├── project.js          save / load / export / import / autosave
│   └── examples.js         bundled example graphs
├── data/
│   ├── blender-nodes.json  Blender node schema (source of truth)
│   ├── unity-nodes.json    Unity node schema (source of truth)
│   └── mapping.json        Blender ⇄ Unity node + socket mapping
├── examples/               example graphs (JSON)
└── docs/
    ├── ARCHITECTURE.md     how the app is put together
    ├── NODE_SCHEMA.md      the node schema specification
    ├── CONVERSION.md       conversion engine & mapping format
    ├── USER_GUIDE.md       end-user manual with learning path
    └── EXAMPLES.md         what each bundled example teaches
```

## How it is put together

Data flow: **nodes + links → schema lookup → `glslGen`/`unityGen` evaluator →
GLSL program → preview WebGL canvas**; in parallel the converter maps the graph
through `data/mapping.json` for the other engine.

`data/*.json` is the source of truth for what a node type can do — its sockets,
inline widgets, default values and GLSL emission rule. Adding a node type
normally means editing JSON only. See `docs/NODE_SCHEMA.md`.

## Design lineage

The UI language follows **Pixel Normals** (dark professional studio theme) and
the node canvas follows **Pixel Music** (schema-driven nodes, icon rail,
palette, inspector), extended with the richer material-editor feel of
**Pixel 3D** (inline widgets, layered panels, live preview).

## Tests

Manual smoke test: load both example sets, connect every socket type, convert
each example in both directions, and confirm the preview renders without
console errors.
