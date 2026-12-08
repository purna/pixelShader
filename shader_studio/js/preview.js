/* preview.js — WebGL viewer: sphere / cube / torus / plane */
(function () {
  'use strict';

  const VS = window.GlslGen.vertexShader;

  const Preview = {
    gl: null, canvas: null, program: null,
    mesh: null, meshName: 'sphere',
    mvp: null, raf: 0, rotX: 0.3, rotY: 0.45, autoRotate: false,
    lastShaderKey: null, lastOk: false,

    init(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true });
      if (!gl) { this.error = 'WebGL not available'; return; }
      this.gl = gl;
      gl.getExtension('OES_standard_derivatives');
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.buildBackground();
      this.buildMesh('sphere');
      this.bindRotation(canvas);

      const ro = new ResizeObserver(() => this.resize());
      ro.observe(canvas);
      this.resize();
      this.start();
    },

    bindRotation(canvas) {
      const spinButton = document.getElementById('preview-spin');
      const setAutoSpin = (enabled) => {
        this.autoRotate = enabled;
        spinButton?.setAttribute('aria-pressed', String(enabled));
      };
      setAutoSpin(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      spinButton?.addEventListener('click', () => setAutoSpin(!this.autoRotate));

      const rotate = (yaw, pitch) => {
        setAutoSpin(false);
        this.rotY += yaw;
        this.rotX = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.rotX + pitch));
      };

      let drag = null;
      canvas.addEventListener('pointerdown', (event) => {
        if (drag || event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      });
      canvas.addEventListener('pointermove', (event) => {
        if (drag?.id !== event.pointerId) return;
        rotate((event.clientX - drag.x) * 0.012, (event.clientY - drag.y) * 0.012);
        drag.x = event.clientX;
        drag.y = event.clientY;
      });
      canvas.addEventListener('lostpointercapture', (event) => {
        if (drag?.id === event.pointerId) drag = null;
      });

      const arrows = {
        ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0],
        ArrowUp: [0, -0.15], ArrowDown: [0, 0.15]
      };
      canvas.addEventListener('keydown', (event) => {
        if (!Object.hasOwn(arrows, event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        rotate(...arrows[event.key]);
      });
    },

    resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = this.canvas.clientWidth || 300, h = this.canvas.clientHeight || 300;
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    },

    /* ---------- shaders ---------- */
    setFragment(fragSrc) {
      if (!this.gl) return false;
      const key = fragSrc;
      if (key === this.lastShaderKey) return this.lastOk;
      this.lastShaderKey = key;

      const gl = this.gl;
      let ok = false;
      try {
        ok = this.linkProgram(this.buildShader(gl.VERTEX_SHADER, VS),
                              this.buildShader(gl.FRAGMENT_SHADER, fragSrc));
      } catch (e) {
        console.error('shader compile error:', e.message);
        window.App && window.App.shaderError(e.message);
        ok = false;
      }
      this.lastOk = ok;
      return ok;
    },

    /* checkerboard backdrop so fragment alpha (transparency) is visible */
    buildBackground() {
      const gl = this.gl;
      const vs = 'attribute vec2 aP; varying vec2 vUv; void main(){ vUv = aP * 0.5 + 0.5; gl_Position = vec4(aP, 0.9999, 1.0); }';
      const fs = 'precision mediump float; varying vec2 vUv; uniform vec3 uA; uniform vec3 uB;'
        + 'void main(){ vec2 c = floor(vUv * 14.0); float m = mod(c.x + c.y, 2.0);'
        + 'gl_FragColor = vec4(mix(uA, uB, m), 1.0); }';
      try {
        const p = gl.createProgram();
        gl.attachShader(p, this.buildShader(gl.VERTEX_SHADER, vs));
        gl.attachShader(p, this.buildShader(gl.FRAGMENT_SHADER, fs));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        this.bgProg = p;
        this.bgLoc = gl.getAttribLocation(p, 'aP');
        this.bgA = gl.getUniformLocation(p, 'uA');
        this.bgB = gl.getUniformLocation(p, 'uB');
      } catch (e) { console.error('background shader:', e.message); this.bgProg = null; return; }
      this.bgVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bgVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
      this.bgIbo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bgIbo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    },

    buildShader(type, src) {
      const gl = this.gl;
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(log);
      }
      return sh;
    },

    linkProgram(vs, fs) {
      const gl = this.gl;
      try {
        const p = gl.createProgram();
        gl.attachShader(p, vs);
        gl.attachShader(p, fs);
        gl.bindAttribLocation(p, 0, 'aPos');
        gl.bindAttribLocation(p, 1, 'aNormal');
        gl.bindAttribLocation(p, 2, 'aUv');
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
          console.error('link:', gl.getProgramInfoLog(p));
          gl.detachShader(p, vs); gl.detachShader(p, fs);
          gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteProgram(p);
          return false;
        }
        /* avoid leaking shader objects — the Studio recompiles on every edit
           and hundreds of dead shader objects crash the GPU process */
        gl.detachShader(p, vs); gl.detachShader(p, fs);
        gl.deleteShader(vs); gl.deleteShader(fs);
        if (this.program) gl.deleteProgram(this.program);
        this.program = p;
        return true;
      } catch (e) {
        console.error('shader error:', e.message);
        window.App && window.App.shaderError(e.message);
        return false;
      }
    },

    /* ---------- meshes ---------- */
    buildMesh(name) {
      this.meshName = name;
      let m;
      if (name === 'sphere') m = this.sphere(1.1, 48, 32);
      else if (name === 'cube') m = this.cube(1.5);
      else if (name === 'torus') m = this.torus(1.0, 0.42, 48, 24);
      else m = this.plane(2.6);
      this.mesh = m;
      if (this.gl) this.upload(m);
    },

    upload(m) {
      const gl = this.gl;
      if (this.vbo) { gl.deleteBuffer(this.vbo); gl.deleteBuffer(this.ibo); }
      const interleaved = [];
      for (let i = 0; i < m.pos.length; i += 3) {
        interleaved.push(m.pos[i], m.pos[i + 1], m.pos[i + 2],
                         m.nrm[i], m.nrm[i + 1], m.nrm[i + 2],
                         m.uv[(i / 3) * 2], m.uv[(i / 3) * 2 + 1]);
      }
      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(interleaved), gl.STATIC_DRAW);
      this.ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(m.idx), gl.STATIC_DRAW);
      this.count = m.idx.length;
    },

    sphere(r, seg, rings) {
      const pos = [], nrm = [], uv = [], idx = [];
      for (let y = 0; y <= rings; y++) {
        const v = y / rings, phi = v * Math.PI;
        for (let x = 0; x <= seg; x++) {
          const u = x / seg, th = u * Math.PI * 2;
          const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
          pos.push(nx * r, ny * r, nz * r); nrm.push(nx, ny, nz); uv.push(u, 1 - v);
        }
      }
      for (let y = 0; y < rings; y++) for (let x = 0; x < seg; x++) {
        const a = y * (seg + 1) + x, b = a + seg + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      return { pos, nrm, uv, idx };
    },

    cube(s) {
      const faces = [
        [[1,0,0],[0,1,0],[0,0,1]], [[-1,0,0],[0,1,0],[0,0,-1]],
        [[0,1,0],[0,0,1],[1,0,0]], [[0,-1,0],[0,0,-1],[-1,0,0]],
        [[0,0,1],[1,0,0],[0,1,0]], [[0,0,-1],[-1,0,0],[0,1,0]]
      ];
      const pos = [], nrm = [], uv = [], idx = [];
      faces.forEach(([n, up, rt], f) => {
        const b = f * 4;
        const corners = [[-1,-1],[1,-1],[1,1],[-1,1]];
        corners.forEach(([cu, cv], i) => {
          const u = rt.map((v) => v * cu * s * 0.5);
          const v2 = up.map((v) => v * cv * s * 0.5);
          pos.push(n[0]*s*0.5 + u[0] + v2[0], n[1]*s*0.5 + u[1] + v2[1], n[2]*s*0.5 + u[2] + v2[2]);
          nrm.push(...n); uv.push((cu + 1) / 2, (cv + 1) / 2);
        });
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      });
      return { pos, nrm, uv, idx };
    },

    torus(R, r, seg, rings) {
      const pos = [], nrm = [], uv = [], idx = [];
      for (let j = 0; j <= rings; j++) {
        const v = j / rings, phi = v * Math.PI * 2;
        for (let i = 0; i <= seg; i++) {
          const u = i / seg, th = u * Math.PI * 2;
          const cx = Math.cos(th) * (R + r * Math.cos(phi));
          const cy = r * Math.sin(phi);
          const cz = Math.sin(th) * (R + r * Math.cos(phi));
          pos.push(cx, cy, cz);
          nrm.push(Math.cos(th) * Math.cos(phi), Math.sin(phi), Math.sin(th) * Math.cos(phi));
          uv.push(u, v);
        }
      }
      for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
        const a = j * (seg + 1) + i, b = a + seg + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      return { pos, nrm, uv, idx };
    },

    plane(s) {
      return {
        pos: [-s,0,-s, s,0,-s, s,0,s, -s,0,s],
        nrm: [0,1,0, 0,1,0, 0,1,0, 0,1,0],
        uv: [0,0, 1,0, 1,1, 0,1],
        idx: [0,1,2, 0,2,3]
      };
    },

    /* ---------- material image overlay ----------
       Library materials are reference renders (no node graph), so the picked
       material can be shown directly in the Live Preview panel to compare
       against the live shader render, until dismissed. */
    showImage(url, name) {
      const wrap = document.getElementById('preview-canvas-wrap');
      if (!wrap) return;
      this.clearImage();
      const img = document.createElement('img');
      img.className = 'preview-img';
      img.src = url;
      img.alt = name || '';
      wrap.appendChild(img);
      const chip = document.createElement('button');
      chip.className = 'preview-img-clear';
      chip.title = 'Return to the live shader render';
      chip.textContent = '✕ Back to shader';
      chip.addEventListener('click', () => this.clearImage());
      wrap.appendChild(chip);
    },

    clearImage() {
      const wrap = document.getElementById('preview-canvas-wrap');
      if (!wrap) return;
      wrap.querySelectorAll('.preview-img, .preview-img-clear').forEach((el) => el.remove());
    },

    /* ---------- thumbnails ---------- */
    snapshot(maxW) {
      if (!this.gl || !this.mesh) return null;
      const src = this.canvas;
      const scale = Math.min(1, (maxW || 320) / src.width);
      const off = document.createElement('canvas');
      off.width = Math.max(1, Math.round(src.width * scale));
      off.height = Math.max(1, Math.round(src.height * scale));
      off.getContext('2d').drawImage(src, 0, 0, off.width, off.height);
      try { return off.toDataURL('image/jpeg', 0.72); } catch (e) { return null; }
    },

    /* ---------- render loop ---------- */
    start() {
      let lastTime = null;
      const loop = (t) => {
        const dt = lastTime === null ? 0 : Math.min((t - lastTime) / 1000, 0.05);
        lastTime = t;
        if (this.autoRotate) this.rotY = (this.rotY + dt * 0.45) % (2 * Math.PI);
        this.draw(t / 1000);
        this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    },

    draw(time) {
      const gl = this.gl;
      if (!gl || !this.mesh) return;
      gl.clearColor(0.055, 0.06, 0.075, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!this.program || !this.lastOk) return;

      const aspect = this.canvas.width / this.canvas.height;
      const distance = (this.meshName === 'plane' ? 13 : 5.2) / Math.min(aspect, 1);
      const model = mat4Mul(mat4RotX(this.rotX), mat4RotY(this.rotY));
      const view = mat4View(0, 0, distance);
      this.mvp = mat4Mul(mat4Persp(38, aspect, 0.1, 100), mat4Mul(view, model));

      /* checkerboard backdrop (behind everything, no depth write so
         transparent meshes never z-fight against it) */
      if (this.bgProg) {
        gl.useProgram(this.bgProg);
        gl.uniform3f(this.bgA, 0.129, 0.137, 0.153);
        gl.uniform3f(this.bgB, 0.078, 0.082, 0.094);
        gl.depthFunc(gl.ALWAYS);
        gl.depthMask(false);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.bgVbo);
        gl.enableVertexAttribArray(this.bgLoc);
        gl.vertexAttribPointer(this.bgLoc, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bgIbo);
        gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
        gl.depthFunc(gl.LESS);
        gl.depthMask(true);
      }

      gl.useProgram(this.program);
      const uMVP = gl.getUniformLocation(this.program, 'uMVP');
      gl.uniformMatrix4fv(uMVP, false, this.mvp);
      const uTime = gl.getUniformLocation(this.program, 'uTime');
      gl.uniform1f(uTime, time % 3600);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      const stride = 8 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      /* keep depth TEST but disable depth WRITE while the (possibly blended)
         mesh draws — writing depth from blended fragments bands the glass */
      gl.depthMask(false);
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
      gl.depthMask(true);
    }
  };

  /* ---------- tiny mat4 helpers ---------- */
  function mat4Mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  function mat4Persp(fov, aspect, n, f) {
    const t = 1 / Math.tan((fov * Math.PI) / 360);
    return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
  }
  function mat4View(x, y, z) {
    return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, -x, -y, -z, 1]);
  }
  function mat4RotX(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]);
  }
  function mat4RotY(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]);
  }

  window.Preview = Preview;
})();
