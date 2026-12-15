// Models stand on their footprint as in the game (game/src/assets/ModelLibrary.js prepare): the bounding box's centre
// in x and z on the footprint's centre, the ground at y = 0. Several GLBs have their origin off the middle (the coal
// mine's by half a cell both ways, the refinery's, the plants' and the rigs' by half a cell in z); footprints.js and
// the road ports are taken from the boxes, so placed by their origin they stood half a cell off their footprint.
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

/** Wraps a loaded scene so its box is centred in x / z and stands on y = 0. @param {THREE.Object3D} root */
export function centred(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3());
  const wrap = new THREE.Group();
  wrap.name = `${root.name || 'model'}-root`;
  root.position.x -= c.x;
  root.position.z -= c.z;
  root.position.y -= Math.max(box.min.y, 0);
  wrap.add(root);
  wrap.updateMatrixWorld(true);
  return wrap;
}

/**
 * A copy of a prepared model to place. Object3D.clone() leaves a skinned mesh (the pumpjack's) bound to the original's
 * bones, which never enter the scene, so the copy was drawn somewhere else (or not at all); SkeletonUtils gives it its
 * own bones. Skinned meshes are not culled by their bind-pose bounds (as game/src/assets/ModelLibrary.js).
 * @param {THREE.Object3D} proto
 */
export function placeCopy(proto) {
  const o = skeletonClone(proto);
  o.traverse((q) => { if (/** @type {any} */ (q).isSkinnedMesh) q.frustumCulled = false; });
  return o;
}
