// @ts-check
// Snow cover without extra models (approved 2026-12-06): one shared uniform whitens the ground and every
// upward-facing surface (tree tops, bushes, roofs) of the materials it is added to. World sets the value
// from the simulation's weather (sim/weather.js) every frame.
import * as THREE from 'three';

/** 0 = no snow, 1 = full snow cover. Shared by every patched material. */
export const snowUniform = { value: 0 };
const SNOW = new THREE.Color(0xf2f6fb);
const snowColor = { value: SNOW };

/**
 * Adds the snow cover to a material (once). Works with the built-in Lambert/Standard materials,
 * instanced or not.
 * @param {THREE.Material} material
 */
export function addSnow(material) {
  if (material.userData.snow) return material;
  material.userData.snow = true;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    prev?.call(material, shader, renderer);
    shader.uniforms.uSnow = snowUniform;
    shader.uniforms.uSnowColor = snowColor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSnowUp;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 snowN = objectNormal;
        #ifdef USE_INSTANCING
          snowN = mat3(instanceMatrix) * snowN;
        #endif
        vSnowUp = normalize(mat3(modelMatrix) * snowN).y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow;\nuniform vec3 uSnowColor;\nvarying float vSnowUp;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, 0.92 * uSnow * smoothstep(0.15, 0.6, vSnowUp));`);
  };
  // Every patched material compiles to the same program; unpatched ones keep theirs.
  material.customProgramCacheKey = () => 'snow';
  material.needsUpdate = true;
  return material;
}
