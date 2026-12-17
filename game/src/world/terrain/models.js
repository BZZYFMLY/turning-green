// @ts-check
// The map's own models (settlements, road tiles, vegetation, traffic, the river spring…): loaded on first use from
// assets/models/<slug>/<slug>.glb, centred on their footprint (modelFit.js) and kept for the page's lifetime, so a
// second game does not load them again. The buildings' models are the ModelLibrary's (loaded at boot).
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MODEL_URLS } from '../../assets/ModelLibrary.js';
import { centred } from './modelFit.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** @type {Map<string, Promise<import('three').Group>>} */
const cache = new Map();
/** @type {Map<string, Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>>} */
const raw = new Map();

/** Whether assets/models/ has this model. @param {string} slug */
export const hasModel = (slug) => !!MODEL_URLS[slug];

/** The loaded glTF as it is (for the layers that read its nodes by name). @param {string} slug */
export function loadGltf(slug) {
  let p = raw.get(slug);
  if (!p) {
    const url = MODEL_URLS[slug];
    p = url ? loader.loadAsync(url) : Promise.reject(new Error(`no GLB for ${slug}`));
    raw.set(slug, p);
  }
  return p;
}

/** The model centred on its footprint, standing on y = 0 (clone it with modelFit.js placeCopy). @param {string} slug */
export function loadModel(slug) {
  let p = cache.get(slug);
  if (!p) {
    p = loadGltf(slug).then((g) => centred(g.scene));
    cache.set(slug, p);
  }
  return p;
}
