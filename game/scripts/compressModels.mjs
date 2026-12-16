// Compresses the source GLBs in ../assets/models/<slug>/<slug>.glb in place, with the build's steps
// (scripts/compressGlb.js: unused UVs dropped, pruned, meshopt 'high'). Already compressed files are skipped,
// so it is safe to run again. Run after a Blender export (set_new_asset.py does it for its slug):
//   node scripts/compressModels.mjs            every model
//   node scripts/compressModels.mjs jetty ...  only these slugs
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { compressGlb, isCompressed } from './compressGlb.js';

const dir = new URL('../../assets/models/', import.meta.url);
const slugs = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(dir).sort();
let before = 0, after = 0, done = 0, skipped = 0;
for (const slug of slugs) {
  const url = new URL(`${slug}/${slug}.glb`, dir);
  if (!existsSync(url)) continue;
  const src = new Uint8Array(readFileSync(url));
  if (isCompressed(src)) { skipped++; continue; }
  const out = await compressGlb(src);
  writeFileSync(url, out);
  before += src.byteLength; after += out.byteLength; done++;
  console.log(`${slug}: ${(src.byteLength / 1e6).toFixed(2)} MB -> ${(out.byteLength / 1e6).toFixed(2)} MB`);
}
console.log(`compressModels: ${done} compressed (${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB), ${skipped} already compressed`);
