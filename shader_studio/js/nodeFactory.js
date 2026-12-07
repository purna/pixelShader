/* nodeFactory.js — node DOM built from schema + inline widgets */
(function () {
  'use strict';

  const Factory = {
    world: null,

    init(world) { this.world = world; },

    rebuildAll() {
      this.world.querySelectorAll('.gnode').forEach((el) => el.remove());
      window.State.graph.nodes.forEach((n) => this.render(n));
      window.State.graph.nodes.forEach((n) => this.refreshWidgets(n.id));
      window.ConnectionManager.redrawAll();
    },

    render(node) {
      if (this.world.querySelector(`.gnode[data-id="${node.id}"]`)) {
        this.update(node);
        return;
      }
      const schema = window.State.nodeSchema(node.type);
      const el = document.createElement('div');
      el.className = 'gnode';
      el.dataset.id = node.id;
      if (schema) el.dataset.type = node.type;

      const catColor = schema
        ? (window.State.schema().categories[schema.category] || { color: '#64748b' }).color
        : '#64748b';

      /* header */
      const head = document.createElement('div');
      head.className = 'node-head';
      head.style.background = `linear-gradient(135deg, ${catColor}, ${shade(catColor, -18)})`;
      const titleText = schema ? (node.props.__title || schema.title) : '⚠ ' + node.type;
      head.innerHTML = `<span class="nh-dot"></span><span class="nh-title" title="${esc(titleText)}">${esc(titleText)}</span>`;
      el.appendChild(head);
      if (!schema) el.classList.add('orphan');

      /* body */
      const body = document.createElement('div');
      body.className = 'node-body';
      el.appendChild(body);

      if (schema) {
        const needed = this.activeInputs(node, schema);
        (schema.sockets.in || []).forEach((s) => {
          const row = this.socketRow(node, s, 'in');
          body.appendChild(row);
          if (needed && !needed.has(s.name)) row.classList.add('socket-unused');
        });
        /* Blender-style gradient strip sits between the Fac input and Color output */
        if (node.type === 'ShaderNodeValToRGB') {
          this.ensureStops(node);
          body.appendChild(this.rampStripRow(node));
        }
        (schema.sockets.out || []).forEach((s) => body.appendChild(this.socketRow(node, s, 'out')));
        /* widgets whose key has no input socket (e.g. Color node's "Default")
           get their own body row so the value stays editable on the node */
        const inNames = new Set((schema.sockets.in || []).map((s) => s.name));
        Object.entries(schema.widgets || {}).forEach(([key, w]) => {
          if (inNames.has(key)) return;
          /* Color Ramp: Color1/Color2 swatches are replaced by the gradient strip */
          if (node.type === 'ShaderNodeValToRGB' && (key === 'Color1' || key === 'Color2')) return;
          const row = document.createElement('div');
          row.className = 'socket-row prop-widget-row';
          const label = document.createElement('span');
          label.className = 's-name';
          label.textContent = w.label || key;
          row.appendChild(label);
          const widget = this.widgetFor(node, { name: key, type: w.kind === 'color' ? 'Color' : 'Value' });
          if (widget) { widget.classList.add('inline-widget'); row.appendChild(widget); }
          body.appendChild(row);
        });

        /* user variable chip — shows name and current value */
        if (node.type === 'ShaderNodeVariable' || node.type === 'Variable') {
          const chip = document.createElement('div');
          chip.className = 'var-chip';
          body.appendChild(chip);
          this.paintVarChip(chip, node);
        }
      } else {
        const row = document.createElement('div');
        row.className = 'socket-row';
        row.style.cssText = 'padding:4px 10px;color:#f87171;font-size:10px;';
        row.textContent = 'Not available in this engine — convert or delete.';
        body.appendChild(row);
      }

      this.position(el, node);
      this.world.appendChild(el);
      this.bindNodeEvents(el, node, head);
      this.refreshWidgets(node.id);
      window.ConnectionManager.updateNodeWires(node.id);
      return el;
    },

    paintVarChip(chip, node) {
      const v = window.State.variable(node.props.variable);
      if (!v) {
        chip.innerHTML = '<span class="var-none">no variable assigned</span>';
        return;
      }
      let val;
      if (v.type === 'color') {
        val = `<span class="var-swatch" style="background:${esc(v.value)}"></span><span>${esc(v.value)}</span>`;
      } else if (Array.isArray(v.value)) {
        val = esc('(' + v.value.join(', ') + ')');
      } else if (typeof v.value === 'boolean') {
        val = v.value ? 'true' : 'false';
      } else {
        val = esc(String(v.value));
      }
      chip.innerHTML = `<span class="var-name">${esc(v.name)}</span><span class="var-eq">=</span><span class="var-val">${val}</span>`;
    },

    refreshVariableNodes() {
      this.world.querySelectorAll('.gnode[data-type="ShaderNodeVariable"], .gnode[data-type="Variable"]').forEach((el) => {
        const node = window.State.node(el.dataset.id);
        if (!node) return;
        const chip = el.querySelector('.var-chip');
        if (chip) this.paintVarChip(chip, node);
      });
    },

    socketRow(node, socket, dir) {
      const row = document.createElement('div');
      row.className = 'socket-row' + (dir === 'out' ? ' out' : '');
      row.dataset.port = socket.name;
      row.dataset.dir = dir;

      const socketEl = document.createElement('span');
      socketEl.className = 'socket';
      const st = window.State.socketTypes()[socket.type] || { color: '#888' };
      socketEl.style.background = st.color;
      socketEl.dataset.type = socket.type;
      socketEl.title = `${socket.name} (${st.label})`;
      row.appendChild(socketEl);

      const name = document.createElement('span');
      name.className = 's-name';
      name.textContent = socket.name;
      row.appendChild(name);

      if (dir === 'in') {
        const w = this.widgetFor(node, socket);
        if (w) { w.classList.add('inline-widget'); row.appendChild(w); }
      }
      return row;
    },

    widgetFor(node, socket) {
      const schema = window.State.nodeSchema(node.type);
      const def = (schema.widgets || {})[socket.name];
      if (!def) return null;
      const val = node.props[socket.name];

      const wrap = document.createElement('span');
      wrap.className = 'iw';
      wrap.dataset.socket = socket.name;

      const commit = (v) => window.State.setProp(node.id, socket.name, v);

      if (def.kind === 'slider') {
        wrap.innerHTML = `<input type="range" min="${def.min}" max="${def.max}" step="0.01" value="${num(val)}">
          <input type="number" min="${def.min}" max="${def.max}" step="0.01" value="${num(val)}">`;
        const [r, n] = wrap.querySelectorAll('input');
        const sync = (v) => { r.value = v; n.value = v; commit(parseFloat(v)); };
        r.addEventListener('input', () => sync(r.value));
        n.addEventListener('change', () => sync(n.value));
      } else if (def.kind === 'number') {
        wrap.innerHTML = `<input type="number" min="${def.min}" max="${def.max}" step="0.01" value="${num(val)}">`;
        wrap.querySelector('input').addEventListener('change', (e) => commit(parseFloat(e.target.value)));
      } else if (def.kind === 'color') {
        wrap.innerHTML = `<input type="color" value="${esc(val || '#000000')}">`;
        wrap.querySelector('input').addEventListener('input', (e) => commit(e.target.value));
      } else if (def.kind === 'select') {
        wrap.innerHTML = `<select title="">${(def.options || []).map((o) =>
          `<option value="${esc(o)}" ${val === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
        wrap.querySelector('select').addEventListener('change', (e) => commit(e.target.value));
      } else if (def.kind === 'checkbox') {
        wrap.innerHTML = `<input type="checkbox" ${val ? 'checked' : ''}>`;
        wrap.querySelector('input').addEventListener('change', (e) => commit(e.target.checked));
      } else if (def.kind === 'vector2' || def.kind === 'vector3') {
        const dims = def.kind === 'vector2' ? 2 : 3;
        const labels = ['x', 'y', 'z'].slice(0, dims);
        wrap.innerHTML = `<span class="vec-row">${labels.map((l, i) =>
          `<input type="number" step="0.01" value="${num((val || [])[i])}" title="${l}">`).join('')}</span>`;
        wrap.querySelectorAll('input').forEach((inp, i) =>
          inp.addEventListener('change', () => {
            const v = [...(node.props[socket.name] || def.default)];
            v[i] = parseFloat(inp.value);
            commit(v);
          }));
      } else {
        return null;
      }
      return wrap;
    },

    /* Hide inline widget when the socket is connected */
    refreshWidgets(nodeId) {
      const el = this.el(nodeId);
      if (!el) return;
      const node = window.State.node(nodeId);
      const schema = window.State.nodeSchema(node.type);
      el.querySelectorAll('.socket-row[data-dir="in"]').forEach((row) => {
        const port = row.dataset.port;
        const connected = !!window.State.linkTo(nodeId, port);
        const socketEl = row.querySelector('.socket');
        socketEl.classList.toggle('connected', connected);
        const w = row.querySelector('.iw');
        if (w) {
          w.style.display = connected ? 'none' : '';
          if (!connected && schema) {
            const def = (schema.widgets || {})[port];
            if (def) this.syncWidgetInputs(w, node.props[port], def);
          }
        }
      });
      /* prop-only widget rows (Color node "Default" etc.) — keep in sync too */
      if (schema) {
        el.querySelectorAll('.prop-widget-row .iw').forEach((w) => {
          const key = w.dataset.socket;
          const def = (schema.widgets || {})[key];
          if (def) this.syncWidgetInputs(w, node.props[key], def);
        });
      }
    },

    /* push current prop values into the DOM widget inputs (skips focused ones
       so we never clobber what the user is typing) */
    syncWidgetInputs(wrap, val, def) {
      if (wrap.contains(document.activeElement)) return;
      const kind = def.kind;
      if (kind === 'color') {
        const i = wrap.querySelector('input[type="color"]');
        if (i && val && i.value.toLowerCase() !== String(val).toLowerCase()) i.value = val;
      } else if (kind === 'vector2' || kind === 'vector3') {
        const dims = kind === 'vector2' ? 2 : 3;
        const arr = Array.isArray(val) ? val : [];
        for (let i = 0; i < dims; i++) {
          const inp = wrap.querySelectorAll('.vec-row input')[i];
          if (!inp) continue;
          const v = typeof arr[i] === 'number' ? arr[i] : (parseFloat(arr[i]) || 0);
          if (parseFloat(inp.value) !== v) inp.value = v;
        }
      } else if (kind === 'select') {
        const s = wrap.querySelector('select');
        if (s && s.value !== val) s.value = val;
      } else if (kind === 'checkbox') {
        const c = wrap.querySelector('input[type="checkbox"]');
        if (c && c.checked !== !!val) c.checked = !!val;
      } else {
        const v = typeof val === 'number' ? val : (parseFloat(val) || 0);
        wrap.querySelectorAll('input[type="number"], input[type="range"]').forEach((inp) => {
          if (parseFloat(inp.value) !== v) inp.value = v;
        });
      }
    },

    /* names of input sockets the ACTIVE emit template actually references
       (Math/VectorMath: Blender only reveals Value_002 / Scale for certain
       operations) — null when the node doesn't switch by prop */
    activeInputs(node, schema) {
      try {
      if (!schema) return null;
      const emit = schema.emit || {};
      const hasVariants = Object.keys(emit).some((k) => /^[a-z_]+\./.test(k));
      if (!hasVariants || !window.GlslGen) return null;
      const outName = ((schema.sockets || {}).out || [])[0];
      const rule = window.GlslGen.pickRule(schema, node, (outName || {}).name); // active variant
      const refs = new Set();
      const scan = (g) => { String(g || '').replace(/\{([^}]+)\}/g, (_, n) => refs.add(n)); };
      if (rule.kind === 'switch') {
        Object.values(rule.cases || {}).forEach((c) => scan(c.glsl));
      } else scan(rule.glsl);
      return refs;
      } catch (_) { return null; }
    },

    update(node) {
      const el = this.el(node.id);
      if (!el || !node) return;
      const title = el.querySelector('.nh-title');
      const schema = window.State.nodeSchema(node.type);
      if (title && schema) title.textContent = node.props.__title || schema.title;
      this.position(el, node);
      /* re-evaluate which inputs the active operation shows */
      const needed = schema ? this.activeInputs(node, schema) : null;
      if (needed) {
        el.querySelectorAll('.socket-row[data-dir="in"]').forEach((row) => {
          const name = row.dataset.port;
          const connected = !!window.State.linkTo(node.id, name);
          row.classList.toggle('socket-unused', !connected && name && !needed.has(name));
        });
      }
      this.refreshWidgets(node.id);
      el.querySelectorAll('.ramp-strip').forEach((s) => s._redraw && s._redraw());
      const chip = el.querySelector('.var-chip');
      if (chip) this.paintVarChip(chip, node);
    },

    position(el, node) {
      el.style.left = node.x + 'px';
      el.style.top = node.y + 'px';
      el._x = node.x; el._y = node.y;
    },

    el(nodeId) {
      return this.world.querySelector(`.gnode[data-id="${nodeId}"]`);
    },

    socketPos(nodeId, port, dir) {
      const el = this.el(nodeId);
      if (!el) return null;
      const row = el.querySelector(`.socket-row[data-port="${cssEsc(port)}"][data-dir="${dir}"] .socket`);
      if (!row) return null;
      // viewport-space coordinates (wire SVG overlays the viewport)
      const vr = window.Canvas.viewport.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      return {
        x: r.left + r.width / 2 - vr.left,
        y: r.top + r.height / 2 - vr.top
      };
    },

    bindNodeEvents(el, node, head) {
      el.addEventListener('mousedown', (e) => {
        const socket = e.target.closest('.socket');
        if (socket) {
          e.stopPropagation();
          window.ConnectionManager.startSocketDrag(e, el.dataset.id, socket);
          return;
        }
        if (e.target.closest('input, select, .ramp-strip')) return; // widgets handle themselves
        window.NodeEvents.onNodeMouseDown(e, el);
      });
      head.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        window.NodeEvents.renameNode(el.dataset.id);
      });
    },

  /* ---------- Blender-style color-ramp strip ---------- */
  rampStripRow(node) {
    const row = document.createElement('div');
    row.className = 'socket-row ramp-row';
    row.appendChild(this.makeRampStrip(node, { editable: true }));
    return row;
  },

  /* Legacy nodes may only carry Color1/Color2 hex props — lift them into a
     multi-stop ramp so every ramp shares one editing/compile path. */
  ensureStops(node) {
    if (Array.isArray(node.props.stops) && node.props.stops.length >= 2) return;
    const c1 = colorArr(node.props.Color1) || [0.04, 0.05, 0.07];
    const c2 = colorArr(node.props.Color2) || [0.5, 0.55, 0.98];
    if (node.props.interpolation === 'CONSTANT') {
      /* preserve the legacy midpoint switch: c0 | c1 at 0.5 */
      node.props.stops = [
        { pos: 0, color: c1.slice() }, { pos: 0.5, color: c1.slice() },
        { pos: 0.5, color: c2.slice() }, { pos: 1, color: c2.slice() }
      ];
    } else {
      node.props.stops = [{ pos: 0, color: c1.slice() }, { pos: 1, color: c2.slice() }];
    }
  },

  /* commit stops to state (also keeps the Color1/Color2 fallback in sync) */
  commitStops(node) {
    const st = window.State;
    const stops = node.props.stops;
    st.setProp(node.id, 'stops', stops.map((s) => ({ pos: s.pos, color: s.color.slice(0, 3) })));
    const sorted = stops.slice().sort((a, b) => a.pos - b.pos);
    st.setProp(node.id, 'Color1', rgbToHex(sorted[0].color));
    st.setProp(node.id, 'Color2', rgbToHex(sorted[sorted.length - 1].color));
  },

  rampStopsOf(node) {
    if (Array.isArray(node.props.stops) && node.props.stops.length >= 2) return node.props.stops;
    return [
      { pos: 0, color: colorArr(node.props.Color1) || [0.04, 0.05, 0.07] },
      { pos: 1, color: colorArr(node.props.Color2) || [0.5, 0.55, 0.98] }
    ];
  },

  rampColorAt(stops, interp, t) {
    const s = stops.slice().sort((a, b) => a.pos - b.pos);
    if (t <= s[0].pos) return s[0].color.slice(0, 3);
    for (let i = 1; i < s.length; i++) {
      if (t <= s[i].pos) {
        const lo = s[i - 1], hi = s[i];
        if (interp === 'CONSTANT') return lo.color.slice(0, 3);
        let u = hi.pos - lo.pos <= 0 ? 1 : (t - lo.pos) / (hi.pos - lo.pos);
        if (interp === 'EASE') u = u * u * (3 - 2 * u);
        return [0, 1, 2].map((k) => lo.color[k] + (hi.color[k] - lo.color[k]) * u);
      }
    }
    return s[s.length - 1].color.slice(0, 3);
  },

  drawRampStrip(canvas, node) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const stops = this.rampStopsOf(node);
    const interp = node.props.interpolation || 'LINEAR';
    for (let x = 0; x < w; x++) {
      const c = this.rampColorAt(stops, interp, x / (w - 1));
      ctx.fillStyle = 'rgb(' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(',') + ')';
      ctx.fillRect(x, 0, 1, h);
    }
  },

  /* redraw every strip belonging to a node (node body + inspector) */
  redrawRampStrips(nodeId) {
    document.querySelectorAll(`.ramp-strip[data-node="${nodeId}"]`).forEach((s) => s._redraw && s._redraw());
  },

  /* strip element: gradient canvas + draggable stop handles.
     Editing: drag handle horizontally to move, drag down past the strip to
     delete, click empty strip to insert a stop at that position. */
  makeRampStrip(node, opts = {}) {
    const editable = opts.editable !== false;
    const self = this;
    const wrap = document.createElement('span');
    wrap.className = 'ramp-strip' + (editable ? ' editable' : '');
    wrap.dataset.node = node.id;
    const canvas = document.createElement('canvas');
    canvas.className = 'ramp-canvas';
    wrap.appendChild(canvas);
    const layer = document.createElement('span');
    layer.className = 'ramp-handles';
    wrap.appendChild(layer);

    const sortedView = () => {
      const stops = self.rampStopsOf(node);
      return stops.map((st, i) => ({ st, i })).sort((a, b) => a.st.pos - b.st.pos);
    };

    wrap._redraw = () => {
      self.drawRampStrip(canvas, node);
      const view = sortedView();
      const sel = window.Inspector && window.Inspector.rampSel &&
        window.Inspector.rampSel.nodeId === node.id ? window.Inspector.rampSel.idx : -1;
      /* keep handle elements persistent — rebuilding them mid-drag would
         detach the element holding the active pointer capture */
      if (layer.children.length !== view.length) {
        layer.innerHTML = '';
        view.forEach(() => layer.appendChild(document.createElement('span')));
      }
      view.forEach((entry, visIdx) => {
        const hd = layer.children[visIdx];
        hd.className = 'ramp-handle' + (visIdx === sel ? ' sel' : '') +
          (hd.classList.contains('del') ? ' del' : '');
        hd.style.left = (entry.st.pos * 100) + '%';
        hd.style.background = cssColor(entry.st.color);
        if (!editable || !Array.isArray(node.props.stops) || hd._bound) return;
        hd._bound = true;
        hd.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          e.preventDefault();
          if (window.Inspector) window.Inspector.rampSel = { nodeId: node.id, idx: visIdx };
          const stops = node.props.stops;
          /* resolve the stop at event time — the array is replaced on commit */
          const idx = sortedView()[visIdx].i;
          const startX = e.clientX, startY = e.clientY, startPos = stops[idx].pos;
          let del = false;
          try { hd.setPointerCapture(e.pointerId); } catch (_) { /* synthetic ids */ }
          const onMove = (ev) => {
            const dx = ev.clientX - startX, dy = ev.clientY - startY;
            stops[idx].pos = Math.min(1, Math.max(0, startPos + dx / canvas.clientWidth));
            del = stops.length > 2 && dy > 26;
            hd.classList.toggle('del', del);
            self.redrawRampStrips(node.id);
          };
          const onUp = () => {
            document.removeEventListener('pointermove', onMove, true);
            document.removeEventListener('pointerup', onUp, true);
            document.removeEventListener('pointercancel', onUp, true);
            if (del) stops.splice(idx, 1);
            stops.sort((a, b) => a.pos - b.pos);
            self.commitStops(node);
            self.redrawRampStrips(node.id);
            if (window.Inspector) window.Inspector.render();
          };
          /* document-level (capture) so the drag survives fast cursor moves */
          document.addEventListener('pointermove', onMove, true);
          document.addEventListener('pointerup', onUp, true);
          document.addEventListener('pointercancel', onUp, true);
        });
      });
    };

    if (editable) {
      wrap.addEventListener('pointerdown', (e) => {
        if (e.target !== canvas) return;
        e.stopPropagation();
        self.ensureStops(node);
        const rect = canvas.getBoundingClientRect();
        const pos = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        const interp = node.props.interpolation || 'LINEAR';
        const color = self.rampColorAt(node.props.stops, interp, pos);
        node.props.stops.push({ pos, color });
        node.props.stops.sort((a, b) => a.pos - b.pos);
        if (window.Inspector) {
          window.Inspector.rampSel = { nodeId: node.id, idx: node.props.stops.findIndex((s) => s.pos === pos) };
        }
        self.commitStops(node);
        self.redrawRampStrips(node.id);
        if (window.Inspector) window.Inspector.render();
      });
    }

    if (window.ResizeObserver) new ResizeObserver(() => wrap._redraw()).observe(canvas);
    wrap._redraw();
    return wrap;
  }
  };

  /* ---------- utils ---------- */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (Array.isArray(v)) return v;
    return 0;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }
  function cssEsc(s) {
    return window.CSS && CSS.escape ? CSS.escape(s) : s.replace(/"/g, '\\"');
  }
  function colorArr(v) {
    if (Array.isArray(v)) return v.slice(0, 3).map((x) => Math.min(1, Math.max(0, parseFloat(x) || 0)));
    if (typeof v === 'string' && v[0] === '#') return hexToRgbArr(v);
    return null;
  }
  function hexToRgbArr(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    const n = m ? parseInt(m[1], 16) : 0x888888;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  function rgbToHex(rgb) {
    const c = (x) => ('0' + Math.round(Math.min(1, Math.max(0, parseFloat(x) || 0)) * 255).toString(16)).slice(-2);
    return '#' + c(rgb[0]) + c(rgb[1]) + c(rgb[2]);
  }
  function cssColor(rgb) {
    return 'rgb(' + rgb.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, parseFloat(v) || 0)) * 255)).join(',') + ')';
  }
  function shade(hex, pct) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(v + (pct / 100) * 255)));
    const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
    return `rgb(${r},${g},${b})`;
  }

  window.Factory = Factory;
})();
