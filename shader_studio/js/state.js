/* state.js — graph model, events, undo, selection */
(function () {
  'use strict';

  let idCounter = 1;
  const listeners = new Map();

  const State = {
    graph: { meta: { mode: 'blender', name: 'Untitled Shader', version: 1 }, nodes: [], links: [] },
    /* multi-graph package: `graph` is always the ACTIVE member (same object
       reference as package.graphs[package.active]) — the package is only a
       tab layer on top of the single-graph model everything else knows */
    package: { graphs: [], active: 0 },
    selection: new Set(),
    selectedLink: null,
    schemas: { blender: null, unity: null },
    mapping: null,
    schemaIssues: [],

    on(evt, fn) {
      if (!listeners.has(evt)) listeners.set(evt, []);
      listeners.get(evt).push(fn);
    },
    emit(evt, payload) {
      (listeners.get(evt) || []).forEach((fn) => fn(payload));
    },

    /* ---------- schema ---------- */
    schema() { return this.schemas[this.graph.meta.mode]; },
    nodeSchema(type) {
      const s = this.schema();
      return s && s.nodes ? s.nodes[type] : null;
    },
    socketTypes() { const s = this.schema(); return s ? s.socketTypes : {}; },

    /* ---------- lookups ---------- */
    node(id) { return this.graph.nodes.find((n) => n.id === id); },
    linksTo(nodeId) { return this.graph.links.filter((l) => l.to.node === nodeId); },
    linksFrom(nodeId) { return this.graph.links.filter((l) => l.from.node === nodeId); },
    linkTo(nodeId, port) {
      return this.graph.links.find((l) => l.to.node === nodeId && l.to.port === port);
    },
    nextId(prefix) { return (prefix || 'n') + (idCounter++) + '-' + Math.random().toString(36).slice(2, 6); },

    /* ---------- undo (snapshot) ---------- */
    _undo: [], _redo: [],
    checkpoint() {
      this._undo.push(JSON.stringify(this.graph));
      if (this._undo.length > 60) this._undo.shift();
      this._redo.length = 0;
    },
    undo() {
      if (!this._undo.length) return false;
      this._redo.push(JSON.stringify(this.graph));
      this.graph = JSON.parse(this._undo.pop());
      this.selection.clear(); this.selectedLink = null;
      this.emit('graph:reloaded');
      return true;
    },
    redo() {
      if (!this._redo.length) return false;
      this._undo.push(JSON.stringify(this.graph));
      this.graph = JSON.parse(this._redo.pop());
      this.selection.clear(); this.selectedLink = null;
      this.emit('graph:reloaded');
      return true;
    },

    /* ---------- mutations ---------- */
    addNode(type, x, y, props) {
      this.checkpoint();
      const schema = this.nodeSchema(type) || {};
      const node = {
        id: this.nextId(), type,
        x: Math.round(x), y: Math.round(y),
        props: Object.assign({}, defaultProps(schema), props || {})
      };
      this.graph.nodes.push(node);
      this.emit('node:added', node);
      this.emit('graph:changed');
      return node;
    },

    removeNodes(ids) {
      if (!ids.length) return;
      this.checkpoint();
      const set = new Set(ids);
      this.graph.nodes = this.graph.nodes.filter((n) => !set.has(n.id));
      this.graph.links = this.graph.links.filter(
        (l) => !set.has(l.from.node) && !set.has(l.to.node)
      );
      ids.forEach((id) => this.selection.delete(id));
      this.emit('nodes:removed', ids);
      this.emit('graph:changed');
    },

    duplicateNodes(ids) {
      const copies = [];
      const originals = ids.map((id) => this.node(id)).filter(Boolean);
      if (!originals.length) return null;
      this.checkpoint();
      originals.forEach((n) => {
        const copy = JSON.parse(JSON.stringify(n));
        copy.id = this.nextId();
        copy.x += 28; copy.y += 28;
        this.graph.nodes.push(copy);
        copies.push(copy);
      });
      this.emit('graph:changed');
      return copies;
    },

    moveNodes(deltas) {
      // deltas: {id: {dx, dy}}
      Object.entries(deltas).forEach(([id, d]) => {
        const n = this.node(id);
        if (!n) return;
        n.x += d.dx; n.y += d.dy;
      });
      this.emit('nodes:moved', Object.keys(deltas));
    },

    setProp(nodeId, key, value) {
      const n = this.node(nodeId);
      if (!n) return;
      n.props[key] = value;
      this.emit('node:prop', { id: nodeId, key, value });
      this.emit('graph:changed');
    },

    setMode(mode) {
      this.graph.meta.mode = mode;
      this.emit('mode:changed', mode);
      this.emit('graph:changed');
    },

    canConnect(from, to) {
      const fromNode = this.node(from.node), toNode = this.node(to.node);
      if (!fromNode || !toNode || from.node === to.node) return false;
      const fS = schemaSocket(fromNode, from.port, 'out');
      const tS = schemaSocket(toNode, to.port, 'in');
      if (!fS || !tS) return false;
      return typesCompatible(fS.type, tS.type);
    },

    addLink(from, to) {
      if (!this.canConnect(from, to)) return null;
      this.checkpoint();
      const existing = this.linkTo(to.node, to.port);
      if (existing) this.removeLink(existing.id, true);
      const link = {
        id: this.nextId('l'),
        from: { node: from.node, port: from.port },
        to: { node: to.node, port: to.port }
      };
      this.graph.links.push(link);
      this.emit('link:added', link);
      this.emit('graph:changed');
      return link;
    },

    removeLink(id, skipCheckpoint) {
      if (!skipCheckpoint) this.checkpoint();
      const i = this.graph.links.findIndex((l) => l.id === id);
      if (i < 0) return;
      this.graph.links.splice(i, 1);
      if (this.selectedLink === id) this.selectedLink = null;
      this.emit('link:removed', id);
      this.emit('graph:changed');
    },

    disconnectNode(nodeId) {
      this.checkpoint();
      this.graph.links = this.graph.links.filter(
        (l) => l.from.node !== nodeId && l.to.node !== nodeId
      );
      this.emit('graph:changed');
    },

    loadGraph(graph) {
      /* load INTO the active tab: replace its graph object and adopt it */
      if (!this.package.graphs.length) this.package.graphs.push(graph);
      else this.package.graphs[this.package.active] = graph;
      this._adopt(graph);
    },

    initPackage(graph) {
      this.package = { graphs: [graph], active: 0 };
      this._adopt(graph);
      this.emit('package:changed');
    },

    switchGraph(i) {
      const g = this.package.graphs[i];
      if (!g || (i === this.package.active && this.graph === g)) return;
      this.package.active = i;
      this._adopt(g);
      this.emit('package:changed');
    },

    /* shared tail of loadGraph / switchGraph — selection, undo and
       migrations are per-graph, so adopting a graph resets them */
    _adopt(graph) {
      this.graph = graph;
      this.migrateGraph(this.graph);
      if (!Array.isArray(this.graph.variables)) this.graph.variables = [];
      this.selection.clear();
      this.selectedLink = null;
      this._undo.length = 0; this._redo.length = 0;
      this.emit('graph:reloaded');
      this.emit('variables:changed');
      this.emit('graph:changed');
    },

    addGraph(meta) {
      const mode = (meta && meta.mode) || this.graph.meta.mode;
      const g = {
        meta: { mode, name: (meta && meta.name) || ('Graph ' + (this.package.graphs.length + 1)), version: 1 },
        nodes: [{ id: this.nextId(), type: this.schemas[mode].outputType, x: 60, y: 80, props: {} }],
        links: [],
        variables: []
      };
      this.addGraphFromData(g);
    },

    /* push an already-built graph and make it active (imports, examples) */
    addGraphFromData(graph) {
      this.package.graphs.push(graph);
      this.package.active = this.package.graphs.length - 1;
      this._adopt(graph);
      this.emit('package:changed');
    },

    removeGraph(i) {
      if (this.package.graphs.length <= 1) return;
      const wasActive = i === this.package.active;
      this.package.graphs.splice(i, 1);
      if (i < this.package.active) this.package.active--;
      if (wasActive) {
        this.package.active = Math.min(this.package.active, this.package.graphs.length - 1);
        this._adopt(this.package.graphs[this.package.active]);
      }
      this.emit('package:changed');
    },

    renameGraph(i, name) {
      const g = this.package.graphs[i];
      if (!g) return;
      g.meta.name = String(name || '').trim() || g.meta.name;
      this.emit('package:changed');
    },

    /* schema migrations for graphs saved by older versions */
    migrateGraph(graph) {
      /* Blender 4.x Noise Texture renamed its Factor output (was "Fac") */
      const ren = (graph.links || graph.connections || []);
      ren.forEach((c) => {
        if (c.from && c.from.port === 'Fac') {
          const n = (graph.nodes || []).find((x) => x.id === c.from.node);
          if (n && n.type === 'ShaderNodeTexNoise') c.from.port = 'Factor';
        }
        if (c.to && c.to.port === 'Fac') {
          const n = (graph.nodes || []).find((x) => x.id === c.to.node);
          if (n && n.type === 'ShaderNodeTexNoise') c.to.port = 'Factor';
        }
      });
      /* older saved graphs lack the new blender-mode widget props */
      (graph.nodes || []).forEach((n) => {
        if (n.type === 'ShaderNodeTexNoise' && n.props) {
          if (n.props.Dimension === undefined) n.props.Dimension = '3D';
          if (n.props.NoiseType === undefined) n.props.NoiseType = 'fBM';
          if (n.props.Normalize === undefined) n.props.Normalize = true;
        }
      });
    },

    /* ---------- variables ---------- */
    variables() { return this.graph.variables || (this.graph.variables = []); },

    addVariable(type, name, value) {
      const vars = this.variables();
      const v = {
        id: 'v' + Math.random().toString(36).slice(2, 8),
        name: name || (type.charAt(0).toUpperCase() + type.slice(1) + ' ' + (vars.length + 1)),
        type, value: value === undefined ? defaultFor(type) : value
      };
      vars.push(v);
      this.emit('variables:changed');
      this.emit('graph:changed');
      return v.id;
    },

    updateVariable(id, patch, opts) {
      const v = this.variables().find((x) => x.id === id);
      if (!v) return;
      const structural = patch.name !== undefined || patch.type !== undefined;
      Object.assign(v, patch);
      /* value-only edits recompile but skip the full list rebuild */
      if (!structural) this.emit('graph:changed');
      else { this.emit('variables:changed'); this.emit('graph:changed'); }
      if (opts && opts.silent) return;
    },

    removeVariable(id) {
      const vars = this.variables();
      const i = vars.findIndex((x) => x.id === id);
      if (i < 0) return;
      vars.splice(i, 1);
      /* detach any Variable nodes referencing it */
      this.graph.nodes.forEach((n) => {
        if ((n.type === 'ShaderNodeVariable' || n.type === 'Variable') && n.props.variable === id) {
          n.props.variable = '';
        }
      });
      this.emit('variables:changed');
      this.emit('graph:changed');
    },

    variable(id) { return this.variables().find((x) => x.id === id); },

    setSelection(ids) {
      this.selection = new Set(ids);
      this.emit('selection:changed');
    }
  };

  /* ---------- helpers ---------- */
  function defaultFor(type) {
    switch (type) {
      case 'color': return '#818cf8';
      case 'bool': return false;
      case 'int': return 1;
      case 'vector2': return [0, 0];
      case 'vector3': return [0, 0, 0];
      default: return 0.5;
    }
  }

  function defaultProps(schema) {
    const props = {};
    Object.entries(schema.widgets || {}).forEach(([name, w]) => {
      props[name] = w.default;
    });
    Object.entries(schema.props || {}).forEach(([name, p]) => {
      props[name] = p.default;
    });
    return props;
  }

  function schemaSocket(node, port, dir) {
    const s = State.nodeSchema(node.type);
    if (!s) return null;
    const list = (s.sockets && s.sockets[dir]) || [];
    return list.find((p) => p.name === port) || null;
  }

  const GROUPS = {
    float: 'scalar', int: 'scalar', bool: 'scalar',
    vector: 'vec', color: 'vec', vector2: 'vec', vector3: 'vec',
    dynamic: 'any', shader: 'shader', geometry: 'vec'
  };

  function typesCompatible(a, b) {
    if (a === b) return true;
    const ga = GROUPS[a] || 'any', gb = GROUPS[b] || 'any';
    if (ga === 'any' || gb === 'any') return true;
    return ga === gb;
  }

  State.typesCompatible = typesCompatible;
  window.State = State;
})();
