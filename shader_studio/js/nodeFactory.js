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
        (schema.sockets.in || []).forEach((s) => body.appendChild(this.socketRow(node, s, 'in')));
        (schema.sockets.out || []).forEach((s) => body.appendChild(this.socketRow(node, s, 'out')));
        /* widgets whose key has no input socket (e.g. Color node's "Default")
           get their own body row so the value stays editable on the node */
        const inNames = new Set((schema.sockets.in || []).map((s) => s.name));
        Object.entries(schema.widgets || {}).forEach(([key, w]) => {
          if (inNames.has(key)) return;
          const row = document.createElement('div');
          row.className = 'socket-row prop-widget-row';
          const label = document.createElement('span');
          label.className = 's-name';
          label.textContent = key;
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
      } else {
        const v = typeof val === 'number' ? val : (parseFloat(val) || 0);
        wrap.querySelectorAll('input[type="number"], input[type="range"]').forEach((inp) => {
          if (parseFloat(inp.value) !== v) inp.value = v;
        });
      }
    },

    update(node) {
      const el = this.el(node.id);
      if (!el) return;
      const title = el.querySelector('.nh-title');
      const schema = window.State.nodeSchema(node.type);
      if (title && schema) title.textContent = node.props.__title || schema.title;
      this.position(el, node);
      this.refreshWidgets(node.id);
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
        if (e.target.closest('input, select')) return; // widgets handle themselves
        window.NodeEvents.onNodeMouseDown(e, el);
      });
      head.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        window.NodeEvents.renameNode(el.dataset.id);
      });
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
  function shade(hex, pct) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(v + (pct / 100) * 255)));
    const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
    return `rgb(${r},${g},${b})`;
  }

  window.Factory = Factory;
})();
