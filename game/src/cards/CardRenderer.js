// @ts-check
// Live 3D models on the BUILD cards and in the asset wiki (top canvas, spec/dashboard.md#élő-3d-modell-a-kártyán).
// One shared renderer and WebGL context for every card; each visible card is drawn into its own
// viewport/scissor rectangle. The canvas lets the pointer through, so clicks reach the Phaser card.
import * as THREE from 'three';
import { isSmokeNode, readEmitterParams } from '../assets/ModelLibrary.js';
import { SmokeSystem } from '../fx/SmokeSystem.js';
import { settings } from '../state/settingsStore.js';
import { FX, EXTRAS_LEVELS } from '../fx/extras.js';
import { uiScale } from '../ui/uiScale.js';

const SPIN = -0.45;          // rad/s; negative = turning right (clockwise seen from above)
const CARD_SMOKE_POOL = 300; // per model; counted on top of the world budget (spec/dashboard.md nyitott kérdés)

export class CardRenderer {
  /** @param {HTMLElement} host @param {import('../assets/ModelLibrary.js').ModelLibrary} lib */
  constructor(host, lib) {
    this.lib = lib;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setScissorTest(true);
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'layer card-layer';
    host.appendChild(this.canvas);
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xdff1ff, 0x59606b, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(20, 40, 25);
    this.scene.add(sun);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    /** slug -> { holder, mixer, smoke } */
    this.models = new Map();
    /** @type {{ slug: string, x: number, y: number, w: number, h: number }[]} */
    this.cards = [];
    this.clock = 0;
    this.lastDraw = 0;
    // Logical UI pixels, like the card rectangles of the build page (ui/uiScale.js); CSS stretches the canvas.
    this.resize(innerWidth / uiScale(), innerHeight / uiScale());
    this.hide();
  }

  resize(w, h) {
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    // w, h are logical UI pixels; on the page the canvas covers the window (CSS pixels = logical × s).
    this.canvas.style.width = `${w * uiScale()}px`;
    this.canvas.style.height = `${h * uiScale()}px`;
  }

  /** The cards that are visible this frame (screen px, Phaser coordinates). */
  setCards(cards) {
    this.cards = cards;
    this.canvas.style.display = cards.length ? 'block' : 'none';
  }
  hide() { this.setCards([]); }

  model(slug) {
    let m = this.models.get(slug);
    if (m) return m;
    const proto = this.lib.get(slug);
    const obj = this.lib.cloneScene(slug);
    const holder = new THREE.Group();
    // Fit into a unit sphere so every model fills its card.
    const sphere = proto.box.getBoundingSphere(new THREE.Sphere());
    const s = 1 / sphere.radius;
    obj.scale.setScalar(s);
    obj.position.set(-sphere.center.x * s, -sphere.center.y * s, -sphere.center.z * s);
    holder.add(obj);
    holder.rotation.y = 0.6;
    const mixer = proto.clips.length ? new THREE.AnimationMixer(obj) : null;
    mixer?.clipAction(proto.clips[0]).play();
    const smoke = new SmokeSystem(CARD_SMOKE_POOL);
    const glow = new SmokeSystem(80, { additive: true });   // flame on Smoke_Flare markers, from the HIGH level
    holder.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (!isSmokeNode(o)) return;
      smoke.add({ getPos: (out) => o.getWorldPosition(out), params: readEmitterParams(o.userData), scale: s });
      if (/flare/i.test(o.name)) glow.add({ getPos: (out) => o.getWorldPosition(out), params: FX.flame, scale: s });
    });
    m = { holder, mixer, smoke, glow, scale: s, warm: false };
    this.models.set(slug, m);
    return m;
  }

  /** Called from the active scene's update (one game loop). Draws at most 30 times per second. */
  render(dtMs) {
    if (!this.cards.length) return;
    this.clock += dtMs;
    if (this.clock - this.lastDraw < 1000 / 30) return;
    const dt = Math.min((this.clock - this.lastDraw) / 1000, 0.1);
    this.lastDraw = this.clock;
    const level = settings.get('particles');
    this.renderer.setScissor(0, 0, this.width, this.height);
    this.renderer.setViewport(0, 0, this.width, this.height);
    this.renderer.clear();
    const seen = new Set();
    for (const c of this.cards) {
      if (c.w < 4 || c.h < 4) continue;
      const m = this.model(c.slug);
      if (!seen.has(c.slug)) {
        seen.add(c.slug);
        m.holder.rotation.y += SPIN * dt;
        m.mixer?.update(dt);
        m.holder.updateMatrixWorld(true);
        m.smoke.setQuality(level, Math.min(CARD_SMOKE_POOL, level === 'OFF' ? 0 : CARD_SMOKE_POOL));
        m.glow.setQuality(level, m.glow.emitters.size && EXTRAS_LEVELS.includes(level) ? 80 : 0);
        if (!m.warm) { m.smoke.prewarm(4, { windScale: m.scale }); m.warm = true; }
        m.smoke.update(dt, { windScale: m.scale });
        m.glow.update(dt, { windScale: m.scale });
      }
      this.scene.add(m.holder, m.smoke.points, m.glow.points);
      this.camera.aspect = c.w / c.h;
      this.camera.position.set(0, 0.9, 3.9);
      this.camera.lookAt(0, -0.05, 0);
      this.camera.updateProjectionMatrix();
      m.smoke.setScale(c.h, this.camera.fov);
      m.glow.setScale(c.h, this.camera.fov);
      const y = this.height - c.y - c.h;
      this.renderer.setViewport(c.x, y, c.w, c.h);
      this.renderer.setScissor(c.x, y, c.w, c.h);
      this.renderer.render(this.scene, this.camera);
      this.scene.remove(m.holder, m.smoke.points, m.glow.points);
    }
  }

  dispose() {
    for (const m of this.models.values()) {
      m.mixer?.stopAllAction();
      m.holder.traverse((o) => /** @type {any} */ (o).skeleton?.dispose());   // the copy's own bone textures
      m.smoke.dispose(); m.glow.dispose();
    }
    this.models.clear();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
