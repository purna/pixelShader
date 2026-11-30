// Headless smoke test: schemas → examples → compile → convert (both ways) → compile
import { readFileSync } from 'fs';

global.window = global;

const load = (f) => eval(readFileSync(new URL(f, import.meta.url), 'utf8'));
const data = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));

load('../js/state.js');
window.State.schemas.blender = data('../data/blender-nodes.json');
window.State.schemas.unity = data('../data/unity-nodes.json');
window.State.mapping = data('../data/mapping.json');
load('../js/glslGen.js');
load('../js/unityGen.js');
load('../js/converter.js');
load('../js/examples.js');

let failures = 0;
const check = (cond, label) => {
  if (cond) console.log('  ✓', label);
  else { console.error('  ✗', label); failures++; }
};

console.log('— example compile —');
for (const ex of window.Examples) {
  window.State.loadGraph(ex.graph);
  const c = window.GlslGen.compile();
  check(!c.error, `${ex.name} (${ex.mode}) compiles${c.error ? ' — ' + c.error : ''}`);
  check((c.shader || '').includes('gl_FragColor'), `${ex.name} has fragment main`);
  if (ex.mode === 'unity') {
    window.State.loadGraph(ex.graph);
    const u = window.UnityGen.generate();
    check(!u.error && u.code.includes('SubShader'), `${ex.name} ShaderLab generated`);
  }
}

console.log('— round-trip conversion —');
for (const ex of window.Examples) {
  const target = ex.mode === 'blender' ? 'unity' : 'blender';
  window.State.loadGraph(JSON.parse(JSON.stringify(ex.graph)));
  const r = window.Converter.convert(JSON.parse(JSON.stringify(ex.graph)), target);
  window.State.loadGraph(r.graph);
  const c = window.GlslGen.compile();
  check(!c.error, `${ex.name} → ${target} compiles${c.error ? ' — ' + c.error : ''}`);
  const back = window.Converter.convert(r.graph, ex.mode);
  window.State.loadGraph(back.graph);
  const c2 = window.GlslGen.compile();
  check(!c2.error, `${ex.name} → ${target} → ${ex.mode} compiles${c2.error ? ' — ' + c2.error : ''}`);
  console.log(`    score ${r.report.score}% · direct ${r.report.counts.direct} · approx ${r.report.counts.approximate} · unsp ${r.report.counts.unsupported}`);
}

console.log('— mapping coverage —');
const bl = window.State.schemas.blender.nodes;
const mapB = window.State.mapping.blenderToUnity;
const unmapped = Object.keys(bl).filter((t) => !(t in mapB));
check(unmapped.length === 0, `all Blender nodes mapped${unmapped.length ? ': ' + unmapped.join(', ') : ''}`);
const un = window.State.schemas.unity.nodes;
const mapU = window.State.mapping.unityToBlender;
const unmappedU = Object.keys(un).filter((t) => !(t in mapU));
check(unmappedU.length === 0, `all Unity nodes mapped${unmappedU.length ? ': ' + unmappedU.join(', ') : ''}`);

process.exit(failures ? 1 : 0);
