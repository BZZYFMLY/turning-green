// @ts-check
// Free camera around a ground target point (spec/dashboard.md#kamera-és-irányítás).
// WASD / drag move, wheel zooms, Q/E rotate, right drag tilts. The camera never goes below the ground
// and never into a building or vehicle: it is lifted above the roof of whatever stands under it.
import * as THREE from 'three';

const MIN_DIST = 12, MAX_DIST = 320;
const MIN_PITCH = THREE.MathUtils.degToRad(12), MAX_PITCH = THREE.MathUtils.degToRad(85);
const CLEARANCE = 2;   // metres above the ground or a roof

export class CameraRig {
  /** @param {THREE.PerspectiveCamera} camera @param {(x: number, z: number) => number} heightAt roof height under a point */
  constructor(camera, heightAt) {
    this.camera = camera;
    this.heightAt = heightAt;
    this.target = new THREE.Vector3(10, 0, 0);
    this.yaw = THREE.MathUtils.degToRad(35);
    this.pitch = THREE.MathUtils.degToRad(42);
    this.dist = 110;
    this.sensitivity = 1;
    this.update();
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

  update() {
    const c = this.camera;
    const h = Math.cos(this.pitch) * this.dist;
    c.position.set(
      this.target.x + Math.sin(this.yaw) * h,
      this.target.y + Math.sin(this.pitch) * this.dist,
      this.target.z + Math.cos(this.yaw) * h,
    );
    const floor = Math.max(0, this.heightAt(c.position.x, c.position.z)) + CLEARANCE;
    if (c.position.y < floor) c.position.y = floor;
    c.lookAt(this.target);
  }

  toJSON() { return { x: this.target.x, z: this.target.z, yaw: this.yaw, pitch: this.pitch, dist: this.dist }; }
}
