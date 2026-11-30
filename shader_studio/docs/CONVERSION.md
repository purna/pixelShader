# Conversion Specification

`converter.js` converts a whole graph between the Blender node editor and the
Unity Shader Graph representation, using `data/mapping.json`.

## Mapping file format

```json
{
  "mappingVersion": "1.0",
  "blenderToUnity": {
    "ShaderNodeMath": {
      "unity": "Multiply",
      "strategy": "direct",
      "socketMap": { "Value": "A", "Value_001": "B" },
      "propMap":  { "operation": { "MULTIPLY": "op-mul", "ADD": "op-add" } },
      "notes": "Operations map 1:1; unsupported ops fall back with a report entry."
    }
  },
  "unityToBlender": { ...same shape, reversed... }
}
```

- `strategy` — one of:
  - `direct` — same concept, sockets rename cleanly (100%).
  - `equivalent` — the engine's closest node; minor semantic differences noted.
  - `approximate` — re-expressed with several nodes or altered behavior;
    the report explains how.
  - `unsupported` — the node is dropped (its links are cut) and the report
    lists it prominently so nothing is lost silently.
- `socketMap` — Blender socket name → Unity port name. Blender auto-suffixes
  duplicate names (`Value`, `Value_001`); the converter normalizes before
  lookup.
- `propMap` — per-property value translation (enums mostly).
- For `approximate` mappings an optional `expansion` field describes a
  mini-subgraph the converter may synthesize (reserved for future use).

## Conversion algorithm

1. **Walk** the graph from the output node (unreachable nodes convert too,
   but are reported as orphans).
2. **Map types**: node type via the table; socket names via `socketMap`
   (normalized); property values via `propMap`.
3. **Rewire structure**: the engines differ at the top:
   - Blender ends in `Material Output → Surface` fed by a **Shader** socket
     (Principled/Mix/Add Shader chain). 
   - Unity Shader Graph ends in master nodes (`Fragment` block: Base Color,
     Normal, Emission, Alpha...). The converter translates the final shader
     chain into assignments on the Fragment master node: the top shader node's
     color output feeds **Base Color**, its emission feeds **Emission**.
4. **Quantify**: every node becomes a report row
   `{ node, from, to, strategy, note }` with counts per strategy and a
   compatibility score `= (direct + equivalent + 0.5·approximate) / total`.
5. **Return** `{ graph, report }`. The UI shows the report in a modal with
   per-strategy color coding; the status pill shows the score.

## Unity Shader Graph JSON (export)

Unity's real `.shadergraph` files are Unity-serialized JSON
(`m_ObjectHiddenIds`, serialized GUID references…). Pixel Shader Studio
exports a **Unity-flavored JSON** that mirrors the readable structure:

```json
{
  "format": "pixel-shader-studio/unity-graph",
  "engine": "unity",
  "name": "MyShader",
  "nodes": [
    { "id": "n1", "type": "SampleTexture2D",
      "position": {"x": 100, "y": 200},
      "ports": [{"name":"UV","direction":"input","type":"vector2"}],
      "properties": {"texture": "checkers"} }
  ],
  "edges": [ { "outputNode": "n1", "outputPort": "RGBA",
               "inputNode": "n2", "inputPort": "A" } ],
  "properties": [ {"name":"MyTexture","type":"texture2D","exposed":true} ]
}
```

`project.js` imports this same format (plus our project JSON), so round-trip
export → import preserves nodes, positions, properties and edges.

## Known conversion limitations

- Pure-shader chains (SDF raymarch-style) have no Unity equivalent beyond
  Unlit masters; reported as `approximate`.
- Blender's per-node node-group instancing converts flattened.
- Unity vertex-stage-only graphs (custom mesh deformation) are out of scope —
  the converter targets fragment surface work.
