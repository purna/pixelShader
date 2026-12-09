/* project.js — save / load / export / import / autosave */
(function () {
  'use strict';

  const AUTOSAVE_KEY = 'pixel-shader-studio.autosave.v1';

  const Project = {
    /* ---------- project JSON ---------- */
    /* v2: a package of graphs (tabbed editor). v1 (single `graph`) is still
       read and written by nothing — loader wraps it into a one-graph package */
    projectJson() {
      const pkg = window.State.package;
      return JSON.stringify({
        format: 'pixel-shader-studio/project',
        version: 2,
        active: pkg.active,
        graphs: pkg.graphs
      }, null, 2);
    },

    save() {
      this.download(`${slug(window.State.graph.meta.name)}.shaderproj.json`, this.projectJson());
      window.App.toast('Project saved', 'ok');
    },

    open(file) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          if (data.format === 'pixel-shader-studio/project' && data.graph) {
            /* v1 single-graph project — replace the whole package */
            this.loadPackage({ graphs: [data.graph], active: 0 });
            window.App.toast(`Opened "${data.graph.meta.name}"`, 'ok');
          } else if (data.format === 'pixel-shader-studio/project' && Array.isArray(data.graphs)) {
            this.loadPackage(data);
            window.App.toast(`Opened package — ${data.graphs.length} graph(s)`, 'ok');
          } else if (data.format === 'pixel-shader-studio/unity-graph') {
            this.importUnityGraph(data);
          } else if (Array.isArray(data.nodes) && Array.isArray(data.connections) &&
                     data.nodes[0] && data.nodes[0].blender_type) {
            /* Blender addon export (BlenderShaderParser output) */
            this.importBlenderGraph(data);
          } else if (data.graph && Array.isArray(data.graph.nodes) &&
                     data.graph.nodes[0] && data.graph.nodes[0].blender_type) {
            /* wrapped parser output (material-graphs/*.json) */
            this.importBlenderGraph(data.graph);
          } else if (data.graph) {
            this.loadPackage({ graphs: [data.graph], active: 0 });
            window.App.toast('Project loaded (unversioned format)', 'ok');
          } else if (Array.isArray(data.graphs)) {
            this.loadPackage(data);
            window.App.toast(`Opened package — ${data.graphs.length} graph(s)`, 'ok');
          } else {
            window.App.toast('Unrecognized project file', 'error');
          }
        } catch (e) {
          window.App.toast('Could not parse file: ' + e.message, 'error');
        }
      };
      reader.readAsText(file);
    },

    /* adopt a parsed package object (v2 project, v1 project, autosave);
       migrates every graph and makes `active` the current tab */
    loadPackage(data) {
      const st = window.State;
      const graphs = (data.graphs || [])
        .filter((g) => g && Array.isArray(g.nodes))
        .map((g) => {
          st.migrateGraph(g);
          if (!g.meta) g.meta = { mode: 'blender', name: 'Untitled Shader', version: 1 };
          if (!Array.isArray(g.variables)) g.variables = [];
          return g;
        });
      if (!graphs.length) { window.App.toast('File contains no graphs', 'error'); return false; }
      const active = Math.min(Math.max(0, data.active | 0), graphs.length - 1);
      st.package = { graphs, active };
      st.switchGraph(active);
      return true;
    },

    /* ---------- Blender addon JSON (parser output) ---------- */
    importBlenderGraph(data) {
      const st = window.State;
      const schema = st.schemas.blender.nodes;
      const nodes = [], links = [];
      const idByName = new Map();
      const skipped = new Set();

      (data.nodes || []).forEach((n) => {
        const type = schema[n.blender_type] ? n.blender_type : null;
        if (!type) { skipped.add(n.blender_type); return; }
        const id = 'n_' + (n.name || '').replace(/[^\w]/g, '_') + '_' + Math.random().toString(36).slice(2, 6);
        idByName.set(n.name, id);

        const props = {};
        const inputs = n.inputs || {};
        const def = (name) => (inputs[name] || {}).default;

        if (type === 'ShaderNodeMath') props.operation = (n.properties || {}).operation || 'ADD';
        if (type === 'ShaderNodeMixRGB') {
          props.blend_type = (n.properties || {}).blend_mode || 'MIX';
          const f = def('Fac'); if (typeof f === 'number') props.Fac = f;
          const c1 = def('Color1'); if (Array.isArray(c1)) props.Color1 = rgbToHex(c1);
          const c2 = def('Color2'); if (Array.isArray(c2)) props.Color2 = rgbToHex(c2);
        }
        if (type === 'ShaderNodeValToRGB') {
          const raw = (n.properties || {}).ramp_stops || [];
          props.interpolation = (n.properties || {}).interpolation || 'LINEAR';
          if (raw.length) {
            /* full multi-stop ramp: positions + colors (piecewise in GLSL) */
            props.stops = raw.map((s) => ({
              pos: s.position,
              color: s.color.slice(0, 3).map((c) => Math.min(1, Math.max(0, c)))
            }));
            props.Color1 = rgbToHex(raw[0].color);
            props.Color2 = rgbToHex(raw[raw.length - 1].color);
          }
        }
        if (type === 'ShaderNodeTexNoise') {
          ['Scale', 'Detail', 'Roughness', 'Lacunarity', 'Distortion'].forEach((k) => {
            const v = def(k); if (typeof v === 'number') props[k] = v;
          });
        }
        if (type === 'ShaderNodeBump') {
          const s = def('Strength'); if (typeof s === 'number') props.Strength = s;
        }
        if (type === 'ShaderNodeBsdfPrincipled') {
          ['Roughness', 'Metallic', 'Emission Strength', 'Alpha'].forEach((k) => {
            const v = def(k); if (typeof v === 'number') props[k] = v;
          });
          const e = def('Emission'); if (Array.isArray(e)) props.Emission = rgbToHex(e);
        }
        if (type === 'ShaderNodeEmission') {
          const c = def('Color'); if (Array.isArray(c)) props.Color = rgbToHex(c);
          const s = def('Strength'); if (typeof s === 'number') props.Strength = s;
        }

        nodes.push({
          id, type,
          x: Array.isArray(n.location) ? n.location[0] * 1.35 : 0,
          y: -Array.isArray(n.location) ? n.location[1] * 1.35 : 0,
          props
        });
      });

      /* Blender 4/5 renamed some sockets (Fac → Factor); older files use
         different defaults. Resolve against the studio schema with fallbacks
         so wires survive the rename. */
      const portAlias = { 'Object': 'Generated', 'Generated': 'Generated' };
      const resolvePort = (nodeId, port, dir) => {
        const node = nodes.find((n) => n.id === nodeId);
        if (!node) return null;
        /* Noise Texture Factor output was called Fac in older exports */
        if (node.type === 'ShaderNodeTexNoise' && port === 'Fac') port = 'Factor';
        const s = schema[node.type];
        const names = new Set(((s && s.sockets[dir]) || []).map((p) => p.name));
        if (names.has(port)) return port;
        if (portAlias[port] && names.has(portAlias[port])) return portAlias[port];
        return null;
      };

      let dropped = 0;
      (data.connections || []).forEach((c) => {
        const from = idByName.get(c.from_node), to = idByName.get(c.to_node);
        if (!from || !to) return;
        const fp = resolvePort(from, c.from_socket, 'out');
        const tp = resolvePort(to, c.to_socket, 'in');
        if (!fp || !tp) { dropped++; return; }
        links.push({ id: st.nextId('l'),
          from: { node: from, port: fp },
          to: { node: to, port: tp } });
      });

      if (!nodes.some((n) => n.type === st.schemas.blender.outputType)) {
        nodes.push({ id: st.nextId(), type: st.schemas.blender.outputType, x: 200, y: 40, props: {} });
      }
      st.addGraphFromData({ meta: { mode: 'blender', name: data.name || 'Imported .blend', version: 1 }, nodes, links });
      const notes = [];
      if (skipped.size) notes.push(`skipped ${[...skipped].join(', ')}`);
      if (dropped) notes.push(`${dropped} unmatched socket(s)`);
      window.App.toast(`Imported "${data.name}" (${nodes.length} nodes) as a new tab` + (notes.length ? ` — ${notes.join('; ')}` : ''), notes.length ? 'error' : 'ok');
      setTimeout(() => window.Canvas.fitView(), 60);
    },

    /* ---------- Unity Shader Graph flavored JSON ---------- */
    unityGraphJson() {
      const st = window.State;
      let graph = st.graph;
      if (st.graph.meta.mode !== 'unity') {
        graph = window.Converter.convert(st.graph, 'unity').graph;
      }
      return JSON.stringify({
        format: 'pixel-shader-studio/unity-graph',
        version: 1,
        name: graph.meta.name,
        nodes: graph.nodes.map((n) => {
          const s = st.schemas.unity.nodes[n.type] || st.schemas.blender.nodes[n.type];
          const ports = [];
          if (s) {
            (s.sockets.in || []).forEach((p) => ports.push({ name: p.name, direction: 'input', type: p.type }));
            (s.sockets.out || []).forEach((p) => ports.push({ name: p.name, direction: 'output', type: p.type }));
          }
          return { id: n.id, type: n.type, title: n.props.__title || (s ? s.title : n.type),
                   position: { x: n.x, y: n.y }, ports,
                   properties: n.props };
        }),
        edges: graph.links.map((l) => ({
          outputNode: l.from.node, outputPort: l.from.port,
          inputNode: l.to.node, inputPort: l.to.port
        }))
      }, null, 2);
    },

    exportUnityGraph() {
      this.download(`${slug(window.State.graph.meta.name)}.shadergraph.json`, this.unityGraphJson());
      window.App.toast('Unity Shader Graph JSON exported', 'ok');
    },

    importUnityGraph(data) {
      const st = window.State;
      const nodes = [], links = [];
      (data.nodes || []).forEach((n) => {
        const type = st.schemas.unity.nodes[n.type] ? n.type : null;
        if (!type) return;
        nodes.push({
          id: n.id, type,
          x: (n.position && n.position.x) || 0, y: (n.position && n.position.y) || 0,
          props: n.properties || {}
        });
      });
      const present = new Set(nodes.map((n) => n.id));
      (data.edges || []).forEach((e) => {
        if (present.has(e.outputNode) && present.has(e.inputNode)) {
          links.push({ id: st.nextId('l'),
            from: { node: e.outputNode, port: e.outputPort },
            to: { node: e.inputNode, port: e.inputPort } });
        }
      });
      /* ensure an output node exists */
      if (!nodes.some((n) => n.type === st.schemas.unity.outputType)) {
        nodes.push({ id: st.nextId(), type: st.schemas.unity.outputType, x: 40, y: 40, props: {} });
      }
      st.addGraphFromData({ meta: { mode: 'unity', name: data.name || 'Imported', version: 1 }, nodes, links });
      window.App.toast(`Imported Unity graph "${data.name}" as a new tab`, 'ok');
    },

    /* ---------- code exports ---------- */
    exportGLSL() {
      const c = window.GlslGen.compile();
      if (c.error) { window.App.toast(c.error, 'error'); return; }
      this.download(`${slug(window.State.graph.meta.name)}.frag`, c.shader);
      window.App.toast('GLSL exported', 'ok');
    },

    exportShaderLab() {
      let graph = window.State.graph;
      if (graph.meta.mode !== 'unity') graph = window.Converter.convert(graph, 'unity').graph;
      const saved = window.State.graph;
      window.State.graph = graph;
      const c = window.UnityGen.generate();
      window.State.graph = saved;
      if (c.error) { window.App.toast(c.error, 'error'); return; }
      this.download(`${slug(graph.meta.name)}.shader`, c.code);
      window.App.toast('ShaderLab exported', 'ok');
    },

    /* ---------- autosave ---------- */
    autosave() {
      try {
        const pkg = window.State.package;
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({
          format: 'pixel-shader-studio/project', version: 2,
          active: pkg.active, graphs: pkg.graphs
        }));
      } catch (e) { /* storage full — ignore */ }
    },

    restore() {
      try {
        const raw = localStorage.getItem(AUTOSAVE_KEY);
        if (!raw) return false;
        const data = JSON.parse(raw);
        if (Array.isArray(data.graphs)) return this.loadPackage(data);
        if (data.graph && Array.isArray(data.graph.nodes)) return this.loadPackage({ graphs: [data.graph], active: 0 });
        return false;
      } catch (e) { return false; }
    },

    clearAutosave() {
      localStorage.removeItem(AUTOSAVE_KEY);
    },

    /* ---------- helpers ---------- */
    download(filename, text) {
      const blob = new Blob([text], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 300);
    },

    pickFile(accept, cb) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.onchange = () => { if (input.files[0]) cb(input.files[0]); };
      input.click();
    }
  };

  function rgbToHex(v) {
    const arr = Array.isArray(v) ? v : [0, 0, 0];
    const c = (x) => ('0' + Math.round(Math.min(1, Math.max(0, parseFloat(x) || 0)) * 255).toString(16)).slice(-2);
    return '#' + c(arr[0]) + c(arr[1]) + c(arr[2]);
  }

  function slug(s) {
    return String(s || 'shader').toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '') || 'shader';
  }

  window.Project = Project;
})();
