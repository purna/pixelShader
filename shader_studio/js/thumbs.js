/* thumbs.js — per-node live output thumbnails (MaterialCraft-style) + the
   subgraph dirty-tracking that makes them cheap.

   Every node renders its actual output through the SAME evaluation pipeline
   the preview uses (GlslGen.evalNode → expression → tiny WebGL program),
   drawn into a small canvas strip inside the node. On each graph edit,
   per-node subgraph signatures decide who redraws: an edit re-renders only
   the edited node and everything downstream of it.

   Rendered pixels are cached per node id, so when the app rebuilds node
   DOM wholesale (link removal, undo) thumbnails repaint instantly from the
   cache instead of re-cooking. */
(function () {
  'use strict';

  /* render resolution of the shared backbuffer (kept small: one readback
     per queued node) */
  const RW = 144, RH = 32;
  /* nodes re-rendered per animation frame once edits stop */
  const BUDGET = 2;

  const Thumbs = {
    gl: null, canvas: null, quad: null,
    sigs: new Map(),      /* nodeId → subgraph signature (current pass) */
    rendered: new Map(),  /* nodeId → signature currently painted */
    data: new Map(),      /* nodeId → ImageData last rendered (DOM-rebuild cache) */
    pending: new Set(),
    raf: 0,

    init() {
      this.canvas = document.createElement('canvas');
      this.canvas.width = RW;
      this.canvas.height = RH;
      const gl = this.canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true });
      if (!gl) return; /* module stays inert without WebGL */
      gl.getExtension('OES_standard_derivatives');
      this.gl = gl;

      this.quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);

      const st = window.State;
      st.on('nodes:removed', (ids) => {
        ids.forEach((id) => {
          this.rendered.delete(id);
          this.data.delete(id);
          this.pending.delete(id);
        });
      });
    },

    /* ---------- DOM ---------- */
    ensureDom(node) {
      const el = window.Factory.el(node.id);
      if (!el) return null;
      if (el.querySelector('.thumb-row')) return el.querySelector('.thumb-canvas');
      const body = el.querySelector('.node-body');
      if (!body) return null;
      const row = document.createElement('div');
      row.className = 'thumb-row';
      const canvas = document.createElement('canvas');
      canvas.className = 'thumb-canvas';
      canvas.width = RW;
      canvas.height = RH;
      canvas.title = 'Live output preview';
      row.appendChild(canvas);
      body.insertBefore(row, body.firstChild);
      /* DOM was rebuilt (undo, dialect switch, link removal)? repaint the
         cached pixels immediately so the strip never flashes blank */
      const cached = this.data.get(node.id);
      if (cached) canvas.getContext('2d').putImageData(cached, 0, 0);
      return canvas;
    },

    stripNode(nodeId) {
      const el = window.Factory.el(nodeId);
      if (!el) return;
      const row = el.querySelector('.thumb-row');
      if (row) row.remove();
    },

    /* ---------- subgraph signatures ---------- */
    /* A node's signature covers everything its generated expression can
       depend on: the engine mode, its own type + props, and (recursively)
       each connected input's upstream signature. Moving or renaming a node
       does NOT change its signature — a slider edit only re-renders the
       nodes actually affected. */
    recomputeSigs() {
      const st = window.State;
      const visiting = new Set();
      const out = new Map();

      const sigOf = (id) => {
        if (out.has(id)) return out.get(id);
        if (visiting.has(id)) return 'cycle:' + id;
        visiting.add(id);
        try {
          const node = st.node(id);
          if (!node) { out.set(id, 'gone'); return 'gone'; }
          const schema = st.nodeSchema(node.type);
          const props = { ...node.props };
          delete props.__title; /* a rename is not a re-render */
          let varPart = '';
          if (node.type === 'ShaderNodeVariable' || node.type === 'Variable') {
            const v = st.variable(node.props.variable);
            if (v) varPart = JSON.stringify([v.type, v.value]);
          }
          const inSockets = (schema?.sockets?.in) || [];
          const inputs = inSockets.slice()
            .map((sk) => sk.name)
            .sort()
            .map((name) => {
              const sk = inSockets.find((x) => x.name === name);
              const link = st.linkTo(id, name);
              if (!link) return name + '=w';
              return name + '>' + sigOf(link.from.node) + '@' + link.from.port + ':' + (sk ? sk.type : '');
            })
            .join(';');
          const s = hash(`${st.graph.meta.mode}|${node.type}|${JSON.stringify(props)}|${varPart}|${inputs}`);
          out.set(id, s);
          return s;
        } finally {
          visiting.delete(id);
        }
      };

      st.graph.nodes.forEach((n) => sigOf(n.id));
      this.sigs = out;
      return out;
    },

    /* ---------- update cycle — called from App.recompile() ---------- */
    update() {
      if (!this.gl) return;
      const st = window.State;

      /* create/clean strips to match the current node set */
      st.graph.nodes.forEach((node) => {
        const schema = st.nodeSchema(node.type);
        const eligible = schema && schema.category !== 'output' &&
          ((schema.sockets?.out || []).length > 0);
        if (eligible) this.ensureDom(node);
        else this.stripNode(node.id);
      });

      this.recomputeSigs();

      st.graph.nodes.forEach((node) => {
        if (!node || !Factory_hasStrip(node.id)) return;
        const sig = this.sigs.get(node.id);
        if (sig === undefined || this.rendered.get(node.id) === sig) return;
        this.pending.add(node.id);
      });

      if (this.pending.size && !this.raf) this.raf = requestAnimationFrame(() => this.drain());
    },

    drain() {
      this.raf = 0;
      let n = 0;
      for (const id of this.pending) {
        this.pending.delete(id);
        this.renderNode(id);
        if (++n >= BUDGET) break;
      }
      if (this.pending.size) this.raf = requestAnimationFrame(() => this.drain());
    },

    /* ---------- one node → pixels ---------- */

    /* evaluates a node, wraps its expression into a standalone fragment
       shader over a planar (u,v) domain and bakes it into the strip.
       band = RH/RW — the sampled band of the [0,1]² texture domain, so the
       strip is never stretched. */
    renderNode(nodeId) {
      const st = window.State;
      const node = st.node(nodeId);
      const canvas = node && this.ensureDom(node);
      if (!node || !canvas) return;

      const schema = st.nodeSchema(node.type);
      const outs = (schema?.sockets?.out) || [];
      /* most representative output: Color beats Fac; otherwise the first */
      const out = outs.find((s) => s.name === 'Color') || outs[0];
      if (!out) { this.rendered.set(nodeId, 'noout'); return; }

      let result = null;
      try {
        result = window.GlslGen.evalNode(nodeId, out.name);
      } catch (e) {
        result = null;
      }

      if (result) {
        const isShader = out.type === 'shader';
        const t = result.type;
        let body;
        if (t === 'float') body = `vec3(${result.code})`;
        else if (t === 'vec2') body = `vec3(${result.code}.x, ${result.code}.y, 0.5)`;
        else if (t === 'vec4') body = `mix(vec3(0.35), ${result.code}.rgb, ${result.code}.a)`;
        else body = isShader ? `spx_filmic(${result.code})` : `(${result.code})`;

        const frag = `precision highp float;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;
uniform float uTime;
${window.GlslGen.preamble}
/* non-derivative gradient bump fallback — the extension-dependent version
   lives in the main preview's shader; a small strip does not need it */
vec3 spx_bumpG(vec3 n, float h, float s){ return spx_bump(n, h, s); }
void main(){
  /* band through the texture domain, sized so the target is not stretched */
  vec2 q = vec2(vUv.x, 0.5 + (vUv.y - 0.5) * ${(RH / RW).toFixed(4)});
  vec3 p = vec3(q, 0.0);
  vec3 c = ${body};
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

        const sig = this.sigs.get(nodeId) || 'err';
        if (this.bake(frag, nodeId)) {
          canvas.title = `${out.name} — live output`;
          this.rendered.set(nodeId, sig);
          return;
        }
        canvas.title = 'Preview failed — the generated GLSL for this node did not compile here';
        this.store(canvas, nodeId, this.failedData());
      } else {
        canvas.title = 'Could not evaluate this node';
        this.store(canvas, nodeId, this.failedData());
      }
      this.rendered.set(nodeId, this.sigs.get(nodeId) || 'err');
    },

    failedData() {
      if (!this._failed) {
        const d = new ImageData(RW, RH);
        for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
          const i = (y * RW + x) * 4;
          const stripe = ((x + y) % 12) < 6;
          d.data[i] = stripe ? 46 : 30;
          d.data[i + 1] = stripe ? 38 : 24;
          d.data[i + 2] = stripe ? 30 : 20;
          d.data[i + 3] = 255;
        }
        this._failed = d;
      }
      return this._failed;
    },

    store(canvas, nodeId, imgData) {
      this.data.set(nodeId, imgData); /* shared buffers are fine: putImageData copies */
      canvas.getContext('2d').putImageData(imgData, 0, 0);
    },

    /* compile + draw + read back into the strip's cached/2D image.
       Assumes the shared canvas is still at its strip size (RW×RH). */
    bake(fragSrc, nodeId) {
      const gl = this.gl;
      let program = null;
      try {
        const vs = this.buildShader(gl, gl.VERTEX_SHADER, `attribute vec2 aP;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;
void main(){
  vUv = aP * 0.5 + 0.5;
  vPosW = vec3(vUv, 0.0);
  vNormalW = vec3(0.0, 0.0, 1.0);
  gl_Position = vec4(aP, 0.0, 1.0);
}`);
        const fs = this.buildShader(gl, gl.FRAGMENT_SHADER, fragSrc);
        program = gl.createProgram();
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        /* free the shader objects right away — leaked shader objects crash
           the GPU process (same fix as preview.js liveProgram churn) */
        gl.detachShader(program, vs); gl.detachShader(program, fs);
        gl.deleteShader(vs); gl.deleteShader(fs);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(program) || 'link failed');
        }
      } catch (e) {
        if (program) gl.deleteProgram(program);
        return false;
      }

      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      const aP = gl.getAttribLocation(program, 'aP');
      gl.enableVertexAttribArray(aP);
      gl.vertexAttribPointer(aP, 2, gl.FLOAT, false, 0, 0);
      const uTime = gl.getUniformLocation(program, 'uTime');
      if (uTime) gl.uniform1f(uTime, 0);

      gl.viewport(0, 0, RW, RH);
      gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);

      const buf = new Uint8Array(RW * RH * 4);
      gl.readPixels(0, 0, RW, RH, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      gl.deleteProgram(program);

      /* readPixels is bottom-up — flip into a fresh ImageData */
      const img = new ImageData(RW, RH);
      const px = img.data;
      for (let y = 0; y < RH; y++) {
        const src = (RH - 1 - y) * RW * 4;
        const dst = y * RW * 4;
        px.set(buf.subarray(src, src + RW * 4), dst);
      }
      this.store(this.ensureCanvas(nodeId), nodeId, img);
      return true;
    },

    ensureCanvas(nodeId) {
      const el = window.Factory.el(nodeId);
      return el ? (el.querySelector('.thumb-canvas') || this.ensureDom(window.State.node(nodeId))) : null;
    },

    buildShader(gl, type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(log);
      }
      return sh;
    }
  };

  function Factory_hasStrip(nodeId) {
    const el = window.Factory.el(nodeId);
    return !!(el && el.querySelector('.thumb-row'));
  }

  /* FNV-1a 32-bit → compact hex string */
  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(16);
  }

  window.Thumbs = Thumbs;
})();
