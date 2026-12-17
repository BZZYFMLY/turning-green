// The quick QA of a model's GLB, whichever tool built it (Blender or Sculta; AGENTS.md "Assets"):
//   node game/scripts/glbQa.mjs <slug> [--max-tris N]      (assets/models/<slug>/<slug>.glb)
//   node game/scripts/glbQa.mjs path/to/file.glb [--max-tris N]
// Prints the triangles (instances counted), the nodes, the materials, the size in metres (glTF: +y up, the model's
// front is +z, as Blender's -Y exports) and the footprint in 5 m cells, and warns when the model does not stand on
// y = 0, has no material, is over the triangle budget, or has NaN positions.
// Exit code 1 on a warning, so an agent cannot miss it. Reads meshopt-compressed GLBs too.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeIO, Logger, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const CELL = 5;
const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith('--'));
const maxIdx = args.indexOf('--max-tris');
const maxTris = maxIdx >= 0 ? Number(args[maxIdx + 1]) : Infinity;
if (!target) { console.error('usage: node game/scripts/glbQa.mjs <slug | file.glb> [--max-tris N]'); process.exit(2); }
const file = target.endsWith('.glb') ? target : new URL(`../../assets/models/${target}/${target}.glb`, import.meta.url);
if (!existsSync(file)) { console.error(`not found: ${file}`); process.exit(2); }

await MeshoptDecoder.ready;
const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const path = file instanceof URL ? fileURLToPath(file) : file;
const doc = await io.read(path);
const root = doc.getRoot();
const scene = root.getDefaultScene() ?? root.listScenes()[0];
const warn = [];

let tris = 0, nanVerts = 0, meshNodes = 0, emptyNodes = 0;
const names = [];
scene.traverse((node) => {
  names.push(node.getName() || '(unnamed)');
  const mesh = node.getMesh();
  if (!mesh) { emptyNodes++; return; }
  meshNodes++;
  for (const p of mesh.listPrimitives()) {
    if (p.getMode() !== 4) continue; // TRIANGLES
    const idx = p.getIndices(), pos = p.getAttribute('POSITION');
    tris += (idx ? idx.getCount() : pos.getCount()) / 3;
    const el = [];
    for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, el); if (el.some((v) => !Number.isFinite(v))) nanVerts++; }
    if (!p.getMaterial()) warn.push(`a primitive of mesh "${mesh.getName()}" has no material`);
  }
});
const b = getBounds(scene);
const size = b.max.map((v, i) => v - b.min[i]);
const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
const f = (v) => v.toFixed(2);

console.log(`file       ${path}`);
console.log(`triangles  ${Math.round(tris)}${Number.isFinite(maxTris) ? ` (budget ${maxTris})` : ''}`);
console.log(`nodes      ${names.length} (${meshNodes} with a mesh, ${emptyNodes} empty): ${names.slice(0, 12).join(', ')}${names.length > 12 ? ', …' : ''}`);
console.log(`materials  ${root.listMaterials().map((m) => m.getName() || '(unnamed)').join(', ') || 'none'}`);
console.log(`size (m)   x ${f(size[0])}  z (depth) ${f(size[2])}  y (height) ${f(size[1])}`);
console.log(`bounds     min (${b.min.map(f).join(', ')})  max (${b.max.map(f).join(', ')})`);
console.log(`footprint  ${Math.ceil(size[0] / CELL - 1e-6)} × ${Math.ceil(size[2] / CELL - 1e-6)} cells of ${CELL} m`);

if (tris > maxTris) warn.push(`${Math.round(tris)} triangles, over the budget of ${maxTris}`);
if (Math.abs(b.min[1]) > 0.02) warn.push(`the model does not stand on y = 0 (lowest point y = ${f(b.min[1])})`);
// off-centre can be on purpose (a driveway, a road port in front), so only a note
if (Math.abs(cx) > 0.05 * Math.max(size[0], 1) || Math.abs(cz) > 0.05 * Math.max(size[2], 1)) console.log(`note       not centred on the origin (centre x ${f(cx)}, z ${f(cz)}): check that it is on purpose`);
if (!root.listMaterials().length) warn.push('no material');
if (nanVerts) warn.push(`${nanVerts} vertices with NaN/Infinity`);
for (const w of warn) console.log(`WARNING    ${w}`);
console.log(warn.length ? `\n${warn.length} warning(s)` : '\nOK');
process.exit(warn.length ? 1 : 0);
