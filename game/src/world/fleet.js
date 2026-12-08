// @ts-check
// Instanced vehicles with a dithered fade, shared by the road traffic (TrafficLayer) and the air traffic
// (AirTrafficLayer): one InstancedMesh per material group of a model, each instance with its own aFade (0..1).
import * as THREE from 'three';

/** Seconds a vehicle takes to fade in or out. */
export const FADE_TIME = 1.2;

/** Dithered fade: per-instance aFade (0..1); fragments are discarded on a screen-space noise below it. */
function fadeMaterial(src) {
  const m = src.clone();
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', 'attribute float aFade;\nvarying float vFade;\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', 'varying float vFade;\n#include <common>')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n'
        + 'if (vFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > vFade) discard;');
  };
  m.customProgramCacheKey = () => 'traffic-fade';
  return m;
}

/** @typedef {{ m: THREE.Matrix4, fade: number }} FleetEntry one instance for Fleet.write */

/** The k-th entry of a reusable pool, created on first use, so drawing allocates nothing per frame. @param {FleetEntry[]} pool @param {number} k */
export function entryFrom(pool, k) {
  return pool[k] ?? (pool[k] = { m: new THREE.Matrix4(), fade: 0 });
}

export class Fleet {
  /** One InstancedMesh per material group of a model, with a per-instance fade attribute. */
  constructor(groups, parent, cap) {
    this.cap = cap;
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    this.fade.setUsage(THREE.DynamicDrawUsage);
    this.meshes = groups.map(({ geometry, material }) => {
      const g = geometry.clone();
      g.setAttribute('aFade', this.fade);
      const mesh = new THREE.InstancedMesh(g, fadeMaterial(material), cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;   // the instances move every frame
      mesh.count = 0;
      parent.add(mesh);
      return mesh;
    });
    this.parent = parent;
  }

  /** @param {{ m: THREE.Matrix4, fade: number }[]} list */
  write(list) {
    const n = Math.min(list.length, this.cap);
    for (const mesh of this.meshes) {
      for (let k = 0; k < n; k++) mesh.setMatrixAt(k, list[k].m);
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (let k = 0; k < n; k++) this.fade.setX(k, list[k].fade);
    this.fade.needsUpdate = true;
  }

  dispose() {
    for (const mesh of this.meshes) {
      this.parent.remove(mesh);
      mesh.geometry.dispose();
      /** @type {THREE.Material} */ (mesh.material).dispose();
      mesh.dispose();
    }
  }
}
