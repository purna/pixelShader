/* connectionManager.js — sockets, validation, SVG bezier wires */
(function () {
  'use strict';

  let svg = null;
  let wireEls = new Map(); // linkId -> {g, path, hit}

  const ConnectionManager = {
    init(svgLayer) {
      svg = svgLayer;
      svg.innerHTML = `<path class="drag-wire" style="display:none"/>`;
      this.dragPath = svg.querySelector('.drag-wire');
    },

    /* ---------- drawing ---------- */
    redrawAll() {
      wireEls.forEach((_, id) => this.removeWireEl(id));
      window.State.graph.links.forEach((l) => this.draw(l));
    },

    draw(link) {
      const a = window.Factory.socketPos(link.from.node, link.from.port, 'out');
      const b = window.Factory.socketPos(link.to.node, link.to.port, 'in');
      if (!a || !b) return;

      const schema = window.State.schema();
      const fromNode = window.State.node(link.from.node);
      const fs = socketType(fromNode, link.from.port, 'out');
      const color = (schema.socketTypes[fs] || { color: '#a8a8b0' }).color;

      let entry = wireEls.get(link.id);
      if (!entry) {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        const hit = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        hit.setAttribute('class', 'wire-hit');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('class', 'wire-path');
        g.appendChild(hit); g.appendChild(path);
        svg.appendChild(g);
        entry = { g, path, hit };
        wireEls.set(link.id, entry);

        hit.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          window.NodeEvents.selectLink(link.id);
        });
      }
      entry.path.setAttribute('stroke', color);
      entry.path.style.stroke = color;
      entry.path.style.filter = 'drop-shadow(0 1px 2px rgba(0,0,0,0.5))';

      const d = this.bezier(a, b);
      entry.path.setAttribute('d', d);
      entry.hit.setAttribute('d', d);
      entry.path.classList.toggle('selected', window.State.selectedLink === link.id);
    },

    bezier(a, b) {
      const dx = Math.max(36, Math.min(180, Math.abs(b.x - a.x) * 0.55));
      return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
    },

    removeWireEl(id) {
      const e = wireEls.get(id);
      if (e) { e.g.remove(); wireEls.delete(id); }
    },

    updateNodeWires(nodeId) {
      window.State.graph.links.forEach((l) => {
        if (l.from.node === nodeId || l.to.node === nodeId) this.draw(l);
      });
    },

    removeLink(id) {
      this.removeWireEl(id);
    },

    /* ---------- socket drag ---------- */
    startSocketDrag(e, nodeId, socketEl) {
      const st = window.State;
      const dir = socketEl.closest('.socket-row').dataset.dir;
      const port = socketEl.closest('.socket-row').dataset.port;
      const node = st.node(nodeId);

      // Dragging from a connected input grabs the existing source (Blender-style)
      let origin, originDir;
      if (dir === 'in') {
        const existing = st.linkTo(nodeId, port);
        if (existing) {
          st.removeLink(existing.id);
          origin = existing.from; originDir = 'out';
        } else {
          origin = { node: nodeId, port }; originDir = 'out'; // treat as source attempt
          return; // no wire to drag from an unconnected input
        }
      } else {
        origin = { node: nodeId, port }; originDir = 'out';
      }

      this.dragPath.style.display = '';
      const move = (ev) => {
        const vr = window.Canvas.viewport.getBoundingClientRect();
        const w = { x: ev.clientX - vr.left, y: ev.clientY - vr.top };
        const a = window.Factory.socketPos(origin.node, origin.port, 'out');
        this.dragPath.setAttribute('d', this.bezier(a, w));
        this.highlightSockets(ev.clientX, ev.clientY, origin);
      };
      const up = (ev) => {
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
        this.dragPath.style.display = 'none';
        this.clearSocketHover();
        const target = this.socketUnderPointer(ev);
        if (target && target.dir === 'in') {
          const link = st.addLink(origin, { node: target.nodeId, port: target.port });
          if (!link) window.App && window.App.toast('Incompatible socket types', 'error');
        }
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
      e.preventDefault();
    },

    socketUnderPointer(ev) {
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const socket = el && el.closest ? el.closest('.socket') : null;
      if (!socket) return null;
      const row = socket.closest('.socket-row');
      if (!row || row.dataset.dir !== 'in') return null;
      return {
        nodeId: row.closest('.gnode').dataset.id,
        port: row.dataset.port,
        dir: row.dataset.dir
      };
    },

    highlightSockets(cx, cy, origin) {
      this.clearSocketHover();
      const target = this.socketUnderPointer({ clientX: cx, clientY: cy });
      if (!target) return;
      const fromNode = window.State.node(origin.node);
      const toNode = window.State.node(target.nodeId);
      const ft = socketType(fromNode, origin.port, 'out');
      const tt = socketType(toNode, target.port, 'in');
      const ok = window.State.typesCompatible(ft, tt);
      const el = window.Factory.el(target.nodeId)
        .querySelector(`.socket-row[data-port="${cssEsc(target.port)}"][data-dir="in"] .socket`);
      if (el) el.classList.add(ok ? 'socket-hover' : 'socket-invalid');
      this._okTarget = ok ? target : null;
    },

    clearSocketHover() {
      document.querySelectorAll('.socket-hover, .socket-invalid')
        .forEach((el) => el.classList.remove('socket-hover', 'socket-invalid'));
    },

    selectVisual(id) {
      wireEls.forEach((e, lid) => e.path.classList.toggle('selected', lid === id));
    }
  };

  function socketType(node, port, dir) {
    const s = window.State.nodeSchema(node.type);
    if (!s) return 'float';
    const found = ((s.sockets && s.sockets[dir]) || []).find((p) => p.name === port);
    return found ? found.type : 'float';
  }

  function cssEsc(s) {
    return window.CSS && CSS.escape ? CSS.escape(s) : s.replace(/"/g, '\\"');
  }

  window.ConnectionManager = ConnectionManager;
})();
