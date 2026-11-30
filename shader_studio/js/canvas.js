/* canvas.js — viewport: pan / zoom / fit / drag-select */
(function () {
  'use strict';

  const Canvas = {
    x: 0, y: 0, scale: 1,
    viewport: null, world: null,

    init(viewport, world) {
      this.viewport = viewport;
      this.world = world;
      this.apply();

      viewport.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        this.zoomAt(e.clientX, e.clientY, factor);
      }, { passive: false });

      viewport.addEventListener('mousedown', (e) => {
        if (e.target !== viewport && e.target.id !== 'wire-layer' && e.target.id !== 'canvas-grid') return;
        if (e.button === 0 && (e.shiftKey || e.ctrlKey || e.metaKey)) {
          this.startSelectBox(e);
        } else if (e.button === 0 || e.button === 1 || e.button === 2) {
          this.startPan(e);
        }
      });

      viewport.addEventListener('contextmenu', (e) => e.preventDefault());

      /* drag a palette item onto the canvas to place a node precisely */
      viewport.addEventListener('dragover', (e) => {
        if (!e.dataTransfer) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      });
      viewport.addEventListener('drop', (e) => {
        e.preventDefault();
        const data = e.dataTransfer && e.dataTransfer.getData('text/plain');
        if (!data) return;

        /* a variable dragged from the Variables panel */
        if (data.startsWith('var:')) {
          const v = window.State.variables().find((x) => x.id === data.slice(4));
          if (!v) return;
          const type = window.State.graph.meta.mode === 'blender' ? 'ShaderNodeVariable' : 'Variable';
          const w = this.toWorld(e.clientX, e.clientY);
          const node = window.State.addNode(type, w.x - 95, w.y - 15);
          window.State.setProp(node.id, 'variable', v.id);
          window.NodeEvents.select([node.id]);
          if (window.App) window.App.toast(`Added ${v.name} node`, 'ok');
          return;
        }

        const schema = window.State.schema();
        if (!schema.nodes[data]) return;
        const w = this.toWorld(e.clientX, e.clientY);
        const node = window.State.addNode(data, w.x - 95, w.y - 15);
        window.NodeEvents.select([node.id]);
      });
    },

    apply() {
      this.world.style.transform =
        `translate(${this.x}px, ${this.y}px) scale(${this.scale})`;
      const zl = document.getElementById('zoom-label');
      if (zl) zl.textContent = Math.round(this.scale * 100) + '%';
      // wires live in viewport space — keep them in sync with the transform
      document.dispatchEvent(new CustomEvent('canvas:transform'));
    },

    toWorld(clientX, clientY) {
      const r = this.viewport.getBoundingClientRect();
      return {
        x: (clientX - r.left - this.x) / this.scale,
        y: (clientY - r.top - this.y) / this.scale
      };
    },

    zoomAt(clientX, clientY, factor) {
      const r = this.viewport.getBoundingClientRect();
      const mx = clientX - r.left, my = clientY - r.top;
      const ns = Math.min(2.5, Math.max(0.25, this.scale * factor));
      const k = ns / this.scale;
      this.x = mx - (mx - this.x) * k;
      this.y = my - (my - this.y) * k;
      this.scale = ns;
      this.apply();
      this.emitChange();
    },

    zoomBy(factor) { this.zoomAt(
      this.viewport.getBoundingClientRect().left + this.viewport.clientWidth / 2,
      this.viewport.getBoundingClientRect().top + this.viewport.clientHeight / 2, factor);
    },

    startPan(e) {
      const sx = e.clientX, sy = e.clientY, ox = this.x, oy = this.y;
      const move = (ev) => {
        this.x = ox + (ev.clientX - sx);
        this.y = oy + (ev.clientY - sy);
        this.apply();
      };
      const up = () => {
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
        this.emitChange();
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    },

    startSelectBox(e) {
      const box = document.getElementById('select-box');
      const r = this.viewport.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      box.style.display = 'block';
      box.style.left = sx + 'px'; box.style.top = sy + 'px';
      box.style.width = '0px'; box.style.height = '0px';
      const move = (ev) => {
        const cx = ev.clientX - r.left, cy = ev.clientY - r.top;
        box.style.left = Math.min(sx, cx) + 'px';
        box.style.top = Math.min(sy, cy) + 'px';
        box.style.width = Math.abs(cx - sx) + 'px';
        box.style.height = Math.abs(cy - sy) + 'px';
      };
      const up = (ev) => {
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
        box.style.display = 'none';
        const cx = ev.clientX - r.left, cy = ev.clientY - r.top;
        const r1 = { x: Math.min(sx, cx), y: Math.min(sy, cy), w: Math.abs(cx - sx), h: Math.abs(cy - sy) };
        if (r1.w < 6 && r1.h < 6) return;
        const hit = [];
        document.querySelectorAll('.gnode').forEach((el) => {
          const b = el.getBoundingClientRect();
          const nx = b.left - r.left, ny = b.top - r.top;
          if (nx < r1.x + r1.w && nx + b.width > r1.x && ny < r1.y + r1.h && ny + b.height > r1.y) {
            hit.push(el.dataset.id);
          }
        });
        window.NodeEvents && window.NodeEvents.select(hit);
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    },

    fitView() {
      const nodes = window.State.graph.nodes;
      if (!nodes.length) { this.x = 0; this.y = 0; this.scale = 1; this.apply(); return; }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      document.querySelectorAll('.gnode').forEach((el) => {
        const w = el.offsetWidth / this.scale, h = el.offsetHeight / this.scale;
        minX = Math.min(minX, el._x ?? 0); minY = Math.min(minY, el._y ?? 0);
        maxX = Math.max(maxX, (el._x ?? 0) + w); maxY = Math.max(maxY, (el._y ?? 0) + h);
      });
      if (!isFinite(minX)) return;
      const r = this.viewport.getBoundingClientRect();
      const pad = 60;
      const sx = (r.width - pad * 2) / Math.max(1, maxX - minX);
      const sy = (r.height - pad * 2) / Math.max(1, maxY - minY);
      this.scale = Math.min(1.4, Math.max(0.25, Math.min(sx, sy)));
      this.x = pad - minX * this.scale + (r.width - pad * 2 - (maxX - minX) * this.scale) / 2;
      this.y = pad - minY * this.scale + (r.height - pad * 2 - (maxY - minY) * this.scale) / 2;
      this.apply();
      this.emitChange();
    },

    emitChange() {
      document.dispatchEvent(new CustomEvent('canvas:transform'));
    }
  };

  window.Canvas = Canvas;
})();
