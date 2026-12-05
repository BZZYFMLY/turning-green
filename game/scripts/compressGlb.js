// Build-time GLB compression (meshopt): quantized attributes + EXT_meshopt_compression.
// The source GLBs in assets/models/ stay untouched; only the copies in dist/ are compressed.
// Runtime decoding: GLTFLoader.setMeshoptDecoder in src/assets/ModelLibrary.js.
import { NodeIO, Logger } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

let io = null;
async function getIO() {
  if (io) return io;
  await MeshoptEncoder.ready;
  io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  return io;
}

/** @param {Uint8Array} glb @returns {Promise<Uint8Array>} */
export async function compressGlb(glb) {
  const nio = await getIO();
  const doc = await nio.readBinary(glb);
  // Only meshopt (quantize + compress, unused accessors dropped); no join/flatten/simplify, so node names
  // (Smoke_* markers), extras and animations stay as authored. Checked on every model on 2026-12-05; quantization
  // may add an unnamed wrapper node above a mesh, which changes nothing visible.
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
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
