import * as THREE from 'three';

// One pooled THREE.Points system for every Smoke_* node of the model (see spec/environment.md).
// A marker is a node named Smoke_<Part> whose glTF extras (node.userData) hold emitter="smoke",
// rate (particles/s), radius (m), speed (m/s), life (s), grow (size factor), color (hex).
const MAX_PARTICLES = 1000;
const WIND = new THREE.Vector3(0.45, 0, 0.12);

export const isSmokeMarker = (node) => node.name.startsWith('Smoke_') && node.userData.emitter === 'smoke';

export function createSmoke() {
  const pos = new Float32Array(MAX_PARTICLES * 3), size = new Float32Array(MAX_PARTICLES);
  const alpha = new Float32Array(MAX_PARTICLES), col = new Float32Array(MAX_PARTICLES * 3);
  const vel = new Float32Array(MAX_PARTICLES * 3), age = new Float32Array(MAX_PARTICLES).fill(1e9);
  const life = new Float32Array(MAX_PARTICLES), s0 = new Float32Array(MAX_PARTICLES), s1 = new Float32Array(MAX_PARTICLES);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uScale: { value: 1 } },
    vertexShader: `attribute float aSize; attribute float aAlpha; attribute vec3 aColor; uniform float uScale;
      varying float vA; varying vec3 vC;
      void main() { vA = aAlpha; vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uScale / max(-mv.z, 0.1); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; varying vec3 vC;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.35, d) * vA;
        if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  const emitters = [];
  const origin = new THREE.Vector3();
  let cursor = 0;

  const spawn = (e) => {
    const i = cursor;
    cursor = (cursor + 1) % MAX_PARTICLES;
    e.node.getWorldPosition(origin); // read at spawn time, so the smoke follows a moving marker
    const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * e.radius;
    pos[i * 3] = origin.x + Math.cos(a) * rr; pos[i * 3 + 1] = origin.y; pos[i * 3 + 2] = origin.z + Math.sin(a) * rr;
    vel[i * 3] = (Math.random() - 0.5) * 0.15;
    vel[i * 3 + 1] = e.speed * (0.8 + Math.random() * 0.4);
    vel[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
    age[i] = 0; life[i] = e.life * (0.85 + Math.random() * 0.3);
    s0[i] = e.radius * 2; s1[i] = e.radius * 2 * e.grow;
    col[i * 3] = e.color.r; col[i * 3 + 1] = e.color.g; col[i * 3 + 2] = e.color.b;
  };

  return {
    points,
    add(node) {
      const u = node.userData;
      emitters.push({
        node, rate: u.rate ?? 6, radius: u.radius ?? 0.4, speed: u.speed ?? 1.2,
        life: u.life ?? 6, grow: u.grow ?? 3, color: new THREE.Color(u.color ?? '#555555'), acc: 0,
      });
    },
    update(dt) {
      for (const e of emitters) { e.acc += e.rate * dt; while (e.acc >= 1) { e.acc -= 1; spawn(e); } }
      for (let i = 0; i < MAX_PARTICLES; i++) {
        if (age[i] >= life[i]) { alpha[i] = 0; size[i] = 0; continue; }
        age[i] += dt;
        const t = Math.min(age[i] / life[i], 1);
        pos[i * 3] += (vel[i * 3] + WIND.x * t) * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * (1 - 0.35 * t) * dt;
        pos[i * 3 + 2] += (vel[i * 3 + 2] + WIND.z * t) * dt;
        size[i] = s0[i] + (s1[i] - s0[i]) * t;
        alpha[i] = Math.min(t / 0.08, 1) * (1 - t) * 0.55;
      }
      for (const k of ['position', 'aSize', 'aAlpha', 'aColor']) geo.attributes[k].needsUpdate = true;
    },
    prewarm(seconds) { for (let t = 0; t < seconds; t += 0.1) this.update(0.1); },
    // heightPx is the drawing buffer height, so point sizes are right on high-DPI screens too.
    setScale(heightPx, fovDeg) { mat.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2)); },
  };
}
