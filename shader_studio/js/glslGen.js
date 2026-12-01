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

vec2 spx_voronoi(vec3 x){
  vec3 n = floor(x); vec3 f = fract(x);
  float md = 8.0; float id = 0.0;
  for (int i = -1; i <= 1; i++)
  for (int j = -1; j <= 1; j++)
  for (int k = -1; k <= 1; k++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 o = vec3(spx_hash(n + g), spx_hash(n + g + 19.19), spx_hash(n + g + 7.7));
    float d = length(g + o - f);
    if (d < md) { md = d; id = spx_hash(n + g); }
  }
  return vec2(md, id);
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

float spx_wave(vec3 p, float dist, float detail){
  p.x += spx_noise(p, detail, 0.5) * dist;
  return sin(p.x * 6.2831853) * 0.5 + 0.5;
}

float spx_gradient(vec3 p){ /* Blender gradient runs over x in [0,1] for UV/generated coords */ return clamp(p.x, 0.0, 1.0); }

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

vec3 spx_diffuse(vec3 n){
  return vec3(clamp(dot(n, spx_L1), 0.0, 1.0) * 0.85
            + clamp(dot(n, spx_L2), 0.0, 1.0) * 0.18 + 0.12);
}

vec3 spx_glossy(vec3 n, float r){
  vec3 h = normalize(spx_L1 + spx_V);
  float s = pow(clamp(dot(n, h), 0.0, 1.0), mix(140.0, 6.0, clamp(r, 0.0, 1.0)));
  return vec3(s * 1.3) + spx_diffuse(n) * 0.06;
}

vec3 spx_principled(vec3 n, float r, float m){
  float mm = clamp(m, 0.0, 1.0);
  return spx_diffuse(n) * (1.0 - mm * 0.55)
       + spx_glossy(n, r) * (0.3 + mm * 0.7);
}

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
    vector2: 'vec2', shader: 'vec3'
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
          const s = this.evalInput(outNode, 'Surface');
          body = { expr: s ? s.code : 'vec3(0.32, 0.34, 0.4) * spx_diffuse(normalize(vNormalW))', alpha: '1.0' };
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

      const shader = `precision highp float;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;
uniform float uTime;
${PREAMBLE.trim()}
void main() {
  vec3 c = ${body.expr};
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
        // widget value? — fall back to the widget's schema default first so a
        // missing vector prop still emits vec3(...), never a bare scalar
        const wid = (schema.widgets || {})[name];
        if (node.props[name] !== undefined) {
          return this.literal(node.props[name], wid ? wid.kind : 'number');
        }
        if (wid && wid.kind !== undefined && wid.default !== undefined) {
          return this.literal(wid.default, wid.kind);
        }
        // property value?
        const p = (schema.props || {})[name];
        if (p) {
          const v = node.props[name];
          return typeof v === 'number' ? fmtNum(v) : fmtNum(parseFloat(v) || 0);
        }
        warnings.push(`Missing input "${name}" on node ${node.id} — using 0`);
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
      const rank = { float: 1, vec2: 2, vec3: 3 };
      if (to === 'float') return `(${code}).x`;
      if (to === 'vec2') {
        if (rank[from] === 1) return `vec2(${code})`;
        if (from === 'vec3') return `(${code}).xy`;
        return code;
      }
      if (to === 'vec3') {
        if (rank[from] === 1) return `vec3(${code})`;
        if (from === 'vec2') return `vec3(${code}, 0.0)`;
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
