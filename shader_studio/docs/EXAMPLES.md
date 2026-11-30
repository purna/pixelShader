# Bundled Examples

Each example is a JSON graph in `examples/`, listed in `js/examples.js`.
They are teaching material: small, readable, and they all convert cleanly to
the other engine — convert each one and compare the reports.

## Blender examples

| File | Graph | Teaches |
| --- | --- | --- |
| `bl_gradient_sphere.json` | TexCoord → ColorRamp → Principled → Output | Coordinates, gradients, first full chain |
| `bl_fresnel_mix.json` | Fresnel → MixRGB (teal/indigo) → Principled | Fresnel edge glow, mixing colors |
| `bl_noise_emission.json` | Noise Texture → ColorRamp → Emission → Output | Procedural patterns, emissive shaders |

## Unity examples

| File | Graph | Teaches |
| --- | --- | --- |
| `un_uv_gradient.json` | UV → Lerp(Color, Color) → Fragment Base Color | UV node, lerp, master stack output |
| `un_fresnel_rim.json` | Fresnel Effect → Multiply → Emission | Rim lighting, the classic Unity starter |
| `un_time_scroll.json` | Time → Multiply → Tiling&Offset → Noise → Base Color | Time animation, scrolling noise |

## Material Library (extracted from `material_examples/`)

The 20 Blender materials from `materials_examples/20materials.blend` were
extracted with a headless Blender script (`node groups expanded`), then
distilled into studio examples that keep the real colors, scales and roughness
values of each material:

`BL · Wood`, `BL · Shiny Wood`, `BL · Lava`, `BL · Rainbow`, `BL · Glass`,
`BL · Water`, `BL · Chromium`, `BL · Gold`, `BL · Rusty Metal`, `BL · Rock`,
`BL · Cement`, `BL · Glossy Metal`, `BL · Goo`, `BL · Magic`,
`BL · Electricity`, `BL · Abstract Glowing`, `BL · Abstract Circles`,
`BL · Cracked Ground`, `BL · Gelatin`, `BL · Bricks`.

Notes on fidelity — the originals rely on node types the studio doesn't model
yet (Brick Texture, Glass/Transparent BSDF, Displacement, node groups), so each
example rebuilds the look with supported nodes: emission strength is carried on
Principled `Emission Strength`, displacements become ramp-driven roughness or
bump chains, and BSDF mixes become MixRGB color blends.

Two Unity examples recreate the `.shadergraph`/`.mat` reference files:

- `SG · Blend Node (unity)` — the Blend-node sample (linear light mode, noise
  lerped between two colors).
- `SG · Lit Template (unity)` — the URP Lit template defaults
  (fresnel edge over a grey metallic base).

## DL · examples (downloaded shaders)

Six shaders were pulled from the MIT-licensed
[Infinitode/Material-Library](https://github.com/Infinitode/Material-Library)
and bundled here:

| Example | Source file | Chain |
| --- | --- | --- |
| `DL · Luminous Radiance` | `deformed-metal-7.blend` | Voronoi → ramps → Principled (metal 0.99) |
| `DL · Surreal Spark` | `experimental-20.blend` | Noise(44) → gold→blue ramp |
| `DL · Surreal Glow` | `experimental-33.blend` | Noise(16) → green→violet ramp |
| `DL · Ethereal Vortex` | `experimental-47.blend` | Noise(22) → chartreuse→indigo ramp |
| `DL · Surreal Shimmer` | `experimental-5.blend` | Noise(32) → teal→mauve ramp |
| `DL · Cosmic Spark Glass` | `glass-2.blend` | Amber base, voronoi roughness variation |

The original `.blend` files live in [`material_examples/downloaded/`](../material_examples/downloaded/)
with full attribution in its `CREDITS.md`. Their node chains were re-expressed
with supported nodes (the studio has no Glass BSDF or Object-coordinate
output; glass uses a high-gloss Principled stand-in, and `Generated`
coordinates substitute for `Object`).

## Round-trip idea

`bl_fresnel_mix.json` → convert → looks like `un_fresnel_rim.json`.
`un_time_scroll.json` → convert → Blender Math/Wave equivalent.
Comparing both directions is the core lesson of the app.
