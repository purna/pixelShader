/* converter.js — Blender ⇄ Unity graph conversion (pure functions + report) */
(function () {
  'use strict';

  const BSDF_COLOR_PORT = {
    ShaderNodeBsdfPrincipled: 'Base Color',
    ShaderNodeBsdfDiffuse: 'Color',
    ShaderNodeBsdfGlossy: 'Color'
  };

  const Converter = {
    convert(graph, targetMode) {
      const st = window.State;
      const dir = graph.meta.mode === 'blender' ? 'blenderToUnity' : 'unityToBlender';
      const table = st.mapping[dir];
      const srcSchema = st.schemas[graph.meta.mode];
      const dstSchema = st.schemas[targetMode];

      const out = {
        meta: { mode: targetMode, name: graph.meta.name, version: 1 },
        variables: JSON.parse(JSON.stringify(graph.variables || [])),
        nodes: [], links: []
      };
      const rows = [];
      const counts = { direct: 0, equivalent: 0, approximate: 0, unsupported: 0, aggregated: 0 };
      const idMap = new Map();
      const isAggregated = new Set();
      const newIdOf = (oldId) => idMap.get(oldId);
      const oldById = new Map(graph.nodes.map((n) => [n.id, n]));
      const oldLinkTo = (nodeId, port) =>
        graph.links.find((l) => l.to.node === nodeId && l.to.port === port);

      const row = (oldNode, strategy, note, mappedType) => {
        counts[strategy]++;
        rows.push({ from: oldNode.type, to: mappedType || '—', strategy, note: note || '', id: oldNode.id });
      };

      const ctx = { oldById, oldLinkTo, idMap, table, dstSchema, rows, counts };
      const srcOutType = srcSchema.outputType;
      const dstOutType = dstSchema.outputType;

      /* ---------- pass 1: ordinary nodes ---------- */
      graph.nodes.forEach((old) => {
        if (old.type === srcOutType) return; // output node handled in pass 2
        const m = table[old.type];
        if (!m) {
          row(old, 'unsupported', `No ${targetMode} equivalent — node dropped, links cut.`);
          return;
        }
        if (m.strategy === 'aggregated') {
          isAggregated.add(old.id);
          row(old, 'aggregated', m.notes || 'Folded into the master output node.');
          return;
        }

        let newType = m.unity || m.blender;
        if (m.typeByOperation) {
          const op = old.props.operation;
          if (m.typeByOperation[op]) newType = m.typeByOperation[op];
          else if ((m.unsupportedOperations || []).includes(op)) {
            row(old, 'unsupported', `Operation "${op}" has no direct ${targetMode} equivalent.`);
            return;
          }
        }
        const dstDef = dstSchema.nodes[newType];
        if (!dstDef) {
          row(old, 'unsupported', `Mapped type "${newType}" missing in target schema.`);
          return;
        }

        const props = {};
        Object.entries(dstDef.widgets || {}).forEach(([k, w]) => { props[k] = w.default; });
        Object.entries(dstDef.props || {}).forEach(([k, p]) => { props[k] = p.default; });

        const propMap = m.propMap || {};
        Object.entries(old.props).forEach(([k, v]) => {
          const newKey = (m.widgetMap && m.widgetMap[k]) || k;
          let nv = v;
          if (propMap[k] && typeof propMap[k] === 'object' && propMap[k][v] !== undefined) nv = propMap[k][v];
          const hasWidget = dstDef.widgets && dstDef.widgets[newKey];
          const hasProp = dstDef.props && dstDef.props[newKey];
          if (hasWidget || hasProp) props[newKey] = nv;
        });
        Object.values(propMap).forEach((pv) => {
          if (pv && typeof pv === 'object' && !Array.isArray(pv)) Object.assign(props, pv);
        });

        const nid = st.nextId();
        idMap.set(old.id, nid);
        out.nodes.push({ id: nid, type: newType, x: old.x, y: old.y, props });
        row(old, m.strategy, m.notes || '', newType);
      });

      /* ---------- pass 2: master output assembly ---------- */
      const dstOutDef = dstSchema.nodes[dstOutType];
      const oldOut = graph.nodes.find((n) => n.type === srcOutType);

      const outId = st.nextId();
      const outProps = {};
      Object.entries(dstOutDef.widgets || {}).forEach(([k, w]) => { outProps[k] = w.default; });
      out.nodes.push({
        id: outId, type: dstOutType,
        x: oldOut ? oldOut.x : 0, y: oldOut ? oldOut.y : 0, props: outProps
      });
      if (oldOut) {
        idMap.set(oldOut.id, outId);
        const outMapping = table[oldOut.type];
        row(oldOut, outMapping ? outMapping.strategy : 'direct',
          (outMapping && outMapping.notes) || 'Master output node.', dstOutType);
      }

      const schemaOfMapped = (oldType) => {
        const m = table[oldType];
        if (!m) return null;
        let t = m.unity || m.blender;
        if (m.typeByOperation && m.typeByOperation[oldType] === undefined) {
          /* type chosen per node; caller resolves elsewhere */
        }
        return dstSchema.nodes[t] || null;
      };

      if (oldOut) {
        const surfaceLinks = graph.links.filter((l) => l.to.node === oldOut.id && l.to.port === 'Surface');
        if (graph.meta.mode === 'blender') {
          if (!surfaceLinks.length) {
            row(oldOut, 'approximate', 'Surface input empty — master node defaults kept.');
          }
          surfaceLinks.forEach((l) => {
            const src = oldById.get(l.from.node);
            if (!src) return;
            if (src.type === 'ShaderNodeEmission') {
              this.resolveInto(out, outId, 'Emission', l.from, ctx);
            } else {
              this.resolveInto(out, outId, 'Base Color', l.from, ctx);
            }
            if (src.type === 'ShaderNodeBsdfPrincipled') {
              const emLink = oldLinkTo(src.id, 'Emission');
              if (emLink) this.resolveInto(out, outId, 'Emission', emLink.from, ctx);
              else if (src.props['Emission'] && String(src.props['Emission']).toLowerCase() !== '#000000') {
                out.nodes.find((n) => n.id === outId).props['Emission'] = src.props['Emission'];
              }
            }
          });
        } else {
          /* Unity Fragment → Blender surface chain */
          const baseLink = oldLinkTo(oldOut.id, 'Base Color');
          const emLink = oldLinkTo(oldOut.id, 'Emission');
          const emColorDefault = oldOut.props['Emission'] || '#000000';

          const prinId = st.nextId();
          const prinDef = dstSchema.nodes['ShaderNodeBsdfPrincipled'];
          const prinProps = {};
          Object.entries(prinDef.widgets).forEach(([k, w]) => { prinProps[k] = w.default; });
          out.nodes.push({
            id: prinId, type: 'ShaderNodeBsdfPrincipled',
            x: (oldOut.x) - 230, y: oldOut.y, props: prinProps
          });

          if (baseLink) {
            this.resolveInto(out, prinId, 'Base Color', baseLink.from, ctx);
          } else {
            prinProps['Base Color'] = oldOut.props['Base Color'] || prinProps['Base Color'];
          }

          if (emLink || String(emColorDefault).toLowerCase() !== '#000000') {
            const emId = st.nextId();
            const emDef = dstSchema.nodes['ShaderNodeEmission'];
            const emProps = {};
            Object.entries(emDef.widgets).forEach(([k, w]) => { emProps[k] = w.default; });
            emProps['Color'] = emColorDefault;
            out.nodes.push({ id: emId, type: 'ShaderNodeEmission', x: oldOut.x - 230, y: oldOut.y + 150, props: emProps });

            if (emLink) this.resolveInto(out, emId, 'Color', emLink.from, ctx);

            const addId = st.nextId();
            out.nodes.push({ id: addId, type: 'ShaderNodeAddShader', x: oldOut.x - 70, y: oldOut.y + 50, props: {} });
            out.links.push({ id: st.nextId('l'), from: { node: prinId, port: 'BSDF' }, to: { node: addId, port: 'Shader1' } });
            out.links.push({ id: st.nextId('l'), from: { node: emId, port: 'Emission' }, to: { node: addId, port: 'Shader2' } });
            out.links.push({ id: st.nextId('l'), from: { node: addId, port: 'Shader' }, to: { node: outId, port: 'Surface' } });

            row(oldOut, 'approximate',
              'Unity Emission re-expressed as an Emission BSDF combined with Add Shader.');
          } else {
            out.links.push({ id: st.nextId('l'), from: { node: prinId, port: 'BSDF' }, to: { node: outId, port: 'Surface' } });
          }
        }
      }

      /* ---------- pass 3: ordinary links ---------- */
      graph.links.forEach((l) => {
        const fromNode = oldById.get(l.from.node);
        const toNode = oldById.get(l.to.node);
        if (!fromNode || !toNode) return;
        if (toNode.type === srcOutType) return; // handled in pass 2

        const newTo = newIdOf(l.to.node);
        if (!newTo) return;

        /* aggregated source feeding a normal node — resolve color chain */
        if (isAggregated.has(l.from.node)) {
          if (isAggregated.has(l.to.node)) return;
          const mTo = table[toNode.type];
          const dstToDef = dstSchema.nodes[(mTo && (mTo.unity || mTo.blender)) || ''];
          if (!dstToDef) return;
          const inPort = this.mapInPort(toNode.type, l.to.port, mTo, dstToDef, rows, toNode, targetMode, counts);
          if (!inPort) return;
          this.resolveInto(out, newTo, inPort, l.from, ctx);
          return;
        }

        const newFrom = newIdOf(l.from.node);
        if (!newFrom) return;

        const mFrom = table[fromNode.type] || {};
        const mTo = table[toNode.type] || {};
        const dstFromDef = dstSchema.nodes[(mFrom.unity || mFrom.blender) || ''];
        const dstToDef = dstSchema.nodes[(mTo.unity || mTo.blender) || ''];
        if (!dstFromDef || !dstToDef) return;

        const outPort = this.mapOutPort(fromNode.type, l.from.port, mFrom, dstFromDef, rows, fromNode, targetMode, counts);
        const inPort = this.mapInPort(toNode.type, l.to.port, mTo, dstToDef, rows, toNode, targetMode, counts);
        if (!outPort || !inPort) return;

        out.links.push({
          id: st.nextId('l'),
          from: { node: newFrom, port: outPort },
          to: { node: newTo, port: inPort }
        });
      });

      /* ---------- score ---------- */
      const total = rows.length;
      const score = total
        ? Math.round(((counts.direct + counts.equivalent + counts.aggregated + counts.approximate * 0.5) / total) * 100)
        : 100;

      return {
        graph: out,
        report: {
          rows: rows.slice().reverse(), counts, score, targetMode,
          note: graph.meta.mode === 'blender'
            ? 'Blender surface chains are re-expressed on the Unity Fragment master.'
            : 'Unity Fragment ports are re-expressed as a Blender BSDF chain.'
        }
      };
    },

    /* ---------- helpers ---------- */

    /* Resolve what feeds an aggregated BSDF chain into a target node/port in the
       NEW graph. src = {node, port} in the OLD graph. */
    resolveInto(outGraph, targetId, targetPort, src, ctx) {
      const { oldById, oldLinkTo, idMap, table, dstSchema, rows, counts } = ctx;
      const seen = new Set();

      const targetNode = outGraph.nodes.find((n) => n.id === targetId);
      if (!targetNode) return;
      const targetDef = dstSchema.nodes[targetNode.type];
      const ins = (targetDef.sockets && targetDef.sockets.in) || [];
      if (!ins.some((p) => p.name === targetPort)) return;

      const walk = (srcId, srcPort) => {
        if (seen.has(srcId)) return;
        seen.add(srcId);
        const srcNode = oldById.get(srcId);
        if (!srcNode) return;
        const m = table[srcNode.type];

        if (m && m.strategy === 'aggregated') {
          const inPort = BSDF_COLOR_PORT[srcNode.type] ||
            (srcNode.type === 'ShaderNodeEmission' ? 'Color' : null);
          if (!inPort) return;
          const up = oldLinkTo(srcId, inPort);
          if (up) walk(up.from.node, up.from.port);
          else {
            /* unconnected BSDF input → its widget value becomes the target default */
            const wVal = srcNode.props[inPort];
            if (wVal !== undefined && targetDef.widgets && targetDef.widgets[targetPort]) {
              targetNode.props[targetPort] = wVal;
            } else {
              counts.approximate++;
              rows.push({ from: srcNode.type, to: targetNode.type + '.' + targetPort,
                strategy: 'approximate', note: 'Aggregated shader input was unconnected — default kept.', id: srcNode.id });
            }
          }
          return;
        }

        const newSrcId = idMap.get(srcId);
        if (!newSrcId) return;
        const dstSrcDef = dstSchema.nodes[(m && (m.unity || m.blender)) || ''];
        if (!dstSrcDef) return;
        const outPort = this.mapOutPort(srcNode.type, srcPort, m, dstSrcDef, rows, srcNode, null, counts);
        if (!outPort) return;

        outGraph.links.push({
          id: window.State.nextId('l'),
          from: { node: newSrcId, port: outPort },
          to: { node: targetId, port: targetPort }
        });
      };

      walk(src.node, src.port);
    },

    mapOutPort(oldType, oldPort, mapping, dstDef, rows, oldNode, targetMode, counts) {
      const sm = (mapping && mapping.socketMap) || {};
      if (sm[oldPort]) return sm[oldPort];
      const outs = (dstDef.sockets && dstDef.sockets.out) || [];
      if (outs.some((p) => p.name === oldPort)) return oldPort;
      const GENERIC = ['BSDF', 'Shader', 'Emission', 'Color', 'Fac', 'Value', 'Vector', 'Result', 'Distance', 'UV', 'Normal', 'Position'];
      if (outs.some((p) => p.name === 'Out') && GENERIC.includes(oldPort)) return 'Out';
      counts.approximate++;
      rows.push({
        from: `${oldType}.${oldPort}`, to: '—', strategy: 'approximate',
        note: `Output port "${oldPort}" has no counterpart — link dropped.`,
        id: oldNode ? oldNode.id : null
      });
      return null;
    },

    mapInPort(toOldType, oldPort, mapping, dstDef, rows, oldNode, targetMode, counts) {
      const sm = (mapping && mapping.socketMap) || {};
      if (sm[oldPort]) return sm[oldPort];
      const ins = (dstDef.sockets && dstDef.sockets.in) || [];
      if (ins.some((p) => p.name === oldPort)) return oldPort;
      counts.approximate++;
      rows.push({
        from: `${toOldType}.${oldPort}`, to: '—', strategy: 'approximate',
        note: `Input port "${oldPort}" has no counterpart — link dropped.`,
        id: oldNode ? oldNode.id : null
      });
      return null;
    }
  };

  window.Converter = Converter;
})();
