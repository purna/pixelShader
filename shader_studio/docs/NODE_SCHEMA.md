# Node Schema Specification

`data/blender-nodes.json` and `data/unity-nodes.json` are the source of truth
for every node type. The palette, node DOM, inspector, connection validator
and GLSL/ShaderLab evaluator all read from them. Adding a node type normally
means editing JSON only.

## Top level

```json
{
  "schemaVersion": "1.0",
  "engine": "blender",
  "socketTypes": { "float":  { "color": "#a1a1aa", "label": "Value" }, ... },
  "categories":  { "input":  { "color": "#8b5cf6", "label": "Input" }, ... },
  "outputType": "ShaderNodeOutputMaterial",
  "nodes": { "<TypeId>": { ...node definition... } }
}
```

- `socketTypes` — legal connection types with their socket dot color.
  Blender-mode types: `float`, `int`, `bool`, `vector`, `color`, `shader`,
  `geometry`. Unity-mode types: `float`, `int`, `bool`, `vector2`,
  `vector3`, `color`, `texture`, `matrix`, `dynamic`.
- `categories` — palette groups with accent colors (drives node header color).
- `outputType` — the node id acting as graph output (evaluator start point).

## Node definition

```json
"ShaderNodeMixRGB": {
  "title": "Mix Color",
  "category": "color",
  "description": "Mixes two colors by a factor",
  "blenderHint": "Node group: MixRGB (legacy name MixRGB)",
  "sockets": {
    "in":  [ { "name": "Fac",     "type": "float" },
             { "name": "Color1",  "type": "color" },
             { "name": "Color2",  "type": "color" } ],
    "out": [ { "name": "Color",   "type": "color" } ]
  },
  "props": {
    "blend_type": { "type": "enum",  "label": "Blend Type",
                    "options": ["MIX","ADD","MULTIPLY","SCREEN","OVERLAY"],
                    "default": "MIX" }
  },
  "widgets": {
    "Fac":     { "kind": "slider", "min": 0, "max": 1, "default": 0.5 },
    "Color1":  { "kind": "color",  "default": "#000000" },
    "Color2":  { "kind": "color",  "default": "#ffffff" }
  },
  "emit": { "kind": "expr",
            "glsl": "mix({Color1}, {Color2}, {Fac})",
            "blend.MIX":     "mix({Color1}, {Color2}, {Fac})",
            "blend.ADD":     "min({Color1} + {Color2}, 1.0)" }
}
```

### Field reference

| Field | Meaning |
| --- | --- |
| `title` | Display name on the node header. |
| `category` | Palette group + header color key. |
| `description` | Tooltip + inspector subtitle. |
| `sockets.in` / `sockets.out` | Ordered socket list; `name` is the substitution key in `emit`, `type` is a socketType key. |
| `props` | Inspector-only properties (dropdowns, numbers) — not sockets. |
| `widgets` | Inline editable defaults for *unconnected* input sockets, rendered on the node body. Kinds: `slider`, `number`, `color`, `vector2`, `vector3`, `checkbox`, `dropdown`, `text`. When a wire is connected the widget hides — exactly like Blender/Unity. |
| `emit` | The compiler rule (below). |
| `preview` | Optional `"color"` — show a small live color swatch on the node (evaluator feeds it). |

### Emit rules

| kind | Meaning |
| --- | --- |
| `expr` | GLSL template string; `{Socket}` placeholders are replaced with evaluated input expressions, `{prop}` with property values. Optional keyed variants (`blend.MIX`) chosen by property value; fall back to `glsl`. |
| `value` | Constant: `glsl` is the literal, `map` optionally maps property values to literals. |
| `input` | Reads a built-in varying/uniform: `uv`, `normal`, `position`, `time`, `tex:<prop>` etc. |
| `custom` | Reserved for future JS-emit hooks; unknown kinds are schema issues. |

Placeholder names must match socket names or property keys exactly — the
boot validator checks every template against the node's sockets/props.

## Widget rendering rules

- Unconnected inputs render the widget inline on the node (Blender-style);
  connected inputs hide it and show only the socket dot.
- `color` widgets are swatch + native color input; `slider` is a compact
  number with drag; `vector*` are stacked number rows.
- Widget edits write straight to `node.props[socketName]` and trigger
  re-evaluation — the node body and the compiled shader can never disagree.

## Validation at boot

`app.js` validates both schemas and lists issues in the console + status pill:

- unknown socket type or category
- `emit` placeholder without matching socket/prop
- missing `out` socket on the `outputType` node
- duplicate node ids across files
