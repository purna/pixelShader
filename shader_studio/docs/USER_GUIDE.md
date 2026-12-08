# User Guide

## First run

1. Serve the folder (`python3 -m http.server 8877`) and open `index.html`.
2. The last graph restores from autosave. Otherwise load an example:
   header **Examples** → pick one for the active engine.

## The screen

```
┌──────────────────────────────────────────────────────────────────┐
│ header: brand · Blender⇄Unity · Examples · Save/Open · Export    │
│              · Convert · code drawer toggle                      │
├────┬──────────────────────────────────────────┬──────────────────┤
│rail│  node canvas (pan/zoom, dot grid)        │ preview (3D)     │
│ +  │                                          ├──────────────────┤
│pal │  ┌────────┐      ┌────────────┐          │ inspector        │
│    │  │ node   ├──────┤ node       │          │ (selected node)  │
├────┴──┴────────┴──────┴────────────┴──────────┴──────────────────┤
│ code drawer: generated GLSL / ShaderLab + copy                   │
├──────────────────────────────────────────────────────────────────┤
│ status: nodes · links · conversion score · autosave · messages   │
└──────────────────────────────────────────────────────────────────┘
```

## Building your first shader (2 minutes)

1. Mode **Blender**. Palette → **Input** → add `Texture Coordinate`.
2. Palette → **Texture** → add `Noise Texture`; connect `TexCoord → Generated`
   to `Noise → Vector`.
3. Palette → **Color** → add `Color Ramp`; connect `Noise → Fac`.
4. Set two colors on the ramp (click the swatches on the node).
5. Palette → **Shader** → add `Principled BSDF`; connect
   `Color Ramp → Base Color`.
6. Palette → **Output** → add `Material Output`; connect
   `Principled → Surface`. The preview sphere lights up.

## Editing nodes

- **Move** — drag the header. **Pan** — drag empty canvas. **Zoom** — wheel.
- **Select** — click; `Shift+click` multi; drag-rectangle box-select.
- **Inline widgets** — unconnected inputs show a slider/color/vector widget
  right on the node. Connect a wire and the widget hides.
- **Inspector** — right panel; edit all properties, rename node, delete.
- **Context menu** — right-click a node: Duplicate, Disconnect, Delete.
- **Shortcuts** — `Delete` remove · `Ctrl/Cmd+D` duplicate · `F` fit view ·
  `Ctrl/Cmd+S` save · `Ctrl/Cmd+O` open · `Ctrl/Cmd+Z / Shift+Z` undo/redo.

## Variables

Create reusable values in the **Variables** panel (right side): float, int,
bool, color, vector 2 and vector 3. Each variable has a name, a type and a
live-editable value.

To use one in a shader, add the **Variable** node (Input category), then pick
the variable in the inspector — or use the `+ Float / + Int / + Bool / + Color
/ + Vector 3` buttons there to create-and-assign in one click. The node shows
a chip with the variable's name and current value.

Variable nodes wire into any input of the matching type; editing the variable
in the panel immediately updates the preview and generated code. Variables are
saved with the project and survive Blender ⇄ Unity conversion.

## Live preview

The preview panel renders the evaluated shader on a sphere (default), cube,
torus or plane. Pick a shape using the mesh buttons. Drag with a mouse or
swipe to rotate. You can also focus the preview and use the arrow keys.
Manual rotation pauses **Auto-spin**. Select it to resume spinning from the
current angle. The preview recompiles on every graph edit.
A red compile status in the pill means a graph issue; open the code drawer to
see the offending line.

## Converting between Blender and Unity

Press header **Convert** (or just flip the mode toggle): every node is mapped
through the conversion database. A report modal appears:

- green — direct 1:1 mapping
- blue — equivalent node, minor differences
- amber — approximated (behavior re-expressed; notes explain)
- red — unsupported (the node is dropped and listed so nothing is lost silently)

The score in the status pill estimates overall compatibility. Convert back
and forth to see how each engine expresses the same idea — that's the
fastest way to learn both.

## Import / export

- **Save / Open** — full project JSON (graph + positions + mode).
- **Export ▾** — Project JSON · Unity Shader Graph JSON · GLSL · ShaderLab.
- **Import** — Project JSON or Unity Shader Graph JSON.
- Autosave writes to `localStorage` every 5 s; clearing browser data clears it.

## Learning path

1. Load `Blender · Gradient Sphere` — read it node by node (hover tooltips).
2. Convert it to Unity with **Convert** — compare names and structure.
3. Load `Unity · Rim Light` — the same Fresnel idea, Unity's vocabulary.
4. Build the 2-minute shader above from scratch.
5. Read `EXAMPLES.md` — each bundled example teaches one concept.
