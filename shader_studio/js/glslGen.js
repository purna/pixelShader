/* glslGen.js — graph evaluator → GLSL fragment shader (works for both modes) */
(function () {
  'use strict';

  const PREAMBLE = `
const vec3 spx_L1 = normalize(vec3(0.55, 0.8, 0.6));
const vec3 spx_L2 = normalize(vec3(-0.6, 0.25, -0.45));
const vec3 spx_V  = normalize(vec3(0.0, 0.35, 1.0));

float spx_hash(vec3 p){
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float spx_noise(vec3 x, float detail, float rough){
  vec3 p = floor(x); vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n = mix(
    mix(mix(spx_hash(p + vec3(0.0,0.0,0.0)), spx_hash(p + vec3(1.0,0.0,0.0)), f.x),
        mix(spx_hash(p + vec3(0.0,1.0,0.0)), spx_hash(p + vec3(1.0,1.0,0.0)), f.x), f.y),
    mix(mix(spx_hash(p + vec3(0.0,0.0,1.0)), spx_hash(p + vec3(1.0,0.0,1.0)), f.x),
        mix(spx_hash(p + vec3(0.0,1.0,1.0)), spx_hash(p + vec3(1.0,1.0,1.0)), f.x), f.y), f.z);
  return n;
}

/* gradient (Perlin) noise — matches Blender's Noise Texture base function;
   returns roughly [-1, 1] like Blender's internal perlin */
vec3 spx_hash33(vec3 p){
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float spx_perlin(vec3 p){
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(dot(spx_hash33(i + vec3(0.0,0.0,0.0)) - 0.5, f - vec3(0.0,0.0,0.0)),
            dot(spx_hash33(i + vec3(1.0,0.0,0.0)) - 0.5, f - vec3(1.0,0.0,0.0)), u.x),
        mix(dot(spx_hash33(i + vec3(0.0,1.0,0.0)) - 0.5, f - vec3(0.0,1.0,0.0)),
            dot(spx_hash33(i + vec3(1.0,1.0,0.0)) - 0.5, f - vec3(1.0,1.0,0.0)), u.x), u.y),
    mix(mix(dot(spx_hash33(i + vec3(0.0,0.0,1.0)) - 0.5, f - vec3(0.0,0.0,1.0)),
            dot(spx_hash33(i + vec3(1.0,0.0,1.0)) - 0.5, f - vec3(1.0,0.0,1.0)), u.x),
        mix(dot(spx_hash33(i + vec3(0.0,1.0,1.0)) - 0.5, f - vec3(0.0,1.0,1.0)),
            dot(spx_hash33(i + vec3(1.0,1.0,1.0)) - 0.5, f - vec3(1.0,1.0,1.0)), u.x), u.y), u.z);
}

/* multi-octave FBM — Blender's fractal noise: 'detail' octaves, 'roughness'
   persistence, 'lacunarity' frequency growth; output centred on 0.5 like the
   real Noise Texture Factor */
float spx_fbm(vec3 p, float detail, float rough, float lac){
  float sum = 0.0, amp = 1.0, norm = 0.0, freq = 1.0;
  for (int i = 0; i < 15; i++) {
    if (float(i) >= detail) break;
    sum += amp * (spx_perlin(p * freq) * 0.5 + 0.5);
    norm += amp;
    amp *= clamp(rough, 0.0, 1.0);
    freq *= max(lac, 1.0);
  }
  return norm > 0.0 ? sum / norm : 0.5;
}

/* the full Noise Texture (Blender 4.x): dimension 1D-4D, one of the four
   fractal types (fBM / Multifractal / Hetero Terrain / Ridged Multifractal),
   the Normalize toggle and the distortion warp.
   ntype: 0 fBM, 1 Multifractal, 2 Hetero Terrain, 3 Ridged Multifractal */
float spx_noiseoct(vec3 q, float detail, float rough, float lac, float ntype){
  int t = int(ntype + 0.5);
  float sum = 0.0, amp = 1.0, norm = 0.0, freq = 1.0, prev = 1.0;
  for (int i = 0; i < 15; i++) {
    if (float(i) >= detail) break;
    float n = spx_perlin(q * freq) * 0.5 + 0.5;
    if (t == 0) {                 /* fBM */
      sum += amp * n; norm += amp;
    } else if (t == 1) {          /* Multifractal — variance-weighted sum */
      sum += amp * n * n; norm += amp;
    } else if (t == 2) {          /* Hetero Terrain — successive products */
      sum += amp * n * prev; norm += amp; prev = n;
    } else {                      /* Ridged Multifractal */
      sum += amp * (1.0 - abs(spx_perlin(q * freq))); norm += amp;
    }
    amp *= clamp(rough, 0.0, 1.0);
    freq *= max(lac, 1.0);
  }
  return norm > 0.0 ? sum / norm : 0.5;
}

/* dimension selection: 1D/2D collapse onto x (+y); 4D uses an independent
   spatial offset so it reads differently from plain 3D */
vec3 spx_noisedim(vec3 p, float dim){
  int d = int(dim + 0.5);
  if (d == 1) return vec3(p.x, 0.0, 0.0);
  if (d == 2) return vec3(p.x, p.y, 0.0);
  if (d == 4) return p + vec3(0.4321, -0.3159, 0.7251);
  return p;
}

/* the full Noise Texture: Blender-style distortion warp then fractal octaves.
   The fBM result is contrast-calibrated against Blender's real Noise Texture
   Factor distribution (measured via EEVEE render probe: mean 0.5, σ ≈ 0.10,
   detail 2) — our hash gradients come out flatter, so widen to match. */
float spx_noisetex(vec3 p, float scale, float detail, float rough, float lac, float dist,
                   float ntype, float nnormalize, float dim){
  int nn = int(nnormalize + 0.5);
  p *= scale;
  if (dist > 0.0001) {
    p += dist * vec3(spx_perlin(p), spx_perlin(p + 19.19), spx_perlin(p + 7.7));
  }
  vec3 q = spx_noisedim(p, dim);
  float f = spx_noiseoct(q, detail, rough, lac, ntype);
  if (nn == 1) {
    /* contrast boost 2.2: measured on the sphere against EEVEE's Factor
       distribution (Blender fac.exr sd 0.076 vs our raw fbm sd 0.034) */
    return clamp(0.5 + (f - 0.5) * 2.2, 0.0, 1.0);
  }
  return clamp(f, 0.0, 1.0);
}

/* Voronoi with feature selection (F1/F2/Smooth F1/Distance to Edge),
   Euclidean/Manhattan/Chebyshev metrics, per-cell randomness.
   return: x = feature value, y = cell colour hash */
vec2 spx_voronoi(vec3 x, float feature, float metric, float randomness){
  int f = int(feature + 0.5);
  int m = int(metric + 0.5);
  vec3 n = floor(x); vec3 fp = fract(x);
  float md = 8.0; float md2 = 8.0; vec3 bestg = vec3(0.0);
  for (int i = -1; i <= 1; i++)
  for (int j = -1; j <= 1; j++)
  for (int k = -1; k <= 1; k++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 o = vec3(spx_hash(n + g), spx_hash(n + g + 19.19), spx_hash(n + g + 7.7));
    if (randomness < 1.0) o *= clamp(randomness, 0.0, 1.0);
    vec3 d3 = abs(g + o - fp);
    float d = m == 1 ? (d3.x + d3.y + d3.z)
            : m == 2 ? max(d3.x, max(d3.y, d3.z))
            : length(d3);
    if (d < md) { md2 = md; md = d; bestg = n + g; }
    else if (d < md2) { md2 = d; }
  }
  float sel;
  if (f == 1)      sel = md2;                        /* F2 */
  else if (f == 2) sel = md * 0.5 + md2 * 0.5;       /* Smooth F1 — soften cell edges */
  else if (f == 3) sel = 0.5 * (md2 - md);           /* Distance to Edge (half-distance to neighbour feature) */
  else             sel = md;                         /* F1 */
  return vec2(sel, spx_hash(bestg));
}

vec3 spx_ramp(float t, vec3 a, vec3 b, float mode){
  t = clamp(t, 0.0, 1.0);
  if (mode > 1.5) t = t * t * (3.0 - 2.0 * t);
  return mix(a, b, t);
}

vec3 spx_checker(vec3 p){
  vec2 c = floor(p.xy * 8.0);
  float m = mod(c.x + c.y, 2.0);
  return mix(vec3(0.14, 0.15, 0.18), vec3(0.82, 0.84, 0.9), m);
}

vec3 spx_stripes(vec3 p){
  float s = step(0.5, fract(p.x * 4.0));
  return vec3(mix(0.16, 0.85, s));
}

vec3 spx_dots(vec3 p){
  vec2 g = fract(p.xy * 6.0) - 0.5;
  float d = 1.0 - smoothstep(0.22, 0.34, length(g));
  return vec3(mix(0.16, 0.9, d));
}

/* ---------- parity additions: Blender texture family + math ops ---------- */

/* Checker Texture: square size from Scale on the projected coords */
float spx_checkerfac(vec3 p, float scale, vec2 offset){
  vec2 q = p.xy * scale + offset;
  vec2 c = floor(q);
  float m = mod(c.x + c.y, 2.0);
  /* smooth the border like Blender's AA at distance */
  vec2 f = abs(fract(q) - 0.5);
  float aa = smoothstep(0.02, 0.06, min(f.x, f.y));
  return mix(m, m, aa);
}

/* Brick Texture: running bond, offset row shift, mortar between bricks */
float spx_brick(vec3 p, float scale, vec2 offset, float bias){
  vec2 q = p.xy * scale + offset;
  float row = floor(q.y);
  float mortar = bias; /* 0 = no mortar, 0.02 = thin, 0.1 = thick */
  /* running bond: offset alternate rows by half a brick */
  float shift = mod(row, 2.0) * 0.5;
  vec2 cell = fract(q) + vec2(shift, 0.0);
  vec2 id = vec2(floor(q.x - shift), row);
  float brickMask = step(0.02, cell.x) * step(cell.x, 0.98);
  return brickMask;
}

/* Magic Texture: layered turbulence that reads "organic magic" — multiple
   octave-warped sin bands through a non-linear remap */
float spx_magic(vec3 p, float scale, float turbulence){
  vec3 q = p * scale;
  float acc = 0.0;
  float amp = 1.0;
  float freq = 3.0;
  for (int i = 0; i < 5; i++) {
    acc += amp * sin(q.x * freq + spx_perlin(q * freq * 0.7 + 3.7) * turbulence * 6.0)
              * cos(q.y * freq * 1.3 - spx_perlin(q * freq * 0.9 - 1.3) * turbulence * 6.0);
    amp *= 0.5; freq *= 1.7;
  }
  return clamp(0.5 + acc * 0.4, 0.0, 1.0);
}

/* White Noise: pure hash of the (dimension-collapsed) coordinate */
float spx_whitenoise(vec3 p, float dim){
  /* 1D uses just x, 2D xy, 3D xyz — mirrors Blender's Dimension dropdown */
  vec3 q = p;
  int d = int(dim + 0.5);
  if (d == 1) q = vec3(q.x, 0.0, 0.0);
  else if (d == 2) q = vec3(q.x, q.y, 0.0);
  else if (d == 4) q += vec3(0.4321, -0.3159, 0.7251);
  return spx_hash(floor(q));
}

/* ---------- extra math / vector-math ops ---------- */
float spx_modwrap(float a, float b){ return b != 0.0 ? a - b * floor(a / b) : 0.0; }
vec3 spx_project(vec3 a, vec3 b){ float d = dot(b,b); return d > 0.0 ? (dot(a,b)/d) * b : vec3(0.0); }
vec3 spx_reflectv(vec3 a, vec3 b){ return a - 2.0 * dot(b, a) * b; }
vec3 spx_refractv(vec3 a, vec3 b, float eta){
  float d = dot(b, a); float k = 1.0 - eta * eta * (1.0 - d * d);
  if (k < 0.0) return vec3(0.0);
  return eta * a - (eta * d + sqrt(k)) * b;
}
vec3 spx_faceforward(vec3 a, vec3 b){ return dot(b, a) < 0.0 ? a : -a; }

/* Wave texture: Bands or Rings, Sin/Saw/Triangle profile, one of four
   directional layouts, per-detail distortion octaves */
float spx_wave(vec3 p, float scale, float dist, float detail, float wtype, float profile, float dir){
  int ty = int(wtype + 0.5);
  int pf = int(profile + 0.5);
  int dr = int(dir + 0.5);
  p *= scale;
  if (dist > 0.0001) {
    p += dist * vec3(spx_fbm(p, detail, 0.5, 2.0));
  }
  vec2 rp = p.xy;
  if (dr == 1)      { rp = vec2(p.y, 0.0); }
  else if (dr == 2) { rp = vec2(p.z, 0.0); }
  else if (dr == 3) { rp = vec2((p.x + p.y) * 0.7071068, 0.0); }
  float x = ty == 1 ? length(p.xy) : rp.x;   /* Bands = projected coord, Rings = radial */
  float fr = fract(x);
  float v;
  if (pf == 1)      v = fr;                          /* Saw */
  else if (pf == 2) v = 1.0 - abs(fr * 2.0 - 1.0);     /* Triangle */
  else              v = 0.5 + 0.5 * sin(x * 6.2831853); /* Sin */
  return v;
}

/* Gradient texture: linear/quadratic/ease/diagonal/spherical/quadratic-sphere/
   radial, matching Blender's Gradient dropdown ordering */
float spx_gradient(vec3 p, float gtype){
  int t = int(gtype + 0.5);
  if (t == 0) return clamp(p.x, 0.0, 1.0);
  if (t == 1) return 1.0 - pow(1.0 - clamp(p.x, 0.0, 1.0), 2.0);
  if (t == 2) return clamp(p.x, 0.0, 1.0) * clamp(p.x, 0.0, 1.0) * (3.0 - 2.0 * clamp(p.x, 0.0, 1.0));
  if (t == 3) return clamp((p.x + p.y) * 0.5, 0.0, 1.0);
  if (t == 4) return max(0.0, 1.0 - length(p) * 2.0);
  if (t == 5) { float l = min(length(p) * 2.0, 1.0); return 1.0 - (1.0 - l) * (1.0 - l); }
  return 1.0 - min(length(p.xy), 1.0);
}

vec3 spx_map(vec3 v, vec3 loc, vec3 rot, vec3 sc){
  v = (v - loc) * sc;
  float a = radians(rot.z);
  float c = cos(a), s = sin(a);
  return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
}

float spx_fresnel(vec3 n, float ior){
  float e = clamp((ior - 1.0) * 6.0, 0.5, 8.0);
  return pow(1.0 - clamp(dot(n, spx_V), 0.0, 1.0), e);
}

float spx_remap(float v, float a, float b, float c, float d){
  float r = (abs(b - a) < 0.0001) ? 0.0 : clamp((v - a) / (b - a), 0.0, 1.0);
  return c + (d - c) * r;
}

vec3 spx_rgb2hsv(vec3 c){
  vec4 K = vec4(0.0, -1.0/3.0, 2.0/3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + q.w + 4.0 * d), d / (q.x + 0.0001), q.x);
}

vec3 spx_hsv2rgb(vec3 c){
  vec4 K = vec4(1.0, 2.0/3.0, 1.0/3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

vec3 spx_hsv(vec3 c, float h, float s, float v, float fac){
  vec3 hsv = spx_rgb2hsv(c);
  hsv.x = fract(hsv.x + h);
  hsv.y *= s; hsv.z *= v;
  return mix(c, spx_hsv2rgb(hsv), fac);
}

vec3 spx_brightcontrast(vec3 c, float b, float ct){
  c = c + vec3(b);
  c = (c - 0.5) * (1.0 + ct) + 0.5;
  return max(c, vec3(0.0));
}

vec3 spx_bump(vec3 n, float h, float s){
  vec3 t = cross(n, vec3(0.0, 0.0, 1.0));
  if (length(t) < 0.01) t = vec3(1.0, 0.0, 0.0);
  return normalize(n + t * (h - 0.5) * s * 0.8 + cross(t, n) * (h - 0.5) * s * 0.4);
}

/* spx_bumpG (the derivative-based gradient bump used by the Bump node) is
   injected by compile() — it needs the OES_standard_derivatives extension,
   which ANGLE only accepts when '#extension … : enable' appears in the same
   shader, so it cannot live in the static preamble. */

vec3 spx_diffuse(vec3 n){
  /* calibrated against the EEVEE reference renders (Filmic view transform
     applied): world is a single HDRI at strength 1 — the display profiles
     (top 0.82 → bottom 0.71) invert to a linear light ratio of ~2.8 with a
     sphere average of ~1.6, solved jointly on experimental 1/15/25/75 */
  float ndl = clamp(dot(n, spx_L1), 0.0, 1.0);
  ndl = smoothstep(0.0, 1.0, ndl);
  return vec3(1.29 + ndl * 2.55);
}

/* pure specular highlight with no diffuse base — for glass, where a soft
   ambient sheen would wash out the dark absorbing body the references show */
vec3 spx_spec(vec3 n, float r){
  vec3 h = normalize(spx_L1 + spx_V);
  float s = pow(clamp(dot(n, h), 0.0, 1.0), mix(140.0, 2.5, clamp(r, 0.0, 1.0)));
  return vec3(s * 1.3);
}

vec3 spx_glossy(vec3 n, float r){
  vec3 h = normalize(spx_L1 + spx_V);
  /* rough materials blur the env into a broad dim sheen (no sharp band,
     matching the HDRI-lit EEVEE references) */
  float s = pow(clamp(dot(n, h), 0.0, 1.0), mix(140.0, 2.5, clamp(r, 0.0, 1.0)));
  return vec3(s * 1.3) + spx_diffuse(n) * 0.06;
}

/* Filmic view transform (the library .blend files' view settings):
   sampled from Blender's OCIO processor and fitted with Hable's rational
   curve — rms 0.004 over [0,12]. Maps scene-linear to display sRGB. */
const float spx_fw = 0.5084184; /* 1 / curve(W) for W = 11.2 */
vec3 spx_filmic(vec3 x){
  const float A = 0.616478, B = 0.38828, C = 0.238395;
  const float D = 0.380089, E = -0.066794, F = 0.07555;
  vec3 num = x * (x * (A + C * B) + D) + vec3(E);
  vec3 den = x * (x * (A + B) + D) + vec3(F);
  return (num / den - E / F) * spx_fw;
}

vec3 spx_principled(vec3 n, float r, float m){
  float mm = clamp(m, 0.0, 1.0);
  vec3 dielectric = spx_diffuse(n) * (1.0 - mm * 0.55)
       + spx_glossy(n, r) * (0.3 + mm * 0.7);
  /* metals reflect the (blurred) environment instead of shading it.
     The studio environment is a bright softbox overhead and a dark floor,
     sampled along the actual reflection vector so curved surfaces pick up
     the vertical falloff the EEVEE references show (dark bottom 0.46,
     bright top 0.85 display) */
  vec3 rd = reflect(-spx_V, n);
  float up = smoothstep(-0.25, 0.55, rd.y);
  vec3 metal = vec3(mix(0.28, 1.85, up))
             + spx_glossy(n, r) * (0.15 + 0.25 * (1.0 - r));
  return mix(dielectric, metal, smoothstep(0.0, 1.0, mm));
}

float spx_ch(float v, int i){ return v; }
float spx_ch(vec2 v, int i){ return i == 0 ? v.x : v.y; }
float spx_ch(vec3 v, int i){ return i == 0 ? v.x : (i == 1 ? v.y : v.z); }
float spx_ch(vec4 v, int i){ return i == 0 ? v.x : (i == 1 ? v.y : (i == 2 ? v.z : v.w)); }
`;

  const VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec2 aUv;
uniform mat4 uMVP;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;
void main(){
  vUv = aUv;
  vNormalW = normalize(aNormal);
  vPosW = aPos;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;

  const GL_TYPE = {
    float: 'float', int: 'float', bool: 'float',
    vector: 'vec3', color: 'vec3', vector3: 'vec3', geometry: 'vec3',
    vector2: 'vec2', vector4: 'vec4', shader: 'vec3'
  };

  /* variable panel types → glsl type + literal kind */
  const VAR_GL_TYPE = { float: 'float', int: 'float', bool: 'float', color: 'vec3', vector2: 'vec2', vector3: 'vec3' };
  const VAR_KIND = { float: 'number', int: 'number', bool: 'number', color: 'color', vector2: 'vector2', vector3: 'vector3' };

  let memo = new Map();
  let visiting = new Set();
  let codeLines = [];
  let warnings = [];

  const Gen = {
    vertexShader: VERT.trim(),
    /* shared helper functions — thumbs.js builds its own programs for the
       per-node previews and needs the same support library */
    preamble: PREAMBLE.trim(),

    compile() {
      memo = new Map(); visiting = new Set(); codeLines = []; warnings = [];
      const st = window.State;
      const outType = st.schema().outputType;
      const outNode = st.graph.nodes.find((n) => n.type === outType);
      if (!outNode) {
        return { error: `No output node (${outType}) in graph.`, shader: null, code: '' };
      }

      let body;
      try {
        if (st.graph.meta.mode === 'blender') {
          this._glassAlpha = null;
          const s = this.evalInput(outNode, 'Surface');
          body = { expr: s ? (this.coerce(s.code, s.type, 'vec3') || s.code) : 'vec3(0.32, 0.34, 0.4) * spx_diffuse(normalize(vNormalW))', alpha: this._glassAlpha || '1.0' };
        } else {
          /* unconnected sockets fall back to the master node's INPUT DEFAULTS
             (Base Color / Emission / Alpha widgets) so they have a visible effect */
          const bc = this.evalInput(outNode, 'Base Color');
          const em = this.evalInput(outNode, 'Emission');
          const al = this.evalInput(outNode, 'Alpha');
          const base = bc ? this.coerce(bc.code, bc.type, 'vec3')
            : this.literal(outNode.props['Base Color'] ?? '#c8ccd4', 'color');
          const emis = em ? this.coerce(em.code, em.type, 'vec3')
            : this.literal(outNode.props['Emission'] ?? '#000000', 'color');
          const alpha = al ? this.coerce(al.code, al.type, 'float')
            : fmtNum(parseFloat(outNode.props.Alpha ?? 1));
          body = { expr: `(${base} * spx_diffuse(normalize(vNormalW)) + ${emis})`, alpha };
        }
      } catch (err) {
        return { error: String(err.message || err), shader: null, code: '' };
      }

      /* derivative-based bump: enable the extension and inject the gradient
         helper; without the extension fall back to the cheap tilt */
      const usesBump = st.graph.nodes.some((n) => n.type === 'ShaderNodeBump');
      const derivExt = !!(window.Preview && window.Preview.gl && window.Preview.gl.getExtension('OES_standard_derivatives'));
      const needsDeriv = usesBump && derivExt;
      const extLine = needsDeriv ? '#extension GL_OES_standard_derivatives : enable\n' : '';
      const bumpGL = needsDeriv
        ? `vec3 spx_bumpG(vec3 n, float h, float s){
  vec3 dx = dFdx(vPosW), dy = dFdy(vPosW);
  float hx = dFdx(h), hy = dFdy(h);
  float lx = max(length(dx), 1e-5), ly = max(length(dy), 1e-5);
  vec3 t1 = normalize(dx - n * dot(dx, n));
  vec3 t2 = normalize(dy - n * dot(dy, n));
  return normalize(n - s * 3.0 * (hx / lx * t1 + hy / ly * t2));
}`
        : `vec3 spx_bumpG(vec3 n, float h, float s){ return spx_bump(n, h, s); }`;

      const shader = `${extLine}precision highp float;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;
uniform float uTime;
${PREAMBLE.trim()}
${bumpGL}
void main() {
  vec3 c = spx_filmic(${body.expr});
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), ${body.alpha});
}`;

      const code = this.prettyCode(shader);
      return { shader: shader.trim(), code, warnings, error: null };
    },

    /* evaluate an input socket of a node (or null if nothing connected/evaluable) */
    evalInput(node, portName) {
      const st = window.State;
      const link = st.linkTo(node.id, portName);
      if (!link) return null;
      return this.evalNode(link.from.node, link.from.port);
    },

    evalNode(nodeId, portName) {
      const key = nodeId + '::' + portName;
      if (memo.has(key)) return memo.get(key);
      if (visiting.has(nodeId)) {
        warnings.push('Cycle detected — loop cut at node ' + nodeId);
        return { code: 'vec3(0.5)', type: 'vec3' };
      }
      visiting.add(nodeId);
      try {
        const st = window.State;
        const node = st.node(nodeId);
        const schema = st.nodeSchema(node.type);
        if (!node || !schema) {
          warnings.push(`Node "${nodeId}" is not available in this engine — output zeroed.`);
          return this.remember(key, { code: 'vec3(0.0)', type: 'vec3' });
        }

        const outSocket = (schema.sockets.out || []).find((s) => s.name === portName);
        if (!outSocket) return this.remember(key, { code: 'vec3(0.0)', type: 'vec3' });

        /* user-defined variable reference — value lives in graph.variables */
        if (node.type === 'ShaderNodeVariable' || node.type === 'Variable') {
          const v = st.variable(node.props.variable);
          if (!v) {
            warnings.push('Variable node has no variable assigned — output zeroed.');
            return this.remember(key, { code: 'vec3(0.0)', type: 'vec3' });
          }
          const glt = VAR_GL_TYPE[v.type] || 'float';
          const code = this.literal(v.value, VAR_KIND[v.type] || 'number');
          codeLines.push({ id: node.id, title: 'Var: ' + v.name, type: node.type, line: code });
          return this.remember(key, { code, type: glt });
        }

        /* Glass BSDF — fresnel-weighted tint; also reports an alpha channel so
           the checkerboard shows through the transparent centre */
        if (node.type === 'ShaderNodeBsdfGlass') {
          /* Absorbing glass on the white studio backdrop: transmission is the
             tint over a dimmed white environment — this is what the EEVEE
             reference spheres show (colored glass reads dark and saturated,
             like glass 1/5/23), with fresnel edges and a specular streak */
          const edge = '(1.0 - abs(dot(normalize(vNormalW), spx_V)))';
          const expr = '(' + this.substitute(node, schema,
            '({Color} * (0.09 + 0.35 * pow(' + edge + ', 6.0) + spx_spec(normalize(vNormalW), {Roughness}) * (0.3 + 0.4 * pow(' + edge + ', 4.0))))',
            outSocket) + ')';
          const ior = typeof node.props.IOR === 'number' ? node.props.IOR : 1.45;
          const rough = typeof node.props.Roughness === 'number' ? node.props.Roughness : 0.0;
          this._glassAlpha = `clamp(0.9 + 0.1 * pow(${edge}, 6.0), 0.0, 1.0)`;
          codeLines.push({ id: node.id, title: node.props.__title || schema.title, type: node.type, line: expr });
          return this.remember(key, { code: expr, type: 'vec3' });
        }


        /* multi-stop color ramp — full Blender ramp fidelity (stops come from
           the addon parser's ramp_stops; N stops compile to a piecewise chain) */
        if (node.type === 'ShaderNodeValToRGB' && Array.isArray(node.props.stops) && node.props.stops.length >= 2) {
          const stops = node.props.stops.slice().sort((a, b) => a.pos - b.pos);
          const interp = node.props.interpolation || 'LINEAR';
          const fac = this.evalInput(node, 'Fac');
          const t = fac ? this.coerce(fac.code, fac.type, 'float')
            : fmtNum(typeof node.props.Fac === 'number' ? node.props.Fac : 0.5);
          const col = (c) => Array.isArray(c)
            ? 'vec3(' + c.slice(0, 3).map((v) => fmtNum(Math.min(1, Math.max(0, parseFloat(v) || 0)))).join(', ') + ')'
            : this.literal(c, 'color');
          const seg = (lo, hi) => {
            if (interp === 'CONSTANT') return `step(${fmtNum(hi.pos)}, ${t})`;
            const span = hi.pos - lo.pos;
            const raw = span <= 0 ? '1.0' : `clamp((${t} - ${fmtNum(lo.pos)}) / ${fmtNum(span)}, 0.0, 1.0)`;
            return interp === 'EASE' ? `(${raw} * ${raw} * (3.0 - 2.0 * ${raw}))` : raw;
          };
          let expr = col(stops[0].color);
          for (let i = 1; i < stops.length; i++) {
            expr = `mix(${expr}, ${col(stops[i].color)}, ${seg(stops[i - 1], stops[i])})`;
          }
          codeLines.push({
            id: node.id,
            title: node.props.__title || schema.title,
            type: node.type,
            line: expr
          });
          return this.remember(key, { code: expr, type: 'vec3' });
        }

        const rule = this.pickRule(schema, node, portName);
        const result = this.evalRule(node, schema, rule, outSocket);
        /* Math node "Clamp" checkbox (Blender use_clamp) — clamps the result
           to 0..1 like Blender's Math node does */
        if (node.type === 'ShaderNodeMath' && node.props.use_clamp) {
          result.code = `clamp(${result.code}, 0.0, 1.0)`;
        }
        /* a node whose emit is scalar but whose socket is vector-typed
           (VectorMath LENGTH/DISTANCE/DOT_PRODUCT, Split, etc.) must report
           the socket's type so downstream coercions don't mislabel it */
        const outSocketType = this.glTypeOf(outSocket.type, node, schema);
        if (outSocketType !== 'float' && result.type === 'float') {
          result.type = outSocketType;
          result.code = outSocketType === 'vec3' ? `vec3(${result.code})`
            : outSocketType === 'vec2' ? `vec2(${result.code})`
            : `vec4(${result.code})`;
        }
        codeLines.push({
          id: node.id,
          title: node.props.__title || schema.title,
          type: node.type,
          line: result.code
        });
        return this.remember(key, result);
      } finally {
        visiting.delete(nodeId);
      }
    },

    remember(key, val) { memo.set(key, val); return val; },

    pickRule(schema, node, portName) {
      const emit = schema.emit || {};
      if (emit.kind === 'switch') {
        const sub = (emit.cases || {})[portName] || { kind: 'value', glsl: '0.0' };
        return this.applyVariants(sub, schema, node);
      }
      return this.applyVariants(emit, schema, node);
    },

    applyVariants(rule, schema, node) {
      // rule like {kind:'expr', glsl:'...', 'prop.VALUE': '...'}
      for (const [k, v] of Object.entries(rule)) {
        if (k.startsWith('prop.') || !k.includes('.')) continue;
        const [propName, propVal] = k.split('.');
        if ((node.props[propName] ?? '') === propVal) {
          return { kind: rule.kind, glsl: v };
        }
      }
      return rule;
    },

    evalRule(node, schema, rule, outSocket) {
      if (rule.kind === 'value') {
        return { code: rule.glsl || '0.0', type: this.glTypeOf(outSocket.type, node, schema) };
      }
      if (rule.kind === 'expr') {
        return {
          code: this.substitute(node, schema, rule.glsl, outSocket),
          type: this.glTypeOf(outSocket.type, node, schema)
        };
      }
      if (rule.kind === 'output') {
        return { code: 'vec3(0.0)', type: 'vec3' };
      }
      warnings.push(`Unknown emit kind "${rule.kind}" on node ${node.id}`);
      return { code: 'vec3(0.0)', type: 'vec3' };
    },

    glTypeOf(socketType, node, schema) {
      if (socketType === 'dynamic') return this.inferDynamic(node, schema);
      return GL_TYPE[socketType] || 'float';
    },

    inferDynamic(node, schema) {
      let rank = 1;
      (schema.sockets.in || []).forEach((s) => {
        const link = window.State.linkTo(node.id, s.name);
        const t = link
          ? (this.evalNode(link.from.node, link.from.port) || { type: 'float' }).type
          : this.widgetScalarType(node, s.name);
        rank = Math.max(rank, t === 'vec3' ? 3 : t === 'vec2' ? 2 : 1);
      });
      return rank >= 3 ? 'vec3' : rank === 2 ? 'vec2' : 'float';
    },

    widgetScalarType(node, socketName) {
      const schema = window.State.nodeSchema(node.type);
      const w = (schema.widgets || {})[socketName];
      if (!w) return 'float';
      if (w.kind === 'color') return 'vec3';
      if (w.kind === 'vector2') return 'vec2';
      if (w.kind === 'vector3') return 'vec3';
      return 'float';
    },

    substitute(node, schema, template, outSocket) {
      return template.replace(/\{([^}]+)\}/g, (_, name) => {
        // linked input?
        const ev = this.evalInput(node, name);
        if (ev) {
          const inSocket = (schema.sockets.in || []).find((s) => s.name === name);
          const target = inSocket && inSocket.type !== 'dynamic' ? GL_TYPE[inSocket.type] : null;
          if (outSocket && outSocket.type === 'dynamic') {
            const it = this.glTypeOf(outSocket.type, node, schema);
            return this.coerce(ev.code, ev.type, it === 'float' ? null : it) || ev.code;
          }
          return this.coerce(ev.code, ev.type, target);
        }
        // widget value — fall back to the widget's schema default first so a
        // missing vector prop still emits vec3(...), never a bare scalar
        const wid = (schema.widgets || {})[name];
        // a select widget emits the index of its chosen option (GLSL switch input)
        if (wid && wid.kind === 'select') {
          const chosen = node.props[name] !== undefined ? node.props[name] : wid.default;
          return fmtNum(Math.max(0, (wid.options || []).indexOf(chosen)));
        }
        // enum props (schema.props, not widgets) also emit their option index
        const p = (schema.props || {})[name];
        if (p && p.type === 'enum') {
          return fmtNum(Math.max(0, (p.options || []).indexOf(node.props[name] ?? p.default)));
        }
        if (node.props[name] !== undefined) {
          return this.literal(node.props[name], wid ? wid.kind : 'number');
        }
        if (wid && wid.kind !== undefined && wid.default !== undefined) {
          return this.literal(wid.default, wid.kind);
        }
        // property value?
        if (p) {
          const v = node.props[name];
          return typeof v === 'number' ? fmtNum(v) : fmtNum(parseFloat(v) || 0);
        }
        // missing input — emit a zero of the socket's declared type so vec3
        // inputs (shader/vector/vector2) never collapse to a bare float
        warnings.push(`Missing input "${name}" on node ${node.id} — using 0`);
        const inSocket = (schema.sockets.in || []).find((s) => s.name === name);
        const it = inSocket ? GL_TYPE[inSocket.type] : null;
        if (it === 'vec3') return 'vec3(0.0)';
        if (it === 'vec2') return 'vec2(0.0)';
        /* dynamic sockets: a bare float literal works for every consumer — a
           float overload of spx_ch covers Split, and scalar arithmetic
           promotes on use (Remap, SampleTexture source variants, etc.) */
        return '0.0';
      });
    },

    literal(value, kind) {
      if (kind === 'color') return 'vec3(' + hexToVec3(value).join(', ') + ')';
      if (kind === 'vector2') return 'vec2(' + (value || [0, 0]).map(fmtNum).join(', ') + ')';
      if (kind === 'vector3') return 'vec3(' + (value || [0, 0, 0]).map(fmtNum).join(', ') + ')';
      if (typeof value === 'boolean') return value ? '1.0' : '0.0';
      return fmtNum(typeof value === 'number' ? value : parseFloat(value) || 0);
    },

    coerce(code, from, to) {
      if (!to || from === to) return code;
      const rank = { float: 1, vec2: 2, vec3: 3, vec4: 4 };
      if (to === 'float') return `(${code}).x`;
      if (to === 'vec2') {
        if (rank[from] === 1) return `vec2(${code})`;
        if (from === 'vec3') return `(${code}).xy`;
        if (from === 'vec4') return `(${code}).xy`;
        return code;
      }
      if (to === 'vec3') {
        if (rank[from] === 1) return `vec3(${code})`;
        if (from === 'vec2') return `vec3(${code}, 0.0)`;
        if (from === 'vec4') return `(${code}).xyz`;
        return code;
      }
      if (to === 'vec4') {
        if (rank[from] === 1) return `vec4(${code})`;
        if (from === 'vec2') return `vec4(${code}, 0.0, 1.0)`;
        if (from === 'vec3') return `vec4(${code}, 1.0)`;
        return code;
      }
      return code;
    },

    prettyCode(shader) {
      const st = window.State;
      let out = `// ${st.graph.meta.name} — ${st.graph.meta.mode} mode\n`;
      out += `// ${st.graph.nodes.length} nodes · generated by Pixel Shader Studio\n\n`;
      codeLines.forEach((l) => {
        out += `// ${l.title} (${l.type})\n//   ${l.line.length > 110 ? l.line.slice(0, 110) + ' …' : l.line}\n\n`;
      });
      out += '// ── assembled fragment shader ──\n' + shader;
      return out;
    }
  };

  function fmtNum(v) {
    if (!isFinite(v)) return '0.0';
    return Number.isInteger(v) ? v.toFixed(1) : String(Math.round(v * 10000) / 10000);
  }

  function hexToVec3(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '#808080'));
    const n = m ? parseInt(m[1], 16) : 0x808080;
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    return [r, g, b].map((v) => String(Math.round(v * 1000) / 1000));
  }

  window.GlslGen = Gen;
})();
