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

## Round-trip idea

`bl_fresnel_mix.json` → convert → looks like `un_fresnel_rim.json`.
`un_time_scroll.json` → convert → Blender Math/Wave equivalent.
Comparing both directions is the core lesson of the app.
