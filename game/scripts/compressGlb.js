// Build-time GLB compression for the web (spec/tech-stack.md#modellek-tömörítése):
//   1. texture coordinates are dropped where the material has no texture (every model is flat-coloured, so the UVs the
//      Blender exporter writes are never sampled; they were about half of the compressed size),
//   2. unused accessors are pruned, keeping every node (Smoke_*, RoadPort_*, Streets empties) and attribute,
//   3. meshopt 'high': quantized attributes, normals with the 8-bit octahedral filter, EXT_meshopt_compression.
// The source GLBs in assets/models/ are stored compressed too (scripts/compressModels.mjs, run after every Blender
// export); the build compresses only what is not compressed yet, so it never quantizes twice.
// Runtime decoding: GLTFLoader.setMeshoptDecoder in src/assets/ModelLibrary.js.
import { NodeIO, Logger } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

/** Removes TEXCOORD_* from every primitive whose material samples no texture. @returns {import('@gltf-transform/core').Transform} */
const dropUnusedUVs = () => (doc) => {
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const m = prim.getMaterial();
      const textured = m && (m.getBaseColorTexture() || m.getNormalTexture() || m.getEmissiveTexture()
        || m.getMetallicRoughnessTexture() || m.getOcclusionTexture());
      if (textured) continue;
      for (const s of prim.listSemantics()) if (s.startsWith('TEXCOORD_')) prim.setAttribute(s, null);
    }
  }
};

let io = null;
async function getIO() {
  if (io) return io;
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  return io;
}

/** Whether a GLB already uses EXT_meshopt_compression (read from its JSON chunk). @param {Uint8Array} glb */
export function isCompressed(glb) {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (glb.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) return false;
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + dv.getUint32(12, true))));
  return (json.extensionsUsed ?? []).includes('EXT_meshopt_compression');
}

/** @param {Uint8Array} glb @returns {Promise<Uint8Array>} */
export async function compressGlb(glb) {
  if (isCompressed(glb)) return glb;
  const nio = await getIO();
  const doc = await nio.readBinary(glb);
  // No join/flatten/simplify, and prune keeps the leaf nodes, so node names (Smoke_* markers), extras and animations
  // stay as authored. Quantization may add an unnamed wrapper node above a mesh, which changes nothing visible.
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  await doc.transform(dropUnusedUVs(), prune({ keepLeaves: true, keepAttributes: true }),
    meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  return nio.writeBinary(doc);
}

/**
 * Vite plugin: compresses every emitted .glb asset in the production build. The file name hash still comes from
 * the source GLB; the output is deterministic for a given source and encoder version.
 */
export function compressGlbPlugin() {
  return {
    name: 'turning-green:compress-glb',
    apply: 'build',
    async generateBundle(_opts, bundle) {
      let before = 0, after = 0;
      for (const file of Object.values(bundle)) {
        if (file.type !== 'asset' || !file.fileName.endsWith('.glb')) continue;
        const src = typeof file.source === 'string' ? new TextEncoder().encode(file.source) : file.source;
        const out = await compressGlb(src);
        before += src.byteLength; after += out.byteLength;
        file.source = out;
      }
      if (before) this.info(`GLB meshopt: ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);
    },
  };
}
