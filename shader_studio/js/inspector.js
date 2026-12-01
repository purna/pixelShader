/* inspector.js — right panel property editor */
(function () {
  'use strict';

  const Inspector = {
    el: null,

    init(el) { this.el = el; },

    render() {
      const st = window.State;
      const sel = [...st.selection];
      if (!sel.length) {
        this.el.innerHTML = `<p class="inspector-empty">Select a node to edit its properties.<br><br>
          Unconnected inputs also show inline widgets directly on the node —
          connect a wire and the widget hides, just like Blender and Unity.</p>`;
        return;
      }
      if (sel.length > 1) {
        this.el.innerHTML = `<p class="inspector-empty">${sel.length} nodes selected.</p>
          <div class="insp-actions">
            <button class="btn btn-ghost" id="insp-dup">Duplicate</button>
            <button class="btn btn-ghost" id="insp-del">Delete</button>
          </div>`;
        this.el.querySelector('#insp-dup').onclick = () => window.NodeEvents.duplicateSelection();
        this.el.querySelector('#insp-del').onclick = () => window.NodeEvents.deleteSelection();
        return;
      }

      const node = st.node(sel[0]);
      if (!node) return;
      const schema = st.nodeSchema(node.type);
      const catColor = schema
        ? (st.schema().categories[schema.category] || { color: '#64748b' }).color : '#64748b';

      const frag = document.createDocumentFragment();

      const title = document.createElement('div');
      title.className = 'insp-title';
      const shown = schema ? (node.props.__title || schema.title) : node.type;
      title.innerHTML = `<span class="insp-dot" style="background:${catColor}"></span>
        <input class="insp-name" value="${esc(shown)}" title="Node name">`;
      const nameInput = title.querySelector('.insp-name');
      nameInput.addEventListener('change', () => {
        node.props.__title = nameInput.value;
        window.Factory.update(node);
        st.emit('graph:changed');
      });
      frag.appendChild(title);

      if (schema) {
        const desc = document.createElement('p');
        desc.className = 'insp-desc';
        desc.textContent = schema.description || '';
        frag.appendChild(desc);
      }

      /* Variable node — picker instead of generic widgets */
      if (node.type === 'ShaderNodeVariable' || node.type === 'Variable') {
        const group = document.createElement('div');
        group.className = 'insp-group';
        group.innerHTML = '<h4>Assigned variable</h4>';
        const vars = st.variables();
        const sel = document.createElement('select');
        sel.className = 'insp-var-select';
        sel.innerHTML = `<option value="">— none —</option>` +
          vars.map((v) => `<option value="${esc(v.id)}" ${node.props.variable === v.id ? 'selected' : ''}>${esc(v.name)} (${v.type})</option>`).join('');
        sel.addEventListener('change', () => {
          st.setProp(node.id, 'variable', sel.value);
          window.Factory.update(node);
        });
        group.appendChild(sel);
        const row = document.createElement('div');
        row.className = 'insp-var-new';
        [['float', 'Float'], ['int', 'Int'], ['bool', 'Bool'], ['color', 'Color'], ['vector3', 'Vector 3']].forEach(([type, label]) => {
          const b = document.createElement('button');
          b.className = 'btn btn-ghost';
          b.textContent = '+ ' + label;
          b.addEventListener('click', () => {
            const id = st.addVariable(type);
            st.setProp(node.id, 'variable', id);
            window.Factory.update(node);
          });
          row.appendChild(b);
        });
        group.appendChild(row);
        frag.appendChild(group);
      }

      /* schema-level property dropdowns */
      if (schema && Object.keys(schema.props || {}).length) {
        const group = document.createElement('div');
        group.className = 'insp-group';
        group.innerHTML = '<h4>Properties</h4>';
        Object.entries(schema.props).forEach(([key, p]) => {
          group.appendChild(this.propRow(node, key, p));
        });
        frag.appendChild(group);
      }

      /* color ramp stops (full Blender ramp fidelity) */
      if (node.type === 'ShaderNodeValToRGB' && Array.isArray(node.props.stops)) {
        frag.appendChild(this.rampStopsGroup(node));
      }

      /* widget values (editable defaults) */
      if (schema && Object.keys(schema.widgets || {}).length) {
        const group = document.createElement('div');
        group.className = 'insp-group';
        group.innerHTML = '<h4>Input defaults</h4>';
        Object.entries(schema.widgets).forEach(([key, w]) => {
          group.appendChild(this.widgetRow(node, key, w));
        });
        frag.appendChild(group);
      }

      const actions = document.createElement('div');
      actions.className = 'insp-actions';
      actions.innerHTML = `
        <button class="btn btn-ghost" id="insp-dup">Duplicate</button>
        <button class="btn btn-ghost" id="insp-disc">Disconnect</button>
        <button class="btn btn-ghost" id="insp-del">Delete</button>`;
      frag.appendChild(actions);

      this.el.innerHTML = '';
      this.el.appendChild(frag);
      this.el.querySelector('#insp-dup').onclick = () => window.NodeEvents.duplicateSelection();
      this.el.querySelector('#insp-disc').onclick = () => st.disconnectNode(node.id);
      this.el.querySelector('#insp-del').onclick = () => window.NodeEvents.deleteSelection();
    },

    rampStopsGroup(node) {
      const st = window.State;
      const group = document.createElement('div');
      group.className = 'insp-group';
      group.innerHTML = '<h4>Ramp stops</h4>';
      const commit = () => {
        st.setProp(node.id, 'stops', node.props.stops);
        /* keep the two-widget fallback in sync for inline nodes / export */
        const s = node.props.stops;
        st.setProp(node.id, 'Color1', toHex(s[0].color));
        st.setProp(node.id, 'Color2', toHex(s[s.length - 1].color));
        window.Factory.refreshWidgets(node.id);
      };
      const row = document.createElement('div');
      row.className = 'ramp-stops';
      node.props.stops.forEach((stop, i) => {
        const r = document.createElement('div');
        r.className = 'ramp-stop-row';
        const color = document.createElement('input');
        color.type = 'color'; color.value = toHex(stop.color);
        color.addEventListener('input', () => {
          node.props.stops[i].color = hexToRgb(color.value); commit();
        });
        const pos = document.createElement('input');
        pos.type = 'number'; pos.min = 0; pos.max = 1; pos.step = 0.01;
        pos.value = stop.pos;
        pos.title = 'Position';
        pos.addEventListener('change', () => {
          node.props.stops[i].pos = Math.min(1, Math.max(0, parseFloat(pos.value) || 0));
          node.props.stops.sort((a, b) => a.pos - b.pos);
          commit(); this.render();
        });
        const del = document.createElement('button');
        del.className = 'ramp-stop-del'; del.textContent = '×'; del.title = 'Remove stop';
        del.addEventListener('click', () => {
          if (node.props.stops.length <= 2) return;
          node.props.stops.splice(i, 1); commit(); this.render();
        });
        r.appendChild(color); r.appendChild(pos); r.appendChild(del);
        row.appendChild(r);
      });
      const add = document.createElement('button');
      add.className = 'btn btn-ghost'; add.textContent = '+ Stop';
      add.addEventListener('click', () => {
        const s = node.props.stops;
        const last = s[s.length - 1];
        s.push({ pos: Math.min(1, last.pos + 0.25), color: [0.5, 0.5, 0.5] });
        s.sort((a, b) => a.pos - b.pos);
        commit(); this.render();
      });
      group.appendChild(row);
      group.appendChild(add);
      return group;
    },

    propRow(node, key, p) {
      const row = document.createElement('div');
      row.className = 'prop-row';
      const label = document.createElement('label');
      label.textContent = p.label || key;
      row.appendChild(label);
      const w = document.createElement('span');
      w.className = 'prop-widget';

      if (p.type === 'enum') {
        w.innerHTML = `<select>${p.options.map((o) =>
          `<option value="${esc(o)}" ${node.props[key] === o ? 'selected' : ''}>${o.replace(/_/g, ' ').toLowerCase()}</option>`).join('')}</select>`;
        w.querySelector('select').addEventListener('change', (e) =>
          window.State.setProp(node.id, key, e.target.value));
      } else if (p.type === 'bool') {
        w.innerHTML = `<input type="checkbox" ${node.props[key] ? 'checked' : ''}>`;
        w.querySelector('input').addEventListener('change', (e) =>
          window.State.setProp(node.id, key, e.target.checked));
      } else {
        w.innerHTML = `<input type="text" value="${esc(node.props[key] ?? '')}">`;
      }
      row.appendChild(w);
      return row;
    },

    widgetRow(node, key, w) {
      const row = document.createElement('div');
      row.className = 'prop-row';
      const label = document.createElement('label');
      label.textContent = key;
      row.appendChild(label);
      const holder = document.createElement('span');
      holder.className = 'prop-widget';
      const val = node.props[key];
      const commit = (v) => window.State.setProp(node.id, key, v);

      if (w.kind === 'slider' || w.kind === 'number') {
        if (w.kind === 'slider') {
          holder.innerHTML = `<input type="range" min="${w.min}" max="${w.max}" step="0.01" value="${num(val)}">
            <span class="range-val">${num(val)}</span>`;
          const r = holder.querySelector('input[type=range]');
          const rv = holder.querySelector('.range-val');
          r.addEventListener('input', () => { rv.textContent = r.value; commit(parseFloat(r.value)); });
        } else {
          holder.innerHTML = `<input type="number" step="0.01" min="${w.min ?? ''}" max="${w.max ?? ''}" value="${num(val)}">`;
          holder.querySelector('input').addEventListener('change', (e) => commit(parseFloat(e.target.value)));
        }
      } else if (w.kind === 'color') {
        holder.innerHTML = `<input type="color" value="${esc(val || '#000000')}">`;
        holder.querySelector('input').addEventListener('input', (e) => commit(e.target.value));
      } else if (w.kind === 'vector2' || w.kind === 'vector3') {
        const dims = w.kind === 'vector2' ? 2 : 3;
        holder.innerHTML = ['x', 'y', 'z'].slice(0, dims).map((_, i) =>
          `<input type="number" step="0.01" value="${num((val || [])[i])}">`).join('');
        holder.querySelectorAll('input').forEach((inp, i) =>
          inp.addEventListener('change', () => {
            const v = [...(node.props[key] || w.default)];
            v[i] = parseFloat(inp.value);
            commit(v);
          }));
      }
      row.appendChild(holder);
      return row;
    }
  };

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (Array.isArray(v)) return v;
    return 0;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  window.Inspector = Inspector;
})();

  function toHex(rgb) {
    const c = (x) => ('0' + Math.round(Math.min(1, Math.max(0, parseFloat(x) || 0)) * 255).toString(16)).slice(-2);
    return '#' + c(rgb[0]) + c(rgb[1]) + c(rgb[2]);
  }

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '#888888'));
    const n = m ? parseInt(m[1], 16) : 0x888888;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
