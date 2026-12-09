/* app.js — boot, header wiring, palette, node events, keyboard, status */
(function () {
  'use strict';

  const App = {
    async boot() {
      /* fetch data */
      const [bl, un, map] = await Promise.all([
        fetch('data/blender-nodes.json').then((r) => r.json()),
        fetch('data/unity-nodes.json').then((r) => r.json()),
        fetch('data/mapping.json').then((r) => r.json())
      ]);
      const st = window.State;
      st.schemas.blender = bl;
      st.schemas.unity = un;
      st.mapping = map;
      this.validateSchemas();

      /* modules */
      const viewport = document.getElementById('node-viewport');
      const world = document.getElementById('node-world');
      window.Canvas.init(viewport, world);
      window.Factory.init(world);
      window.ConnectionManager.init(document.getElementById('wire-layer'));
      window.Inspector.init(document.getElementById('inspector'));
      window.Preview.init(document.getElementById('preview-canvas'));
      if (window.Thumbs) window.Thumbs.init();

      this.wireStateEvents();
      /* programmatic setMode calls (mesh chips, code paths) keep the 3D/2D chips in sync */
      document.addEventListener('preview:mode', () => this.syncViewChips());
      this.wireHeader();
      this.wireCanvas();
      this.wireKeyboard();
      this.buildRail();
      /* + opens a type menu — creates the variable and renders immediately */
      const addVarBtn = document.getElementById('btn-add-var');
      addVarBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.showMenu(addVarBtn, this.VAR_TYPES.map(([type, label]) => ({
          label: label,
          action: () => {
            window.State.addVariable(type);
            this.renderVariables();
          }
        })));
      });
      this.renderVariables();

      /* initial graph */
      if (!window.Project.restore()) {
        this.loadExample(window.Examples[0]);
      }
      window.Preview.buildMesh('sphere');

      setInterval(() => window.Project.autosave(), 5000);
      window.addEventListener('beforeunload', () => window.Project.autosave());

      st.emit('graph:changed');
      setTimeout(() => window.Canvas.fitView(), 60);
    },

    /* ---------- variables panel ---------- */
    VAR_TYPES: [
      ['float', 'Float'], ['int', 'Int'], ['bool', 'Bool'],
      ['color', 'Color'], ['vector2', 'Vector 2'], ['vector3', 'Vector 3']
    ],

    renderVariables() {
      const st = window.State;
      const list = document.getElementById('variables-list');
      if (!list) return;
      list.innerHTML = '';
      const vars = st.variables();
      if (!vars.length) {
        list.innerHTML = '<p class="vars-empty">No variables yet — use + or the Variable node\'s inspector to create one.</p>';
        return;
      }
      vars.forEach((v) => {
        const row = document.createElement('div');
        row.className = 'var-row';
        row.dataset.id = v.id;

        /* drag grip — drop on the canvas to place a wired Variable node */
        const grip = document.createElement('span');
        grip.className = 'var-grip';
        grip.textContent = '⠿';
        grip.title = 'Drag onto the canvas to add this variable as a node';
        grip.draggable = true;
        grip.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', 'var:' + v.id);
          e.dataTransfer.effectAllowed = 'copy';
        });
        row.appendChild(grip);

        const name = document.createElement('input');
        name.className = 'var-name-input';
        name.value = v.name;
        name.title = 'Variable name';
        name.addEventListener('change', () => st.updateVariable(v.id, { name: name.value }));
        row.appendChild(name);

        const type = document.createElement('select');
        type.title = 'Type';
        type.innerHTML = this.VAR_TYPES.map(([t, l]) => `<option value="${t}" ${v.type === t ? 'selected' : ''}>${l}</option>`).join('');
        type.addEventListener('change', () => st.updateVariable(v.id, { type: type.value }));
        row.appendChild(type);

        row.appendChild(this.varValueWidget(v));

        const del = document.createElement('button');
        del.className = 'var-del';
        del.textContent = '×';
        del.title = 'Delete variable';
        del.addEventListener('click', () => st.removeVariable(v.id));
        row.appendChild(del);

        list.appendChild(row);
      });
    },

    varValueWidget(v) {
      const holder = document.createElement('span');
      holder.className = 'var-value';
      const commit = (val) => window.State.updateVariable(v.id, { value: val });
      const num = (x) => (typeof x === 'number' && isFinite(x)) ? x : 0;

      if (v.type === 'color') {
        holder.innerHTML = `<input type="color" value="${v.value || '#818cf8'}">`;
        holder.querySelector('input').addEventListener('change', (e) => commit(e.target.value));
      } else if (v.type === 'bool') {
        holder.innerHTML = `<input type="checkbox" ${v.value ? 'checked' : ''}>`;
        holder.querySelector('input').addEventListener('change', (e) => commit(e.target.checked));
      } else if (v.type === 'vector2' || v.type === 'vector3') {
        const dims = v.type === 'vector2' ? 2 : 3;
        holder.innerHTML = Array.from({ length: dims }, (_, i) =>
          `<input type="number" step="0.01" value="${num((v.value || [])[i])}">`).join('');
        holder.querySelectorAll('input').forEach((inp, i) => inp.addEventListener('change', () => {
          const val = [...(v.value || [0, 0, 0])];
          val[i] = parseFloat(inp.value);
          commit(val);
        }));
      } else {
        holder.innerHTML = `<input type="number" step="0.01" value="${num(v.value)}">`;
        holder.querySelector('input').addEventListener('change', (e) => commit(parseFloat(e.target.value)));
      }
      return holder;
    },

    /* ---------- schema validation ---------- */
    validateSchemas() {
      const st = window.State;
      const issues = [];
      Object.entries(st.schemas).forEach(([mode, schema]) => {
        Object.entries(schema.nodes).forEach(([type, def]) => {
          if (!schema.categories[def.category]) issues.push(`${mode}/${type}: unknown category ${def.category}`);
          const socketNames = new Set([
            ...((def.sockets.in || []).map((s) => s.name)),
            ...((def.sockets.out || []).map((s) => s.name)),
            ...Object.keys(def.widgets || {}),
            ...Object.keys(def.props || {})
          ]);
          const templates = [];
          const emit = def.emit || {};
          if (emit.glsl) templates.push(emit.glsl);
          if (emit.cases) Object.values(emit.cases).forEach((c) => { if (c.glsl) templates.push(c.glsl); });
          Object.entries(emit).forEach(([k, v]) => {
            if (k.includes('.') && typeof v === 'string') templates.push(v);
          });
          templates.forEach((t) => {
            (t.match(/\{[^}]+\}/g) || []).forEach((ph) => {
              const name = ph.slice(1, -1);
              if (!socketNames.has(name)) issues.push(`${mode}/${type}: emit placeholder {${name}} has no socket/prop`);
            });
          });
          (def.sockets.in || []).concat(def.sockets.out || []).forEach((s) => {
            if (!schema.socketTypes[s.type]) issues.push(`${mode}/${type}: unknown socket type ${s.type}`);
          });
        });
        if (!schema.nodes[schema.outputType]) issues.push(`${mode}: outputType ${schema.outputType} missing`);
      });
      st.schemaIssues = issues;
      if (issues.length) console.warn('Schema issues:', issues);
    },

    /* ---------- state events → DOM ---------- */
    wireStateEvents() {
      const st = window.State;
      let raf = 0;

      const scheduleCompile = () => {
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          raf = 0;
          this.recompile();
        });
      };

      st.on('node:added', (node) => window.Factory.render(node));
      st.on('nodes:removed', (ids) => {
        ids.forEach((id) => {
          const el = window.Factory.el(id);
          if (el) el.remove();
        });
        window.ConnectionManager.redrawAll();
        window.Inspector.render();
      });
      st.on('nodes:moved', (ids) => {
        ids.forEach((id) => {
          const n = st.node(id), el = window.Factory.el(id);
          if (n && el) { window.Factory.position(el, n); window.ConnectionManager.updateNodeWires(id); }
        });
      });
      st.on('node:prop', ({ id }) => {
        const n = st.node(id);
        if (n) window.Factory.update(n);
        /* keep the inspector in sync when the edit came from the node widget —
           skip while the user is typing in the inspector itself */
        const insp = document.getElementById('inspector');
        const selectedId = [...st.selection][0];
        if (insp && selectedId === id && !insp.contains(document.activeElement)) {
          window.Inspector.render();
        }
      });
      st.on('link:added', (l) => {
        window.ConnectionManager.draw(l);
        window.Factory.refreshWidgets(l.to.node);
      });
      st.on('link:removed', () => {
        window.ConnectionManager.redrawAll();
        window.Factory.rebuildAll();
      });
      st.on('graph:reloaded', () => {
        this.buildRail();
        window.Factory.rebuildAll();
        window.Inspector.render();
        this.syncModeUI();
      });
      /* tab strip: package membership changes and graph switches re-render
         it; edits only refresh the active tab's thumbnail (throttled) */
      st.on('package:changed', () => this.renderTabs());
      st.on('graph:reloaded', () => this.renderTabs());
      st.on('graph:changed', () => {
        clearTimeout(this._tabThumbTimer);
        this._tabThumbTimer = setTimeout(() => this.renderTabThumbs(), 400);
      });
      st.on('selection:changed', () => {
        document.querySelectorAll('.gnode.selected').forEach((el) => el.classList.remove('selected'));
        st.selection.forEach((id) => {
          const el = window.Factory.el(id);
          if (el) el.classList.add('selected');
        });
        window.ConnectionManager.selectVisual(null);
        if (st.selectedLink) window.ConnectionManager.selectVisual(st.selectedLink);
        window.Inspector.render();
        /* in 2D view, a single selected node becomes the inspected map */
        window.Preview.updateInspect();
      });
      st.on('mode:changed', () => {
        this.syncModeUI();
        this.buildRail();
        window.Factory.rebuildAll();
      });
      st.on('variables:changed', () => {
        this.renderVariables();
        window.Inspector.render();
      });

      st.on('graph:changed', scheduleCompile);
      document.addEventListener('canvas:transform', () => {
        window.ConnectionManager.redrawAll();
      });
    },

    recompile() {
      const st = window.State;
      const result = window.GlslGen.compile();
      window.Factory.refreshVariableNodes();

      /* preview */
      let ok = false;
      if (result.shader) ok = window.Preview.setFragment(result.shader);

      /* code drawer */
      const pre = document.getElementById('code-pre');
      if (pre) {
        if (st.graph.meta.mode === 'unity') {
          const u = window.UnityGen.generate();
          pre.textContent = u.error ? '// ' + u.error : (u.code || '');
        } else {
          pre.textContent = result.error ? '// ' + result.error : (result.code || '');
        }
      }

      /* status */
      const dot = document.getElementById('status-dot');
      const text = document.getElementById('status-text');
      const issues = st.schemaIssues;
      if (issues.length) {
        dot.className = 'dot warn';
        text.textContent = `${issues.length} schema issue(s) — see console`;
      } else if (result.error) {
        dot.className = 'dot error';
        text.textContent = result.error;
      } else if (!ok) {
        dot.className = 'dot error';
        text.textContent = 'Preview shader failed to compile — check code drawer';
      } else {
        dot.className = 'dot';
        text.textContent = 'Shader compiled';
      }

      document.getElementById('stat-nodes').textContent = `${st.graph.nodes.length} nodes`;
      document.getElementById('stat-links').textContent = `${st.graph.links.length} links`;

      /* per-node thumbnails — run after the compile so GlslGen's memo is
         warm and the strips share freshly-evaluated subexpressions */
      if (window.Thumbs) window.Thumbs.update();
      /* refresh the 2D view: histogram of the final map or a live node
         inspection overlay */
      if (window.Preview.notifyCompiled) window.Preview.notifyCompiled();
    },

    shaderError(msg) {
      const dot = document.getElementById('status-dot');
      if (dot) dot.className = 'dot error';
    },

    syncModeUI() {
      const mode = window.State.graph.meta.mode;
      document.getElementById('mode-blender').classList.toggle('active', mode === 'blender');
      document.getElementById('mode-unity').classList.toggle('active', mode === 'unity');
      document.getElementById('btn-convert').textContent =
        mode === 'blender' ? 'Convert to Unity' : 'Convert to Blender';
    },

    /* ---------- rail + palette ---------- */
    buildRail() {
      const rail = document.getElementById('icon-rail');
      const schema = window.State.schema();
      rail.innerHTML = '';
      const icons = this.icons();
      Object.entries(schema.categories).forEach(([key, cat]) => {
        const b = document.createElement('button');
        b.dataset.category = key;
        b.title = cat.label;
        b.innerHTML = icons[key] || icons.default;
        b.addEventListener('click', () => this.togglePalette(key));
        rail.appendChild(b);
      });
      const spacer = document.createElement('div');
      spacer.className = 'rail-spacer';
      rail.appendChild(spacer);
      const fit = document.createElement('button');
      fit.title = 'Fit view (F)';
      fit.innerHTML = icons.fit;
      fit.addEventListener('click', () => window.Canvas.fitView());
      rail.appendChild(fit);
      this._activeCategory = null;
      this.togglePalette(Object.keys(schema.categories)[0]);
    },

    togglePalette(category) {
      const rail = document.getElementById('icon-rail');
      const palette = document.getElementById('palette');
      if (this._activeCategory === category && !palette.classList.contains('hidden')) {
        palette.classList.add('hidden');
        rail.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        this._activeCategory = null;
        return;
      }
      this._activeCategory = category;
      rail.querySelectorAll('button').forEach((b) =>
        b.classList.toggle('active', b.dataset && b.dataset.category === category));
      palette.classList.remove('hidden');
      this.buildPalette(category);
    },

    buildPalette(category) {
      const palette = document.getElementById('palette');
      const schema = window.State.schema();
      const cat = schema.categories[category];
      const items = Object.entries(schema.nodes)
        .filter(([, d]) => d.category === category)
        .sort((a, b) => a[1].title.localeCompare(b[1].title));

      palette.innerHTML = `
        <h2>${cat.label} — ${window.State.graph.meta.mode}</h2>
        <input class="search-box" placeholder="Search nodes…" />
        <div class="palette-group"></div>`;

      const group = palette.querySelector('.palette-group');
      items.forEach(([type, def]) => {
        const item = document.createElement('div');
        item.className = 'palette-item';
        item.draggable = true;
        item.dataset.type = type;
        item.title = def.description || '';
        item.innerHTML = `
          <span class="pi-dot" style="background:${cat.color};color:${cat.color}"></span>
          <span class="pi-name">${def.title}</span>
          <span class="pi-cat">${cat.label}</span>`;
        item.addEventListener('click', () => this.addNodeFromPalette(type));
        item.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', type);
          e.dataTransfer.effectAllowed = 'copy';
          item.classList.add('palette-dragging');
        });
        item.addEventListener('dragend', () => item.classList.remove('palette-dragging'));
        group.appendChild(item);
      });

      const search = palette.querySelector('.search-box');
      search.addEventListener('input', () => {
        const q = search.value.toLowerCase();
        group.querySelectorAll('.palette-item').forEach((el) => {
          const def = schema.nodes[el.dataset.type];
          el.style.display = (!q || def.title.toLowerCase().includes(q) || el.dataset.type.toLowerCase().includes(q)) ? '' : 'none';
        });
      });
      setTimeout(() => search.focus(), 30);
    },

    addNodeFromPalette(type) {
      const viewport = document.getElementById('node-viewport');
      const center = window.Canvas.toWorld(
        viewport.getBoundingClientRect().left + viewport.clientWidth / 2,
        viewport.getBoundingClientRect().top + viewport.clientHeight / 2
      );
      const node = window.State.addNode(type, center.x - 95, center.y - 40);
      window.NodeEvents.select([node.id]);
      window.App.toast(`Added ${window.State.nodeSchema(type).title}`);
    },

    /* ---------- command palette (Space / ⌘K) ---------- */
    /* A modal fuzzy search over every node in the current engine's schema.
       Insertion goes through addNodeFromPalette, so placement, selection
       and the toast match the sidebar palette exactly. */
    openNodePalette() {
      /* already open? just refocus the search box */
      const existing = document.querySelector('.modal-backdrop[data-cmdk]');
      if (existing) { existing.querySelector('input').focus(); return; }

      const st = window.State;
      const schema = st.schema();
      const entries = Object.entries(schema.nodes).map(([type, def]) => {
        const cat = schema.categories[def.category] || { label: def.category || '', color: '#8b8fa3' };
        return {
          type, def, cat,
          title: def.title,
          hay: `${def.title} ${type} ${cat.label} ${def.description || ''}`.toLowerCase()
        };
      }).sort((a, b) => a.title.localeCompare(b.title));

      const body = document.createElement('div');
      body.className = 'node-palette-modal';
      body.innerHTML = '<input class="search-box pal-search" placeholder="Search nodes — name, type, category…" spellcheck="false" />';
      const list = document.createElement('div');
      list.className = 'pal-list';
      body.appendChild(list);
      const input = body.querySelector('.pal-search');

      this.openModal('Add node', body);
      const backdrop = document.querySelector('.modal-backdrop:last-of-type');
      if (backdrop) backdrop.dataset.cmdk = '1';

      let results = entries;
      let active = 0;

      /* subsequence fuzzy match with a contiguity bonus; plain substrings
         outrank it so "noise" ranks ShaderNodeTexNoise above everything */
      const fuzzy = (q, hay) => {
        let hi = hay.indexOf(q);
        if (hi >= 0) return 100 - Math.min(hi, 20);
        let score = 0, from = 0;
        for (let i = 0; i < q.length; i++) {
          const at = hay.indexOf(q[i], from);
          if (at < 0) return -1;
          score += (at === from && i > 0) ? 3 : 1;
          from = at + 1;
        }
        return score;
      };

      const render = () => {
        list.innerHTML = '';
        if (!results.length) {
          const empty = document.createElement('p');
          empty.className = 'pal-empty';
          empty.textContent = `No nodes match “${input.value}”`;
          list.appendChild(empty);
          return;
        }
        results.forEach((r, i) => {
          const item = document.createElement('div');
          item.className = 'palette-item' + (i === active ? ' is-active' : '');
          item.title = r.def.description || '';
          item.innerHTML = `
            <span class="pi-dot" style="background:${r.cat.color};color:${r.cat.color}"></span>
            <span class="pi-name">${r.title}</span>
            <span class="pi-cat">${r.cat.label}</span>`;
          item.addEventListener('mouseenter', () => { active = i; paint(); });
          item.addEventListener('click', () => this.pickPaletteNode(r.type));
          list.appendChild(item);
        });
      };
      const paint = () => {
        list.querySelectorAll('.palette-item').forEach((el, i) => el.classList.toggle('is-active', i === active));
        const el = list.querySelectorAll('.palette-item')[active];
        if (el) el.scrollIntoView({ block: 'nearest' });
      };

      const retop = () => {
        const q = input.value.trim().toLowerCase();
        if (!q) results = entries.slice();
        else {
          results = entries
            .map((r) => ({ r, s: fuzzy(q, r.title.toLowerCase()) * 3 + fuzzy(q, r.hay) }))
            .filter((x) => x.s > 0)
            .sort((a, b) => b.s - a.s)
            .map((x) => x.r);
        }
        active = 0;
        render();
      };

      input.addEventListener('input', retop);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, results.length - 1); paint(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); paint(); }
        else if (e.key === 'Enter') { e.preventDefault(); if (results[active]) this.pickPaletteNode(results[active].type); }
        else if (e.key === 'Escape') { e.preventDefault(); this.closeModal(); }
      });
      this._nodePal = { input };
      setTimeout(() => input.focus(), 30);
      retop(); /* seed the list with every node */
    },

    pickPaletteNode(type) {
      this.addNodeFromPalette(type);
      this.closeModal();
    },

    /* ---------- graph tabs (multi-graph package) ---------- */
    renderTabs() {
      const el = document.getElementById('graph-tabs');
      if (!el) return;
      const st = window.State;
      if (this._tabRenaming) return; /* don't clobber an inline rename input */
      el.innerHTML = '';
      st.package.graphs.forEach((g, i) => {
        const tab = document.createElement('div');
        tab.className = 'graph-tab' + (i === st.package.active ? ' active' : '');

        const thumb = document.createElement('canvas');
        thumb.className = 'gt-thumb';
        thumb.width = 56; thumb.height = 32;
        tab.appendChild(thumb);

        const label = document.createElement('span');
        label.className = 'gt-name';
        label.textContent = (g.meta && g.meta.name) || 'Untitled';
        label.title = 'Double-click to rename';
        tab.appendChild(label);

        if (st.package.graphs.length > 1) {
          const x = document.createElement('button');
          x.className = 'gt-close';
          x.textContent = '×';
          x.title = 'Close graph';
          x.addEventListener('click', (e) => { e.stopPropagation(); st.removeGraph(i); });
          tab.appendChild(x);
        }

        tab.addEventListener('click', () => { if (st.package.active !== i) st.switchGraph(i); });
        label.addEventListener('dblclick', () => this.startTabRename(tab, i));
        el.appendChild(tab);
      });

      const plus = document.createElement('button');
      plus.className = 'gt-add';
      plus.textContent = '+';
      plus.title = 'New graph in this package';
      plus.addEventListener('click', () => st.addGraph());
      el.appendChild(plus);

      this.renderTabThumbs();
    },

    /* the active tab shows its live final map (the preview's own fragment);
       other tabs stay dim placeholders — evaluating them would mean
       temporarily re-pointing the whole evaluator at another graph */
    renderTabThumbs() {
      const st = window.State;
      const el = document.getElementById('graph-tabs');
      if (!el || !window.Thumbs || !window.Thumbs.gl) return;
      const outType = st.schemas[st.graph.meta.mode] && st.schemas[st.graph.meta.mode].outputType;
      const out = outType && st.graph.nodes.find((n) => n.type === outType);
      const frag = out && window.Preview.fragSrc;
      const tabs = el.querySelectorAll('.graph-tab');
      const tab = tabs[st.package.active];
      if (!tab || !frag) return;
      const cv = tab.querySelector('.gt-thumb');
      if (!cv) return;
      try {
        const img = window.Thumbs.bakeToImageData(frag, cv.width, cv.height);
        if (img) cv.getContext('2d').putImageData(img, 0, 0);
      } catch (e) { /* leave the placeholder */ }
    },

    startTabRename(tab, i) {
      const st = window.State;
      const label = tab.querySelector('.gt-name');
      if (!label || this._tabRenaming) return;
      this._tabRenaming = true;
      const input = document.createElement('input');
      input.className = 'gt-rename';
      input.value = (st.package.graphs[i].meta && st.package.graphs[i].meta.name) || '';
      label.replaceWith(input);
      input.focus();
      input.select();
      const done = (commit) => {
        if (!this._tabRenaming) return;
        this._tabRenaming = false;
        if (commit) st.renameGraph(i, input.value);
        this.renderTabs();
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') done(true);
        else if (e.key === 'Escape') done(false);
        e.stopPropagation();
      });
      input.addEventListener('blur', () => done(true));
    },

    /* ---------- header ---------- */
    /* Null-safe click wiring: a stale cached index.html can miss newer buttons
       and would otherwise crash the whole boot. */
    on(id, fn) {
      const el = document.getElementById(id);
      if (!el) { console.warn('wireHeader: missing #' + id + ' — is index.html stale? Hard-refresh the page.'); return null; }
      el.addEventListener('click', fn);
      return el;
    },

    wireHeader() {
      this.on('mode-blender', () => this.switchMode('blender'));
      this.on('mode-unity', () => this.switchMode('unity'));

      this.on('btn-new', () => {
        const st = window.State;
        const outType = st.schema().outputType;
        st.initPackage({
          meta: { mode: st.graph.meta.mode, name: 'Untitled Shader', version: 1 },
          nodes: [{ id: st.nextId(), type: outType, x: 60, y: 80, props: {} }],
          links: [],
          variables: []
        });
      });

      this.on('btn-save', () => window.Project.save());
      this.on('btn-open', () => window.Project.pickFile('.json', (f) => window.Project.open(f)));
      this.on('btn-examples', () => this.showExamplesModal());
      this.on('btn-materials', () => this.showMaterialsModal());
      this.on('btn-library', () => this.showLibraryModal());
      this.on('btn-import', () => window.Project.pickFile('.json', (f) => window.Project.open(f)));
      this.on('btn-convert', () => this.convert());
      this.on('btn-copy-code', () => {
        navigator.clipboard.writeText(document.getElementById('code-pre').textContent)
          .then(() => this.toast('Code copied', 'ok'));
      });

      const codeDrawer = document.getElementById('code-drawer');
      this.on('btn-code', () => codeDrawer.classList.toggle('open'));
      if (codeDrawer) codeDrawer.classList.add('open');

      /* export menu */
      this.on('btn-export', (e) => {
        e.stopPropagation();
        this.showMenu(e.currentTarget, [
          { label: 'Project JSON (.json)', action: () => window.Project.save() },
          { label: 'Unity Shader Graph JSON', action: () => window.Project.exportUnityGraph() },
          null,
          { label: 'GLSL fragment (.frag)', action: () => window.Project.exportGLSL() },
          { label: 'Unity ShaderLab (.shader)', action: () => window.Project.exportShaderLab() }
        ]);
      });

      /* mesh chips */
      document.querySelectorAll('.mesh-chips button[data-mesh]').forEach((b) => {
        b.addEventListener('click', () => {
          document.querySelectorAll('.mesh-chips button[data-mesh]').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          window.Preview.buildMesh(b.dataset.mesh);
          window.Preview.setMode('3d');
          this.syncViewChips();
        });
      });

      /* 3D ⇄ 2D map view */
      const setView = (mode) => {
        window.Preview.setMode(mode);
        this.syncViewChips();
      };
      this.on('view-3d', () => setView('3d'));
      this.on('view-2d', () => setView('2d'));
    },

    syncViewChips() {
      const mode = window.Preview.mode;
      const b3 = document.getElementById('view-3d');
      const b2 = document.getElementById('view-2d');
      if (b3) b3.classList.toggle('active', mode === '3d');
      if (b2) b2.classList.toggle('active', mode === '2d');
    },

    switchMode(mode) {
      const st = window.State;
      if (st.graph.meta.mode === mode) return;
      const foreign = st.graph.nodes.filter((n) => !st.nodeSchema(n.type)).length;
      st.setMode(mode);
      if (foreign) {
        this.toast(`${foreign} node(s) not available in ${mode} — shown dimmed. Use Convert to remap the graph.`, 'error');
      }
    },

    convert() {
      const st = window.State;
      const target = st.graph.meta.mode === 'blender' ? 'unity' : 'blender';
      const result = window.Converter.convert(st.graph, target);
      st.loadGraph(result.graph);
      const scoreEl = document.getElementById('conv-score');
      if (scoreEl) scoreEl.textContent = `conv ${result.report.score}%`;
      this.showReportModal(result.report);
      setTimeout(() => window.Canvas.fitView(), 60);
    },

    /* ---------- canvas events ---------- */
    wireCanvas() {
      const viewport = document.getElementById('node-viewport');
      document.getElementById('zoom-in').addEventListener('click', () => window.Canvas.zoomBy(1.2));
      document.getElementById('zoom-out').addEventListener('click', () => window.Canvas.zoomBy(1 / 1.2));
      document.getElementById('zoom-fit').addEventListener('click', () => window.Canvas.fitView());
      viewport.addEventListener('mousedown', (e) => {
        /* click-to-clear only on empty canvas — a plain click on a node must
           keep its selection (node mousedown handler owns that case) */
        if (e.target !== viewport && e.target.id !== 'wire-layer' && e.target.id !== 'canvas-grid') return;
        if (e.button === 0 && !e.shiftKey) {
          const up = (ev) => {
            window.removeEventListener('mouseup', up);
            if (Math.abs(ev.clientX - e.clientX) < 4 && Math.abs(ev.clientY - e.clientY) < 4) {
              window.NodeEvents.select([]);
              window.State.selectedLink = null;
              window.State.emit('selection:changed');
            }
          };
          window.addEventListener('mouseup', up);
        }
      });

      /* context menu on nodes */
      document.getElementById('node-world').addEventListener('contextmenu', (e) => {
        const el = e.target.closest('.gnode');
        if (!el) return;
        e.preventDefault();
        const id = el.dataset.id;
        if (!window.State.selection.has(id)) window.NodeEvents.select([id]);
        const items = [
          { label: 'Duplicate', kbd: 'Ctrl D', action: () => window.NodeEvents.duplicateSelection() },
          { label: 'Disconnect', action: () => window.State.disconnectNode(id) },
          null,
          { label: 'Delete', kbd: 'Del', danger: true, action: () => window.NodeEvents.deleteSelection() }
        ];
        if (this.variableCandidate(id)) {
          items.splice(2, 0, { label: 'Replace with Variable', action: () => this.replaceWithVariable(id) });
        }
        this.showMenu({ getBoundingClientRect: () => ({ left: e.clientX, top: e.clientY, right: e.clientX, bottom: e.clientY }) }, items);
      });
    },

    /* constant-producer nodes whose value can become a Variable */
    variableCandidate(id) {
      const st = window.State;
      const n = st.node(id);
      if (!n) return null;
      const t = n.type;
      const V = st.graph.variables || [];
      const nameFor = (base) => {
        let name = base, i = 2;
        while (V.some((v) => v.name === name)) name = `${base} ${i++}`;
        return name;
      };
      if (t === 'ShaderNodeRGB' || t === 'RGB') return { varType: 'color', value: n.props.Color || '#818cf8', name: nameFor('Color') };
      if (t === 'ShaderNodeValue' || t === 'Value') return { varType: 'float', value: n.props.Value ?? 0.5, name: nameFor('Float') };
      if (t === 'Color') return { varType: 'color', value: n.props.Default || '#818cf8', name: nameFor('Color') };
      if (t === 'Float') return { varType: 'float', value: n.props.Default ?? 0.5, name: nameFor('Float') };
      if (t === 'Slider') return { varType: 'float', value: n.props.Value ?? 0.5, name: nameFor('Float') };
      return null;
    },

    /* swap a constant node for a Variable node: same value becomes the
       variable's initial value, all outgoing wires are re-pointed */
    replaceWithVariable(id) {
      const st = window.State;
      const cand = this.variableCandidate(id);
      if (!cand) return;
      const node = st.node(id);
      const varType = cand.varType === 'color' ? 'color' : 'float';
      const varId = st.addVariable(varType, cand.name, cand.value);
      const varNodeType = st.graph.meta.mode === 'blender' ? 'ShaderNodeVariable' : 'Variable';
      const vn = st.addNode(varNodeType, node.x, node.y);
      st.setProp(vn.id, 'variable', varId);

      /* re-point outgoing links: old node's output port → the Variable node's Value output */
      st.graph.links.forEach((l) => {
        if (l.from.node === id) { l.from.node = vn.id; l.from.port = 'Value'; }
      });
      st.removeNodes([id]);
      st.selection = new Set([vn.id]);
      st.emit('selection:changed');
      st.emit('graph:changed');
      window.Factory.render(vn);
      this.toast(`Replaced ${node.props.__title || ''} with variable "${cand.name}"`, 'ok');
    },

    /* ---------- keyboard ---------- */
    wireKeyboard() {
      window.addEventListener('keydown', (e) => {
        const inInput = e.target.closest && e.target.closest('input, textarea, select');
        const mod = e.metaKey || e.ctrlKey;

        if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); window.Project.save(); return; }
        if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); window.Project.pickFile('.json', (f) => window.Project.open(f)); return; }
        if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); this.openNodePalette(); return; }
        if (inInput) return;

        if (e.key === ' ' && !(e.target.closest && e.target.closest('[contenteditable]'))) {
          e.preventDefault();
          this.openNodePalette();
          return;
        }

        if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); window.NodeEvents.duplicateSelection(); return; }
        if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? window.State.redo() : window.State.undo(); return; }
        if (e.key.toLowerCase() === 'f') { window.Canvas.fitView(); return; }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (window.State.selectedLink) {
            window.State.removeLink(window.State.selectedLink);
          } else {
            window.NodeEvents.deleteSelection();
          }
        }
        if (e.key === 'Escape') { this.closeMenu(); this.closeModal(); }
      });
    },

    /* ---------- NodeEvents ---------- */
    /* (attached to window below) */

    /* ---------- menus & modals ---------- */
    showMenu(anchor, items) {
      this.closeMenu();
      const r = anchor.getBoundingClientRect();
      const menu = document.createElement('div');
      menu.className = 'menu';
      menu.style.left = (r.right + 4) + 'px';
      menu.style.top = (r.bottom + 4) + 'px';
      items.forEach((item) => {
        if (!item) {
          const sep = document.createElement('div');
          sep.className = 'menu-sep';
          menu.appendChild(sep);
          return;
        }
        const b = document.createElement('button');
        b.innerHTML = `${item.danger ? '' : ''}<span>${item.label}</span>${item.kbd ? `<span class="kbd">${item.kbd}</span>` : ''}`;
        if (item.danger) b.style.color = 'var(--err)';
        b.addEventListener('click', () => { this.closeMenu(); item.action(); });
        menu.appendChild(b);
      });
      document.body.appendChild(menu);
      /* clamp inside the viewport — edge-anchored buttons (e.g. the + in the
         variables panel) would otherwise open the menu off-screen */
      const mw = menu.offsetWidth, mh = menu.offsetHeight;
      let left = r.right + 4, top = r.bottom + 4;
      if (left + mw > window.innerWidth - 8) left = Math.max(8, r.left - mw - 4);
      if (top + mh > window.innerHeight - 8) top = Math.max(8, window.innerHeight - mh - 8);
      menu.style.left = left + 'px';
      menu.style.top = top + 'px';
      this._menu = menu;
      setTimeout(() => {
        const closer = (ev) => {
          if (!menu.contains(ev.target)) { this.closeMenu(); window.removeEventListener('mousedown', closer); }
        };
        window.addEventListener('mousedown', closer);
      }, 0);
    },

    closeMenu() {
      if (this._menu) { this._menu.remove(); this._menu = null; }
    },

    openModal(title, bodyEl, footEl) {
      this.closeModal();
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `
        <div class="modal">
          <div class="modal-head"><h3>${title}</h3><button class="btn btn-ghost" id="modal-x">✕</button></div>
          <div class="modal-body"></div>
          <div class="modal-foot"></div>
        </div>`;
      backdrop.querySelector('.modal-body').appendChild(bodyEl);
      if (footEl) backdrop.querySelector('.modal-foot').appendChild(footEl);
      else backdrop.querySelector('.modal-foot').style.display = 'none';
      backdrop.querySelector('#modal-x').addEventListener('click', () => this.closeModal());
      backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) this.closeModal(); });
      document.body.appendChild(backdrop);
      this._modal = backdrop;
    },

    closeModal() {
      if (this._modal) { this._modal.remove(); this._modal = null; }
    },

    /* ---------- my library ---------- */
    saveToLibrary() {
      const thumb = window.Preview.snapshot(320);
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;gap:10px;min-width:280px;';
      wrap.innerHTML = `
        <label style="font-size:11px;color:var(--text-dim)">Shader name</label>
        <input id="lib-name" value="${(window.State.graph.meta.name || 'Untitled Shader').replace(/"/g, '&quot;')}">
        ${thumb ? '<img id="lib-thumb" src="' + thumb + '" style="width:100%;border-radius:8px;border:1px solid var(--line)">' : '<p style="font-size:11px;color:var(--text-faint)">No preview available yet.</p>'}`;
      const foot = document.createElement('div');
      const save = document.createElement('button');
      save.className = 'btn btn-primary';
      save.textContent = 'Save to Library';
      save.addEventListener('click', () => {
        const name = wrap.querySelector('#lib-name').value;
        const entry = window.Library.save(name, thumb);
        if (!entry) { this.toast('Storage full — could not save', 'error'); return; }
        this.closeModal();
        this.toast(`Saved "${entry.name}" to My Library`, 'ok');
        window.State.graph.meta.name = entry.name;
      });
      foot.appendChild(save);
      this.openModal('Save to My Library', wrap, foot);
      setTimeout(() => { const i = wrap.querySelector('#lib-name'); if (i) { i.focus(); i.select(); } }, 40);
    },

    showLibraryModal() {
      const items = window.Library.all();
      const wrap = document.createElement('div');
      if (!items.length) {
        wrap.innerHTML = '<p style="font-size:12px;color:var(--text-dim);padding:10px 4px">Your library is empty.\n Build a shader, then use <strong>Save → Save to Library</strong> to keep it here with a preview thumbnail.</p>';
      } else {
        wrap.className = 'example-grid';
        items.forEach((it) => {
          const card = document.createElement('div');
          card.className = 'lib-card';
          const date = new Date(it.savedAt);
          const when = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
          card.innerHTML = `
            <div class="lib-thumb">${it.thumb ? `<img src="${it.thumb}" alt="">` : '<span class="lib-noimg">no preview</span>'}</div>
            <div class="lib-meta">
              <span class="ex-engine">${it.mode === 'blender' ? 'Blender' : 'Unity'} · ${when}</span>
              <h4 class="lib-name">${it.name.replace(/</g, '&lt;')}</h4>
            </div>
            <div class="lib-actions">
              <button class="btn btn-primary" data-act="open">Open</button>
              <button class="btn btn-ghost" data-act="overwrite" title="Replace with the current graph">Update</button>
              <button class="btn btn-ghost" data-act="rename">Rename</button>
              <button class="btn btn-ghost lib-del" data-act="delete" title="Delete">✕</button>
            </div>`;
          card.querySelector('[data-act="open"]').addEventListener('click', () => {
            this.closeModal();
            window.State.loadGraph(JSON.parse(JSON.stringify(it.graph)));
            window.State.graph.meta.name = it.name;
            this.toast(`Opened "${it.name}"`, 'ok');
            setTimeout(() => window.Canvas.fitView(), 60);
          });
          card.querySelector('[data-act="overwrite"]').addEventListener('click', () => {
            const ok = window.Library.overwrite(it.id, window.Preview.snapshot(320));
            this.toast(ok ? `Updated "${it.name}"` : 'Update failed', ok ? 'ok' : 'error');
            if (ok) this.showLibraryModal();
          });
          card.querySelector('[data-act="rename"]').addEventListener('click', () => {
            this.renameLibraryEntry(it.id, it.name);
          });
          card.querySelector('[data-act="delete"]').addEventListener('click', (ev) => {
            const btn = ev.currentTarget;
            if (!btn.dataset.confirm) {
              btn.dataset.confirm = '1';
              btn.textContent = 'Delete?';
              btn.classList.add('lib-del-armed');
              setTimeout(() => { btn.textContent = '✕'; btn.classList.remove('lib-del-armed'); delete btn.dataset.confirm; }, 2500);
              return;
            }
            window.Library.remove(it.id);
            this.toast(`Deleted "${it.name}"`, 'ok');
            this.showLibraryModal();
          });
          wrap.appendChild(card);
        });
      }
      this.openModal('My Library', wrap);
    },

    renameLibraryEntry(id, current) {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;gap:10px;min-width:260px;';
      wrap.innerHTML = `<label style="font-size:11px;color:var(--text-dim)">New name</label>
        <input id="lib-rename" value="${current.replace(/"/g, '&quot;')}">`;
      const foot = document.createElement('div');
      const ok = document.createElement('button');
      ok.className = 'btn btn-primary';
      ok.textContent = 'Rename';
      ok.addEventListener('click', () => {
        const name = wrap.querySelector('#lib-rename').value;
        window.Library.rename(id, name);
        this.closeModal();
        this.showLibraryModal();
      });
      foot.appendChild(ok);
      this.openModal('Rename shader', wrap, foot);
      setTimeout(() => { const i = wrap.querySelector('#lib-rename'); if (i) { i.focus(); i.select(); } }, 40);
    },

    /* ---------- material library browser ---------- */
    async showMaterialsModal() {
      const items = await window.Materials.load();
      const wrap = document.createElement('div');
      wrap.className = 'mat-browser';

      if (!items.length) {
        wrap.innerHTML = '<p class="mat-empty">Material library index not found (data/material-library.json).</p>';
        this.openModal('Material Library', wrap);
        return;
      }

      const cats = ['All', ...window.Materials.categories()];
      let activeCat = 'All';
      let query = '';

      const toolbar = document.createElement('div');
      toolbar.className = 'mat-toolbar';
      toolbar.innerHTML = `
        <input class="mat-search" type="search" placeholder="Search 225 materials…">
        <div class="mat-chips">${cats.map((c) => `<button class="mat-chip${c === 'All' ? ' active' : ''}" data-cat="${c}">${c}</button>`).join('')}</div>`;
      wrap.appendChild(toolbar);

      const grid = document.createElement('div');
      grid.className = 'mat-grid';
      wrap.appendChild(grid);
      const count = document.createElement('p');
      count.className = 'mat-count';
      wrap.appendChild(count);

      const render = () => {
        const q = query.toLowerCase();
        const shown = items.filter((m) =>
          (activeCat === 'All' || m.category === activeCat) &&
          (!q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)));
        count.textContent = `${shown.length} of ${items.length} materials`;
        grid.innerHTML = '';
        shown.forEach((m) => {
          const card = document.createElement('button');
          card.className = 'mat-card';
          card.innerHTML = `
            <div class="mat-thumb"><img src="${m.image}" alt="${m.name}" loading="lazy"></div>
            <div class="mat-meta"><h4>${m.name}</h4><span>${m.category}</span></div>`;
          card.addEventListener('click', () => this.showMaterialDetail(m));
          grid.appendChild(card);
        });
      };

      toolbar.querySelector('.mat-search').addEventListener('input', (e) => {
        query = e.target.value.trim();
        render();
      });
      toolbar.querySelector('.mat-chips').addEventListener('click', (e) => {
        const chip = e.target.closest('.mat-chip');
        if (!chip) return;
        activeCat = chip.dataset.cat;
        toolbar.querySelectorAll('.mat-chip').forEach((c) => c.classList.toggle('active', c === chip));
        render();
      });

      render();
      this.openModal('Material Library', wrap);
      /* widen the modal for the image grid */
      if (this._modal) this._modal.querySelector('.modal').classList.add('modal-wide');
    },

    showMaterialDetail(m) {
      const wrap = document.createElement('div');
      wrap.className = 'mat-detail';
      wrap.innerHTML = `
        <img class="mat-detail-img" src="${m.image}" alt="${m.name}">
        <div class="mat-detail-info">
          <h4>${m.name}</h4>
          <span class="mat-detail-cat">${m.category}</span>
          <p>Reference render from the <a href="https://github.com/Infinitode/Material-Library" target="_blank" rel="noopener">Material Library</a>.
          <a href="${m.blend}" target="_blank" rel="noopener">Open the .blend file →</a></p>
        </div>`;
      const foot = document.createElement('div');
      const loadGraph = document.createElement('button');
      loadGraph.className = 'btn btn-primary';
      loadGraph.textContent = 'Load node graph';
      loadGraph.addEventListener('click', async () => {
        loadGraph.disabled = true; loadGraph.textContent = 'Loading…';
        try {
          const res = await fetch(m.graph);
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const payload = await res.json();
          this.closeModal();
          window.Project.importBlenderGraph(payload.graph || payload);
        } catch (e) {
          loadGraph.disabled = false; loadGraph.textContent = 'Load node graph';
          this.toast('Could not load graph: ' + e.message, 'error');
        }
      });
      const show = document.createElement('button');
      show.className = 'btn btn-primary';
      show.textContent = 'Show in Live Preview';
      show.addEventListener('click', () => {
        window.Preview.showImage(m.image, m.name);
        this.closeModal();
        this.toast(`Comparing "${m.name}" in the Live Preview — ✕ Back to shader to return`, 'ok');
      });
      const back = document.createElement('button');
      back.className = 'btn btn-ghost';
      back.textContent = '← Back to library';
      back.addEventListener('click', () => this.showMaterialsModal());
      foot.appendChild(back);
      foot.appendChild(loadGraph);
      foot.appendChild(show);
      this.openModal(m.name, wrap, foot);
    },

    showExamplesModal() {
      const wrap = document.createElement('div');
      wrap.className = 'example-grid';
      window.Examples.forEach((ex) => {
        const card = document.createElement('button');
        card.className = 'example-card';
        card.innerHTML = `
          <div class="ex-engine">${ex.mode === 'blender' ? 'Blender' : 'Unity'}</div>
          <h4>${ex.name}</h4><p>${this.exampleDesc(ex.name)}</p>`;
        card.addEventListener('click', () => {
          this.closeModal();
          this.loadExample(ex);
        });
        wrap.appendChild(card);
      });
      this.openModal('Examples', wrap);
    },

    exampleDesc(name) {
      return ({
        'Gradient Sphere': 'Coordinates, gradient, first full chain.',
        'Fresnel Mix': 'Fresnel edge glow and color mixing.',
        'Noise Emission': 'Procedural noise driving an emissive surface.',
        'UV Gradient': 'UV node, lerp, Fragment master output.',
        'Fresnel Rim': 'Rim lighting — the classic Unity starter.',
        'Time Scroll Noise': 'Time animation, tiling and scrolling noise.'
      })[name] || '';
    },

    loadExample(ex) {
      window.State.loadGraph(JSON.parse(JSON.stringify(ex.graph)));
      this.toast(`Loaded "${ex.name}" (${ex.mode})`, 'ok');
      setTimeout(() => window.Canvas.fitView(), 60);
    },

    showReportModal(report) {
      const wrap = document.createElement('div');
      const c = report.counts;
      wrap.innerHTML = `
        <div class="report-summary">
          <div class="report-stat direct"><div class="n">${c.direct}</div><div class="l">Direct</div></div>
          <div class="report-stat equivalent"><div class="n">${c.equivalent}</div><div class="l">Equivalent</div></div>
          <div class="report-stat aggregated"><div class="n">${c.aggregated}</div><div class="l">Aggregated</div></div>
          <div class="report-stat approximate"><div class="n">${c.approximate}</div><div class="l">Approximated</div></div>
          <div class="report-stat unsupported"><div class="n">${c.unsupported}</div><div class="l">Unsupported</div></div>
        </div>
        <p style="font-size:11px;color:var(--text-dim);margin-bottom:10px">${report.note}
          Compatibility score: <strong style="color:var(--accent-bright)">${report.score}%</strong></p>
        <table class="report-table">
          <thead><tr><th>Node</th><th>Mapped to</th><th>Strategy</th><th>Notes</th></tr></thead>
          <tbody>
            ${report.rows.map((r) => `
              <tr>
                <td>${r.from}</td>
                <td>${r.to}</td>
                <td class="strategy s-${r.strategy}">${r.strategy}</td>
                <td style="color:var(--text-dim)">${r.note || ''}</td>
              </tr>`).join('')}
          </tbody>
        </table>`;
      this.openModal(`Conversion report — ${report.targetMode}`, wrap);
    },

    toast(msg, kind) {
      const area = document.getElementById('toast-area');
      const t = document.createElement('div');
      t.className = 'toast' + (kind ? ' ' + kind : '');
      t.textContent = msg;
      area.appendChild(t);
      setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity 0.3s'; }, 2600);
      setTimeout(() => t.remove(), 3000);
    },

    /* ---------- node event handlers ---------- */
    attachNodeEvents() {
      const st = window.State;
      const self = this;

      window.NodeEvents = {
        select(ids) {
          st.setSelection(ids);
        },
        selectLink(id) {
          st.selectedLink = id;
          st.selection.clear();
          st.emit('selection:changed');
        },
        deleteSelection() {
          const ids = [...st.selection];
          if (ids.length) st.removeNodes(ids);
        },
        duplicateSelection() {
          const copies = st.duplicateNodes([...st.selection]);
          if (copies) {
            st.selection = new Set(copies.map((c) => c.id));
            copies.forEach((c) => window.Factory.render(c));
            st.emit('selection:changed');
            st.emit('graph:changed');
          }
        },
        renameNode(id) {
          st.setSelection([id]);
          setTimeout(() => {
            const inp = document.querySelector('.insp-name');
            if (inp) { inp.focus(); inp.select(); }
          }, 40);
        },
        onNodeMouseDown(e, el) {
          const id = el.dataset.id;
          if (e.shiftKey) {
            if (st.selection.has(id)) st.selection.delete(id);
            else st.selection.add(id);
            st.emit('selection:changed');
          } else if (!st.selection.has(id)) {
            st.setSelection([id]);
          }
          window.State.selectedLink = null;

          /* drag selected nodes */
          const start = window.Canvas.toWorld(e.clientX, e.clientY);
          const origins = new Map();
            st.selection.forEach((sid) => {
            const n = st.node(sid);
            if (n) origins.set(sid, { x: n.x, y: n.y });
          });
          let moved = false;
          let last = start;
          const move = (ev) => {
            const w = window.Canvas.toWorld(ev.clientX, ev.clientY);
            /* incremental delta — moveNodes accumulates, so the per-event
               displacement (not the total from drag start) must be sent */
            const dx = w.x - last.x, dy = w.y - last.y;
            last = w;
            if (!moved && (Math.abs(w.x - start.x) > 2 || Math.abs(w.y - start.y) > 2)) {
              moved = true;
              st.checkpoint();
              el.classList.add('dragging');
            }
            if (!moved) return;
            const deltas = {};
            origins.forEach((o, sid) => { deltas[sid] = { dx, dy }; });
            st.moveNodes(deltas);
          };
          const up = () => {
            window.removeEventListener('mousemove', move);
            window.removeEventListener('mouseup', up);
            el.classList.remove('dragging');
            if (moved) window.Project.autosave();
          };
          window.addEventListener('mousemove', move);
          window.addEventListener('mouseup', up);
        }
      };
    },

    /* ---------- icon set ---------- */
    icons() {
      const i = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
      return {
        input: i('<path d="M12 3v10"/><path d="M8 9l4 4 4-4"/><path d="M4 17h16"/>'),
        output: i('<path d="M12 21V11"/><path d="M8 15l4-4 4 4"/><path d="M4 7h16"/>'),
        shader: i('<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 2.5 3 13.5 0 16M12 4c-3 2.5-3 13.5 0 16"/>'),
        color: i('<circle cx="12" cy="12" r="8"/><circle cx="9" cy="10" r="1.4"/><circle cx="15" cy="10" r="1.4"/><circle cx="12" cy="15" r="1.4"/>'),
        texture: i('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M10 4v16"/>'),
        converter: i('<path d="M7 8h13M17 4l4 4-4 4" transform="translate(-2 0)"/><path d="M17 16H4M7 12l-4 4 4 4" transform="translate(2 0)"/>'),
        vector: i('<path d="M5 19L19 5"/><path d="M14 5h5v5"/><path d="M10 19H5v-5"/>'),
        utility: i('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>'),
        artistic: i('<path d="M12 3a9 9 0 100 18c1.5 0 2-1 2-2s-1-1.5-1-2.5S14 15 15 15h2a4 4 0 004-4c0-4.4-4-8-9-8z"/>'),
        math: i('<path d="M5 7h6M8 7v10M13 9l6 6M19 9l-6 6"/>'),
        procedural: i('<path d="M3 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0"/>'),
        uv: i('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M9 9v11"/>'),
        fit: i('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
        default: i('<circle cx="12" cy="12" r="8"/>')
      };
    }
  };

  window.App = App;
  window.addEventListener('DOMContentLoaded', () => {
    App.attachNodeEvents();
    App.boot().catch((e) => {
      console.error(e);
      document.getElementById('status-text').textContent = 'Boot failed: ' + e.message;
    });
  });
})();
