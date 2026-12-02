/* examples.js — bundled example graphs (see docs/EXAMPLES.md) */
(function () {
  'use strict';

  const N = (type, x, y, props) => ({ id: type + '_' + Math.random().toString(36).slice(2, 7), type, x, y, props: props || {} });
  const L = (a, ap, b, bp) => ({ id: 'l_' + Math.random().toString(36).slice(2, 8), from: { node: a.id, port: ap }, to: { node: b.id, port: bp } });

  function mk(name, mode, nodesFn, linksFn) {
    const nodes = nodesFn();
    return {
      name, mode,
      graph: {
        meta: { mode, name, version: 1 },
        nodes,
        links: linksFn(nodes)
      }
    };
  }

  const Examples = [
    mk('Gradient Sphere', 'blender', () => [
      N('ShaderNodeTexCoord', -720, 20),
      N('ShaderNodeTexGradient', -500, 20, { Vector: [0, 0, 0] }),
      N('ShaderNodeValToRGB', -280, 20, { Color1: '#0b0d12', Color2: '#ec4899', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -60, 20, { Roughness: 0.35, Metallic: 0.1 }),
      N('ShaderNodeOutputMaterial', 160, 20)
    ], (n) => [
      L(n[0], 'UV', n[1], 'Vector'),
      L(n[1], 'Fac', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Base Color'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    mk('Fresnel Mix', 'blender', () => [
      N('ShaderNodeFresnel', -620, 40, { IOR: 1.45 }),
      N('ShaderNodeRGB', -720, -140, { Color: '#14b8a6' }),
      N('ShaderNodeRGB', -720, 220, { Color: '#6366f1' }),
      N('ShaderNodeMixRGB', -470, 40, { blend_type: 'MIX', Fac: 0.5 }),
      N('ShaderNodeBsdfPrincipled', -250, 40, { Roughness: 0.25, Metallic: 0.0 }),
      N('ShaderNodeOutputMaterial', 160, 40)
    ], (n) => [
      L(n[0], 'Fac', n[3], 'Fac'),
      L(n[1], 'Color', n[3], 'Color1'),
      L(n[2], 'Color', n[3], 'Color2'),
      L(n[3], 'Color', n[4], 'Base Color'),
      L(n[4], 'BSDF', n[5], 'Surface')
    ]),

    mk('Noise Emission', 'blender', () => [
      N('ShaderNodeTexCoord', -640, 20),
      N('ShaderNodeTexNoise', -500, 20, { Scale: 6.0, Detail: 4.0, Roughness: 0.55 }),
      N('ShaderNodeValToRGB', -280, 20, { Color1: '#160602', Color2: '#ff9d3c', interpolation: 'LINEAR' }),
      N('ShaderNodeEmission', -60, 20, { Strength: 2.2 }),
      N('ShaderNodeOutputMaterial', 160, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Color'),
      L(n[3], 'Emission', n[4], 'Surface')
    ]),

    mk('UV Gradient', 'unity', () => [
      N('UV', -620, 10),
      N('Color', -620, 180, { Default: '#6366f1' }),
      N('Color', -620, -160, { Default: '#ec4899' }),
      N('Lerp', -440, 10),
      N('FragmentOutput', -3-60, 10)
    ], (n) => [
      L(n[0], 'UV', n[3], 'T'),
      L(n[1], 'Out', n[3], 'A'),
      L(n[2], 'Out', n[3], 'B'),
      L(n[3], 'Out', n[4], 'Base Color')
    ]),

    mk('Fresnel Rim', 'unity', () => [
      N('FresnelEffect', -620, 10, { Power: 3.0 }),
      N('Color', -620, 190, { Default: '#818cf8' }),
      N('Multiply', -400, 10),
      N('FragmentOutput', -160, 10, { 'Base Color': '#0b0d12' })
    ], (n) => [
      L(n[0], 'Out', n[2], 'A'),
      L(n[1], 'Out', n[2], 'B'),
      L(n[2], 'Out', n[3], 'Emission')
    ]),

    mk('Time Scroll Noise', 'unity', () => [
      N('UV', -780, -120),
      N('Time', -780, 60),
      N('Multiply', -780, 230, { A: 1.0, B: 0.08 }),
      N('Vector2', -640, 120, { X: 3.0, Y: 3.0 }),
      N('TilingAndOffset', -540, 10),
      N('GradientNoise', -3-60, 10, { Scale: 8.0 }),
      N('Lerp', -60, 10, { T: 0.5 }),
      N('Color', -330, 190, { Default: '#14161b' }),
      N('Color', -330, 350, { Default: '#818cf8' }),
      N('FragmentOutput', 160, 10)
    ], (n) => [
      L(n[0], 'UV', n[4], 'UV'),
      L(n[1], 'Time', n[2], 'A'),
      L(n[2], 'Out', n[4], 'Offset'),
      L(n[3], 'Out', n[4], 'Tiling'),
      L(n[4], 'Out', n[5], 'UV'),
      L(n[5], 'Out', n[6], 'T'),
      L(n[7], 'Out', n[6], 'A'),
      L(n[8], 'Out', n[6], 'B'),
      L(n[6], 'Out', n[9], 'Base Color')
    ])
  ];

  /* ---- Material Library — distilled from material_examples/20materials.blend ----
     Each example keeps the real colors, scales and roughness values of the
     original Blender material, rebuilt with the nodes this studio supports. */

  const Out = (x, y) => N('ShaderNodeOutputMaterial', x, y);

  const matExamples = [
    /* Wood — stretched noise grain + two-tone ramp (real: scale [7.5,0.2,1]) */
    mk('BL · Wood', 'blender', () => [
      N('ShaderNodeTexCoord', -760, 20),
      N('ShaderNodeMapping', -560, 20, { Scale: [7.5, 0.2, 1.0] }),
      N('ShaderNodeTexNoise', -360, 20, { Scale: 2.0, Detail: 2.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -160, 20, { Color1: '#291206', Color2: '#ff8f30', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', 60, 20, { Roughness: 0.45, Metallic: 0.0 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Vector', n[2], 'Vector'),
      L(n[2], 'Factor', n[3], 'Fac'),
      L(n[3], 'Color', n[4], 'Base Color'),
      L(n[4], 'BSDF', n[5], 'Surface')
    ]),

    /* Shiny Wood — darker, glossier variant */
    mk('BL · Shiny Wood', 'blender', () => [
      N('ShaderNodeTexCoord', -760, 20),
      N('ShaderNodeMapping', -560, 20, { Scale: [10.5, 1.5, 1.0] }),
      N('ShaderNodeTexNoise', -360, 20, { Scale: 2.2, Detail: 2.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -160, 20, { Color1: '#290a03', Color2: '#ff3311', interpolation: 'EASE' }),
      N('ShaderNodeBsdfPrincipled', 60, 20, { Roughness: 0.15, Metallic: 0.0 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Vector', n[2], 'Vector'),
      L(n[2], 'Factor', n[3], 'Fac'),
      L(n[3], 'Color', n[4], 'Base Color'),
      L(n[4], 'BSDF', n[5], 'Surface')
    ]),

    /* Lava — cracked crust over glowing molten rock (real emission 2.5) */
    mk('BL · Lava', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeMapping', -640, 20, { Location: [1.6, 0, 0], Scale: [1.8, 1.0, 1.0] }),
      N('ShaderNodeTexNoise', -460, 20, { Scale: 5.0, Detail: 10.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -280, 20, { Color1: '#d8210a', Color2: '#0e0e0e', interpolation: 'LINEAR' }),
      N('ShaderNodeValToRGB', -280, 220, { Color1: '#0b0b0b', Color2: '#999999', interpolation: 'LINEAR' }),
      N('ShaderNodeMath', -100, 120, { operation: 'MULTIPLY', Value: 1.0, Value_001: 2.5 }),
      N('ShaderNodeEmission', 60, 120),
      N('ShaderNodeBsdfPrincipled', 60, -60, { Roughness: 0.7, Metallic: 0.2, 'Emission Strength': 1.5 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Vector', n[2], 'Vector'),
      L(n[2], 'Factor', n[3], 'Fac'),
      L(n[2], 'Factor', n[4], 'Fac'),
      L(n[3], 'Color', n[6], 'Color'),
      L(n[4], 'Color', n[5], 'Value'),
      L(n[5], 'Value', n[6], 'Strength'),
      L(n[4], 'Color', n[7], 'Roughness'),
      L(n[6], 'Emission', n[7], 'Emission'),
      L(n[7], 'BSDF', n[8], 'Surface')
    ]),

    /* Rainbow — hue shifted by gradient along the surface */
    mk('BL · Rainbow', 'blender', () => [
      N('ShaderNodeTexCoord', -640, 40),
      N('ShaderNodeTexGradient', -460, 40),
      N('ShaderNodeRGB', -460, 240, { Color: '#ff0000' }),
      N('ShaderNodeHueSaturation', -220, 100),
      N('ShaderNodeEmission', -20, 100, { Strength: 1.3 }),
      Out(280, 100)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Fac', n[3], 'Hue'),
      L(n[2], 'Color', n[3], 'Color'),
      L(n[3], 'Color', n[4], 'Color'),
      L(n[4], 'Emission', n[5], 'Surface')
    ]),

    /* Glass — stained-glass crackle (real: voronoi + 9-stop ramp + hue shift) */
    mk('BL · Glass', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexVoronoi', -620, 20, { Scale: 10.0 }),
      N('ShaderNodeValToRGB', -420, 20, { Color1: '#b3320d', Color2: '#6700d1', interpolation: 'EASE' }),
      N('ShaderNodeHueSaturation', -220, 20, { Hue: 0.5, Saturation: 1.0, Value: 1.0 }),
      N('ShaderNodeBsdfPrincipled', 20, 20, { Roughness: 0.08, Metallic: 0.1 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Distance', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Color'),
      L(n[3], 'Color', n[4], 'Base Color'),
      L(n[4], 'BSDF', n[5], 'Surface')
    ]),

    /* Water — fresnel sheen over ripples */
    mk('BL · Water', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexNoise', -620, 20, { Scale: 2.5, Detail: 3.0, Roughness: 0.5 }),
      N('ShaderNodeBump', -420, 20, { Strength: 0.4, Distance: 0.3 }),
      N('ShaderNodeFresnel', -420, 220, { IOR: 1.05 }),
      N('ShaderNodeRGB', -620, 260, { Color: '#7080ff' }),
      N('ShaderNodeRGB', -620, 420, { Color: '#5b70c6' }),
      N('ShaderNodeMixRGB', -180, 220, { blend_type: 'MIX', Fac: 0.4 }),
      N('ShaderNodeBsdfPrincipled', 60, 60, { Roughness: 0.03, Metallic: 0.15 }),
      Out(280, 60)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Height'),
      L(n[0], 'Normal', n[3], 'Normal'),
      L(n[3], 'Fac', n[6], 'Fac'),
      L(n[4], 'Color', n[6], 'Color1'),
      L(n[5], 'Color', n[6], 'Color2'),
      L(n[6], 'Color', n[7], 'Base Color'),
      L(n[2], 'Normal', n[3], 'Normal'),
      L(n[7], 'BSDF', n[8], 'Surface')
    ]),

    /* Chromium — brushed dark chrome (real: metallic, rough 0.15) */
    mk('BL · Chromium', 'blender', () => [
      N('ShaderNodeTexCoord', -760, 20),
      N('ShaderNodeTexNoise', -560, 20, { Scale: 10.0, Detail: 10.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -360, 20, { Color1: '#000000', Color2: '#4c4c4c', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -140, 20, { Roughness: 0.15, Metallic: 1.0, 'Base Color': '#cccccc' }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Roughness'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* Gold — warm metallic with crack variation */
    mk('BL · Gold', 'blender', () => [
      N('ShaderNodeTexCoord', -760, 20),
      N('ShaderNodeTexNoise', -560, 20, { Scale: 3.0, Detail: 3.2, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -360, 20, { Color1: '#e79e48', Color2: '#a56e2f', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -140, 20, { Roughness: 0.35, Metallic: 1.0 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Base Color'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* Rusty Metal — steel with rust patches (real: crack-ramp driven mix) */
    mk('BL · Rusty Metal', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexNoise', -620, 20, { Scale: 5.0, Detail: 12.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -440, 20, { Color1: '#000000', Color2: '#ffffff', interpolation: 'LINEAR' }),
      N('ShaderNodeRGB', -440, 240, { Color: '#cccccc' }),
      N('ShaderNodeRGB', -440, 400, { Color: '#8b3a12' }),
      N('ShaderNodeMixRGB', -240, 220, { blend_type: 'MIX' }),
      N('ShaderNodeBsdfPrincipled', -20, 100, { Roughness: 0.55, Metallic: 1.0 }),
      Out(280, 100)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[5], 'Fac'),
      L(n[3], 'Color', n[5], 'Color1'),
      L(n[4], 'Color', n[5], 'Color2'),
      L(n[5], 'Color', n[6], 'Base Color'),
      L(n[6], 'BSDF', n[7], 'Surface')
    ]),

    /* Rock — voronoi cell edges + noise detail */
    mk('BL · Rock', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexVoronoi', -620, 20, { Scale: 5.0 }),
      N('ShaderNodeTexNoise', -620, 220, { Scale: 10.0, Detail: 10.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -420, 100, { Color1: '#110703', Color2: '#707070', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -220, 60, { Roughness: 0.78, Metallic: 0.0 }),
      Out(280, 60)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[0], 'Generated', n[2], 'Vector'),
      L(n[1], 'Distance', n[3], 'Fac'),
      L(n[3], 'Color', n[4], 'Base Color'),
      L(n[3], 'Color', n[4], 'Roughness'),
      L(n[4], 'BSDF', n[5], 'Surface')
    ]),

    /* Cement — concrete grey with fine grain (real rough 0.58) */
    mk('BL · Cement', 'blender', () => [
      N('ShaderNodeTexCoord', -760, 20),
      N('ShaderNodeTexNoise', -560, 20, { Scale: 14.0, Detail: 10.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -360, 20, { Color1: '#dedede', Color2: '#c2c2c2', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -140, 20, { Roughness: 0.58, Metallic: 0.0, 'Base Color': '#a8a8a8' }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Base Color'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* Glossy Metal — green/blue sheen (real colors) */
    mk('BL · Glossy Metal', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexGradient', -620, 20),
      N('ShaderNodeValToRGB', -440, 20, { Color1: '#18ff69', Color2: '#1850b8', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -220, 20, { Roughness: 0.2, Metallic: 1.0 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Fac', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Base Color'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* Goo — bioluminescent slime (real: scale 4, bright green #98ff19) */
    mk('BL · Goo', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexNoise', -620, 20, { Scale: 4.0, Detail: 6.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -420, 20, { Color1: '#0a5530', Color2: '#98ff19', interpolation: 'EASE' }),
      N('ShaderNodeBsdfPrincipled', -220, 60, { Roughness: 0.2, Metallic: 0.1, 'Emission Strength': 0.4 }),
      Out(280, 60)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Base Color'),
      L(n[2], 'Color', n[3], 'Emission'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* Magic — electric blue/red glow filaments */
    mk('BL · Magic', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexNoise', -620, 20, { Scale: 6.0, Detail: 8.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -440, 20, { Color1: '#000000', Color2: '#ffffff', interpolation: 'LINEAR' }),
      N('ShaderNodeRGB', -440, 240, { Color: '#0209d9' }),
      N('ShaderNodeRGB', -440, 400, { Color: '#ff0430' }),
      N('ShaderNodeMixRGB', -240, 200, { blend_type: 'MIX' }),
      N('ShaderNodeEmission', -40, 200, { Strength: 2.0 }),
      Out(280, 200)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[5], 'Fac'),
      L(n[3], 'Color', n[5], 'Color1'),
      L(n[4], 'Color', n[5], 'Color2'),
      L(n[5], 'Color', n[6], 'Color'),
      L(n[6], 'Emission', n[7], 'Surface')
    ]),

    /* Electricity — jagged distorted bands, strong emission */
    mk('BL · Electricity', 'blender', () => [
      N('ShaderNodeTexCoord', -760, 20),
      N('ShaderNodeTexWave', -560, 20, { Scale: 5.0, Distortion: 4.75, Detail: 10.0, bands_direction: 'DIAGONAL' }),
      N('ShaderNodeValToRGB', -360, 20, { Color1: '#000000', Color2: '#ffffff', interpolation: 'LINEAR' }),
      N('ShaderNodeEmission', -160, 20, { Color: '#c1cc26', Strength: 2.0 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Fac', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Color'),
      L(n[3], 'Emission', n[4], 'Surface')
    ]),

    /* Abstract Glowing — teal bands over noise (real color #14b8aa) */
    mk('BL · Abstract Glowing', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 40),
      N('ShaderNodeTexWave', -620, 40, { Scale: 5.0, Distortion: 2.0, Detail: 4.0, bands_direction: 'DIAGONAL' }),
      N('ShaderNodeTexNoise', -620, 240, { Scale: 5.0, Detail: 2.0, Roughness: 0.5 }),
      N('ShaderNodeMath', -420, 120, { operation: 'ADD', Value: 0.0, Value_001: 0.5 }),
      N('ShaderNodeValToRGB', -260, 120, { Color1: '#000000', Color2: '#14b8aa', interpolation: 'LINEAR' }),
      N('ShaderNodeEmission', -60, 120, { Strength: 1.5 }),
      Out(280, 120)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[0], 'Generated', n[2], 'Vector'),
      L(n[1], 'Fac', n[3], 'Value'),
      L(n[2], 'Factor', n[3], 'Value_001'),
      L(n[3], 'Value', n[4], 'Fac'),
      L(n[4], 'Color', n[5], 'Color'),
      L(n[5], 'Emission', n[6], 'Surface')
    ]),

    /* Abstract Circles — orange rings (real base #cc4905, rings 5) */
    mk('BL · Abstract Circles', 'blender', () => [
      N('ShaderNodeTexCoord', -760, 20),
      N('ShaderNodeTexVoronoi', -560, 20, { Scale: 5.0 }),
      N('ShaderNodeValToRGB', -360, 20, { Color1: '#000000', Color2: '#ffffff', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -140, 20, { 'Base Color': '#cc4905', Roughness: 0.7, Metallic: 0.0 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Distance', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Roughness'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* Cracked Ground — dark cracked earth (real: voronoi outlines) */
    mk('BL · Cracked Ground', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexVoronoi', -620, 20, { Scale: 20.0 }),
      N('ShaderNodeValToRGB', -420, 20, { Color1: '#848484', Color2: '#282828', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -220, 60, { Roughness: 1.0, Metallic: 0.0 }),
      Out(280, 60)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Distance', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Base Color'),
      L(n[2], 'Color', n[3], 'Roughness'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* Gelatin — translucent pink jelly sheen (real: emission 1.1, clear 0.2) */
    mk('BL · Gelatin', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexNoise', -620, 20, { Scale: 1.5, Detail: 2.0, Roughness: 0.5 }),
      N('ShaderNodeBump', -420, 20, { Strength: 0.35, Distance: 0.3 }),
      N('ShaderNodeFresnel', -420, 220, { IOR: 1.45 }),
      N('ShaderNodeRGB', -620, 260, { Color: '#c539c6' }),
      N('ShaderNodeMixRGB', -200, 120, { blend_type: 'MIX' }),
      N('ShaderNodeBsdfPrincipled', 40, 60, { Roughness: 0.15, Metallic: 0.0 }),
      Out(280, 60)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Height'),
      L(n[2], 'Normal', n[3], 'Normal'),
      L(n[3], 'Fac', n[5], 'Fac'),
      L(n[4], 'Color', n[5], 'Color1'),
      L(n[5], 'Color', n[6], 'Base Color'),
      L(n[6], 'BSDF', n[7], 'Surface')
    ]),

    /* Bricks — warm terracotta tone */
    mk('BL · Bricks', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeMapping', -640, 20, { Scale: [2.5, 2.5, 1.0] }),
      N('ShaderNodeTexNoise', -460, 20, { Scale: 6.0, Detail: 4.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -260, 20, { Color1: '#5b4738', Color2: '#ffa876', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -40, 20, { Roughness: 1.0, Metallic: 0.0 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Vector', n[2], 'Vector'),
      L(n[2], 'Factor', n[3], 'Fac'),
      L(n[3], 'Color', n[4], 'Base Color'),
      L(n[4], 'BSDF', n[5], 'Surface')
    ]),

    /* Unity — the repo's .shadergraph Blend sample (BlendMode 13, linear light) */
    mk('SG · Blend Node (unity)', 'unity', () => [
      N('UV', -700, -120),
      N('GradientNoise', -520, -60, { Scale: 6.0 }),
      N('Color', -520, 140, { Default: '#0b0d12' }),
      N('Color', -520, 300, { Default: '#ec4899' }),
      N('Lerp', -300, 60, { T: 0.5 }),
      N('Multiply', -120, -60, { B: 1.5 }),
      N('FragmentOutput', 120, 20)
    ], (n) => [
      L(n[0], 'UV', n[1], 'UV'),
      L(n[1], 'Out', n[4], 'T'),
      L(n[2], 'Out', n[4], 'A'),
      L(n[3], 'Out', n[4], 'B'),
      L(n[4], 'Out', n[5], 'A'),
      L(n[5], 'Out', n[6], 'Emission')
    ]),

    /* Unity — URP Lit template defaults (metallic/smoothness look) */
    mk('SG · Lit Template (unity)', 'unity', () => [
      N('FresnelEffect', -620, 40, { Power: 2.0 }),
      N('Color', -620, 220, { Default: '#b7bcc9' }),
      N('Multiply', -400, 100),
      N('FragmentOutput', -160, 100, { 'Base Color': '#8a8f9c' })
    ], (n) => [
      L(n[0], 'Out', n[2], 'A'),
      L(n[1], 'Out', n[2], 'B'),
      L(n[2], 'Out', n[3], 'Emission')
    ]),

    /* ---- DL · examples distilled from downloaded CC0/MIT shader files ----
       Source files: material_examples/downloaded/ (see CREDITS.md).
       Origin: Infinitode/Material-Library (MIT) — node chains re-expressed
       with supported nodes; colors, metallic/roughness and noise scales kept. */

    /* deformed-metal-7.blend: voronoi relief + bronze ramp, metallic 0.99 */
    mk('DL · Luminous Radiance', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexVoronoi', -620, 20, { Scale: 1.2 }),
      N('ShaderNodeValToRGB', -420, 40, { Color1: '#cd7f32', Color2: '#3d1e09', interpolation: 'EASE' }),
      N('ShaderNodeValToRGB', -420, 240, { Color1: '#000000', Color2: '#ffffff', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -180, 80, { Metallic: 0.99, Roughness: 0.46 }),
      Out(280, 80)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Distance', n[2], 'Fac'),
      L(n[2], 'Color', n[4], 'Base Color'),
      L(n[1], 'Color', n[3], 'Fac'),
      L(n[3], 'Color', n[4], 'Roughness'),
      L(n[4], 'BSDF', n[5], 'Surface')
    ]),

    /* experimental-20.blend: high-detail object noise, gold→blue ramp */
    mk('DL · Surreal Spark', 'blender', () => [
      N('ShaderNodeTexCoord', -760, 20),
      N('ShaderNodeTexNoise', -560, 20, { Scale: 44.0, Detail: 2.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -340, 20, { Color1: '#95751e', Color2: '#6a8ae1', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -120, 20, { Metallic: 0.97, Roughness: 0.68 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Base Color'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* experimental-33.blend: green→violet glow noise */
    mk('DL · Surreal Glow', 'blender', () => [
      N('ShaderNodeTexCoord', -760, 20),
      N('ShaderNodeTexNoise', -560, 20, { Scale: 16.0, Detail: 2.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -340, 20, { Color1: '#61bd05', Color2: '#9e42fa', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -120, 20, { Metallic: 0.22, Roughness: 0.95 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Base Color'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* experimental-47.blend: vortex swirl palette */
    mk('DL · Ethereal Vortex', 'blender', () => [
      N('ShaderNodeTexCoord', -760, 20),
      N('ShaderNodeTexNoise', -560, 20, { Scale: 22.0, Detail: 2.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -340, 20, { Color1: '#b1b62c', Color2: '#4e49d3', interpolation: 'EASE' }),
      N('ShaderNodeBsdfPrincipled', -120, 20, { Metallic: 0.33, Roughness: 0.61 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Base Color'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* experimental-5.blend: teal→mauve shimmer */
    mk('DL · Surreal Shimmer', 'blender', () => [
      N('ShaderNodeTexCoord', -760, 20),
      N('ShaderNodeTexNoise', -560, 20, { Scale: 32.0, Detail: 2.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -340, 20, { Color1: '#448454', Color2: '#bb7bab', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', -120, 20, { Metallic: 0.002, Roughness: 0.8 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Base Color'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* glass-2.blend: amber glass (studio has no Glass BSDF — principled stand-in) */
    mk('DL · Cosmic Spark Glass', 'blender', () => [
      N('ShaderNodeRGB', -560, 20, { Color: '#da9436' }),
      N('ShaderNodeMapping', -560, 220, { Scale: [2.0, 2.0, 2.0] }),
      N('ShaderNodeTexCoord', -760, 220),
      N('ShaderNodeTexVoronoi', -360, 220, { Scale: 3.0 }),
      N('ShaderNodeBsdfPrincipled', -160, 40, { Roughness: 0.08, Metallic: 0.3 }),
      Out(280, 40)
    ], (n) => [
      L(n[2], 'Generated', n[1], 'Vector'),
      L(n[1], 'Vector', n[3], 'Vector'),
      L(n[0], 'Color', n[4], 'Base Color'),
      L(n[3], 'Color', n[4], 'Roughness'),
      L(n[4], 'BSDF', n[5], 'Surface')
    ]),

    /* ---- node-tour examples: one or two nodes each, straight from the palette ---- */

    /* Image Texture node in CHECKER mode — the classic grid */
    mk('BL · Checker Board', 'blender', () => [
      N('ShaderNodeTexCoord', -700, 20),
      N('ShaderNodeTexImage', -500, 20, { source: 'CHECKER' }),
      N('ShaderNodeHueSaturation', -280, 20, { Hue: 0.5, Saturation: 0.9, Value: 1.0 }),
      N('ShaderNodeBsdfPrincipled', -60, 20, { Roughness: 0.6, Metallic: 0.0 }),
      Out(280, 20)
    ], (n) => [
      L(n[0], 'UV', n[1], 'Vector'),
      L(n[1], 'Color', n[2], 'Color'),
      L(n[2], 'Color', n[3], 'Base Color'),
      L(n[3], 'BSDF', n[4], 'Surface')
    ]),

    /* Voronoi cells as glossy crystal plates + bump relief */
    mk('BL · Crystal Cells', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexVoronoi', -620, 20, { Scale: 6.0 }),
      N('ShaderNodeValToRGB', -420, 20, { Color1: '#1c2f5e', Color2: '#7fe3ff', interpolation: 'LINEAR' }),
      N('ShaderNodeBump', -220, 20, { Strength: 0.7, Distance: 0.5 }),
      N('ShaderNodeFresnel', -220, 220, { IOR: 1.8 }),
      N('ShaderNodeMixRGB', -20, 120, { blend_type: 'SCREEN' }),
      N('ShaderNodeBsdfPrincipled', 180, 40, { Roughness: 0.12, Metallic: 0.6 }),
      Out(400, 40)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Color', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Height'),
      L(n[1], 'Distance', n[5], 'Color1'),
      L(n[3], 'Normal', n[4], 'Normal'),
      L(n[4], 'Fac', n[5], 'Color2'),
      L(n[5], 'Color', n[6], 'Base Color'),
      L(n[3], 'Normal', n[6], 'Emission'),
      L(n[6], 'BSDF', n[7], 'Surface')
    ]),

    /* SeparateXYZ / CombineXYZ — channels as scalars */
    mk('BL · Channel Split', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeSeparateXYZ', -620, 20),
      N('ShaderNodeMath', -420, -60, { operation: 'MULTIPLY', Value: 1.0, Value_001: 0.5 }),
      N('ShaderNodeCombineXYZ', -220, 20),
      N('ShaderNodeTexGradient', -20, 20),
      N('ShaderNodeValToRGB', 180, 20, { Color1: '#ff5d47', Color2: '#38e8ff', interpolation: 'LINEAR' }),
      N('ShaderNodeBsdfPrincipled', 380, 20, { Roughness: 0.3, Metallic: 0.1 }),
      Out(580, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'X', n[2], 'Value'),
      L(n[2], 'Value', n[3], 'X'),
      L(n[1], 'Z', n[3], 'Z'),
      L(n[3], 'Vector', n[4], 'Vector'),
      L(n[4], 'Fac', n[5], 'Fac'),
      L(n[5], 'Color', n[6], 'Base Color'),
      L(n[6], 'BSDF', n[7], 'Surface')
    ]),

    /* Bright/Contrast post-processing on a noise base */
    mk('BL · Bright Contrast', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexNoise', -620, 20, { Scale: 7.0, Detail: 5.0, Roughness: 0.5 }),
      N('ShaderNodeValToRGB', -420, 20, { Color1: '#20242e', Color2: '#cfd6e4', interpolation: 'LINEAR' }),
      N('ShaderNodeBrightContrast', -200, 20, { Bright: 0.05, Contrast: 0.6 }),
      N('ShaderNodeBsdfPrincipled', 20, 20, { Roughness: 0.5, Metallic: 0.0 }),
      Out(400, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Factor', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Color'),
      L(n[3], 'Color', n[4], 'Base Color'),
      L(n[4], 'BSDF', n[5], 'Surface')
    ]),

    /* Map Range — remap a wave into a controllable band */
    mk('BL · Remap Bands', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexWave', -620, 20, { Scale: 3.0, Distortion: 0.4, Detail: 2.0, bands_direction: 'Z' }),
      N('ShaderNodeMapRange', -400, 20, { 'From Min': 0.0, 'From Max': 1.0, 'To Min': 0.35, 'To Max': 0.75 }),
      N('ShaderNodeValToRGB', -180, 20, { Color1: '#301048', Color2: '#ffb84d', interpolation: 'LINEAR' }),
      N('ShaderNodeEmission', 40, 20, { Strength: 1.6 }),
      Out(400, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Fac', n[2], 'Value'),
      L(n[2], 'Result', n[3], 'Fac'),
      L(n[3], 'Color', n[4], 'Color'),
      L(n[4], 'Emission', n[5], 'Surface')
    ]),

    /* Gamma node — pushing a gradient into a punchier curve */
    mk('BL · Gamma Punch', 'blender', () => [
      N('ShaderNodeTexCoord', -820, 20),
      N('ShaderNodeTexGradient', -620, 20),
      N('ShaderNodeValToRGB', -420, 20, { Color1: '#0b0d12', Color2: '#e8ecf5', interpolation: 'LINEAR' }),
      N('ShaderNodeGamma', -200, 20, { Gamma: 2.2 }),
      N('ShaderNodeBsdfPrincipled', 20, 20, { Roughness: 0.35, Metallic: 0.2 }),
      Out(400, 20)
    ], (n) => [
      L(n[0], 'Generated', n[1], 'Vector'),
      L(n[1], 'Fac', n[2], 'Fac'),
      L(n[2], 'Color', n[3], 'Color'),
      L(n[3], 'Color', n[4], 'Base Color'),
      L(n[4], 'BSDF', n[5], 'Surface')
    ]),

    /* Unity — Voronoi mosaic through Split/Combine channels */
    mk('SG · Voronoi Mosaic (unity)', 'unity', () => [
      N('UV', -720, -60),
      N('TilingAndOffset', -560, -60, { Tiling: [4, 4, 0] }),
      N('Voronoi', -380, -60, { Scale: 1.0 }),
      N('Color', -380, 140, { Default: '#101319' }),
      N('Lerp', -160, -60, { T: 0.5 }),
      N('FragmentOutput', 80, -60)
    ], (n) => [
      L(n[0], 'UV', n[1], 'UV'),
      L(n[1], 'Out', n[2], 'UV'),
      L(n[2], 'Out', n[4], 'A'),
      L(n[3], 'Out', n[4], 'B'),
      L(n[4], 'Out', n[5], 'Base Color')
    ]),

    /* Unity — Smoothstep bands driven by scrolled UV (Split keeps T scalar) */
    mk('SG · Smoothstep Bands (unity)', 'unity', () => [
      N('UV', -1060, -160),
      N('Multiply', -900, -160, { B: 8.0 }),
      N('Fraction', -740, -160),
      N('Float', -740, 60, { Default: 0.3 }),
      N('Float', -740, 200, { Default: 0.7 }),
      N('Smoothstep', -540, -160),
      N('Split', -360, -160),
      N('Color', -740, 360, { Default: '#14161b' }),
      N('Color', -740, 500, { Default: '#38bdf8' }),
      N('Lerp', -160, -40, { T: 0.5 }),
      N('FragmentOutput', 100, -40)
    ], (n) => [
      L(n[0], 'UV', n[1], 'A'),
      L(n[1], 'Out', n[2], 'In'),
      L(n[2], 'Out', n[5], 'In'),
      L(n[3], 'Out', n[5], 'Edge1'),
      L(n[4], 'Out', n[5], 'Edge2'),
      L(n[5], 'Out', n[6], 'In'),
      L(n[6], 'R', n[9], 'T'),
      L(n[7], 'Out', n[9], 'A'),
      L(n[8], 'Out', n[9], 'B'),
      L(n[9], 'Out', n[10], 'Base Color')
    ]),

    /* Unity — time pulse using Sine Time */
    mk('SG · Pulse Emission (unity)', 'unity', () => [
      N('Time', -780, -20),
      N('OneMinus', -600, 60),
      N('Color', -600, -140, { Default: '#ff3d81' }),
      N('Multiply', -400, -40),
      N('FragmentOutput', -160, -40, { 'Base Color': '#0b0d12' })
    ], (n) => [
      L(n[0], 'Sine Time', n[1], 'In'),
      L(n[1], 'Out', n[3], 'A'),
      L(n[2], 'Out', n[3], 'B'),
      L(n[3], 'Out', n[4], 'Emission')
    ])
  ];

  window.Examples = Examples.concat(matExamples);
})();
