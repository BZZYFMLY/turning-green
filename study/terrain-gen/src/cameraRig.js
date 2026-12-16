// The game's camera (game/src/world/CameraRig.js, spec/dashboard.md "Kamera és irányítás") on the generated terrain:
// a free camera around a target on the ground. WASD / arrows or a left drag move it, the wheel zooms, Q / E rotate, a
// right drag tilts and rotates (game/src/scenes/GameScene.js). The camera never goes below the ground and never into a
// building: it is lifted above whatever stands under it. The same limits and speeds as the game.
import * as THREE from 'three';

const MIN_DIST = 12, MAX_DIST = 320;
const MIN_PITCH = THREE.MathUtils.degToRad(12), MAX_PITCH = THREE.MathUtils.degToRad(85);
const CLEARANCE = 2;      // metres above the ground or a roof
const DRAG_THRESHOLD = 6; // pixels before a press becomes a drag (GameScene.js)

export class CameraRig {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {HTMLElement} el the canvas (its pointer and wheel events)
   * @param {(x: number, z: number) => number} groundAt the ground under a point (the target stands on it)
   * @param {(x: number, z: number) => number} roofAt the ground or the roof under a point (the camera stays above)
   */
  constructor(camera, el, groundAt, roofAt) {
    this.camera = camera;
    this.groundAt = groundAt;
    this.roofAt = roofAt;
    this.target = new THREE.Vector3(10, 0, 0);
    this.yaw = THREE.MathUtils.degToRad(35);
    this.pitch = THREE.MathUtils.degToRad(42);
    this.dist = 110;
    this.sensitivity = 1;
    this.keys = new Set();
    /** whether the last press became a drag (then it is no click) */
    this.dragged = false;
    addEventListener('keydown', (e) => { if (e.target === document.body) this.keys.add(e.key.toLowerCase()); });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, right: e.button === 2, moved: false };
      this.dragged = false;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > DRAG_THRESHOLD) drag.moved = this.dragged = true;
      if (drag.moved) {
        const dx = e.clientX - drag.lastX, dy = e.clientY - drag.lastY;
        if (drag.right) { this.tilt(dy * 0.006); this.rotate(-dx * 0.006); } else this.drag(dx, dy, el.clientHeight);
      }
      drag.lastX = e.clientX; drag.lastY = e.clientY;
    });
    const end = () => { drag = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12); }, { passive: false });
  }

  /** Moves the target along the ground; forward/right are in metres before sensitivity. */
  move(forward, right) {
    const s = this.sensitivity;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    this.target.x += (fx * forward + rx * right) * s;
    this.target.z += (fz * forward + rz * right) * s;
  }

  /** Keyboard movement for dt seconds; speed grows with the zoom distance. */
  moveKeys(forward, right, dt) {
    const speed = (25 + this.dist * 0.9) * dt;
    this.move(forward * speed, right * speed);
  }

  /** Drag by screen pixels: the ground follows the pointer roughly. */
  drag(dxPx, dyPx, viewHeightPx) {
    const metresPerPx = (2 * this.dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / viewHeightPx;
    this.move(dyPx * metresPerPx / Math.max(0.35, Math.sin(this.pitch)), -dxPx * metresPerPx);
  }

  rotate(rad) { this.yaw += rad * this.sensitivity; }
  tilt(rad) { this.pitch = THREE.MathUtils.clamp(this.pitch + rad * this.sensitivity, MIN_PITCH, MAX_PITCH); }
  zoom(factor) { this.dist = THREE.MathUtils.clamp(this.dist * factor, MIN_DIST, MAX_DIST); }

  /** The keys of this frame (GameScene.js update), then the camera placed. @param {number} dt seconds */
  step(dt) {
    const k = this.keys;
    const f = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
    const r = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    if (f || r) this.moveKeys(f, r, dt);
    if (k.has('q')) this.rotate(-1.4 * dt);
    if (k.has('e')) this.rotate(1.4 * dt);
  }

  update() {
    const c = this.camera;
    // (on the terrain: the target stands on the ground, in the game it is at 0)
    this.target.y = this.groundAt(this.target.x, this.target.z);
    const h = Math.cos(this.pitch) * this.dist;
    c.position.set(
      this.target.x + Math.sin(this.yaw) * h,
      this.target.y + Math.sin(this.pitch) * this.dist,
      this.target.z + Math.cos(this.yaw) * h,
    );
    const floor = Math.max(0, this.roofAt(c.position.x, c.position.z)) + CLEARANCE;
    if (c.position.y < floor) c.position.y = floor;
    c.lookAt(this.target);
  }
}
