/* project.js — save / load / export / import / autosave */
(function () {
  'use strict';

  const AUTOSAVE_KEY = 'pixel-shader-studio.autosave.v1';

  const Project = {
    /* ---------- project JSON ---------- */
    projectJson() {
      return JSON.stringify({ format: 'pixel-shader-studio/project', version: 1, graph: window.State.graph }, null, 2);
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
            window.State.loadGraph(data.graph);
            window.App.toast(`Opened "${data.graph.meta.name}"`, 'ok');
          } else if (data.format === 'pixel-shader-studio/unity-graph') {
            this.importUnityGraph(data);
          } else if (data.graph) {
            window.State.loadGraph(data.graph);
            window.App.toast('Project loaded (unversioned format)', 'ok');
          } else {
            window.App.toast('Unrecognized project file', 'error');
          }
        } catch (e) {
          window.App.toast('Could not parse file: ' + e.message, 'error');
        }
      };
      reader.readAsText(file);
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
      st.loadGraph({ meta: { mode: 'unity', name: data.name || 'Imported', version: 1 }, nodes, links });
      window.App.toast(`Imported Unity graph "${data.name}"`, 'ok');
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
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(window.State.graph));
      } catch (e) { /* storage full — ignore */ }
    },

    restore() {
      try {
        const raw = localStorage.getItem(AUTOSAVE_KEY);
        if (!raw) return false;
        const graph = JSON.parse(raw);
        if (!graph.nodes || !Array.isArray(graph.nodes)) return false;
        window.State.loadGraph(graph);
        return true;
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

  function slug(s) {
    return String(s || 'shader').toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '') || 'shader';
  }

  window.Project = Project;
})();
