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
      L(n[1], 'Fac', n[2], 'Fac'),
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

  window.Examples = Examples;
})();
